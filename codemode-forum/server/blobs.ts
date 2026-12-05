// The pictures of the tasks outside the space (FORUM_BLOB_DIR): a JPEG is a block of bytes that never changes, and the
// space keeps its entries in memory, so the bytes lie in files and the space keeps the TaskImage entry with the
// picture's SHA-256 (`store: "blob"`). Only the web process (the page, uploads) and the model process (the calls that
// attach pictures) read and write them; on the servers both run on big and share the volume.
//
//   <dir>/<room>/<blockId>/<imageId>.plain    the JPEG as sent, in a room that is not encrypted
//   <dir>/<room>/<blockId>/<imageId>.sealed   "FB1", 12 bytes IV, AES-256-GCM of the JPEG under the room's key, the tag;
//                                             the additional data names the room, task, picture and SHA-256
//
// <room> is a hash of the room's name (names may hold dots). A file is written whole or not at all (a temporary file,
// fsync, rename) and before its entry; it is removed after its entry. Every read checks the SHA-256 against the entry:
// a file that is missing, damaged or swapped counts as missing. When a room is encrypted, sealRoom (room-keys.ts) seals
// its pictures' files with their entries; a plain file left beside a sealed entry is removed by the sweep at once.
// Files no entry names are removed after FORUM_BLOB_GRACE_H hours (default 72), so a store put back from a backup
// still finds the files of the days before. Without FORUM_BLOB_DIR pictures are kept in the space as before; pictures
// written there earlier are read from there in any case.
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { mkdir, open, readdir, readFile, rename, rmdir, stat, unlink } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { SpaceLike } from "phi-spaces";
import { rawSpace, RoomLocked, roomStateOf } from "./sealed-space.ts";

const MiB = 1024 * 1024;
/** The folder of the pictures, or null: they are kept in the space. */
export const blobDir = (): string | null => process.env.FORUM_BLOB_DIR?.trim() || null;
/** What all pictures' files may hold together (FORUM_BLOB_MAX_MIB, default 4096): the disk is not the persons'. */
export const blobMaxBytes = (): number => { const n = Number(process.env.FORUM_BLOB_MAX_MIB || 4096); return Math.round((Number.isFinite(n) && n > 0 ? n : 4096) * MiB); };
const graceMs = (): number => { const n = Number(process.env.FORUM_BLOB_GRACE_H || 72); return (Number.isFinite(n) && n >= 0 ? n : 72) * 3600_000; };

export type BlobRef = { session: string; blockId: string; imageId: string; hash: string };
const BLOCK = /^[a-z0-9]{1,40}$/, IMAGE = /^[a-zA-Z0-9_-]{8,40}$/, HEX = /^[0-9a-f]{64}$/;

export const roomFolder = (session: string): string => createHash("sha256").update(`forum-room|${session}`).digest("hex").slice(0, 32);
function pathOf(dir: string, r: Omit<BlobRef, "hash">, kind: "plain" | "sealed"): string {
	if (!BLOCK.test(r.blockId) || !IMAGE.test(r.imageId)) throw new Error("not a picture's name");
	return join(dir, roomFolder(r.session), r.blockId, `${r.imageId}.${kind}`);
}
const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex");
const aad = (r: BlobRef) => Buffer.from(`forum-blob|v1|${r.session}|${r.blockId}|${r.imageId}|${r.hash}`);

/** At the start of a process that keeps pictures there: the folder exists and takes a file. */
export async function checkBlobDir(dir = blobDir()): Promise<void> {
	if (!dir) return;
	const probe = join(dir, `.probe-${process.pid}-${randomBytes(4).toString("hex")}`);
	try { await writeWhole(probe, Buffer.from("probe")); await unlink(probe); }
	catch (e) { throw new Error(`FORUM_BLOB_DIR ${dir} cannot be written: ${(e as Error).message}`); }
}

async function writeWhole(path: string, bytes: Buffer): Promise<void> {
	await mkdir(dirname(path), { recursive: true, mode: 0o700 });
	const tmp = `${path}.tmp-${randomBytes(6).toString("hex")}`;
	const fh = await open(tmp, "wx", 0o600);
	try { await fh.writeFile(bytes); await fh.sync(); } finally { await fh.close(); }
	await rename(tmp, path);
	const d = await open(dirname(path), "r");
	try { await d.sync(); } catch { /* a file system without directory fsync */ } finally { await d.close(); }
}

export function sealBlob(bytes: Buffer, key: Buffer, r: BlobRef): Buffer {
	const iv = randomBytes(12), c = createCipheriv("aes-256-gcm", key, iv);
	c.setAAD(aad(r));
	return Buffer.concat([Buffer.from("FB1"), iv, c.update(bytes), c.final(), c.getAuthTag()]);
}
export function openBlob(file: Buffer, key: Buffer, r: BlobRef): Buffer {
	if (file.length < 3 + 12 + 16 || file.subarray(0, 3).toString() !== "FB1") throw new Error("not a sealed picture");
	const d = createDecipheriv("aes-256-gcm", key, file.subarray(3, 15));
	d.setAAD(aad(r));
	d.setAuthTag(file.subarray(file.length - 16));
	return Buffer.concat([d.update(file.subarray(15, file.length - 16)), d.final()]);
}

/** Writes a picture's file, sealed when its room is encrypted (a closed room is RoomLocked). Before its entry. */
export async function putBlob(space: SpaceLike, r: BlobRef, bytes: Buffer): Promise<"plain" | "sealed"> {
	const dir = blobDir();
	if (!dir) throw new Error("FORUM_BLOB_DIR is not set");
	if (!HEX.test(r.hash) || sha(bytes) !== r.hash) throw new Error("the picture's hash does not match its bytes");
	const st = await roomStateOf(space, r.session);
	if (st.encrypted && !st.key) throw new RoomLocked(r.session);
	if (st.encrypted) { await writeWhole(pathOf(dir, r, "sealed"), sealBlob(bytes, st.key!, r)); return "sealed"; }
	await writeWhole(pathOf(dir, r, "plain"), bytes);
	return "plain";
}

const readOr = (p: string) => readFile(p).catch((e: NodeJS.ErrnoException) => { if (e.code === "ENOENT") return null; throw e; });

/** A picture's bytes from its file, checked against its hash; null when it is missing, damaged or not this picture.
 *  In an encrypted room the sealed file, or the plain one while its entry was not sealed yet. */
export async function getBlob(space: SpaceLike, r: BlobRef): Promise<Buffer | null> {
	const dir = blobDir();
	if (!dir) return null;
	const st = await roomStateOf(space, r.session);
	if (st.encrypted) {
		const sealed = await readOr(pathOf(dir, r, "sealed"));
		if (sealed) {
			if (!st.key) throw new RoomLocked(r.session);
			try { const b = openBlob(sealed, st.key, r); return sha(b) === r.hash ? b : null; } catch { return null; }
		}
	}
	const plain = await readOr(pathOf(dir, r, "plain"));
	return plain && sha(plain) === r.hash ? plain : null;
}

/** sealRoom's part for a picture of a room just encrypted: its plain file is written sealed (the plain one stays until
 *  the entry is sealed: then `dropPlain`). Nothing to do when there is no plain file. */
export async function sealPlainBlob(key: Buffer, r: BlobRef): Promise<boolean> {
	const dir = blobDir();
	if (!dir) return false;
	const plain = await readOr(pathOf(dir, r, "plain"));
	if (!plain) return false;
	if (sha(plain) !== r.hash) throw new Error(`the file of picture ${r.imageId} does not match its hash`);
	await writeWhole(pathOf(dir, r, "sealed"), sealBlob(plain, key, r));
	return true;
}
export async function dropPlain(r: Omit<BlobRef, "hash">): Promise<void> {
	const dir = blobDir();
	if (dir) { await unlink(pathOf(dir, r, "plain")).catch((e: NodeJS.ErrnoException) => { if (e.code !== "ENOENT") throw e; }); forgetBlobs(dir); }
}
/** After its entry was removed: both files, and the task's and room's folders when they are empty. */
export async function dropBlob(r: Omit<BlobRef, "hash">): Promise<void> {
	const dir = blobDir();
	if (!dir) return;
	for (const kind of ["plain", "sealed"] as const) await unlink(pathOf(dir, r, kind)).catch((e: NodeJS.ErrnoException) => { if (e.code !== "ENOENT") throw e; });
	await rmdir(dirname(pathOf(dir, r, "plain"))).catch(() => {});
	await rmdir(join(dir, roomFolder(r.session))).catch(() => {});
	forgetBlobs(dir);
}

async function sizeOf(path: string): Promise<number> {
	let n = 0;
	for (const e of await readdir(path, { withFileTypes: true }).catch(() => [])) {
		const p = join(path, e.name);
		n += e.isDirectory() ? await sizeOf(p) : (await stat(p).catch(() => null))?.size ?? 0;
	}
	return n;
}
/** The bytes a room's pictures hold on the disk (storage.ts counts them for its owner). */
export const roomBlobBytes = (session: string): Promise<number> => { const dir = blobDir(); return dir ? sizeOf(join(dir, roomFolder(session))) : Promise.resolve(0); };
/** The bytes all pictures hold. */
export const allBlobBytes = (): Promise<number> => { const dir = blobDir(); return dir ? sizeOf(dir) : Promise.resolve(0); };

const BLOB_FRESH_MS = 60_000, BLOB_AGAIN_MS = 5_000;
class BlobTotal {
	#dir: string;
	#bytes = 0;
	#at = -Infinity;
	#pending = 0;
	#tail: Promise<unknown> = Promise.resolve();
	constructor(dir: string) { this.#dir = dir; }
	forget(): void { this.#at = -Infinity; }
	async #measure(): Promise<void> { const p = this.#pending, at = Date.now(); this.#bytes = (await sizeOf(this.#dir)) + p; this.#at = at; }
	admit(need: number, limit: number): Promise<((undo?: boolean) => void) | null> {
		const p = this.#tail.then(async () => {
			if (Date.now() - this.#at > BLOB_FRESH_MS) await this.#measure();
			if (this.#bytes + need > limit && Date.now() - this.#at > BLOB_AGAIN_MS) await this.#measure();
			if (this.#bytes + need > limit) return null;
			this.#bytes += need; this.#pending += need;
			let done = false;
			return (undo = false) => { if (!done) { done = true; this.#pending -= need; if (undo) this.#bytes -= need; } };
		});
		this.#tail = p.catch(() => {});
		return p;
	}
}
const totals = new Map<string, BlobTotal>();
export function forgetBlobs(dir = blobDir()): void { if (dir) totals.get(dir)?.forget(); }
/** Admits `need` bytes under `FORUM_BLOB_MAX_MIB` across all rooms in this process, measuring the folder at most once a
 *  minute (and after 5 s when full); `done(true)` gives the reservation back when nothing new was written. */
export async function admitBlob(need: number): Promise<(undo?: boolean) => void> {
	const dir = blobDir();
	if (!dir) return () => {};
	let t = totals.get(dir);
	if (!t) { if (totals.size >= 32) totals.clear(); t = new BlobTotal(dir); totals.set(dir, t); }
	const done = await t.admit(need, blobMaxBytes());
	if (!done) throw new Error("The pictures of this installation have no room left: ask an administrator");
	return done;
}

/** The sweep (the web process, every hour): a plain file beside a sealed entry goes at once; a file no entry names, and
 *  a temporary file, once it is older than the grace. Reads only the entries' readable fields; on any error of the
 *  space it removes nothing. Returns what it removed. */
export async function sweepBlobs(space: SpaceLike, now = Date.now()): Promise<{ removed: string[] }> {
	const dir = blobDir();
	if (!dir) return { removed: [] };
	const raw = rawSpace(space);
	// every picture of every room, by its room's folder: sealed or not
	const known = new Map<string, Map<string, boolean>>();
	for (const e of await raw.readAll({ type: "TaskImage" })) {
		const f = e.fields as { session?: unknown; blockId?: unknown; imageId?: unknown; _sealed?: unknown };
		if (typeof f.session !== "string" || typeof f.blockId !== "string" || typeof f.imageId !== "string") continue;
		const room = roomFolder(f.session);
		if (!known.has(room)) known.set(room, new Map());
		known.get(room)!.set(`${f.blockId}/${f.imageId}`, "_sealed" in f);
	}
	const removed: string[] = [], grace = graceMs();
	const old = async (p: string) => { const s = await stat(p).catch(() => null); return !!s && now - s.mtimeMs > grace; };
	for (const room of await readdir(dir, { withFileTypes: true })) {
		if (!room.isDirectory()) { if (room.name.startsWith(".probe-") && (await old(join(dir, room.name)))) { await unlink(join(dir, room.name)).catch(() => {}); } continue; }
		const pictures = known.get(room.name);
		for (const block of await readdir(join(dir, room.name), { withFileTypes: true })) {
			if (!block.isDirectory()) continue;
			const bdir = join(dir, room.name, block.name);
			for (const file of await readdir(bdir)) {
				const p = join(bdir, file), m = /^([a-zA-Z0-9_-]{8,40})\.(plain|sealed)(\.tmp-[0-9a-f]+)?$/.exec(file);
				const sealedEntry = m && !m[3] ? pictures?.get(`${block.name}/${m[1]}`) : undefined;
				const go = !m || m[3] ? await old(p) // not one of ours, or a temporary file
					: sealedEntry === undefined ? await old(p) // no entry names it
					: sealedEntry && m[2] === "plain"; // the entry is sealed: its plain file must not stay
				if (go) { await unlink(p).catch(() => {}); removed.push(`${room.name}/${block.name}/${file}`); }
			}
			await rmdir(bdir).catch(() => {});
		}
		await rmdir(join(dir, room.name)).catch(() => {});
	}
	if (removed.length) forgetBlobs(dir);
	return { removed };
}
