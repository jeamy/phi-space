// How much persons may store (docs/forum-byo-keys-plan-2026-11-29.en.md, section 2.4). The Space's entries hold
// FORUM_MAX_SPACE_MIB together for everyone (default 256; both space servers set it, spaceBytes), so with open
// registration there are two limits, for rooms whose owner is not an administrator:
//
//   FORUM_OWN_STORE_MIB   what all rooms of one owner hold together (64), whoever wrote it, runs and picture files included
//   FORUM_OWN_SPACE_MIB   once the whole Space holds this much (11/16 of FORUM_MAX_SPACE_MIB), these rooms take nothing more: any number of
//                         accounts leaves the rest to the administrators' rooms
//
// What is stored is measured, as it lies in the Space (sealed in an encrypted room), not booked: what lapses or is
// removed counts no longer, and nothing can drift. Measuring reads with readAll and stats, which leave no claim behind
// (a read of one entry keeps its content there for a day). In between a measure is kept and what was admitted is
// added to it. Files on their way to or from spaces-files are not counted: they go within the hour, and only a room
// linked to a workspace has any.
import type { SpaceLike } from "phi-spaces";
import { roomBlobBytes } from "./blobs.ts";
import { rawSpace } from "./sealed-space.ts";

const MiB = 1024 * 1024;
const mib = (name: string, dflt: number) => { const n = Number(process.env[name] || dflt); return Math.round((Number.isFinite(n) && n > 0 ? n : dflt) * MiB); };

/** How many MiB the entries of the space hold together (FORUM_MAX_SPACE_MIB, default 256; the core's default is 64).
 *  The entries of a loaded space are in the space process's memory, and a restart reads them all again. */
export function spaceBytes(env: Readonly<Record<string, string | undefined>> = process.env): number {
	const raw = env.FORUM_MAX_SPACE_MIB?.trim(), value = raw ? Number(raw) : 256;
	if (!Number.isSafeInteger(value) || value < 1 || !Number.isSafeInteger(value * MiB)) throw new Error("FORUM_MAX_SPACE_MIB must be a positive safe integer in MiB");
	return value * MiB;
}
export const ownStoreBytes = () => mib("FORUM_OWN_STORE_MIB", 64);
/** By default 11/16 of the entries' limit (44 MiB of the core's 64, 176 of the default 256): the rest is the
 *  administrators'. The web process reads FORUM_MAX_SPACE_MIB as the space process does; both have the same default. */
export const ownSpaceBytes = () => mib("FORUM_OWN_SPACE_MIB", Math.floor((spaceBytes() / MiB) * 11 / 16));

const PASSING = new Set(["UploadPart", "PreviewPart", "PdfPart"]);

/** The bytes all rooms of `owner` hold, and their chats, as the Space counts them (the JSON of each entry's fields),
 *  and their pictures' files on the disk. */
export async function storedBy(space: SpaceLike, owner: string): Promise<number> {
	const raw = rawSpace(space);
	let bytes = 0;
	for (const a of await raw.readAll({ type: "RoomAccess", fields: { owner } })) {
		const session = (a.fields as { session: string }).session;
		for (const e of await raw.readAll({ fields: { session } })) if (!PASSING.has(e.type)) bytes += Buffer.byteLength(JSON.stringify(e.fields));
		// its pictures' files outside the space (blobs.ts) count as well
		bytes += await roomBlobBytes(session);
	}
	// the person's chats with a model (chat.ts) count as well
	for (const type of ["ForumChat", "ChatTurn"]) for (const e of await raw.readAll({ type, fields: { owner } })) bytes += Buffer.byteLength(JSON.stringify(e.fields));
	return bytes;
}

/** What a request may add to the Space at most, from the bytes of its body: base64 (a picture, or anything sealed) is
 *  4/3 of them, and each entry has fields of its own. `copies`: documents it copies that are not in its body. */
export const addsAtMost = (body: number, copies = 0) => Math.ceil((body + copies * 96_000) * 1.4) + 16 * 1024;

/** How long a measure is used, and how long before one that refuses is taken again. */
const FRESH_MS = 60_000, AGAIN_MS = 5_000;

/** One measured amount. What was admitted counts at its largest until the next measure, and while its request is
 *  still at work beyond that, so requests at the same moment do not pass the limit together. */
class Amount {
	#read: () => Promise<number>;
	#bytes = 0;
	#at = -Infinity;
	#pending = 0;
	#tail: Promise<unknown> = Promise.resolve();
	constructor(read: () => Promise<number>) { this.#read = read; }
	get idle(): boolean { return this.#pending === 0 && Date.now() - this.#at > FRESH_MS; }
	forget(): void { this.#at = -Infinity; }
	async #measure(): Promise<void> {
		// what is at work now may be in the measure or not: it counts in any case
		const pending = this.#pending, at = Date.now();
		this.#bytes = (await this.#read()) + pending;
		this.#at = at;
	}
	#one<T>(fn: () => Promise<T>): Promise<T> { const p = this.#tail.then(fn, fn); this.#tail = p.catch(() => {}); return p; }
	/** The amount, measured at most `maxAge` ago. */
	now(maxAge = FRESH_MS): Promise<number> { return this.#one(async () => { if (Date.now() - this.#at > maxAge) await this.#measure(); return this.#bytes; }); }
	/** Admits `need` more bytes below `limit`; the caller calls what it returns once its request is done
	 *  (`undo`: it added nothing). Null: full. */
	take(need: number, limit: number): Promise<((undo?: boolean) => void) | null> {
		return this.#one(async () => {
			if (Date.now() - this.#at > FRESH_MS) await this.#measure();
			if (this.#bytes + need > limit && Date.now() - this.#at > AGAIN_MS) await this.#measure();
			if (this.#bytes + need > limit) return null;
			this.#bytes += need; this.#pending += need;
			let done = false;
			return (undo = false) => { if (!done) { done = true; this.#pending -= need; if (undo) this.#bytes -= need; } };
		});
	}
}

const shown = (bytes: number) => (bytes / MiB).toFixed(1);
/** The refusals (their texts are in limits.ts, which knows them as fatal for a run: FATAL_LLM). */
export { OWNER_FULL, SPACE_FULL } from "./limits.ts";
import { OWNER_FULL, SPACE_FULL } from "./limits.ts";

/** The limits as one process keeps them: the web process before each request that adds to a room, the model process
 *  before each call on a person's own access. Requests of one web process never pass a limit together; with several
 *  of them each may admit what the others have not stored yet. */
export class Storage {
	#space: SpaceLike;
	#owners = new Map<string, Amount>();
	#all: Amount;
	constructor(space: SpaceLike) { this.#space = space; this.#all = new Amount(async () => (await rawSpace(space).stats()).bytes!.entries); }
	#of(owner: string): Amount {
		let a = this.#owners.get(owner);
		if (!a) {
			if (this.#owners.size >= 1000) for (const [k, v] of this.#owners) if (v.idle) this.#owners.delete(k);
			a = new Amount(() => storedBy(this.#space, owner));
			this.#owners.set(owner, a);
		}
		return a;
	}
	/** What the person's rooms hold, and how much they may. */
	async usage(owner: string): Promise<{ used: number; limit: number }> { return { used: await this.#of(owner).now(), limit: ownStoreBytes() }; }
	/** Something was removed: the next look measures anew. */
	forget(owner: string): void { this.#of(owner).forget(); this.#all.forget(); }
	/** Admits a request that adds at most `need` bytes to a room of `owner` (`spaceNeed` in the Space itself when the
	 *  rest lies in a file outside it, blobs.ts), or throws why not. */
	async admit(owner: string, need: number, spaceNeed = need): Promise<() => void> {
		const all = await this.#all.take(spaceNeed, ownSpaceBytes());
		if (!all) throw new Error(`${SPACE_FULL}; nothing can be added to this room now`);
		try {
			const own = await this.#of(owner).take(need, ownStoreBytes());
			if (!own) { const { used, limit } = await this.usage(owner); throw new Error(`${OWNER_FULL}: about ${shown(used)} of ${shown(limit)} MiB are used, and this may need up to ${shown(need)} MiB. Removing pictures frees some`); }
			return () => { own(); all(); };
		} catch (e) { all(true); throw e; }
	}
	/** Why a run in a room of `owner` may add nothing more; null: it may. */
	async full(owner: string): Promise<string | null> {
		if ((await this.#all.now(AGAIN_MS * 2)) >= ownSpaceBytes()) return SPACE_FULL;
		return (await this.#of(owner).now(AGAIN_MS * 4)) >= ownStoreBytes() ? OWNER_FULL : null;
	}
}
