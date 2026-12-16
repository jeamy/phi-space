// Encrypted rooms (docs/forum-verschluesselung-plan-2026-11-29.en.md, 2.1): a layer around the space every process
// uses. The entries of a room's contents keep only the fields templates match on (`PLAIN`, by type) readable; every
// other field goes into `_sealed`, deflated and sealed with AES-256-GCM under the room's key. The additional data names
// the type, the room and the readable fields, so the space cannot move a sealed field to another entry, room or type.
// Whether a room is encrypted its RoomCrypt entry says (written once, when its owner encrypts it); its key is held in
// memory only: by the web process while the room is open (room-keys.ts), by the other processes from their grants
// (room-grants.ts). In the test mode FORUM_TEST_ENCRYPT=1 every room is encrypted with a key made from a test secret.
// A room that is not encrypted is written and read as before.
import { createCipheriv, createDecipheriv, createHmac, randomBytes } from "node:crypto";
import { deflateRawSync, inflateRawSync } from "node:zlib";
import { NO_WAIT, peek, type SpaceLike, type Taken, type Template } from "phi-spaces";

/** The fields of each room-scoped type that stay readable: what templates match on, and the room. Every other field of
 *  an entry of these types is sealed. A type not named here is not touched (run state, processes, quotas, Spend). */
export const PLAIN: Readonly<Record<string, readonly string[]>> = {
	PlanTask: ["session", "blockId", "ts"],
	PlanSource: ["session", "blockId", "sourceId", "ts"],
	PlanDoc: ["session", "blockId", "table", "version", "slot", "ts"],
	PlanSection: ["session", "blockId", "table", "sectionId", "rev", "slot", "ts"],
	PlanMessage: ["session", "blockId", "table", "runId", "msgId", "thread", "kind", "to", "round", "model", "ts"],
	PlanObjection: ["session", "blockId", "table", "runId", "objId", "sectionId", "state", "model", "round", "revisedIn", "ts"],
	PlanBallot: ["session", "blockId", "table", "runId", "model", "round", "version", "vote", "counts", "slot", "ts"],
	PlanDecision: ["session", "blockId", "table", "runId", "thread", "ts"],
	PlanOutline: ["session", "blockId", "table", "runId", "model", "ts"],
	PlanCompare: ["session", "blockId", "runId", "model", "ts"],
	PlanCheck: ["session", "blockId", "table", "version", "ok", "ts"],
	ForumLine: ["session", "ts"],
	RollCall: ["session", "runId", "model", "alias", "ts"],
	LlmResult: ["callId", "session", "itemId", "ok", "ts"],
	DirectCall: ["callId", "session", "blockId", "owner", "ts"],
	DirectDone: ["callId", "session", "owner", "ok", "ts"],
	TaskImage: ["session", "blockId", "imageId", "ts"],
	ImagePart: ["session", "blockId", "imageId", "part"],
	ImageNote: ["session", "blockId", "imageId", "ts"],
	UploadPart: ["session", "uploadId", "part"],
	PreviewPart: ["session", "previewId", "part"],
	FileNote: ["session", "path", "ts"],
	SourceFile: ["session", "blockId", "sourceId", "copy", "path", "part", "ts"],
	SourceIndex: ["session", "blockId", "sourceId", "copy", "part", "parts", "ts"],
	SourceVote: ["session", "runId", "round", "address", "model", "ts"],
	WebResult: ["session", "blockId", "ts"],
	ScriptRun: ["session", "blockId", "scriptId", "runId", "ts"],
	ScriptRequest: ["requestId", "session", "ts"],
	PythonRequest: ["requestId", "session", "ts"],
	ScriptResult: ["requestId", "session", "ts"],
	CheckResult: ["requestId", "session", "ts"],
	SourceRequest: ["requestId", "session", "blockId", "ts"],
	SourceResult: ["requestId", "session", "ts"],
	FilesRequest: ["requestId", "session", "opId", "ts"],
	FilesResult: ["requestId", "session", "ts"],
	PdfPart: ["jobId", "session", "part"],
	PdfResult: ["jobId", "session", "ts"],
	ReadStep: ["session", "blockId", "itemId", "slot", "ts"],
	GithubPush: ["session", "blockId", "pushId", "ts"],
	GithubPreview: ["session", "pushId", "ts"],
	GithubRoomResult: ["session", "owner", "jobId", "ts"],
	GithubIntent: ["session", "pushId", "ts"],
};

/** A room whose key this process does not have now: its sealed entries can be neither read nor written. */
export class RoomLocked extends Error {
	readonly session: string;
	constructor(session: string) { super(`The room ${session} is locked: a member must unlock it`); this.name = "RoomLocked"; this.session = session; }
}
/** A template that names a sealed field: it could never match a sealed entry. */
export class SealedTemplate extends Error {
	constructor(type: string, field: string) { super(`${type}.${field} is sealed in an encrypted room: a template cannot name it`); this.name = "SealedTemplate"; }
}

/** What this process knows of a room: not encrypted, encrypted with this key, or encrypted without a key here. */
export type RoomState = { encrypted: false } | { encrypted: true; key: Buffer | null };
type Lookup = (session: string) => RoomState | Promise<RoomState>;
let override: Lookup | null = null;
/** Replaces how this process learns each room's state (tests); null: the room's RoomCrypt entry and the keys held here. */
export function setRoomKeys(fn: Lookup | null): void { override = fn; }

/** The room keys this process holds now: the web process's from the members who unlocked a room (room-keys.ts), the
 *  others' from the grants the web process gives them (`grantSource`). */
const held = new Map<string, Buffer>();
/** Rooms known to be encrypted (a room is never decrypted again, so a yes is kept; a no is asked anew every time). */
const known = new Set<string>();
export function holdRoomKey(session: string, key: Buffer | null): void { if (key) { held.set(session, key); known.add(session); } else held.delete(session); }
export const holdsRoomKey = (session: string): boolean => held.has(session);
let grantSource: ((space: SpaceLike, session: string) => Promise<Buffer | null>) | null = null;
/** How a process other than the web process gets a room's key: from its grant in the space (phase C). */
export function setGrantSource(fn: typeof grantSource): void { grantSource = fn; }

const testMode = () => process.env.FORUM_TEST_ENCRYPT === "1";
/** FORUM_TEST_ENCRYPT=1: every room encrypted, its key derived from FORUM_TEST_ENCRYPT_SECRET (tests only). */
const testKey = (session: string) => createHmac("sha256", process.env.FORUM_TEST_ENCRYPT_SECRET || "forum-test-encrypt").update(`room-key|${session}`).digest();

/** The key of a room this process has now, or null. */
async function keyOf(space: SpaceLike, session: string): Promise<Buffer | null> {
	if (override) { const st = await override(session); return st.encrypted ? st.key : null; }
	if (testMode()) return testKey(session);
	return held.get(session) ?? (grantSource ? await grantSource(space, session) : null);
}

/** Whether a room is encrypted (its RoomCrypt entry, asked of the space without the layer) and its key here. */
export async function roomStateOf(space: SpaceLike, session: string): Promise<RoomState> {
	if (override) return override(session);
	if (testMode()) return { encrypted: true, key: testKey(session) };
	if (!known.has(session)) {
		if (!(await peek(space, { type: "RoomCrypt", fields: { session } }))) return { encrypted: false };
		known.add(session);
	}
	return { encrypted: true, key: await keyOf(space, session) };
}

/** The value a room's RoomCrypt entry keeps to tell its key from another: an HMAC of the room under the key. */
export const roomCheck = (session: string, key: Buffer): string => createHmac("sha256", key).update(`forum-room-check|${session}`).digest("base64");

const sortedJson = (o: Record<string, unknown>) => JSON.stringify(Object.keys(o).sort().map((k) => [k, o[k]]));
const aadOf = (type: string, session: string, plain: Record<string, unknown>) => Buffer.from(`forum-room|v1|${type}|${session}|${sortedJson(plain)}`);

/** Splits an entry's fields into the readable ones and the sealed rest. */
export function sealFields(type: string, fields: Record<string, unknown>, key: Buffer, also: readonly string[] = []): Record<string, unknown> {
	const keep = [...PLAIN[type]!, ...also], plain: Record<string, unknown> = {}, secret: Record<string, unknown> = {};
	for (const [k, v] of Object.entries(fields)) { if (v === undefined) continue; (keep.includes(k) ? plain : secret)[k] = v; }
	if (!Object.keys(secret).length) return plain;
	const iv = randomBytes(12), c = createCipheriv("aes-256-gcm", key, iv);
	c.setAAD(aadOf(type, String(fields.session), plain));
	const ct = Buffer.concat([c.update(deflateRawSync(Buffer.from(JSON.stringify(secret)))), c.final()]);
	return { ...plain, _sealed: `v1.${iv.toString("base64")}.${Buffer.concat([ct, c.getAuthTag()]).toString("base64")}` };
}

/** The fields of an entry as they were written; throws when the sealed part was changed or moved. */
export function openFields(type: string, fields: Record<string, unknown>, key: Buffer): Record<string, unknown> {
	const { _sealed, ...plain } = fields;
	const [v, iv = "", body = ""] = String(_sealed).split(".");
	if (v !== "v1") throw new Error(`${type}: unknown sealing ${v}`);
	const all = Buffer.from(body, "base64"), d = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64"));
	d.setAAD(aadOf(type, String(plain.session), plain));
	d.setAuthTag(all.subarray(all.length - 16));
	const secret = JSON.parse(inflateRawSync(Buffer.concat([d.update(all.subarray(0, all.length - 16)), d.final()])).toString("utf8")) as Record<string, unknown>;
	return { ...plain, ...secret };
}

/** An entry as written, ready for the space: sealed when its room is encrypted (a room without its key here is
 *  RoomLocked). `unique`: the fields a unique write names stay readable too (the space compares them). */
export async function sealEntry<T extends { type: string; fields: Record<string, unknown> }>(space: SpaceLike, e: T, unique: readonly string[] = []): Promise<T> {
	if (!PLAIN[e.type]) return e;
	const session = e.fields.session;
	if (typeof session !== "string") throw new Error(`${e.type} is written without its room (session)`);
	const st = await roomStateOf(space, session);
	if (!st.encrypted) return e;
	if (!st.key) throw new RoomLocked(session);
	return { ...e, fields: sealFields(e.type, e.fields, st.key, unique) };
}

/** An entry as read: opened when sealed. */
export async function openEntry<T extends { type?: string; fields: Record<string, unknown> } | null | undefined>(space: SpaceLike, e: T): Promise<T> {
	if (!e || !e.fields || !("_sealed" in e.fields) || !e.type) return e;
	const session = String(e.fields.session), key = await keyOf(space, session);
	known.add(session); // a sealed entry: the room is encrypted
	if (!key) throw new RoomLocked(session);
	return { ...e, fields: openFields(e.type, e.fields, key) };
}

/** Before a take: a room known to be encrypted whose key is not here is RoomLocked at once, so an entry is not taken
 *  away (outside a transaction) only to be found unreadable. */
async function beforeTake(space: SpaceLike, t: Template | undefined): Promise<void> {
	const session = t?.type && PLAIN[t.type] ? (t.fields as Record<string, unknown> | undefined)?.session : undefined;
	if (typeof session !== "string" || !(override || known.has(session))) return;
	const st = await roomStateOf(space, session);
	if (st.encrypted && !st.key) throw new RoomLocked(session);
}

/** Refuses a template that names a sealed field of its type. */
export function checkTemplate(t: Template | undefined): void {
	const type = t?.type, keep = type ? PLAIN[type] : undefined;
	if (!keep || !t?.fields) return;
	for (const k of Object.keys(t.fields)) if (!keep.includes(k)) throw new SealedTemplate(type!, k);
}

const RAW = Symbol("the space without the layer");

/** The space without the layer (a space that has none is itself): what the rewriting of a room reads (room-keys.ts). */
export const rawSpace = (space: SpaceLike): SpaceLike => ((space as unknown as Record<symbol, SpaceLike>)[RAW]) ?? space;

/** Whether this process can read an entry now (given as it is in the space): not one that is sealed, or of a room known
 *  to be encrypted (a model call names its room, its prompt is read from it), without the room's key here. */
async function readable(raw: SpaceLike, f: Record<string, unknown>): Promise<boolean> {
	return !(typeof f.session === "string" && ("_sealed" in f || known.has(f.session)) && !(await keyOf(raw, f.session)));
}

/** The most entries one look of onlyLocked or takeOpen goes through. */
export const LOOK_LIMIT = 2000;

/** The entries of `t` oldest first, page by page, at most `max`, with whether this process can read each. Reads leave no
 *  claim. Each room is asked once per look. Before, only the oldest hundred were looked at, so a hundred requests of
 *  locked rooms kept every newer request of every room waiting (code audit 3.6). */
async function* look(raw: SpaceLike, t: Template, max: number): AsyncGenerator<{ id: string; fields: Record<string, unknown>; open: boolean }> {
	const rooms = new Map<string, boolean>();
	let after: string | null = null, token: string | undefined, seen = 0;
	do {
		const page: Awaited<ReturnType<SpaceLike["readPage"]>> = await raw.readPage(t, { after, token, maxBytes: 128 * 1024 });
		for (const e of page.items) {
			// whether an entry is readable depends on its room and on whether it is sealed
			const f = e.fields as Record<string, unknown>, key = typeof f.session === "string" ? `${"_sealed" in f ? 1 : 0}${f.session}` : null;
			let open = key === null ? undefined : rooms.get(key);
			if (open === undefined) { open = await readable(raw, f); if (key !== null) rooms.set(key, open); }
			yield { id: e.id, fields: f, open };
			if (++seen >= max) return;
		}
		after = page.next; token = page.token;
	} while (after !== null);
}

/** Whether all there is of the template now is of rooms this process cannot read (false when there is nothing). */
export async function onlyLocked(space: SpaceLike, t: Template, limit = LOOK_LIMIT): Promise<boolean> {
	let any = false;
	for await (const e of look(rawSpace(space), t, limit)) { if (e.open) return false; any = true; }
	return any;
}

/** Takes, in `txn`, the oldest entry of the template whose room this process can read now: a request of a locked room
 *  stays where it is for a process that has its key, and does not keep the others waiting behind it. `accept`: only an
 *  entry whose (unsealed) fields it accepts. */
export async function takeOpen(space: SpaceLike, t: Template, txn: string, limit = LOOK_LIMIT, accept?: (fields: Record<string, unknown>) => boolean): Promise<Taken | null> {
	for await (const e of look(rawSpace(space), t, limit)) {
		if (!e.open || (accept && !accept(e.fields))) continue;
		const got = await space.take({ id: e.id }, NO_WAIT, { txn });
		if (got) return got;
	}
	return null;
}

/** The space with the sealing layer: the same object, its entry calls wrapped. */
export function sealedSpace<S extends SpaceLike>(space: S): S {
	const one = (name: "read" | "readIfExists" | "take" | "takeIfExists") => async (t: Template, timeout: number, o?: unknown) => {
		checkTemplate(t);
		if (name === "take" || name === "takeIfExists") await beforeTake(space, t);
		return openEntry(space, await (space[name] as (t: Template, n: number, o?: unknown) => Promise<Taken | null>).call(space, t, timeout, o));
	};
	const wrapped: Partial<SpaceLike> = {
		write: async (e, txn, lease, o) => space.write(await sealEntry(space, e as never, (o as { unique?: string[] } | undefined)?.unique ?? []), txn, lease, o),
		read: one("read"), readIfExists: one("readIfExists"), take: one("take"), takeIfExists: one("takeIfExists"),
		readAll: async (t, o) => { checkTemplate(t); return Promise.all((await space.readAll(t, o)).map((e) => openEntry(space, e))); },
		count: (t, txn) => { checkTemplate(t); return space.count(t, txn); },
		notify: (t, o) => { checkTemplate(t); return space.notify(t, o); },
		wait: (t, o) => { checkTemplate(t); return space.wait(t, o); },
		...(space.probe ? { probe: async (t: Template, timeout: number, o?: Parameters<NonNullable<SpaceLike["probe"]>>[2]) => { checkTemplate(t); const r = await space.probe!(t, timeout, o); return { ...r, entry: await openEntry(space, r.entry) }; } } : {}),
	};
	return new Proxy(space, {
		get(target, prop, receiver) {
			if (prop === RAW) return target;
			if (typeof prop === "string" && prop in wrapped) return (wrapped as Record<string, unknown>)[prop];
			const v = Reflect.get(target, prop, receiver);
			return typeof v === "function" ? v.bind(target) : v;
		},
	});
}
