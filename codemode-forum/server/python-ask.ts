// Asking the Python worker (python-worker.ts) to run a program, for the sandbox process. It loads neither
// Pyodide nor the worker. Whatever runs in the worker's child may have left Pyodide, so every line is hostile input:
// bounded while it is read, then taken only in the one form and order it may have.
import net from "node:net";
import { FROM_PROGRAM } from "./python-limits.ts";
import { boundedLines } from "./lines.ts";
import { scriptLimits, type ScriptResult } from "./scripts.ts";

export type PythonResult = Omit<ScriptResult, "requestId" | "session" | "ts">;

/** What a program may read: each file, and all of them together. */
export const PYTHON_READS = { file: scriptLimits().readBytes, run: 1_000_000 };
/** Longer than the worker's own limit for a whole run and the clearing after it: it is gone or does not answer. */
const ANSWER_MS = 130_000;
const DEPTH = 64;

/** How deep the arrays and objects of a JSON text are nested, counted before it is parsed. */
export function depthOf(json: string): number {
	let depth = 0, most = 0, text = false;
	for (let i = 0; i < json.length; i++) {
		const ch = json[i];
		if (text) { if (ch === "\\") i++; else if (ch === '"') text = false; }
		else if (ch === '"') text = true;
		else if (ch === "[" || ch === "{") most = Math.max(most, ++depth);
		else if (ch === "]" || ch === "}") depth--;
	}
	return most;
}

/** The strings of a message: an array of exactly `n` of them; anything else is null. */
function strings(json: string, n: number): string[] | null {
	if (depthOf(json) !== 1) return null;
	try {
		const a = JSON.parse(json) as unknown;
		return Array.isArray(a) && a.length === n && a.every((x) => typeof x === "string") ? (a as string[]) : null;
	} catch { return null; }
}

/** Why the worker ended a run without a result. */
const ENDED: Record<string, [kind: string, error: string]> = {
	start: ["start", "Python did not start in time"],
	time: ["timeout", "it computed longer than it may"],
	run: ["timeout", "the whole run, with its reads, took longer than it may"],
	limit: ["limit", "it sent more than it may"],
	order: ["protocol", "it broke the worker's protocol"],
	memory: ["memory", "it was ended from outside, probably out of memory"],
	ended: ["ended", "it ended without a result"],
	busy: ["busy", "the Python worker is busy"],
};

/** Runs `code` in the worker at `socket`; `read` answers its reads, one at a time. It always resolves. */
export async function askPython(socket: string, code: string, o: { read: (path: string) => Promise<string>; answerMs?: number }): Promise<PythonResult> {
	const lim = scriptLimits(), reads: string[] = [];
	let output = "", readBytes = 0, waited = 0, readyAt = 0, asked = 0, over = "";
	const s = net.createConnection(socket);
	s.on("error", () => {});
	const timer = setTimeout(() => { over = "silent"; s.destroy(); }, o.answerMs ?? ANSWER_MS);
	const ms = () => (readyAt ? Math.max(0, Date.now() - readyAt - waited) : 0);
	const result = (r: { ok: true; value: string } | { ok: false; error: string; kind: string }, took = ms()): PythonResult => ({ ...r, ...(output ? { output } : {}), reads, ms: took });
	const broken = () => result({ ok: false, error: ENDED.order![1], kind: "protocol" });
	let last: PythonResult | null = null;
	try {
		s.write(JSON.stringify({ code }) + "\n");
		// (with room for the worker's own last line)
		const lines = boundedLines(s, () => { over = "limit"; }, { line: FROM_PROGRAM.line, all: FROM_PROGRAM.all + 1024, count: FROM_PROGRAM.count + 1 });
		let coming = lines.next();
		for (;;) {
			const got = await coming;
			if (got.done) break;
			coming = lines.next();
			const line = got.value;
			const tag = line[0], body = line.slice(1);
			if (tag === "!") {
				if (body === "done" && last) return last;
				const e = Object.hasOwn(ENDED, body) ? ENDED[body]! : null;
				return e && !last ? result({ ok: false, error: e[1], kind: e[0] }) : broken();
			}
			if (last) return broken(); // after the result only the worker's own line may come
			if (tag === "r" && !readyAt && body === "") { readyAt = Date.now(); continue; }
			if (!readyAt) return broken();
			if (tag === "o") {
				const m = strings(body, 1);
				if (!m) return broken();
				output = (output + m[0]!).slice(0, 4000);
			} else if (tag === "?") {
				const m = strings(body, 2);
				if (!m || m[0] !== String(++asked) || m[1]!.length > 300) return broken();
				const id = m[0]!, path = m[1]!, since = Date.now();
				let reply: { id: string; text: string } | { id: string; error: string };
				if (reads.length >= lim.reads) reply = { id, error: `a program reads at most ${lim.reads} files` };
				else {
					reads.push(path);
					// what comes before the answer is the worker's last line, or a program that breaks the protocol, or the
					// connection's end: all of them end the wait
					const text = await Promise.race([o.read(path).then((t) => ({ t }), (e: unknown) => ({ e: String((e as Error)?.message ?? e).slice(0, 300) })), coming.then(() => null)]);
					if (!text) { waited += Date.now() - since; const l = await coming; if (!l.done && l.value[0] !== "!") return broken(); continue; }
					if ("e" in text) reply = { id, error: text.e };
					else {
						const n = Buffer.byteLength(text.t);
						if (n > PYTHON_READS.file) reply = { id, error: `${path} has ${n} bytes, a program reads files of at most ${PYTHON_READS.file}` };
						else if (readBytes + n > PYTHON_READS.run) reply = { id, error: `a program reads at most ${PYTHON_READS.run} bytes in all` };
						else { readBytes += n; reply = { id, text: text.t }; }
					}
				}
				waited += Date.now() - since;
				if (s.destroyed) break;
				s.write(JSON.stringify(reply) + "\n");
			} else if (tag === "=") {
				const m = strings(body, 2);
				if (!m) return broken();
				const [how, text] = m as [string, string], took = ms(), size = Buffer.byteLength(text);
				if (how === "error" || how === "result") last = result({ ok: false, error: text.slice(0, 1200), kind: how }, took);
				else if (how !== "value") return broken();
				else if (size > lim.resultBytes) last = result({ ok: false, error: `its result has ${size} bytes, more than ${lim.resultBytes}`, kind: "result" }, took);
				else if (depthOf(text) > DEPTH) last = result({ ok: false, error: `its result is nested deeper than ${DEPTH}`, kind: "result" }, took);
				else {
					try { JSON.parse(text); } catch { return broken(); }
					last = result({ ok: true, value: text }, took);
				}
			} else return broken();
		}
		if (over === "limit") return result({ ok: false, error: ENDED.limit![1], kind: "limit" });
		// a result whose worker went away before it said "done" is not taken: it may not have been its last word
		return result({ ok: false, error: over === "silent" ? "the Python worker did not answer" : "the Python worker went away", kind: "unavailable" });
	} finally { clearTimeout(timer); s.destroy(); }
}
