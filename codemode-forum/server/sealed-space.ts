// Encrypted rooms (docs/forum-verschluesselung-plan-2026-11-29.en.md, 2.1): a layer around the space every process
// uses. The entries of a room's contents keep only the fields templates match on (`PLAIN`, by type) readable; every
// other field goes into `_sealed`, deflated and sealed with AES-256-GCM under the room's key. The additional data names
// the type, the room and the readable fields, so the space cannot move a sealed field to another entry, room or type.
// A room's key comes from the keyring (`setRoomKeys`): in production from the members who unlocked the room (phase B),
// in the test mode FORUM_TEST_ENCRYPT=1 one made for every room from a test secret. A room that is not encrypted is
// written and read as before.
import { createCipheriv, createDecipheriv, createHmac, randomBytes } from "node:crypto";
import { deflateRawSync, inflateRawSync } from "node:zlib";
import type { SpaceLike, Taken, Template } from "phi-spaces";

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
	ScriptResult: ["requestId", "session", "ts"],
	CheckResult: ["requestId", "session", "ts"],
	SourceRequest: ["requestId", "session", "blockId", "ts"],
	SourceResult: ["requestId", "session", "ts"],
	FilesRequest: ["requestId", "session", "opId", "ts"],
	FilesResult: ["requestId", "session", "ts"],
	PdfPart: ["jobId", "session", "part"],
	PdfResult: ["jobId", "session", "ts"],
	ReadStep: ["session", "itemId", "slot", "ts"],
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
let lookup: (session: string) => RoomState = (session) => testState(session);
/** Sets how this process learns each room's state (phase B: the room's flag and the keys members gave it). */
export function setRoomKeys(fn: (session: string) => RoomState): void { lookup = fn; }

/** FORUM_TEST_ENCRYPT=1: every room encrypted, its key derived from FORUM_TEST_ENCRYPT_SECRET (tests only). */
function testState(session: string): RoomState {
	if (process.env.FORUM_TEST_ENCRYPT !== "1") return { encrypted: false };
	const secret = process.env.FORUM_TEST_ENCRYPT_SECRET || "forum-test-encrypt";
	return { encrypted: true, key: createHmac("sha256", secret).update(`room-key|${session}`).digest() };
}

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

const keyFor = (session: string): Buffer => {
	const st = lookup(session);
	if (!st.encrypted) throw new Error("not encrypted");
	if (!st.key) throw new RoomLocked(session);
	return st.key;
};

/** An entry as written, ready for the space: sealed when its room is encrypted. */
/** `unique`: the fields a unique write names stay readable too (the space compares them). */
export function sealEntry<T extends { type: string; fields: Record<string, unknown> }>(e: T, unique: readonly string[] = []): T {
	if (!PLAIN[e.type]) return e;
	const session = e.fields.session;
	if (typeof session !== "string") throw new Error(`${e.type} is written without its room (session)`);
	const st = lookup(session);
	if (!st.encrypted) return e;
	if (!st.key) throw new RoomLocked(session);
	return { ...e, fields: sealFields(e.type, e.fields, st.key, unique) };
}

/** An entry as read: opened when sealed. */
export function openEntry<T extends { type?: string; fields: Record<string, unknown> } | null | undefined>(e: T): T {
	if (!e || !e.fields || !("_sealed" in e.fields) || !e.type) return e;
	return { ...e, fields: openFields(e.type, e.fields, keyFor(String(e.fields.session))) };
}

/** Refuses a template that names a sealed field of its type. */
export function checkTemplate(t: Template | undefined): void {
	const type = t?.type, keep = type ? PLAIN[type] : undefined;
	if (!keep || !t?.fields) return;
	for (const k of Object.keys(t.fields)) if (!keep.includes(k)) throw new SealedTemplate(type!, k);
}

/** The space with the sealing layer: the same object, its entry calls wrapped. */
export function sealedSpace<S extends SpaceLike>(space: S): S {
	const one = (name: "read" | "readIfExists" | "take" | "takeIfExists") => async (t: Template, timeout: number, o?: unknown) => {
		checkTemplate(t);
		return openEntry(await (space[name] as (t: Template, n: number, o?: unknown) => Promise<Taken | null>).call(space, t, timeout, o));
	};
	const wrapped: Partial<SpaceLike> = {
		write: async (e, txn, lease, o) => space.write(sealEntry(e as never, (o as { unique?: string[] } | undefined)?.unique ?? []), txn, lease, o),
		read: one("read"), readIfExists: one("readIfExists"), take: one("take"), takeIfExists: one("takeIfExists"),
		readAll: async (t, o) => { checkTemplate(t); return (await space.readAll(t, o)).map((e) => openEntry(e)); },
		count: (t, txn) => { checkTemplate(t); return space.count(t, txn); },
		notify: (t, o) => { checkTemplate(t); return space.notify(t, o); },
		wait: (t, o) => { checkTemplate(t); return space.wait(t, o); },
		...(space.probe ? { probe: async (t: Template, timeout: number, o?: Parameters<NonNullable<SpaceLike["probe"]>>[2]) => { checkTemplate(t); const r = await space.probe!(t, timeout, o); return { ...r, entry: openEntry(r.entry) }; } } : {}),
	};
	return new Proxy(space, {
		get(target, prop, receiver) {
			if (typeof prop === "string" && prop in wrapped) return (wrapped as Record<string, unknown>)[prop];
			const v = Reflect.get(target, prop, receiver);
			return typeof v === "function" ? v.bind(target) : v;
		},
	});
}
