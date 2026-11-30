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
// This module holds no VM and loads nothing of pi-codemode: every process may import it.
import { createHash, randomBytes } from "node:crypto";
import { NO_WAIT, peek, type SpaceLike } from "phi-spaces";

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

export type ScriptRequest = { requestId: string; session: string; blockId: string; code: string; by: string; ts: number };
export type ScriptResult = { requestId: string; session: string; ok: boolean; value?: string; output?: string; error?: string; kind?: string; reads: string[]; ms: number; ts: number };
export type ScriptRun = { session: string; blockId: string; scriptId: string; code: string; result: Omit<ScriptResult, "requestId" | "session" | "ts">; by: string; runId?: string; ts: number };

/** A script's id: `s` and 8 hex characters, from its request. */
export const scriptIdOf = (requestId: string) => `s${createHash("sha256").update(requestId).digest("hex").slice(0, 8)}`;

/** Whether a sandbox that runs scripts is there now. */
export async function scriptsOn(space: SpaceLike): Promise<boolean> {
	return !!(await peek(space, { type: "SandboxInfo", fields: { scripts: true } }));
}

/** The program of a model's answer when it asks to run one (a first line RUN, then a fenced block); null when the
 *  answer is something else. A block without a fence is taken as it stands. `other`: the language its fence names when
 *  that is not JavaScript; such a program is not run. */
export function parseRun(text: string): { code: string; other?: string } | null {
	const t = text.replace(/\r\n/g, "\n").trim().replace(/^```\w*\n(RUN:?\n[\s\S]*)\n```$/i, "$1");
	const m = /^RUN:?[ \t]*\n([\s\S]*)$/i.exec(t);
	if (!m) return null;
	const body = m[1]!.trim(), fenced = /^```([^\n`]*)\n([\s\S]*?)\n```\s*$/.exec(body) ?? /^```([^\n`]*)\n([\s\S]*?)\n```/.exec(body);
	const language = (fenced?.[1] ?? "").trim().split(/\s+/)[0]!.toLowerCase();
	return { code: (fenced ? fenced[2]! : body).trim(), ...(["", "js", "javascript"].includes(language) ? {} : { other: language.slice(0, 30) }) };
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

/** Hands a program to the sandbox and waits for its result. A result says no sandbox runs scripts, or none answered
 *  in time (the request is then withdrawn): that is an answer the caller shows, not a failure of its work. */
export async function askScript(space: SpaceLike, o: { session: string; blockId: string; code: string; by: string; requestId?: string }, waitMs = scriptWaitMs()): Promise<ScriptResult> {
	const requestId = o.requestId ?? `script-${randomBytes(8).toString("hex")}`;
	const failed = (error: string): ScriptResult => ({ requestId, session: o.session, ok: false, error, kind: "sandbox", reads: [], ms: 0, ts: Date.now() });
	const bad = codeProblem(o.code);
	if (bad) return failed(bad);
	if (!(await scriptsOn(space))) return failed("No sandbox that runs scripts is there now");
	const req: ScriptRequest = { requestId, session: o.session, blockId: o.blockId, code: o.code, by: o.by.slice(0, 80), ts: Date.now() };
	await space.write({ type: "ScriptRequest", fields: req as never }, null, waitMs + 120_000);
	let r = null as Awaited<ReturnType<SpaceLike["take"]>>;
	for (const end = Date.now() + waitMs; !r && Date.now() < end; ) r = await space.take({ type: "ScriptResult", fields: { requestId } }, Math.min(20_000, Math.max(1, end - Date.now())));
	if (r) return r.fields as unknown as ScriptResult;
	const withdrawn = await space.take({ type: "ScriptRequest", fields: { requestId } }, NO_WAIT).catch(() => null);
	// taken by a sandbox just now: its result comes after all
	if (!withdrawn) { const late = await space.take({ type: "ScriptResult", fields: { requestId } }, 10_000); if (late) return late.fields as unknown as ScriptResult; }
	return failed(`No sandbox answered within ${Math.round(waitMs / 1000)} s`);
}

/** The runs of a room (of one task with `blockId`), newest first. */
export async function scriptRunsOf(space: SpaceLike, session: string, blockId?: string): Promise<ScriptRun[]> {
	return (await space.readAll({ type: "ScriptRun", fields: { session, ...(blockId ? { blockId } : {}) } }, { limit: 500 })).map((e) => e.fields as unknown as ScriptRun).sort((a, b) => b.ts - a.ts);
}
/** The ids of the runs a text cites (`script:<id>`), each once. */
export const scriptsIn = (text: string) => [...new Set([...text.matchAll(/\bscript:(s[0-9a-f]{8})\b/g)].map((m) => m[1]!))];

/** Where a save keeps the files of scripts (PlanSave's block). */
export const SCRIPTS_BLOCK = "scripts";
/** What a save of a document said of each script it cites: saved (with the file version), or why not. */
export type ScriptSaved = { scriptId: string; path: string; fileVersion?: number; conflict?: "changed" | "removed"; error?: string };
/** A text as comments: JavaScript ends a line, and with it a comment, at each of these. */
const comments = (text: string) => text.split(/\r\n|[\n\r\u2028\u2029]/).map((l) => `// ${l}`);
/** A run as a file of scripts/: who ran it for what, its result as comments, then the program. */
export function scriptFile(r: ScriptRun, of: string): string {
	return [...comments(`script:${r.scriptId}, run by ${r.by} on ${new Date(r.ts).toISOString().slice(0, 10)}; cited by ${of}`), ...comments(resultText(r.result)), "", r.code.trimEnd(), ""].join("\n");
}
