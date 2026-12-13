// The sandbox process (docs/forum-seite-plan-2026-11-26.en.md, section 6, decision 2): the one role that opens
// hostile input: the text of a PDF, and scripts (scripts.ts, script-runner.ts; phase 10). Like every role it talks
// only through the Space:
//
//   PdfRequest   a PDF to read: its parts (PdfPart, base64, written by the sources process outside a transaction), its
//                hash, the limits
//   PdfResult    the text with a mark at every page, or what the PDF is instead (pdf-extract.ts)
//   ScriptRequest a script to run, ScriptResult what it gave (scripts.ts); its VM runs in a child isolated the same way
//   PythonRequest a script in Python, run by the Python worker in its own container (FORUM_PYTHON_WORKER=<its socket>;
//                python-ask.ts), for those FORUM_PYTHON names (off, admins or members); the result is a ScriptResult too
//   SandboxInfo  that a sandbox is there, how it isolates and whether it runs scripts (renewed every 10 s); without one
//                no PDF is read and no script runs. It says it runs Python only after a test job succeeded
//
// The process itself holds no key and reads no file of the forum, but it does reach the Space. So it never opens a PDF
// itself: each one goes to a child (pdf-extract.ts) that runs isolated, and without isolation no PDF is opened.
//
//   unshare   (Linux with user namespaces, this machine) the child gets a network of its own with nothing in it, and a
//             mount namespace in which the directory of the Space's socket is covered by an empty one
//   worker    (FORUM_PDF_WORKER=<unix socket path>; Docker, where a container may not make namespaces) each PDF goes over
//             that socket to the pdf worker (pdf-worker.ts) in a container of its own with no network, no Space and no
//             file of the forum, which reads it in a child there
//
// The child itself: Node's permission model lets it read the extractor and pdfjs-dist and nothing else, and it runs
// with at most FORUM_PDF_MEMORY_MB (256) of heap for at most FORUM_PDF_TIMEOUT_S (30) seconds.
//
//   FORUM_SPACE=unix:/tmp/codemode-forum-space.sock   (default)
import { spawn, spawnSync } from "node:child_process";
import net from "node:net";
import { createHash, randomBytes } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { existsSync, writeFileSync } from "node:fs";
import { NO_WAIT, peek, TransactionError, type SpaceLike } from "phi-spaces";
import { ROOT } from "./env.ts";
import { PDF_LIMITS } from "./pdf-extract.ts";
import { extractIsolated, hiddenDirs, isolation } from "./isolate.ts";
export { askWorker, extractIsolated, hiddenDirs, isolation, namespaces, spawnIsolated, type Isolation } from "./isolate.ts";
import { PDF_MAX_BYTES, type PdfRequest, type PdfResult, type SandboxInfo } from "./sandbox-ask.ts";
export { PDF_MAX_BYTES };
import { announce, awaitWork, connectSpace, DEFAULT_SPACE, keepAlive, parseTarget } from "./space.ts";
import { RoomLocked, takeOpen } from "./sealed-space.ts";
import { takeQuota } from "./quota.ts";
import { askPython, type PythonResult } from "./python-ask.ts";
import { codeProblem, mayPython, pythonLimits, pythonPerson, pythonSetting, scriptLimits, type PythonRequest, type ScriptRequest, type ScriptResult } from "./scripts.ts";
import { askSources } from "./source-host.ts";
import type { SourceId } from "./sources.ts";

/** A request's lease, renewed while it is answered: a sandbox that dies gives its request back after it (FORUM_SANDBOX_LEASE_MS). */
const LEASE_MS = Math.max(2000, Number(process.env.FORUM_SANDBOX_LEASE_MS || 30_000));
const RESULT_LEASE_MS = 10 * 60_000;
/** How often a Python worker that does not work is tried again (FORUM_PYTHON_PROBE_MS, tests). */
const PROBE_MS = Math.max(100, Number(process.env.FORUM_PYTHON_PROBE_MS || 10_000));
/** Tests only (FORUM_TEST=1): a sandbox that holds the first script it takes until it is killed, after writing the
 *  marker file FORUM_TEST_SCRIPT_PAUSE names. */
async function holdScript(): Promise<void> {
	const marker = process.env.FORUM_TEST_SCRIPT_PAUSE;
	if (process.env.FORUM_TEST !== "1" || !marker || existsSync(marker)) return;
	writeFileSync(marker, "holding");
	await new Promise<void>(() => {});
}

export async function startSandboxHost(o: { space?: string } = {}) {
	const iso = isolation();
	const conn = connectSpace(o.space);
	const space = conn.space;
	const presence = announce(space, "sandbox");
	const open = new Set<string>();
	let stopping = false;
	const halt = new AbortController();
	const hide = hiddenDirs(o.space ?? process.env.FORUM_SPACE ?? DEFAULT_SPACE);
	const timeoutMs = Math.max(1000, Number(process.env.FORUM_PDF_TIMEOUT_S || 30) * 1000), memoryMb = Math.max(64, Number(process.env.FORUM_PDF_MEMORY_MB || 256));

	// scripts (scripts.ts) run only isolated too, and only where pi-codemode loads
	const runner = iso ? await import("./script-runner.ts").catch((e: Error) => { console.error("[sandbox] scripts cannot run here:", e.message); return null; }) : null;
	// without isolation the process says so and takes nothing: a PDF stays unread rather than opened unguarded
	const procId = randomBytes(6).toString("hex");
	let infoLease: string | null = null;
	// Python: for whom, over which socket, and whether its worker works now (its last test job or run)
	const setting = pythonSetting(), pythonSocket = process.env.FORUM_PYTHON_WORKER?.trim() ?? "";
	let python = false;
	const announceNow = async () => {
		if (!iso) return;
		try {
			if (infoLease) { try { await space.renew(infoLease, 30_000); return; } catch { infoLease = null; } }
			infoLease = (await space.write({ type: "SandboxInfo", fields: { procId, isolation: iso.mode, pdf: true, scripts: !!runner, pythonFor: setting, ...(python && setting !== "off" ? { python: true as const } : {}), ts: Date.now() } satisfies SandboxInfo as never }, null, 30_000)).id;
		} catch (e) { if (!stopping) console.error("[sandbox] publishing failed", (e as Error).message); }
	};
	// one at a time: a beat never renews an entry that a change of `python` is replacing
	let publishing = Promise.resolve();
	const publish = () => (publishing = publishing.then(announceNow));
	const setPython = async (on: boolean) => {
		if (python === on) return;
		python = on;
		console.log(`[sandbox] ${on ? `Python runs for ${setting}` : "the Python worker does not work now"}`);
		// the new entry first: there is never a moment in which no sandbox seems to be there
		publishing = publishing.then(async () => {
			const old = infoLease;
			infoLease = null;
			await announceNow();
			if (old) await space.cancel(old).catch(() => {});
		});
		await publishing;
	};
	await publish();
	const beat = setInterval(() => void publish(), 10_000); beat.unref?.();

	const answerOne = async (): Promise<boolean> => {
		if (!(await awaitWork(space, { type: "PdfRequest" }, halt.signal))) return false;
		const t = await space.createTransaction(LEASE_MS);
		open.add(t.id);
		const stop = keepAlive(space, t.id, LEASE_MS);
		try {
			// (one of a room this process cannot read now stays for another: sealed-space.ts takeOpen)
			const e = await takeOpen(space, { type: "PdfRequest" }, t.id);
			if (!e) { await space.abort(t.id); await new Promise((r) => setTimeout(r, 300)); return false; }
			const req = e.fields as unknown as PdfRequest, began = Date.now();
			const parts = (await space.readAll({ type: "PdfPart", fields: { jobId: req.jobId } }, { limit: req.parts + 2 })).map((x) => x.fields as { part: number; data: string }).sort((a, b) => a.part - b.part);
			const bytes = Buffer.from(parts.map((p) => p.data).join(""), "base64");
			const whole = parts.length === req.parts && parts.every((p, i) => p.part === i) && createHash("sha256").update(bytes).digest("hex") === req.hash;
			const result: PdfResult["result"] = !whole ? { ok: false, code: "sandbox", message: "the PDF arrived incomplete" }
				: await extractIsolated(bytes, { pages: Math.min(req.maxPages, PDF_LIMITS.pages), textBytes: Math.min(req.maxText, PDF_LIMITS.textBytes) }, { iso: iso!, hide, timeoutMs, memoryMb });
			await space.write({ type: "PdfResult", fields: { jobId: req.jobId, session: req.session, result, ms: Date.now() - began, ts: Date.now() } satisfies PdfResult as never }, t.id, RESULT_LEASE_MS);
			await space.commit(t.id);
			// the parts are nobody's now (the sources process also removes them; their lease ends them in any case)
			while (await space.take({ type: "PdfPart", fields: { jobId: req.jobId } }, NO_WAIT).catch(() => null)) { /* every part */ }
			return true;
		} catch (err) {
			await space.abort(t.id).catch(() => {});
			if (err instanceof TransactionError) return true;
			throw err;
		} finally { stop(); open.delete(t.id); }
	};
	/** What a script's `read(path)` gets: the text of a file of its request's task, through the sources process (which
	 *  alone sees repositories), in pieces; `docs:a.md` names the source, a path without one is in the task's first. */
	const readFor = async (req: ScriptRequest, raw: string, n: { calls: number }): Promise<string> => {
		const sources = (await space.readAll({ type: "PlanSource", fields: { session: req.session, blockId: req.blockId } }, { limit: 8 })).map((e) => String((e.fields as { sourceId?: unknown }).sourceId)).sort((a, b) => a.localeCompare(b));
		if (!sources.length) throw new Error("The task has no files to read");
		let sourceId = sources[0]!, path = raw.trim();
		const pre = /^(\w+):(.*)$/.exec(path);
		if (pre && sources.includes(pre[1]!)) { sourceId = pre[1]!; path = pre[2]!.trim(); }
		else if (pre && ["docs", "repo", "files", "room"].includes(pre[1]!)) throw new Error(`The task has no source ${pre[1]}`);
		let text = "", offset = 0;
		for (;;) {
			const r = await askSources(space, { requestId: `${req.requestId}-r${n.calls++}`, session: req.session, blockId: req.blockId, op: "call", sourceId: sourceId as SourceId, call: { op: "text", path, offset }, ts: Date.now() });
			if (!r.ok) throw new Error(r.error ?? "the sources did not answer");
			const piece = JSON.parse(r.text ?? "{}") as { text: string; next: number | null };
			text += piece.text;
			if (piece.next === null) return text;
			offset = piece.next;
		}
	};
	const answerScript = async (): Promise<boolean> => {
		if (!(await awaitWork(space, { type: "ScriptRequest" }, halt.signal))) return false;
		const t = await space.createTransaction(LEASE_MS);
		open.add(t.id);
		const stop = keepAlive(space, t.id, LEASE_MS);
		try {
			// (one of a room this process cannot read now stays for another: sealed-space.ts takeOpen)
			const e = await takeOpen(space, { type: "ScriptRequest" }, t.id);
			if (!e) { await space.abort(t.id); await new Promise((r) => setTimeout(r, 300)); return false; }
			const req = e.fields as unknown as ScriptRequest, lim = scriptLimits(), n = { calls: 0 };
			await holdScript();
			const allowed = lim.perDay > 0 && (await takeQuota(space, "script", { perDay: lim.perDay })).ok;
			const result = !allowed ? { ok: false, error: "The scripts of the day are used up (FORUM_SCRIPTS_PER_DAY)", kind: "quota", reads: [], ms: 0 }
				: await runner!.runScript(req.code, { iso: iso!, hide, read: (p) => readFor(req, p, n) });
			await space.write({ type: "ScriptResult", fields: { requestId: req.requestId, session: req.session, ...result, ts: Date.now() } satisfies ScriptResult as never }, t.id, RESULT_LEASE_MS);
			await space.commit(t.id);
			return true;
		} catch (err) {
			await space.abort(t.id).catch(() => {});
			if (err instanceof TransactionError) return true;
			throw err;
		} finally { stop(); open.delete(t.id); }
	};
	/** Runs a Python request, or says why not. The setting and the person's right are asked again here, for each job. */
	const runPython = async (req: PythonRequest): Promise<PythonResult> => {
		const refused = (error: string, kind: string): PythonResult => ({ ok: false, error, kind, reads: [], ms: 0 });
		if (setting === "off") return refused("Python is switched off", "rights");
		if (!mayPython(setting, req.client)) return refused("Python is not open to you here", "rights");
		const bad = codeProblem(req.code);
		if (bad) return refused(bad, "sandbox");
		const lim = pythonLimits(), n = { calls: 0 };
		if (!(lim.perPerson > 0 && (await takeQuota(space, `python:${pythonPerson(req.client)}`, { perDay: lim.perPerson })).ok)) return refused("Your Python programs of the day are used up (FORUM_PYTHON_PER_PERSON_DAY)", "quota");
		if (!(lim.perDay > 0 && (await takeQuota(space, "python", { perDay: lim.perDay })).ok)) return refused("The Python programs of the day are used up (FORUM_PYTHON_PER_DAY)", "quota");
		for (;;) {
			const r = await askPython(pythonSocket, req.code, { read: (p) => readFor(req, p, n) });
			// another sandbox uses the worker now: this one keeps the request (and its one use of the day) and asks again
			if (r.kind === "busy" && !stopping) { await new Promise((ok) => setTimeout(ok, 500)); continue; }
			// (no test job while it works; after one of these, Python is announced again only when one succeeds)
			if (r.kind === "unavailable" || r.kind === "start") await setPython(false);
			return r;
		}
	};
	/** Answers one PythonRequest with `run`. */
	const answerPython = async (run: (req: PythonRequest) => Promise<PythonResult>): Promise<void> => {
		const t = await space.createTransaction(LEASE_MS);
		open.add(t.id);
		const stop = keepAlive(space, t.id, LEASE_MS);
		try {
			const e = await takeOpen(space, { type: "PythonRequest" }, t.id);
			if (!e) { await space.abort(t.id); await new Promise((r) => setTimeout(r, 300)); return; }
			const req = e.fields as unknown as PythonRequest;
			await holdScript();
			const result = await run(req);
			await space.write({ type: "ScriptResult", fields: { requestId: req.requestId, session: req.session, ...result, ts: Date.now() } satisfies ScriptResult as never }, t.id, RESULT_LEASE_MS);
			await space.commit(t.id);
		} catch (err) {
			await space.abort(t.id).catch(() => {});
			if (!(err instanceof TransactionError)) throw err;
		} finally { stop(); open.delete(t.id); }
	};
	/** One round of Python: one job at a time, since the worker runs one. */
	const pythonRound = async (): Promise<void> => {
		const pause = () => new Promise<void>((r) => { const timer = setTimeout(done, PROBE_MS); function done() { clearTimeout(timer); halt.signal.removeEventListener("abort", done); r(); } halt.signal.addEventListener("abort", done); });
		if (setting === "off") {
			// requests from before it was turned off get an answer, unless another sandbox runs Python (looked at now and
			// then, with a count, which leaves no claim)
			if ((await space.count({ type: "PythonRequest" })) > 0 && !(await peek(space, { type: "SandboxInfo", fields: { python: true } }))) await answerPython(runPython);
			else await pause();
		} else if (!python) {
			// a test job, not only a socket; a worker that is busy with another sandbox's job is asked again
			const r = await askPython(pythonSocket, "6 * 7", { read: async () => { throw new Error("no file"); } });
			if (r.ok && r.value === "42") await setPython(true); else await pause();
		} else if (await awaitWork(space, { type: "PythonRequest" }, halt.signal)) await answerPython(runPython);
	};
	const pythonLoops = runner && (setting === "off" || pythonSocket) ? [(async () => {
		while (!stopping) {
			try { await pythonRound(); }
			catch (e) { if (stopping) return; console.error("[sandbox] Python failed", (e as Error).message); await new Promise((r) => setTimeout(r, 1000)); }
		}
	})()] : [];
	const scriptLoops = runner ? Array.from({ length: Math.max(1, Number(process.env.FORUM_SCRIPT_PARALLEL || 2)) }, async () => {
		while (!stopping) {
			try { await answerScript(); }
			catch (e) { if (stopping) return; console.error("[sandbox] script failed", (e as Error).message); await new Promise((r) => setTimeout(r, 1000)); }
		}
	}) : [];
	const loops = iso ? [0, 1].map(async () => {
		while (!stopping) {
			try { await answerOne(); }
			catch (e) { if (stopping) return; console.error("[sandbox] request failed", (e as Error).message); await new Promise((r) => setTimeout(r, 1000)); }
		}
	}) : [];
	return {
		isolation: iso?.mode ?? null,
		scripts: !!runner,
		async close() {
			stopping = true; halt.abort(); clearInterval(beat);
			await Promise.allSettled([...open].map((id) => space.abort(id)));
			await Promise.race([Promise.allSettled([...loops, ...scriptLoops, ...pythonLoops]), new Promise((r) => setTimeout(r, 3000))]);
			await publishing;
			if (infoLease) await space.cancel(infoLease).catch(() => {});
			await presence.stop(); conn.close();
		},
	};
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
	const host = await startSandboxHost();
	const shutdown = async () => { setTimeout(() => process.exit(0), 4000).unref(); await host.close(); process.exit(0); };
	process.on("SIGINT", () => void shutdown());
	process.on("SIGTERM", () => void shutdown());
	// the tests wait for this line; it comes after the handlers, since whoever reads it may signal at once
	console.log(host.isolation ? `[sandbox] reading PDFs${host.scripts ? " and running scripts" : ""} for ${process.env.FORUM_SPACE || DEFAULT_SPACE}, isolated by ${host.isolation}` : "[sandbox] no isolation here (neither FORUM_PDF_WORKER nor user namespaces): no PDF is read");
}
