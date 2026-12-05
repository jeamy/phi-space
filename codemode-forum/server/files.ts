// The join with spaces-files (docs/forum-seite-plan-2026-11-26.en.md, section 6, phase 5: reading). A room is linked to
// folders of a spaces-files workspace through an agent of its own there (`room-<room>`): what an owner in spaces-files
// grants that agent is what the room may read, and a revocation there ends it. Only the sources process talks to
// spaces-files (its agent socket, FORUM_FILES_SOCKET); the web process asks it through entries:
//
//   RoomLink      the room's link: tenant, agent, the folder that is only read, the project folder, who linked it
//   FilesRequest  one request to the sources process: `check` (what the agent sees; the chosen folders) or `snapshot`
//                 (a task's copy of the linked folders)
//   FilesResult   its answer, or the refusal with spaces-files' own code
//
// A snapshot walks both folders when a task is created. Every file enters the task's index with its path, size, kind
// and version, whatever it contains, but the names no reader gets (keys, local settings: sources.ts `denied`). Text
// files (valid UTF-8, up to 200 kB each) are copied into the space as SourceFile parts; the three reading calls work on
// that copy, and name the other files with their kind and size. A copy is written in parts outside any transaction
// (a transaction holds at most 192 kB), each part under the copy's own ID, and the task's PlanSource names the copy
// only once it is whole: a walk cut off leaves parts nobody reads, which the next attempt removes.
import { createHash } from "node:crypto";
import { NO_WAIT, peek, type SpaceLike } from "phi-spaces";
import { denied, readable, safePath, type IndexEntry } from "./sources.ts";
import { PDF_LIMITS, type PdfText } from "./pdf-extract.ts";

/** The limits of a copy, each a variable (FORUM_FILES_*): files in the index, text copied, levels below a folder,
 *  bytes fetched from spaces-files for one copy (a file's size and kind are known only by reading it). */
export const filesLimits = (env: Readonly<Record<string, string | undefined>> = process.env) => ({
	files: Math.max(1, Number(env.FORUM_FILES_MAX_FILES || 400)),
	textBytes: Math.max(1, Number(env.FORUM_FILES_MAX_TEXT_KB || 4000)) * 1000,
	depth: Math.max(1, Number(env.FORUM_FILES_MAX_DEPTH || 8)),
	readBytes: Math.max(1, Number(env.FORUM_FILES_MAX_READ_MB || 64)) * 1_000_000,
	fileText: 200_000,
	pdfPages: Math.max(1, Math.min(PDF_LIMITS.pages, Number(env.FORUM_PDF_MAX_PAGES || PDF_LIMITS.pages))),
	pdfText: Math.max(1, Math.min(PDF_LIMITS.textBytes / 1000, Number(env.FORUM_PDF_MAX_TEXT_KB || PDF_LIMITS.textBytes / 1000))) * 1000,
	pdfBytes: 16 * 1024 * 1024,
});
/** What the walk asks of the sandbox for a PDF: its text, what it is instead, or null when no sandbox reads PDFs. */
export type PdfReader = (bytes: Buffer, lim: { pages: number; textBytes: number }) => Promise<PdfText | { ok: false; code: "sandbox"; message: string } | null>;
/** The kind a PDF gets in the index: with its text taken out, or what it is instead. */
export function pdfKind(r: Awaited<ReturnType<PdfReader>>): string {
	if (!r) return "pdf (no sandbox read its text)";
	if (r.ok) return `pdf, text of ${r.pages} page${r.pages === 1 ? "" : "s"}`;
	// what it is instead, in the reader's words: encrypted, broken, scanned, over a limit
	return `pdf (${r.message.replace(/^the PDF /, "")})`;
}
/** How long a task's creation waits for a copy beyond the usual wait (FORUM_FILES_WAIT_S, default 120 s). */
export const filesWaitMs = () => Math.max(1000, Number(process.env.FORUM_FILES_WAIT_S || 120) * 1000);

/** A folder of a workspace: its workspace and the path in it ("" is the workspace itself). */
export type Folder = { workspace: string; path: string };
export type RoomLink = { session: string; tenant: string; agent: string; read: Folder | null; project: Folder; by: string; ts: number };
/** What the sources process says of spaces-files (its SourceInfo): the tenant and host peer to register the agents
 *  with; null while it has no agent socket. */
export type FilesInfo = { tenant: string; host: string; page?: string } | null;

export type FilesRequest = { requestId: string; session: string; ts: number } & (
	| { op: "check"; read?: Folder | null; project?: Folder | null }
	| { op: "snapshot"; blockId: string; ttl: number }
	/** A person's file into `material/` of the project folder: its bytes in UploadPart entries under `uploadId`. The
	 *  sources process names the file and draws the operation ID first and keeps both in the request (`path`, `opId`)
	 *  before it writes, so a process that takes the request over after a crash sends the same write again and
	 *  spaces-files answers it from its receipt: one file. */
	/** A file of the workspace as it is now (`path` as in a copy: reference/… or project/…), its bytes back in
	 *  PreviewPart entries under `previewId`: a picture to show on the page (`want` missing), a PDF to download, or a
	 *  text (a saved document loaded back into the room). Any other kind is refused. */
	| { op: "preview"; path: string; previewId: string; want?: "pdf" | "text" }
	| { op: "upload"; uploadId: string; name: string; parts: number; hash: string; bytes: number; by: string; ttl: number; path?: string; opId?: string }
	/** A document of the room as Markdown into the project folder (`path`, relative to the workspace), its bytes in
	 *  UploadPart entries under `saveId`, exported once by the web process (a retry sends the same bytes). Written with
	 *  `expected` (0: a new file; else the version the last save returned); the operation ID is drawn and kept in the
	 *  request before the write, as for an upload. A changed file is not overwritten: the answer is `versionConflict`
	 *  with the workspace's text in PreviewPart entries under `saveId`. `keep`: how long the PlanSave is kept. */
	| { op: "save"; saveId: string; blockId: string; table: string; docVersion: number; path: string; expected: number; parts: number; hash: string; bytes: number; by: string; ttl: number; keep: number; opId?: string;
		/** A folder of the project made first when it is not there (scripts/ beside the documents, scripts.ts). */
		mkdir?: string });
export type CheckAnswer = { agent: string; workspaces: string[]; folders: Array<Folder & { role: "read" | "project"; entries: number }> };
export type SnapshotAnswer = { copy: string; files: number; texts: number; bytes: number; textBytes: number; indexHash: string; tenant: string };
export type UploadAnswer = { workspace: string; path: string; version: number; kind: string; bytes: number };
export type PreviewAnswer = { kind: string; parts: number; bytes: number; version: number };
export type SaveAnswer = { workspace: string; path: string; version: number; bytes: number };
/** A save that found the file changed: its version now and its text in PreviewPart entries (`parts`), or `gone` when
 *  the file was removed in the workspace since the last save, or `tooLarge` when its text is not shown. */
export type ConflictAnswer = { workspace: string; path: string; version: number; parts: number; bytes: number; gone?: true; tooLarge?: true };
export type FilesResult = { requestId: string; session: string; ok: boolean; code?: string; error?: string; check?: CheckAnswer; snapshot?: SnapshotAnswer; upload?: UploadAnswer; preview?: PreviewAnswer; save?: SaveAnswer; conflict?: ConflictAnswer; ts: number };
/** The kinds shown on the page as a picture, with their media type; an SVG only ever as a picture (an img element),
 *  never placed into the page. A preview has at most 8 MB. */
export const PICTURE_TYPES: Record<string, string> = { png: "image/png", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", svg: "image/svg+xml" };
export const PREVIEW_BYTES = 8 * 1024 * 1024;
/** A file's kind for the page: an SVG is text by its bytes, a picture by its name and its root element. */
export const pictureKind = (path: string, b: Buffer): string => { const k = kindOf(b); return k === "text" && /\.svg$/i.test(path) && /<svg[\s>]/i.test(b.subarray(0, 4096).toString("utf8")) ? "svg" : k; };
/** Where a path of a copy lies in the workspace: `reference/…` in the folder that is only read, `project/…` in the
 *  project folder; null for any other. */
export function workspacePath(link: Pick<RoomLink, "read" | "project">, path: string): { workspace: string; path: string } | null {
	const p = safePath(path);
	if (!p) return null;
	const [head, ...rest] = p.split("/"), f = head === "reference" ? link.read : head === "project" ? link.project : null;
	return f && rest.length ? { workspace: f.workspace, path: [f.path, ...rest].filter(Boolean).join("/") } : null;
}
/** An upload that was done, kept for a day: the same upload sent again (a reply that was lost) is answered from it. */
export type UploadDone = { session: string; uploadId: string; by: string } & UploadAnswer & { ts: number };
/** A document saved to the workspace: which version of which table's document, as which file version. The newest of a
 *  block names the path and the version the next save writes against. */
export type PlanSave = { session: string; blockId: string; saveId: string; table: string; docVersion: number; workspace: string; path: string; fileVersion: number; bytes: number; by: string; ts: number };
/** The saves of a block, newest first. */
export async function savesOf(space: SpaceLike, room: string, blockId?: string): Promise<PlanSave[]> {
	return (await space.readAll({ type: "PlanSave", fields: { session: room, ...(blockId ? { blockId } : {}) } }, { limit: 2000 })).map((e) => e.fields as unknown as PlanSave).sort((a, b) => b.ts - a.ts);
}
/** The name a document is saved under: one Markdown file in the project folder itself. */
export function saveName(raw: unknown): string {
	let name = uploadName(String(raw ?? "").trim());
	if (!/\.md$/i.test(name)) name = `${name.replace(/\.+$/, "")}.md`;
	if (name.length > UPLOAD.name) throw new Error(`A file name has at most ${UPLOAD.name} characters`);
	return name;
}
/** The largest file a person uploads (spaces-files keeps up to 16 MiB a file), and the characters of a part. */
export const UPLOAD = { bytes: 16 * 1024 * 1024, part: 40_000, name: 120 };
/** A file's name as a person sent it: no directories, no control characters, not one the readers are denied. */
export function uploadName(raw: unknown): string {
	const name = String(raw ?? "").split(/[\\/]/).at(-1)!.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, UPLOAD.name);
	if (!name || name === "." || name === ".." || name.startsWith(".")) throw new Error("A file needs a name that does not begin with a dot");
	if (denied(name)) throw new Error(`Not a file to share: ${name}`);
	return name;
}
/** The first free name in a folder: the name itself, else "name (2).ext", "name (3).ext", … */
export function freeName(name: string, taken: Set<string>): string {
	if (!taken.has(name)) return name;
	const dot = name.lastIndexOf("."), base = dot > 0 ? name.slice(0, dot) : name, ext = dot > 0 ? name.slice(dot) : "";
	for (let n = 2; ; n++) { const c = `${base} (${n})${ext}`; if (!taken.has(c)) return c; }
}

/** The agent of a room in spaces-files. */
export const agentOf = (room: string) => `room-${room}`;

/** A folder as a person names it: a workspace name and a path in it; throws what is wrong. */
export function checkFolder(raw: unknown, what: string): Folder {
	const f = (raw && typeof raw === "object" ? raw : {}) as { workspace?: unknown; path?: unknown };
	const workspace = String(f.workspace ?? "").trim(), path = safePath(String(f.path ?? "").trim());
	if (!workspace || workspace.length > 120 || /[/\\\0]/.test(workspace)) throw new Error(`${what}: name a workspace`);
	if (path === null) throw new Error(`${what}: not a path in the workspace: ${String(f.path ?? "").slice(0, 120)}`);
	return { workspace, path };
}
export const folderName = (f: Folder) => (f.path ? `${f.workspace}/${f.path}` : f.workspace);

/** The kind of a file by its first bytes, never by its name: `text` (valid UTF-8 without NUL), a picture, a PDF, an
 *  archive (also office files), or `binary`. */
export function kindOf(b: Buffer): string {
	const at = (s: string, o = 0) => b.subarray(o, o + s.length).toString("latin1") === s;
	if (at("%PDF-")) return "pdf";
	if (at("\x89PNG\r\n\x1a\n")) return "png";
	if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpeg";
	if (at("GIF87a") || at("GIF89a")) return "gif";
	if (at("RIFF") && at("WEBP", 8)) return "webp";
	if (at("PK\x03\x04") || at("PK\x05\x06")) return "zip";
	if (b[0] === 0x1f && b[1] === 0x8b) return "gzip";
	if (b.includes(0)) return "binary";
	try { new TextDecoder("utf-8", { fatal: true }).decode(b); return "text"; } catch { return "binary"; }
}

/** One file of a copy: its path in the pack, its size, kind and version in spaces-files, and its text when copied. */
export type Walked = { path: string; size: number; kind: string; version: number; text?: string };
/** What the walk needs of spaces-files (FilesAgentClient). */
export type FilesReader = {
	listPage(workspace: string, path: string, cursor?: string | null): Promise<{ entries: Array<{ name: string; kind: "dir" | "file" }>; next: string | null }>;
	read(workspace: string, path: string): Promise<{ bytes: Buffer; version: number }>;
};

/** The copy of the linked folders: the folder that is only read under `reference/`, the project folder under
 *  `project/`. Refused with the number when a limit is passed; never cut silently. */
export async function walkFolders(client: FilesReader, link: Pick<RoomLink, "read" | "project">, lim = filesLimits(), pdf: PdfReader | null = null): Promise<Walked[]> {
	const out: Walked[] = [];
	let text = 0, fetched = 0;
	const walk = async (f: Folder, dir: string, prefix: string, depth: number): Promise<void> => {
		if (depth > lim.depth) throw new Error(`${folderName(f)} goes deeper than ${lim.depth} levels below the linked folder`);
		const at = [f.path, dir].filter(Boolean).join("/");
		for (let cursor: string | null = null, first = true; first || cursor; first = false) {
			const page = await client.listPage(f.workspace, at || ".", cursor);
			cursor = page.next;
			for (const e of page.entries) {
				const rel = dir ? `${dir}/${e.name}` : e.name, path = `${prefix}/${rel}`;
				if (e.kind === "dir") {
					// a restricted folder the agent was not granted is not there for it: left out, like in spaces-files
					try { await walk(f, rel, prefix, depth + 1); } catch (err) { if ((err as { code?: string }).code !== "notFound") throw err; }
					continue;
				}
				if (denied(rel) || safePath(path) !== path) continue;
				if (out.length >= lim.files) throw new Error(`The linked folders hold more than ${lim.files} files`);
				const { bytes, version } = await client.read(f.workspace, at ? `${at}/${e.name}` : e.name);
				fetched += bytes.length;
				if (fetched > lim.readBytes) throw new Error(`The linked folders hold more than ${lim.readBytes / 1_000_000} MB`);
				const kind = kindOf(bytes);
				if (kind === "pdf") {
					// the text of a PDF comes from the sandbox (sandbox-host.ts), never from this process
					const r = bytes.length > lim.pdfBytes ? null : pdf ? await pdf(bytes, { pages: lim.pdfPages, textBytes: lim.pdfText }) : null;
					const k = bytes.length > lim.pdfBytes ? `pdf, more than ${lim.pdfBytes / 1024 / 1024} MB` : pdfKind(r);
					if (r?.ok) {
						text += Buffer.byteLength(r.text);
						if (text > lim.textBytes) throw new Error(`The text files of the linked folders have more than ${lim.textBytes / 1000} kB together`);
						out.push({ path, size: bytes.length, kind: k, version, text: r.text });
					} else out.push({ path, size: bytes.length, kind: k, version });
				} else if (kind === "text" && bytes.length <= lim.fileText) {
					text += bytes.length;
					if (text > lim.textBytes) throw new Error(`The text files of the linked folders have more than ${lim.textBytes / 1000} kB together`);
					out.push({ path, size: bytes.length, kind, version, text: bytes.toString("utf8").replace(/\r\n/g, "\n") });
				} else out.push({ path, size: bytes.length, kind: kind === "text" ? "text (too large to copy)" : kind, version });
			}
		}
	};
	if (link.read) await walk(link.read, "", "reference", 1);
	await walk(link.project, "", "project", 1);
	return out.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
}

/** The index of a copy: every file with its size; a file that was not copied also with its kind and version. */
export const walkedIndex = (files: Walked[]): IndexEntry[] => files.map((f) => (f.text === undefined || f.kind !== "text" ? [f.path, f.size, f.kind, f.version] : [f.path, f.size]));

// ---- the web side ----

const RESULT_WAIT = 20_000;

/** Asks the sources process about spaces-files and waits for the answer; a refusal throws its message. */
export async function askFiles(space: SpaceLike, req: FilesRequest, waitMs: number, o: { refusals?: boolean } = {}): Promise<FilesResult> {
	await space.write({ type: "FilesRequest", fields: req as never }, null, waitMs + 60_000);
	let r = null as Awaited<ReturnType<SpaceLike["take"]>>;
	for (const end = Date.now() + waitMs; !r && Date.now() < end; ) r = await space.take({ type: "FilesResult", fields: { requestId: req.requestId } }, Math.min(RESULT_WAIT, Math.max(1, end - Date.now())));
	if (!r) {
		const withdrawn = await space.take({ type: "FilesRequest", fields: { requestId: req.requestId } }, NO_WAIT).catch(() => null);
		throw new Error(withdrawn ? "No sources process with a spaces-files connection answered" : "The sources process did not answer in time");
	}
	const res = r.fields as unknown as FilesResult;
	if (!res.ok && !o.refusals) throw new Error(res.error ?? "spaces-files refused the request");
	return res;
}

/** Read the immutable copy used for both model input and the client manifest. */
export async function readSourceCopy(space: SpaceLike, key: { session: string; blockId: string; sourceId: string; copy: string }, expectedFiles: number) {
	const pages = await space.readAll({ type: "SourceIndex", fields: key });
	const index = pages.sort((a, b) => Number(a.fields.part) - Number(b.fields.part)).flatMap(e => (e.fields as unknown as { paths: IndexEntry[] }).paths);
	if (index.length !== expectedFiles) throw new Error("Incomplete source index");
	const rows = await space.readAll({ type: "SourceFile", fields: key });
	const texts = new Map<string, string[]>();
	const expectedParts = new Map<string, number>();
	for (const row of rows.sort((a, b) => Number(a.fields.part) - Number(b.fields.part))) {
		const { path, part, parts, text } = row.fields as unknown as { path: string; part: number; parts?: number; text: string };
		const pieces = texts.get(path) ?? [];
		if (part !== pieces.length) throw new Error(`Incomplete source text: ${path}`);
		pieces.push(text);
		texts.set(path, pieces);
		if (parts !== undefined) expectedParts.set(path, parts);
	}
	const bytes = new Map<string, Buffer>();
	for (const [path, pieces] of texts) {
		if (pieces.length !== (expectedParts.get(path) ?? pieces.length)) throw new Error(`Incomplete source text: ${path}`);
		bytes.set(path, Buffer.from(pieces.join(""), "utf8"));
	}
	for (const entry of index) {
		if (readable(entry) && !bytes.has(entry[0]) && (entry[1] > 0 || key.sourceId === "files")) throw new Error(`Missing source text: ${entry[0]}`);
	}
	return { index, texts: bytes };
}

/** What a task's copy of the workspace holds (the tool forum_task_sources): each file with its path and size in the
 *  folder; a file copied as text also with the length and SHA-256 of the copied text (UTF-8; the copy turns CRLF into LF
 *  and keeps a BOM, so it matches the file's bytes when those are UTF-8 with LF line ends), any other with its kind and
 *  its FILES version. Hashed when asked, from the parts the sources process wrote; null without such a copy. */
export type CopyManifest = { copy: string; files: Array<{ path: string; size: number; text: boolean; textBytes?: number; sha256?: string; kind?: string; version?: number }> };
export async function copyManifest(space: SpaceLike, session: string, blockId: string): Promise<CopyManifest | null> {
	const src = (await peek(space, { type: "PlanSource", fields: { session, blockId, sourceId: "files" } }))?.fields as unknown as { copy?: string; files: number } | undefined;
	if (!src?.copy) return null;
	const { index, texts } = await readSourceCopy(space, { session, blockId, sourceId: "files", copy: src.copy }, src.files);
	return {
		copy: src.copy,
		files: index.map(([path, size, kind, version]) => {
			const t = texts.get(path), extra = { ...(kind ? { kind } : {}), ...(version !== undefined ? { version } : {}) };
			if (t === undefined) return { path, size, text: false, ...extra };
			const bytes = t;
			return { path, size, text: true, textBytes: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex"), ...extra };
		}),
	};
}

/** A person's note on a file of the room's workspace that has no text to read ("the deadlines are on the second
 *  sheet"), by its path in a copy (`project/…`, `reference/…`): the models are told it with the file. */
export type FileNote = { session: string; path: string; text: string; by: string; ts: number };
export const FILE_NOTE = { text: 1000, perRoom: 400 };
/** The notes of a room's files, by path (the newest of each). */
export async function fileNotes(space: SpaceLike, room: string): Promise<Map<string, string>> {
	const all = (await space.readAll({ type: "FileNote", fields: { session: room } }, { limit: FILE_NOTE.perRoom + 20 })).map((e) => e.fields as unknown as FileNote).sort((a, b) => a.ts - b.ts);
	return new Map(all.map((n) => [n.path, n.text]));
}
/** Writes a note on a file (an empty text removes it), replacing the one before. */
export async function saveFileNote(space: SpaceLike, ttl: number, n: Omit<FileNote, "ts">): Promise<void> {
	const path = safePath(n.path), text = String(n.text ?? "").replace(/\s+/g, " ").trim().slice(0, FILE_NOTE.text);
	if (!path || !/^(project|reference)\//.test(path)) throw new Error("A note names a file of the copy (project/… or reference/…)");
	const t = await space.createTransaction(10_000);
	try {
		const before = await space.count({ type: "FileNote", fields: { session: n.session } });
		let had = false;
		while (await space.take({ type: "FileNote", fields: { session: n.session, path } }, NO_WAIT, { txn: t.id })) had = true;
		if (text) {
			if (!had && before >= FILE_NOTE.perRoom) throw new Error(`A room holds at most ${FILE_NOTE.perRoom} notes on files`);
			await space.write({ type: "FileNote", fields: { session: n.session, path, text, by: n.by, ts: Date.now() } satisfies FileNote as never }, t.id, ttl);
		}
		await space.commit(t.id);
	} catch (e) { await space.abort(t.id).catch(() => {}); throw e; }
}

export async function readLink(space: SpaceLike, room: string): Promise<RoomLink | null> {
	return ((await peek(space, { type: "RoomLink", fields: { session: room } }))?.fields as unknown as RoomLink | undefined) ?? null;
}
/** Writes or removes (`link` null) a room's link, replacing the one before in one transaction. */
export async function saveLink(space: SpaceLike, room: string, link: RoomLink | null, ttl?: number): Promise<void> {
	const t = await space.createTransaction(10_000);
	try {
		while (await space.take({ type: "RoomLink", fields: { session: room } }, NO_WAIT, { txn: t.id })) { /* the one before */ }
		if (link) await space.write({ type: "RoomLink", fields: link as never }, t.id, ttl);
		await space.commit(t.id);
	} catch (e) { await space.abort(t.id).catch(() => {}); throw e; }
}

/** The spaces-files connection the sources processes offer (their SourceInfo), the first that has one. */
export async function filesInfo(space: SpaceLike): Promise<FilesInfo> {
	for (const e of await space.readAll({ type: "SourceInfo" }, { limit: 20 })) {
		const f = (e.fields as { files?: FilesInfo }).files;
		if (f) return f;
	}
	return null;
}
