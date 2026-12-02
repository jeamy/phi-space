"use client";
// The questions to the person nobody answered yet, listed in the room's bar: each a link that shows its table's
// discussion and goes to the question's answer field. After an answer the page comes back here while others are open
// (client/panes.tsx `answer`). The run does not wait for them: it works on, and an answer reaches every later call.
import type { Message, Table } from "../lib/forum-types.ts";
import type { Lang } from "../lib/theme.ts";
import { HelpTip } from "../HelpTip.tsx";

export type OpenQ = { q: Message; table: Table };

const W = {
	de: { title: (n: number) => `${n} ${n === 1 ? "offene Frage" : "offene Fragen"} an dich`, table: (x: Table) => `Tisch ${x}`, note: "Die KIs arbeiten weiter; deine Antwort lesen sie beim nächsten Schritt." },
	en: { title: (n: number) => `${n} open question${n === 1 ? "" : "s"} for you`, table: (x: Table) => `table ${x}`, note: "The models work on; they read your answer at their next step." },
} as const;

/** Shows the question's table, then the discussion pane, and puts the cursor into its answer field. */
export function goToQuestion(msgId: string, table: Table, show: (t: Table) => void): void {
	show(table);
	if (location.hash !== "#table") location.hash = "table";
	let tries = 0;
	const find = () => {
		const el = document.getElementById(`q-${msgId}`);
		if (!el) { if (++tries < 20) setTimeout(find, 100); return; }
		el.scrollIntoView({ block: "center", behavior: "smooth" });
		el.querySelector<HTMLInputElement>("input")?.focus({ preventScroll: true });
	};
	setTimeout(find, 60);
}

/** After an answer to `answered`: back to the list when another question is open. */
export function backToQuestions(answered: string): void {
	setTimeout(() => {
		const list = document.getElementById("fp-questions");
		if (list?.querySelector(`[data-q]:not([data-q="${CSS.escape(answered)}"])`)) list.scrollIntoView({ block: "start", behavior: "smooth" });
	}, 250);
}

export function OpenQuestions({ lang, open, who, both, show }: { lang: Lang; open: OpenQ[]; who: (m: Message) => string; both: boolean; show: (t: Table) => void }) {
	if (!open.length) return null;
	const w = W[lang];
	return (
		<nav className="fp-questions" id="fp-questions" aria-label={w.title(open.length)}>
			<b>{w.title(open.length)}</b> <HelpTip id="answer" lang={lang} label={w.title(open.length)} />
			<ol>
				{open.map(({ q, table }) => (
					<li key={q.msgId} data-q={q.msgId}>
						<a href={`#q-${q.msgId}`} onClick={(e) => { e.preventDefault(); goToQuestion(q.msgId, table, show); }}>
							<span className="fp-meta">{who(q)}{both ? ` · ${w.table(table)}` : ""}:</span> {q.text.length > 140 ? `${q.text.slice(0, 139)}…` : q.text}
						</a>
					</li>
				))}
			</ol>
			<p className="fp-meta">{w.note}</p>
		</nav>
	);
}
