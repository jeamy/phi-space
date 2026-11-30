// The scripts of a task (server/scripts.ts, docs/forum-seite-plan-2026-11-26.en.md, section 6, *Scripts*): every run a
// model or a person made, with its program and what it gave; a member runs one again or writes one of their own. It
// runs in the sandbox, never in the page.
"use client";
import { useEffect, useState } from "react";
import { api } from "../lib/api.ts";
import type { Lang } from "../lib/theme.ts";
import { Act, Area } from "./controls.tsx";
import { HelpTip } from "../HelpTip.tsx";
import type { PageText } from "./texts.ts";

export type ScriptRunView = { scriptId: string; blockId: string; code: string; language?: "js" | "python"; by: string; ts: number; result: { ok: boolean; value?: string; output?: string; error?: string; kind?: string; reads: string[]; ms: number } };

export function Scripts({ lang, p, rid, blockId, canWrite, act, stamp }: { lang: Lang; p: PageText; rid: string; blockId: string; canWrite: boolean; act: (fn: () => Promise<unknown>) => Promise<boolean>; stamp: string }) {
	const [runs, setRuns] = useState<ScriptRunView[] | null>(null);
	const [on, setOn] = useState(false);
	const [code, setCode] = useState("");
	const load = () => api<{ runs: ScriptRunView[]; on: boolean }>(`/rooms/${rid}/scripts?block=${blockId}`).then((x) => { setRuns(x.runs); setOn(x.on); }).catch(() => setRuns([]));
	// every run is a line in the room: the list is read again with the lines
	useEffect(() => { void load(); }, [rid, blockId, stamp]);
	const run = (program: string, language?: "js" | "python") => act(async () => { await api(`/rooms/${rid}/scripts`, { blockId, code: program, ...(language ? { language } : {}) }); await load(); });
	return (
		<details className="fp-fold fp-scripts">
			<summary>{p.scripts}{runs?.length ? ` (${runs.length})` : ""} <HelpTip id="scripts" lang={lang} label={p.scripts} /></summary>
			{runs === null ? null : runs.length ? (
				<ul className="fp-runs">{runs.map((r) => (
					<li key={r.scriptId} className={`fp-run fp-run--${r.result.ok ? "ok" : "bad"}`}>
						<ScriptResultView p={p} r={r} />
						{canWrite && on ? <Act label={`${p.scriptAgain}: script:${r.scriptId}`} tip="runscript" lang={lang} onClick={() => void run(r.code, r.language)}>{p.scriptAgain}</Act> : null}
					</li>
				))}</ul>
			) : <p className="fp-empty">{p.scriptsEmpty}</p>}
			{canWrite ? (on ? (
				<div className="fp-scriptadd">
					<Area label={p.scriptCode} tip="runscript" lang={lang} rows={6} maxLength={8000} spellCheck={false} className="fp-programfield" placeholder={'const rows = (await read("docs:stars.csv")).split("\\n");\nreturn rows.length;'} value={code} onChange={(e) => setCode(e.target.value)} />
					<Act kind="primary" label={p.scriptRun} tip="runscript" lang={lang} disabled={!code.trim()} onClick={() => void run(code)} />
				</div>
			) : <p className="fp-meta">{p.scriptsOff}</p>) : null}
		</details>
	);
}

/** One run: who ran it, the result or the error, what it printed and read, and the program. */
export function ScriptResultView({ p, r }: { p: Pick<PageText, "scriptBy" | "scriptReturned" | "scriptFailed" | "scriptPrinted" | "scriptRead" | "scriptProgram">; r: ScriptRunView }) {
	return (
		<>
			<div>
				<span className={"chip " + (r.result.ok ? "chip--ok" : "chip--bad")}>{r.result.ok ? p.scriptReturned : p.scriptFailed}</span>{" "}
				<code>script:{r.scriptId}</code> <span className="fp-meta">{p.scriptBy(r.by, r.result.ms)}</span>
			</div>
			<pre className="fp-result">{r.result.ok ? r.result.value : r.result.error}</pre>
			{r.result.output ? <p className="fp-meta">{p.scriptPrinted}</p> : null}
			{r.result.output ? <pre className="fp-result">{r.result.output}</pre> : null}
			{r.result.reads.length ? <p className="fp-meta">{p.scriptRead}: {r.result.reads.join(", ")}</p> : null}
			<details><summary>{p.scriptProgram}</summary><pre className="fp-program">{r.code}</pre></details>
		</>
	);
}
