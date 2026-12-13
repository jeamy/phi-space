// Scripts (docs/forum-seite-plan-2026-11-26.en.md, section 6, *Scripts*, decisions 2 and 11): a short JavaScript program
// a model asks for in a work item (an answer RUN with a ```js block) or a member writes on the page. It never runs in
// web, agents, model or sources: the caller writes a ScriptRequest, the sandbox process takes it and runs the program
// in pi-codemode's QuickJS VM in an isolated child (script-runner.ts, script-vm.ts), and writes the ScriptResult. The
// one thing a script is handed is `read(path)` on the task's sources, answered through the sources process for the
// request's task and no other.
//
//   ScriptRequest  the program, the task it reads in, who asked; taken by a sandbox under a lease (a killed sandbox
//                  gives it back)
//   ScriptResult   the value (as JSON) or the error, what it printed, what it read, the time used
//   ScriptRun      a run as the room keeps it: the program, the result, who asked, the task; cited as `script:<id>`
//
// Python (docs/forum-python-plan-2026-11-30.en.md): the sandbox hands such a program to the Python worker in its own
// container (python-ask.ts, python-worker.ts). Who may run it says the sandbox's FORUM_PYTHON alone; the sandbox
// announces it (SandboxInfo) once a test job succeeded, and every other process goes by that (`pythonProblem`).
//
//   PythonRequest  a ScriptRequest for Python, with the person it runs for. A type of its own: a sandbox of an older
//                  version takes every ScriptRequest and runs it as JavaScript
//   PythonWait     one of a person's few places for requests that wait or run (unique per slot, renewed by the caller)
//
// This module holds no VM and loads nothing of pi-codemode: every process may import it.
import { createHash, randomBytes } from "node:crypto";
import { NO_WAIT, peek, UniqueConflict, type SpaceLike } from "phi-spaces";
import type { Client } from "./payer.ts";
import type { SandboxInfo } from "./sandbox-ask.ts";

const num = (name: string, dflt: number, min: number) => { const v = process.env[name]; if (v === undefined || v.trim() === "") return dflt; const n = Number(v); return Number.isFinite(n) && n >= min ? Math.floor(n) : dflt; };
/** The limits of a run, each a variable: time (FORUM_SCRIPT_MS, 2000), the VM's memory (FORUM_SCRIPT_MEMORY_MB, 32),
 *  the result (FORUM_SCRIPT_RESULT_BYTES, 16 kB), runs a work item (FORUM_SCRIPT_PER_ITEM, 3), runs a day for all rooms
 *  together (FORUM_SCRIPTS_PER_DAY, 500; 0: none). */
export const scriptLimits = () => ({
	ms: num("FORUM_SCRIPT_MS", 2000, 100),
	memoryMb: num("FORUM_SCRIPT_MEMORY_MB", 32, 4),
	resultBytes: num("FORUM_SCRIPT_RESULT_BYTES", 16_384, 256),
	perItem: num("FORUM_SCRIPT_PER_ITEM", 3, 0),
	perDay: num("FORUM_SCRIPTS_PER_DAY", 500, 0),
	codeChars: 8000,
	reads: 20,
	readBytes: 256_000,
});

export type Language = "js" | "python";
export type ScriptRequest = { requestId: string; session: string; blockId: string; code: string; by: string; ts: number };
/** `client`: whom the run counts for: who started the run of models, or the person on the page. The server sets it. */
export type PythonRequest = ScriptRequest & { client: Client };
export type ScriptResult = { requestId: string; session: string; ok: boolean; value?: string; output?: string; error?: string; kind?: string; reads: string[]; ms: number; ts: number };
/** `language`: one without it is JavaScript. */
export type ScriptRun = { session: string; blockId: string; scriptId: string; code: string; language?: Language; result: Omit<ScriptResult, "requestId" | "session" | "ts">; by: string; runId?: string; ts: number };

/** A script's id: `s` and 8 hex characters, from its request. */
export const scriptIdOf = (requestId: string) => `s${createHash("sha256").update(requestId).digest("hex").slice(0, 8)}`;

/** Whether a sandbox that runs scripts is there now. */
export async function scriptsOn(space: SpaceLike): Promise<boolean> {
	return !!(await peek(space, { type: "SandboxInfo", fields: { scripts: true } }));
}

/** Who may run Python (FORUM_PYTHON, read by the sandbox process alone): nobody, administrators, or everyone with an
 *  account. Anything else is nobody. */
export type PythonFor = "admins" | "members";
export const pythonSetting = (): PythonFor | "off" => { const v = (process.env.FORUM_PYTHON ?? "").trim(); return v === "admins" || v === "members" ? v : "off"; };
/** Python's own limits: runs a day for all rooms together (FORUM_PYTHON_PER_DAY, 200; 0: none) and for a person
 *  (FORUM_PYTHON_PER_PERSON_DAY, 40; 0: none), both kept by the sandbox; a person's requests that wait or run at once
 *  (FORUM_PYTHON_WAITING, 2), kept by the callers. */
export const pythonLimits = () => ({ perDay: num("FORUM_PYTHON_PER_DAY", 200, 0), perPerson: num("FORUM_PYTHON_PER_PERSON_DAY", 40, 0), waiting: num("FORUM_PYTHON_WAITING", 2, 1) });
/** Whether `client` may run Python under a setting. Without an account only an administrator may: an address is nobody. */
export const mayPython = (to: PythonFor | "off" | undefined, client: Client | undefined | null): boolean =>
	!!client && ((to === "admins" && client.admin === true) || (to === "members" && (client.admin === true || client.ip.startsWith("user:"))));
/** Whom a Python run counts for: the account; an administrator without one (the admin password) is the operator. */
export const pythonPerson = (client: Client): string => (client.ip.startsWith("user:") ? client.ip : "operator");
/** What keeps `client` from running Python now: the setting (off, or only sandboxes from before Python), their rights, or
 *  the sandbox (none is there, or its Python worker does not work); null when nothing does. Of several sandboxes whose worker works the strictest setting
 *  holds, since any may take the request; when none works, the settings of those that are set to run Python. */
export type PythonOff = "setting" | "rights" | "sandbox";
export async function pythonOff(space: SpaceLike, client: Client | undefined | null): Promise<PythonOff | null> {
	const all = (await space.readAll({ type: "SandboxInfo" }, { limit: 50 })).map((e) => e.fields as unknown as SandboxInfo);
	const works = all.filter((s) => s.python);
	if (works.length) return works.every((s) => mayPython(s.pythonFor, client)) ? null : "rights";
	const set = all.filter((s) => s.pythonFor && s.pythonFor !== "off");
	if (set.length) return set.every((s) => mayPython(s.pythonFor, client)) ? "sandbox" : "rights";
	return all.length ? "setting" : "sandbox";
}
const PYTHON_OFF: Record<PythonOff, string> = { setting: "Python is switched off", rights: "Python is not open to you here", sandbox: "No sandbox that runs Python is there now" };
/** The same in words, or null. */
export async function pythonProblem(space: SpaceLike, client: Client | undefined | null): Promise<string | null> {
	const off = await pythonOff(space, client);
	return off && PYTHON_OFF[off];
}

/** The program of a model's answer when it asks to run one (a first line RUN, then a fenced block); null when the
 *  answer is something else. A block without a fence is taken as it stands, as JavaScript. `name`: what its fence says;
 *  `language` is null when that is neither JavaScript nor Python: such a program is not run. */
export function parseRun(text: string): { code: string; language: Language | null; name: string } | null {
	const t = text.replace(/\r\n/g, "\n").trim().replace(/^```\w*\n(RUN:?\n[\s\S]*)\n```$/i, "$1");
	const m = /^RUN:?[ \t]*\n([\s\S]*)$/i.exec(t);
	if (!m) return null;
	const body = m[1]!.trim(), fenced = /^```([^\n`]*)\n([\s\S]*?)\n```\s*$/.exec(body) ?? /^```([^\n`]*)\n([\s\S]*?)\n```/.exec(body);
	const name = (fenced?.[1] ?? "").trim().split(/\s+/)[0]!.toLowerCase().slice(0, 30);
	return { code: (fenced ? fenced[2]! : body).trim(), language: ["", "js", "javascript"].includes(name) ? "js" : ["py", "python"].includes(name) ? "python" : null, name };
}

/** Why a program cannot be run (empty, too long), or null. */
export const codeProblem = (code: string): string | null => (!code.trim() ? "A script needs a program" : code.length > scriptLimits().codeChars ? `A script has at most ${scriptLimits().codeChars} characters` : null);

/** A result in words, for a prompt and the page: the value or the error, then what it printed and read. */
export function resultText(r: Pick<ScriptResult, "ok" | "value" | "output" | "error" | "kind" | "reads" | "ms">): string {
	return [
		r.ok ? `It returned (in ${r.ms} ms): ${r.value ?? "undefined"}` : `It failed${r.kind === "timeout" ? " at its time limit" : ""}: ${r.error ?? "?"}`,
		...(r.output ? [`It printed:\n${r.output}`] : []),
		...(r.reads.length ? [`It read: ${r.reads.join(", ")}`] : []),
	].join("\n");
}

/** How long a caller waits for a run (the run's time, the child's start, the queue: FORUM_SCRIPT_WAIT_S, 30 s). */
export const scriptWaitMs = () => Math.max(2000, num("FORUM_SCRIPT_WAIT_S", 30, 1) * 1000);

/** The same for Python: one program runs at a time, and each starts Python anew (FORUM_PYTHON_WAIT_S, 180 s). */
export const pythonWaitMs = () => Math.max(2000, num("FORUM_PYTHON_WAIT_S", 180, 1) * 1000);
/** How long a request that a sandbox took just before its caller stopped waiting may still take: a script's run, or
 *  longer than askPython waits for its worker. */
const LATE_MS = { js: 10_000, python: 150_000 };
const PLACE_LEASE_MS = 30_000;

/** One of the person's places for Python requests, waited for until `end`; null when none came free. It is kept until
 *  `free` is called; a caller that dies gives it back with its lease. */
async function pythonPlace(space: SpaceLike, person: string, end: number): Promise<{ free: () => Promise<void> } | null> {
	for (;;) {
		// (looked at with readAll first, which leaves no claim: only a place that seems free is written)
		const taken = new Set((await space.readAll({ type: "PythonWait", fields: { person } }, { limit: 100 })).map((e) => String(e.fields.slot)));
		for (let n = 0; n < pythonLimits().waiting; n++) {
			const slot = `${person} ${n}`;
			if (taken.has(slot)) continue;
			try {
				const id = (await space.write({ type: "PythonWait", fields: { person, slot, ts: Date.now() } }, null, PLACE_LEASE_MS, { unique: ["slot"] })).id;
				const beat = setInterval(() => void space.renew(id, PLACE_LEASE_MS).catch(() => {}), PLACE_LEASE_MS / 3);
				beat.unref?.();
				return { free: async () => { clearInterval(beat); await space.cancel(id).catch(() => {}); } };
			} catch (e) { if (!(e instanceof UniqueConflict)) throw e; }
		}
		if (Date.now() + 500 >= end) return null;
		await new Promise((r) => setTimeout(r, 500));
	}
}

/** Hands a program to the sandbox and waits for its result. A result says no sandbox runs scripts, or none answered
 *  in time (the request is then withdrawn): that is an answer the caller shows, not a failure of its work. */
export async function askScript(space: SpaceLike, o: { session: string; blockId: string; code: string; by: string; requestId?: string; language?: Language; client?: Client }, waitMs = o.language === "python" ? pythonWaitMs() : scriptWaitMs()): Promise<ScriptResult> {
	const requestId = o.requestId ?? `script-${randomBytes(8).toString("hex")}`, python = o.language === "python", end = Date.now() + waitMs;
	const failed = (error: string, kind = "sandbox"): ScriptResult => ({ requestId, session: o.session, ok: false, error, kind, reads: [], ms: 0, ts: Date.now() });
	const bad = codeProblem(o.code);
	if (bad) return failed(bad);
	const problem = python ? await pythonProblem(space, o.client) : (await scriptsOn(space)) ? null : "No sandbox that runs scripts is there now";
	if (problem) return failed(problem);
	const place = python ? await pythonPlace(space, pythonPerson(o.client!), end) : null;
	if (python && !place) return failed(`Too many Python programs of yours wait already (at most ${pythonLimits().waiting} at once)`, "quota");
	try {
		const type = python ? "PythonRequest" : "ScriptRequest";
		const req: ScriptRequest = { requestId, session: o.session, blockId: o.blockId, code: o.code, by: o.by.slice(0, 80), ts: Date.now() };
		await space.write({ type, fields: (python ? { ...req, client: o.client! } satisfies PythonRequest : req) as never }, null, waitMs + 120_000);
		const answer = async (until: number) => {
			let r = null as Awaited<ReturnType<SpaceLike["take"]>>;
			while (!r && Date.now() < until) r = await space.take({ type: "ScriptResult", fields: { requestId } }, Math.min(20_000, Math.max(1, until - Date.now())));
			return r ? (r.fields as unknown as ScriptResult) : null;
		};
		const r = await answer(end);
		if (r) return r;
		const withdrawn = await space.take({ type, fields: { requestId } }, NO_WAIT).catch(() => null);
		// taken by a sandbox just now: its result comes after all
		if (!withdrawn) { const late = await answer(Date.now() + LATE_MS[python ? "python" : "js"]); if (late) return late; }
		return failed(`No sandbox answered within ${Math.round(waitMs / 1000)} s`);
	} finally { await place?.free(); }
}

/** The most runs a room keeps. A read lists the oldest entries first, so a room with more would never show its newest
 *  (code audit 3.6); pruneScriptRuns removes the oldest beyond this after each new run. */
export const MAX_SCRIPT_RUNS = 500;

/** The runs of a room (of one task with `blockId`), newest first. */
export async function scriptRunsOf(space: SpaceLike, session: string, blockId?: string): Promise<ScriptRun[]> {
	return (await space.readAll({ type: "ScriptRun", fields: { session, ...(blockId ? { blockId } : {}) } }, { limit: MAX_SCRIPT_RUNS })).map((e) => e.fields as unknown as ScriptRun).sort((a, b) => b.ts - a.ts);
}

/** Removes a room's oldest runs beyond MAX_SCRIPT_RUNS; returns how many it took. Best effort: two callers at the same
 *  moment may together take a few more than are over the limit. */
export async function pruneScriptRuns(space: SpaceLike, session: string, max = MAX_SCRIPT_RUNS): Promise<number> {
	const over = (await space.count({ type: "ScriptRun", fields: { session } })) - max;
	if (over <= 0) return 0;
	let taken = 0;
	for (const e of await space.readAll({ type: "ScriptRun", fields: { session } }, { limit: over })) {
		const scriptId = (e.fields as unknown as ScriptRun).scriptId;
		if (await space.take({ type: "ScriptRun", fields: { session, scriptId } }, NO_WAIT)) taken++;
	}
	return taken;
}
/** One run of a room by its id (null: none). */
export async function scriptRunOf(space: SpaceLike, session: string, scriptId: string): Promise<ScriptRun | null> {
	return ((await space.readAll({ type: "ScriptRun", fields: { session, scriptId } }, { limit: 1 }))[0]?.fields as unknown as ScriptRun | undefined) ?? null;
}
/** The most scripts one save puts beside a document. */
export const MAX_CITED_SCRIPTS = 200;
/** The ids of the runs a text cites (`script:<id>`), each once. */
export const scriptsIn = (text: string) => [...new Set([...text.matchAll(/\bscript:(s[0-9a-f]{8})\b/g)].map((m) => m[1]!))];

/** Where a save keeps the files of scripts (PlanSave's block). */
export const SCRIPTS_BLOCK = "scripts";
/** What a save of a document said of each script it cites: saved (with the file version), or why not. */
export type ScriptSaved = { scriptId: string; path: string; fileVersion?: number; conflict?: "changed" | "removed"; error?: string };
/** A text as comments, cut wherever a line may end: JavaScript ends one, and with it a comment, at \n, \r, U+2028 and
 *  U+2029, Python at \n and \r. The others end a line for other readers (Python's splitlines, editors). Other control
 *  characters are written as their number: Python reads no file that holds a NUL. */
const comments = (text: string, mark: string) => text.split(/\r\n|[\n\r\v\f\x1c-\x1e\x85\u2028\u2029]/)
	.map((l) => `${mark} ${l.replace(/[\x00-\x08\x0e-\x1b\x1f\x7f]/g, (c) => `\\x${c.charCodeAt(0).toString(16).padStart(2, "0")}`)}`);
/** The first line of every Python file. Python takes the encoding a comment on its first two lines names, the first one
 *  it finds, and in some encodings the text of a comment becomes code ("coding: utf-7" in a result). */
export const PYTHON_FIRST = "# -*- coding: utf-8 -*-";
/** The name of a run's file in scripts/. */
export const scriptFileName = (r: Pick<ScriptRun, "scriptId" | "language">) => `${r.scriptId}.${r.language === "python" ? "py" : "js"}`;
/** A run as a file of scripts/: who ran it for what, its result as comments, then the program. */
export function scriptFile(r: ScriptRun, of: string): string {
	const python = r.language === "python", say = (text: string) => comments(text, python ? "#" : "//");
	return [...(python ? [PYTHON_FIRST] : []), ...say(`script:${r.scriptId}, run by ${r.by} on ${new Date(r.ts).toISOString().slice(0, 10)}; cited by ${of}`), ...say(resultText(r.result)), "", r.code.trimEnd(), ""].join("\n");
}
