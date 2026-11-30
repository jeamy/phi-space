// The keys of open encrypted rooms for the processes other than the web process (docs/forum-verschluesselung-plan-
// 2026-11-29.en.md, 2.2 and 2.3). Each process makes an X25519 key pair at its start (seal.ts) and names the public
// half in its Process entry (`roomPub`); the web process seals the key of each open room to every such process
// (`RoomGrant`, by room and process, with a lease it renews while the room is open) and takes the grants when the room
// closes. A process keeps a room's key for GRANT_CACHE_MS after reading its grant, and only if it matches the room's
// RoomCrypt check value; the private key never leaves the process's memory.
//
// Who may get a grant: every process announced in the space. Access to the space is the boundary here, as it is for
// the provider logins (seal.ts).
//
//   RoomGrant   one open room's key for one process: { session, procId, sealed, ts }, lease GRANT_LEASE_MS
import { NO_WAIT, peek, type SpaceLike } from "phi-spaces";
import { loginKeys, open, seal, type Sealed } from "./seal.ts";
import { roomCheck, setGrantSource } from "./sealed-space.ts";
import type { ProcessInfo } from "./space.ts";

export const GRANT_LEASE_MS = 120_000;
/** How long a process keeps a key after reading its grant (FORUM_GRANT_CACHE_MS, tests), and a missing grant. */
const GRANT_CACHE_MS = Number(process.env.FORUM_GRANT_CACHE_MS || 15_000), NONE_CACHE_MS = Math.min(2_000, GRANT_CACHE_MS);
export type RoomGrant = { session: string; procId: string; sealed: Sealed; ts: number };
const grantAad = (session: string, procId: string) => `forum-room-grant|${session}|${procId}`;

/** This process takes room keys from its grants: its key pair, the public half for its Process entry. */
export function acceptGrants(procId: string): string {
	const { publicKey, privateKey } = loginKeys();
	const cache = new Map<string, { key: Buffer | null; until: number }>();
	setGrantSource(async (space, session) => {
		const c = cache.get(session), now = Date.now();
		if (c && c.until > now) return c.key;
		let key: Buffer | null = null;
		const g = (await peek(space, { type: "RoomGrant", fields: { session, procId } }))?.fields as unknown as RoomGrant | undefined;
		if (g) {
			try {
				const k = Buffer.from(open(privateKey, g.sealed, grantAad(session, procId)), "base64");
				const rc = (await peek(space, { type: "RoomCrypt", fields: { session } }))?.fields as { check?: string } | undefined;
				if (k.length === 32 && rc?.check === roomCheck(session, k)) key = k;
			} catch { /* not for this process, or changed: no key */ }
		}
		cache.set(session, { key, until: now + (key ? GRANT_CACHE_MS : NONE_CACHE_MS) });
		return key;
	});
	return publicKey;
}

/** The web process's side: grants a room's key to every process that takes grants, and takes them back. */
export class Granter {
	readonly #space: SpaceLike;
	constructor(space: SpaceLike) { this.#space = space; }

	/** The grants of a room are written, renewed and taken one after the other: two at once would each write what the
	 *  other has not written yet, and a grant written after the room closed would outlive it. */
	readonly #turns = new Map<string, Promise<void>>();
	#inTurn(session: string, fn: () => Promise<void>): Promise<void> {
		const turn = (this.#turns.get(session) ?? Promise.resolve()).then(fn);
		const over = turn.catch(() => {}).then(() => { if (this.#turns.get(session) === over) this.#turns.delete(session); });
		this.#turns.set(session, over);
		return turn;
	}

	/** Writes or renews the room's grant for each process there now (one that is gone lets its grant lapse), as long as
	 *  `still` says the room is open with this key. */
	grant(session: string, key: Buffer, still: () => boolean): Promise<void> { return this.#inTurn(session, () => this.#grant(session, key, still)); }
	async #grant(session: string, key: Buffer, still: () => boolean): Promise<void> {
		if (!still()) return;
		const procs = (await this.#space.readAll({ type: "Process" }, { limit: 200 })).map((e) => e.fields as unknown as ProcessInfo & { roomPub?: string }).filter((p) => p.roomPub);
		const had = new Map((await this.#space.readAll({ type: "RoomGrant", fields: { session } }, { limit: 400 })).map((e) => [(e.fields as unknown as RoomGrant).procId, e.id]));
		for (const p of procs) {
			if (!still()) return;
			const id = had.get(p.procId);
			if (id && (await this.#space.renew(id, GRANT_LEASE_MS).then(() => true, () => false))) continue;
			const g: RoomGrant = { session, procId: p.procId, sealed: seal(p.roomPub!, key.toString("base64"), grantAad(session, p.procId)), ts: Date.now() };
			await this.#space.write({ type: "RoomGrant", fields: g as never }, null, GRANT_LEASE_MS);
		}
	}

	/** Takes every grant of the room: the processes forget its key within GRANT_CACHE_MS. */
	revoke(session: string): Promise<void> {
		return this.#inTurn(session, async () => { while (await this.#space.take({ type: "RoomGrant", fields: { session } }, NO_WAIT).catch(() => null)) { /* every grant */ } });
	}
}
