// The keys of encrypted rooms as the web process keeps them (docs/forum-verschluesselung-plan-2026-11-29.en.md, 2.2 and
// 2.3). The space holds them only sealed:
//
//   ForumUserKey  a person's key pair (unique userId): the public key and the private key sealed with the person's room
//                 password, made in the browser (client/lib/chatcrypto.ts)
//   RoomCrypt     a room is encrypted (unique session): the check value of its key (sealed-space.ts roomCheck); written
//                 once, a room is never decrypted again
//   RoomKey       a room's key sealed to one person's public key (unique session and userId; client/lib/roomcrypto.ts)
//
// A room is open while the web process holds its key: from a member's unlock (the page opens the person's box and
// sends the key), for as long as a page of the room is connected or asked within FORUM_ROOM_OPEN_S, or a run is active.
// Then the other processes get it too (room-grants.ts). Closed, nobody on the servers can read the room. While a room is
// open the web process boxes its key for every person of the room who has a key but no box yet (invited before they
// made their key, or after a new key). Encrypting a room rewrites what it holds already (`sealRoom`); the bytes of the
// plain entries can stay in the space's file until it is compacted (server/compact-store.ts) and in older backups.
import { randomBytes } from "node:crypto";
import { FOREVER, NO_WAIT, peek, UniqueConflict, type SpaceLike } from "phi-spaces";
import { boxRoomKey, type Box, type KeyBackup } from "../client/lib/roomcrypto.ts";
import { Granter } from "./room-grants.ts";
import { accessOf } from "./rooms.ts";
import { holdRoomKey, PLAIN, rawSpace, roomCheck } from "./sealed-space.ts";
import { dropPlain, sealPlainBlob } from "./blobs.ts";
import { entryLeaseMs, readExisting, takeAll, takeExisting } from "./space.ts";

export type UserKey = KeyBackup & { userId: string; ts: number };
export type RoomCrypt = { session: string; check: string; by: string; ts: number };
export type RoomKey = { session: string; userId: string; pub: string; box: Box; ts: number };

/** Entries of an operation that is over when a room is encrypted: removed rather than rewritten. */
const TRANSIENT = new Set(["LlmResult", "ScriptRequest", "PythonRequest", "ScriptResult", "CheckResult", "SourceRequest", "SourceResult", "FilesRequest", "FilesResult", "PdfPart", "PdfResult", "UploadPart", "PreviewPart", "GithubPreview", "GithubRoomResult"]);

/** How long a room stays open after its last page asked, unless a page is connected or a run is active. */
export const roomOpenMs = () => Math.max(60, Number(process.env.FORUM_ROOM_OPEN_S || 1800)) * 1000;
/** How often the open rooms are looked at: closed when nobody asked, their grants renewed (FORUM_ROOM_SWEEP_MS, tests). */
const sweepMs = () => Number(process.env.FORUM_ROOM_SWEEP_MS || 20_000);

const B64 = /^[A-Za-z0-9+/]+={0,2}$/;
const bytesOf = (s: unknown, what: string): number => {
	if (typeof s !== "string" || !B64.test(s)) throw new Error(`${what} is not base64`);
	return Buffer.from(s, "base64").length;
};
/** A person's key as the browser sends it: a P-256 public key, the sealed private key, its salt and rounds. */
function backupOf(b: Record<string, unknown>): KeyBackup {
	if (bytesOf(b.pub, "The public key") !== 65) throw new Error("The public key is not a P-256 key");
	const [iv, ct, more] = String(b.wrapped ?? "").split(".");
	if (more !== undefined || bytesOf(iv, "The sealed key") !== 12 || bytesOf(ct, "The sealed key") < 64 || String(b.wrapped).length > 1000) throw new Error("The sealed key is malformed");
	if (bytesOf(b.salt, "The salt") !== 16) throw new Error("The salt has 16 bytes");
	const iter = Number(b.iter);
	if (!Number.isInteger(iter) || iter < 100_000 || iter > 10_000_000) throw new Error("The rounds lie between 100 000 and 10 000 000");
	return { pub: String(b.pub), wrapped: String(b.wrapped), salt: String(b.salt), iter };
}
function boxOk(x: unknown): x is Box {
	const b = x as Box;
	try { return !!b && bytesOf(b.iv, "iv") === 12 && bytesOf(b.pub, "pub") === 65 && bytesOf(b.ct, "ct") > 16 && b.ct.length < 200; } catch { return false; }
}

export async function userKeyOf(space: SpaceLike, userId: string): Promise<UserKey | null> {
	return ((await peek(space, { type: "ForumUserKey", fields: { userId } }))?.fields as unknown as UserKey | undefined) ?? null;
}
export async function roomCryptOf(space: SpaceLike, room: string): Promise<RoomCrypt | null> {
	return ((await peek(space, { type: "RoomCrypt", fields: { session: room } }))?.fields as unknown as RoomCrypt | undefined) ?? null;
}
export async function roomKeyOf(space: SpaceLike, room: string, userId: string): Promise<RoomKey | null> {
	return ((await peek(space, { type: "RoomKey", fields: { session: room, userId } }))?.fields as unknown as RoomKey | undefined) ?? null;
}

/** Saves a person's key. The same key under a new password replaces it; a new key only with `reset` (the boxes of the
 *  old one are void: the person reads an encrypted room again once a member opens it). */
export async function saveUserKey(space: SpaceLike, userId: string, body: Record<string, unknown>): Promise<UserKey> {
	const k: UserKey = { ...backupOf(body), userId, ts: Date.now() };
	const t = await space.createTransaction(30_000);
	let had: UserKey | undefined;
	try {
		had = (await takeExisting(space, { type: "ForumUserKey", fields: { userId } }, { txn: t.id }))?.fields as unknown as UserKey | undefined;
		if (had && had.pub !== k.pub && body.reset !== true) throw new Error("You have a key already: a new one (reset) loses your access to every encrypted room until a member opens it again");
		await space.write({ type: "ForumUserKey", fields: k as never }, t.id, FOREVER, { unique: ["userId"] });
		await space.commit(t.id);
	} catch (e) { await space.abort(t.id).catch(() => {}); throw e instanceof UniqueConflict ? new Error("Your key was saved meanwhile; load the page again") : e; }
	if (had && had.pub !== k.pub) await takeAll(space, { type: "RoomKey", fields: { userId } });
	return k;
}

/** The web process's open rooms: their keys in memory, the grants to the other processes, the boxes for the people. */
export class RoomKeeper {
	readonly #space: SpaceLike;
	readonly #granter: Granter;
	readonly #open = new Map<string, { key: Buffer; seen: number }>();
	readonly #busy: (room: string) => Promise<boolean>;
	#timer: ReturnType<typeof setInterval> | null = null;
	/** `busy`: a room stays open while it is (a page connected, a run active). */
	constructor(space: SpaceLike, busy: (room: string) => Promise<boolean>) {
		this.#space = space; this.#granter = new Granter(space); this.#busy = busy;
		this.#timer = setInterval(() => void this.sweep().catch((e) => console.error("[forum] room keys", (e as Error).message)), sweepMs());
		this.#timer.unref?.();
	}
	isOpen(room: string): boolean { return this.#open.has(room); }
	/** A page of the room asked: it stays open. */
	touch(room: string): void { const r = this.#open.get(room); if (r) r.seen = Date.now(); }

	/** Encrypts a room (its owner): the key is made, RoomCrypt written, and every entry of the room's contents written
	 *  so far is rewritten sealed (`sealRoom`). Not while a run works in it. */
	async encrypt(room: string, ownerId: string): Promise<{ sealed: number; removed: number }> {
		if (!(await userKeyOf(this.#space, ownerId))) throw new Error("Set your room password first");
		if (await roomCryptOf(this.#space, room)) throw new Error("The room is encrypted already");
		if (await readExisting(this.#space, { type: "ForumRun", fields: { session: room } }).catch(() => true)) throw new Error("A run works in this room: stop it or let it end first");
		const key = randomBytes(32);
		try { await this.#space.write({ type: "RoomCrypt", fields: { session: room, check: roomCheck(room, key), by: ownerId, ts: Date.now() } as never }, null, FOREVER, { unique: ["session"] }); }
		catch (e) { if (e instanceof UniqueConflict) throw new Error("The room is encrypted already"); throw e; }
		await this.#hold(room, key, false);
		return this.sealRoom(room);
	}

	/** Rewrites the entries of an open encrypted room that are still plain (written before it was encrypted, or left
	 *  when that was cut off: it is done again at every unlock). Each entry is taken and written sealed in one
	 *  transaction, with the room's usual lifetime (the space keeps no lease to carry over). What belonged to an
	 *  operation that is over (requests, answers, parts) is removed instead. Entries a transaction holds now wait for the
	 *  next time. */
	async sealRoom(room: string): Promise<{ sealed: number; removed: number }> {
		if (!this.#open.has(room)) return { sealed: 0, removed: 0 };
		const raw = rawSpace(this.#space), ttl = entryLeaseMs();
		let sealed = 0, removed = 0;
		for (const type of Object.keys(PLAIN)) {
			for (let more = true; more; ) {
				const plain = (await raw.readAll({ type, fields: { session: room } }, { limit: 200 })).filter((e) => !("_sealed" in (e.fields as object)));
				more = plain.length > 0;
				let moved = 0;
				for (const e of plain) {
					// a picture whose bytes lie in a file (blobs.ts): the file is sealed first, the plain one goes once the
					// entry is sealed; cut off in between, the sweep removes the plain file beside the sealed entry
					const f = e.fields as { store?: unknown; session: string; blockId: string; imageId: string; hash: string };
					const blob = type === "TaskImage" && f.store === "blob" ? { session: f.session, blockId: f.blockId, imageId: f.imageId, hash: f.hash } : null;
					if (blob) await sealPlainBlob(this.#open.get(room)!.key, blob);
					const t = await this.#space.createTransaction(30_000);
					let rewritten = false;
					try {
						const got = await raw.take({ id: e.id }, NO_WAIT, { txn: t.id });
						if (got) {
							if (TRANSIENT.has(type)) removed++;
							else { await this.#space.write({ type, fields: got.fields as never }, t.id, ttl); sealed++; rewritten = true; }
							moved++;
						}
						await this.#space.commit(t.id);
					} catch (err) { await this.#space.abort(t.id).catch(() => {}); throw err; }
					// only once the entry is sealed: one a transaction holds stays plain, and so does its file
					if (blob && rewritten) await dropPlain(blob);
				}
				if (!moved) more = false; // only held ones are left: the next unlock takes them
			}
		}
		return { sealed, removed };
	}

	/** A member's page sends the room's key it opened: refused unless it is the room's key. */
	async unlock(room: string, keyB64: unknown): Promise<void> {
		const rc = await roomCryptOf(this.#space, room);
		if (!rc) throw new Error("The room is not encrypted");
		if (typeof keyB64 !== "string" || bytesOf(keyB64, "The key") !== 32) throw new Error("A room key has 32 bytes");
		const key = Buffer.from(keyB64, "base64");
		if (roomCheck(room, key) !== rc.check) throw new Error("This is not the room's key");
		await this.#hold(room, key);
	}

	/** Closes the room now: the key is forgotten here and the grants are taken. */
	async close(room: string): Promise<void> {
		this.#open.delete(room); holdRoomKey(room, null);
		await this.#granter.revoke(room);
	}

	/** A person lost their role: their box goes. */
	async dropPerson(room: string, userId: string): Promise<void> { await takeAll(this.#space, { type: "RoomKey", fields: { session: room, userId } }); }

	/** Boxes the open room's key for each of its people who has a key and no box for it. */
	async boxForPeople(room: string): Promise<void> {
		const r = this.#open.get(room), a = r ? await accessOf(this.#space, room) : null;
		if (!r || !a) return;
		for (const userId of [a.owner, ...a.members, ...a.viewers]) {
			const uk = await userKeyOf(this.#space, userId);
			if (!uk) continue;
			const had = await roomKeyOf(this.#space, room, userId);
			if (had?.pub === uk.pub && boxOk(had.box)) continue;
			if (had) await takeAll(this.#space, { type: "RoomKey", fields: { session: room, userId } });
			const k: RoomKey = { session: room, userId, pub: uk.pub, box: await boxRoomKey(r.key, uk.pub, room, userId), ts: Date.now() };
			await this.#space.write({ type: "RoomKey", fields: k as never }, null, FOREVER, { unique: ["session", "userId"] }).catch((e) => { if (!(e instanceof UniqueConflict)) throw e; });
		}
	}

	/** A person made their key: a box in every open room of theirs. */
	async boxOpenRooms(): Promise<void> { for (const room of [...this.#open.keys()]) await this.boxForPeople(room); }

	/** The grants of a room that is open with this key; a room closed meanwhile gets none. */
	#grant(room: string, key: Buffer): Promise<void> { return this.#granter.grant(room, key, () => this.#open.get(room)?.key.equals(key) === true); }

	async #hold(room: string, key: Buffer, reseal = true): Promise<void> {
		this.#open.set(room, { key, seen: Date.now() });
		holdRoomKey(room, key);
		await this.#grant(room, key);
		await this.boxForPeople(room);
		// a rewriting that was cut off goes on (in the background: the unlock does not wait for it)
		// (cut off again when the room closes or the process stops: no error then)
		if (reseal) void this.sealRoom(room).catch((e) => { if (this.#open.has(room)) console.error("[forum] sealing a room", (e as Error).message); });
	}

	/** Closes the rooms nobody asked for within FORUM_ROOM_OPEN_S and that are not busy; renews the others' grants. */
	async sweep(): Promise<void> {
		for (const [room, r] of [...this.#open]) {
			const idle = () => Date.now() - r.seen > roomOpenMs();
			// (asked for or opened again while `busy` was asked: it stays open)
			if (idle() && !(await this.#busy(room)) && idle() && this.#open.get(room) === r) { await this.close(room); continue; }
			await this.#grant(room, r.key);
		}
	}

	async stop(): Promise<void> {
		if (this.#timer) clearInterval(this.#timer);
		for (const room of [...this.#open.keys()]) await this.close(room).catch(() => {});
	}
}
