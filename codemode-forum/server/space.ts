// The one space every process of codemode-forum shares (taken over from codemode-chat/server/space.ts): how a process
// connects to it, how long a room's entries live, and the Process entry each process keeps there while it runs.
import os from "node:os";
import { randomBytes } from "node:crypto";
import { awaitWork as awaitWorkFor, connectSpace as connect, FOREVER, peek, readExisting as readHeld, takeExisting as takeHeld, type RemoteSpace, type SpaceLike, type Taken, type Template } from "phi-spaces";

export { keepAlive, parseTarget, StillHeld, takeAll } from "phi-spaces";
import { onlyLocked, rawSpace, sealedSpace } from "./sealed-space.ts";
import { acceptGrants } from "./room-grants.ts";

/** Where the space host listens and every other process connects, unless FORUM_LISTEN / FORUM_SPACE say else. */
export const DEFAULT_SPACE = "unix:/tmp/codemode-forum-space.sock";

/** How long the entries of a room (runs, answers, log lines) live: FORUM_TTL_HOURS, default 8760 (a year); 0 keeps
 *  them for good. The room caps bound them either way. */
export function entryLeaseMs(raw = process.env.FORUM_TTL_HOURS): number {
	const hours = raw === undefined || raw.trim() === "" ? 8760 : Number(raw);
	if (!Number.isFinite(hours) || hours < 0) throw new Error(`FORUM_TTL_HOURS must be a number of hours >= 0, got ${raw}`);
	return hours === 0 ? FOREVER : Math.max(60_000, Math.round(hours * 3600_000));
}

/** A client of the shared space (FORUM_SPACE). One call may take `callTimeoutMs` (default 30 s); a blocking wait
 *  must stay below it, or it ends as "outcome unknown". `close()` frees the connection. */
export function connectSpace(spec = process.env.FORUM_SPACE || DEFAULT_SPACE, o: { callTimeoutMs?: number } = {}): { space: RemoteSpace; close: () => void } {
	const c = connect(spec, { callTimeoutMs: o.callTimeoutMs ?? Number(process.env.FORUM_SPACE_CALL_TIMEOUT ?? 30_000), connectTimeoutMs: Number(process.env.FORUM_SPACE_CONNECT_TIMEOUT ?? 5_000) });
	// encrypted rooms: every process reads and writes through the sealing layer (sealed-space.ts)
	return { ...c, space: sealedSpace(c.space) };
}

export type HostFacts = { name: string; cpu: string; cores: number; memGiB: number; platform: string; startedAt: number };
export function hostFacts(): HostFacts {
	const cpus = os.cpus();
	return {
		name: process.env.FORUM_HOST_NAME || os.hostname(),
		cpu: (cpus[0]?.model ?? "unknown CPU").replace(/\s+/g, " ").trim(),
		cores: os.availableParallelism?.() ?? cpus.length,
		memGiB: Math.round((os.totalmem() / 2 ** 30) * 10) / 10,
		platform: `${os.type()} ${os.arch()}`,
		startedAt: Date.now(),
	};
}

/** The roles of the processes of codemode-forum. */
export type ProcessRole = "space" | "web" | "agents" | "model" | "sources" | "checker" | "sandbox";
/** What a Process entry says: the role, the host it runs on, its pid. */
export type ProcessInfo = HostFacts & { procId: string; role: ProcessRole; pid: number;
	/** The public key the web process seals the keys of open encrypted rooms to (room-grants.ts); the space and the web
	 *  process have none. */
	roomPub?: string };
const PROCESS_LEASE_MS = 30_000, PROCESS_BEAT_MS = 10_000;

/** Keeps a Process entry for this process in the space while it runs: its lease is renewed every 10 s (a process that
 *  dies drops out within 30 s); when the entry is gone (the space restarted) it is written again. */
export function announce(space: SpaceLike, role: ProcessRole): { stop: () => Promise<void> } {
	const procId = randomBytes(6).toString("hex");
	const info: ProcessInfo = { ...hostFacts(), procId, role, pid: process.pid, ...(role === "space" || role === "web" ? {} : { roomPub: acceptGrants(procId) }) };
	let lease: string | null = null, stopped = false;
	const beat = async () => {
		try {
			if (lease) { try { await space.renew(lease, PROCESS_LEASE_MS); return; } catch { lease = null; } }
			lease = (await space.write({ type: "Process", fields: info as never }, null, PROCESS_LEASE_MS)).id;
		} catch { /* the space is not reachable now: the next beat tries again */ }
	};
	void beat();
	const timer = setInterval(() => { if (!stopped) void beat(); }, PROCESS_BEAT_MS);
	timer.unref?.();
	return {
		async stop() {
			stopped = true; clearInterval(timer);
			if (lease) await space.cancel(lease).catch(() => {});
		},
	};
}

/** How long a check waits on an entry another transaction holds right now. A held entry is invisible to a plain read
 *  (it may come back), so whether something still exists is asked with readIfExists and this timeout: it answers at
 *  once when there is none, and waits while one is held. Only a definite null means gone. */
export const HELD_WAIT_MS = 10_000;

/** How long an idle role waits for work in one request. The client polls a blocking call, so this is not bounded by
 *  the call timeout (FORUM_IDLE_WAIT_MS). */
export const IDLE_WAIT_MS = Math.max(1000, Number(process.env.FORUM_IDLE_WAIT_MS ?? 60_000));

const LOCKED_LOOK_MS = 1000;

/** Waits until an entry of `tmpl` is there, holding nothing: a read without a transaction. An idle role so costs one
 *  request (one claim, kept for a day) per wait, not a transaction begun, a take and an abort every few seconds. True when one is there to take; false when the wait ran out or `halt`
 *  ended it (a role that stops does not wait for the read; the space drops it at its deadline). Only whether one is
 *  there is asked, so it is not opened: takeOpen picks one whose room this process can read. While all there are is of
 *  rooms it cannot read, it looks again every second, which leaves no claim. */
export async function awaitWork(space: SpaceLike, tmpl: Template, halt?: AbortSignal, waitMs = IDLE_WAIT_MS): Promise<boolean> {
	const end = Date.now() + waitMs;
	if (!(await awaitWorkFor(rawSpace(space), tmpl, waitMs, halt))) return false;
	while (await onlyLocked(space, tmpl)) {
		if (halt?.aborted || Date.now() >= end) return false;
		await new Promise((r) => setTimeout(r, LOCKED_LOOK_MS));
	}
	return !halt?.aborted;
}

/** readIfExists that tells a missing entry from a held one (phi-spaces readExisting): null means gone; matches held
 *  for all of `waitMs` throw StillHeld. Without a transaction an entry that is there is peeked at, which leaves no claim;
 *  only a miss is asked again, since a peek cannot tell gone from held. Under one the read locks the entry. */
export async function readExisting(space: SpaceLike, tmpl: Template, o: { txn?: string | null } = {}, waitMs = HELD_WAIT_MS): Promise<Taken | null> {
	return (o.txn ? null : await peek(space, tmpl)) ?? readHeld(space, tmpl, waitMs, o);
}
/** takeIfExists with the same distinction (see readExisting). */
export function takeExisting(space: SpaceLike, tmpl: Template, o: { txn?: string | null } = {}, waitMs = HELD_WAIT_MS): Promise<Taken | null> {
	return takeHeld(space, tmpl, waitMs, o);
}
