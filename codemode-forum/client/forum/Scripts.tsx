// The scripts of a task (server/scripts.ts, docs/forum-seite-plan-2026-11-26.en.md, section 6, *Scripts*): every run a
// model or a person made, with its program and what it gave; a member runs one again or writes one of their own. It
// runs in the sandbox, never in the page.
"use client";
import { useEffect, useState } from "react";
import { api } from "../lib/api.ts";
import type { Lang } from "../lib/theme.ts";
import { Act, Area, Choice } from "./controls.tsx";
import { HelpTip } from "../HelpTip.tsx";
import type { PageText } from "./texts.ts";

type Language = "js" | "python";
/** What the languages are called (the same in German and English); a run without one is JavaScript. */
export const languageName = (l: Language | undefined) => (l === "python" ? "Python" : "JavaScript");
const EXAMPLE: Record<Language, string> = {
	js: 'const rows = (await read("docs:stars.csv")).split("\\n");\nreturn rows.length;',
	python: 'rows = (await read("docs:stars.csv")).splitlines()\nlen(rows)',
};
export type ScriptRunView = { scriptId: string; blockId: string; code: string; language?: Language; by: string; ts: number; result: { ok: boolean; value?: string; output?: string; error?: string; kind?: string; reads: string[]; ms: number } };

export function Scripts({ lang, p, rid, blockId, canWrite, act, stamp }: { lang: Lang; p: PageText; rid: string; blockId: string; canWrite: boolean; act: (fn: () => Promise<unknown>) => Promise<boolean>; stamp: string }) {
	const [runs, setRuns] = useState<ScriptRunView[] | null>(null);
	const [on, setOn] = useState(false);
	// what keeps this person from running Python (null: nothing)
	const [pythonOff, setPythonOff] = useState<"setting" | "rights" | "sandbox" | null>("sandbox");
	const [language, setLanguage] = useState<Language>("js");
	const [code, setCode] = useState("");
	// a Python run can take a while: no second one by a second click
	const [busy, setBusy] = useState(false);
	const load = () => api<{ runs: ScriptRunView[]; on: boolean; pythonOff: typeof pythonOff }>(`/rooms/${rid}/scripts?block=${blockId}`).then((x) => { setRuns(x.runs); setOn(x.on); setPythonOff(x.pythonOff); }).catch(() => setRuns([]));
	// every run is a line in the room: the list is read again with the lines
	useEffect(() => { void load(); }, [rid, blockId, stamp]);
	const run = (program: string, l: Language = "js") => act(async () => { setBusy(true); try { await api(`/rooms/${rid}/scripts`, { blockId, code: program, language: l }); } finally { setBusy(false); await load(); } });
	// a program stays in the language it was written in: when Python goes away it waits, it never runs as JavaScript
	const may = (l: Language = "js") => on && (l === "js" || !pythonOff);
	// with Python switched off there is nothing to choose; a program already in Python still needs its way back
	const choice = pythonOff !== "setting" || language === "python";
	return (
		<details className="fp-fold fp-scripts">
			<summary>{p.scripts}{runs?.length ? ` (${runs.length})` : ""} <HelpTip id="scripts" lang={lang} label={p.scripts} /></summary>
			{runs === null ? null : runs.length ? (
				<ul className="fp-runs">{runs.map((r) => (
					<li key={r.scriptId} className={`fp-run fp-run--${r.result.ok ? "ok" : "bad"}`}>
						<ScriptResultView p={p} r={r} />
						{canWrite && may(r.language) ? <Act label={`${p.scriptAgain}: script:${r.scriptId}`} tip="runscript" lang={lang} disabled={busy} onClick={() => void run(r.code, r.language)}>{p.scriptAgain}</Act> : null}
					</li>
				))}</ul>
			) : <p className="fp-empty">{p.scriptsEmpty}</p>}
			{canWrite ? (on ? (
				<div className="fp-scriptadd">
					{choice ? <Choice label={p.scriptLanguage} tip="scriptlanguage" lang={lang} value={language} onChange={(e) => setLanguage(e.target.value as Language)}>
						<option value="js">{languageName("js")}</option>
						<option value="python" disabled={!!pythonOff}>{languageName("python")}</option>
					</Choice> : null}
					{choice && pythonOff ? <p className="fp-meta">{p.pythonOff[pythonOff]}</p> : null}
					<Area label={choice ? p.scriptCode : `${p.scriptCode} (${languageName(language)})`} tip="runscript" lang={lang} rows={6} maxLength={8000} spellCheck={false} className="fp-programfield" placeholder={EXAMPLE[language]} value={code} onChange={(e) => setCode(e.target.value)} />
					<Act kind="primary" label={p.scriptRun} tip="runscript" lang={lang} disabled={busy || !code.trim() || !may(language)} onClick={() => void run(code, language)} />
					{busy ? <p className="fp-meta" role="status">{p.scriptBusy}</p> : null}
				</div>
			) : <p className="fp-meta">{p.scriptsOff}</p>) : null}
		</details>
	);
}

/** One run: its language, who ran it, the result or the error, what it printed and read, and the program. */
export function ScriptResultView({ p, r }: { p: Pick<PageText, "scriptBy" | "scriptReturned" | "scriptFailed" | "scriptPrinted" | "scriptRead" | "scriptProgram">; r: ScriptRunView }) {
	return (
		<>
			<div>
				<span className={"chip " + (r.result.ok ? "chip--ok" : "chip--bad")}>{r.result.ok ? p.scriptReturned : p.scriptFailed}</span>{" "}
				<code>script:{r.scriptId}</code> <span className="fp-meta">{languageName(r.language)}, {p.scriptBy(r.by, r.result.ms)}</span>
			</div>
			<pre className="fp-result">{r.result.ok ? r.result.value : r.result.error}</pre>
			{r.result.output ? <p className="fp-meta">{p.scriptPrinted}</p> : null}
			{r.result.output ? <pre className="fp-result">{r.result.output}</pre> : null}
			{r.result.reads.length ? <p className="fp-meta">{p.scriptRead}: {r.result.reads.join(", ")}</p> : null}
			<details><summary>{p.scriptProgram}</summary><pre className="fp-program">{r.code}</pre></details>
		</>
	);
}
