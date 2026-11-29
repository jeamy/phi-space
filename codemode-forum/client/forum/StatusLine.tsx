"use client";
// The room's status line in its bar (docs/forum-bedienung-plan-2026-11-29.en.md, 4.5): what client/lib/next-step.ts
// says, and its one button. Shown on every pane, also on a phone.
import { adoptFile } from "../lib/adopt.ts";
import type { Step } from "../lib/next-step.ts";
import type { Block, RunInfo } from "../lib/forum-types.ts";
import type { Lang } from "../lib/theme.ts";
import { Act } from "./controls.tsx";
import { Adopt } from "./Adopt.tsx";
import type { PageText } from "./texts.ts";

type Pane = "files" | "table" | "plan";

/** Shows a pane, then opens the fold `id` in it (or focuses `focus`) and scrolls to it. */
function goTo(pane: Pane, o: { fold?: string; focus?: string } = {}) {
	if (location.hash !== `#${pane}`) location.hash = pane;
	setTimeout(() => {
		const el = o.fold ? document.getElementById(o.fold) : o.focus ? document.querySelector<HTMLElement>(o.focus) : null;
		if (el instanceof HTMLDetailsElement) el.open = true;
		el?.scrollIntoView({ block: "center", behavior: "smooth" });
		if (o.focus) el?.focus();
	}, 60);
}

export function StatusLine({ lang, p, step, rid, block, run }: { lang: Lang; p: PageText; step: Step; rid: string; block: Block | null; run: RunInfo | null }) {
	const a = step.action, label = step.label ?? "";
	const button = !a ? null
		: a === "adopt" && block ? <Adopt lang={lang} p={p} rid={rid} block={block} run={run} label={label} />
		: a === "download" && block?.accepted ? <a className="toplink toplink--primary" href={`/api/rooms/${rid}/plan/${block.blockId}.md?table=${block.result?.table ?? block.table}&version=${block.accepted.version}&download=1&file=${encodeURIComponent(adoptFile(block, block.accepted.version))}`} download={adoptFile(block, block.accepted.version)}>{label}</a>
		: <Act kind="primary" label={label} tip="status" lang={lang} onClick={() => {
			if (a === "task") goTo("table", { fold: "fp-newtask" });
			else if (a === "question") goTo("table", { focus: ".talk__thread.is-open input" });
			else if (a === "plan") goTo("plan");
			else if (a === "save") goTo("plan", { fold: "fp-save" });
			else goTo("table", { fold: "fp-startrun" });
		}} />;
	return (
		<div className={`fp-status fp-status--${step.tone}`} role="status" aria-live="polite">
			<span className="fp-status__line">{step.line}</span>
			{button}
		</div>
	);
}
