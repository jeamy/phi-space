"use client";
// "Ergebnis übernehmen" (docs/forum-bedienung-plan-2026-11-29.en.md, 4.4): one button at the top of the plan that
// accepts the version it names, saves it into the project folder (server/hub.ts `adopt`, under the save ID of the save
// on acceptance) and downloads it with its appendix; the answer is one line.
import { useState } from "react";
import { api } from "../lib/api.ts";
import { adoptFile, adoptTarget } from "../lib/adopt.ts";
import type { Block, RunInfo } from "../lib/forum-types.ts";
import type { Lang } from "../lib/theme.ts";
import { Act } from "./controls.tsx";
import type { PageText } from "./texts.ts";

type Answer = { version: number; table: string; saved?: { path: string; fileVersion: number }; notLinked?: true; conflict?: { path: string; gone?: true } };

/** `label`: a shorter label (the status line's). */
export function Adopt({ lang, p, rid, block, run, label }: { lang: Lang; p: PageText; rid: string; block: Block; run: RunInfo | null; label?: string }) {
	const [busy, setBusy] = useState(false), [line, setLine] = useState(""), [err, setErr] = useState("");
	const target = adoptTarget(block, run);
	if (!target) return null;
	const go = async () => {
		setBusy(true); setErr(""); setLine("");
		try {
			const r = await api<Answer>(`/rooms/${rid}/adopt`, { blockId: block.blockId, table: target.table, version: target.version });
			const file = adoptFile(block, r.version);
			const a = document.createElement("a");
			a.href = `/api/rooms/${rid}/plan/${block.blockId}.md?table=${r.table}&version=${r.version}&download=1&file=${encodeURIComponent(file)}`;
			a.download = file; document.body.appendChild(a); a.click(); a.remove();
			const where = r.saved ? p.adopt.saved(r.saved.path, r.saved.fileVersion) : r.conflict ? p.adopt.conflict(r.conflict.path, !!r.conflict.gone) : p.adopt.notLinked;
			setLine([p.adopt.accepted(r.version), where, p.adopt.downloaded].join(" · "));
		} catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
	};
	return (
		<div className="fp-adopt">
			<Act kind="primary" label={busy ? p.adopt.busy : label ? label : target.endsRun ? p.adopt.now(target.version, target.table) : p.adopt.it(target.version, target.table)} tip="adopt" lang={lang} disabled={busy} onClick={() => void go()} />
			{line ? <p className="fp-meta" role="status">{line}</p> : null}
			{err ? <p className="fp-error" role="alert">{err}</p> : null}
		</div>
	);
}
