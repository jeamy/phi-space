// The status line of a room (docs/forum-bedienung-plan-2026-11-29.en.md, 4.5): the room's state and the next step in
// plain words, and at most one action. Pure: client/forum/StatusLine.tsx shows what this returns, the tests build the
// snapshot shapes server/hub.ts sends.
import type { Answer, Block, Message, Objection, RunInfo } from "./forum-types.ts";
import { T } from "./texts.ts";
import type { Lang } from "./theme.ts";

/** What the button does: open the task form, go to the open question, show the plan, take the result over, start a
 *  run that goes on (the start form), check the models (the start form), download the accepted version, save it. */
export type StepAction = "task" | "question" | "plan" | "adopt" | "continue" | "check" | "download" | "save";
export type Step = { tone: "idle" | "work" | "ask" | "done" | "warn"; line: string; action?: StepAction; label?: string };

export type StepInput = {
	lang: Lang;
	canWrite: boolean;
	/** Models a run may use here (none: nobody allowed any). */
	models: number;
	/** The models are the person's own access, which they set up themselves. */
	own?: boolean;
	block: Block | null;
	/** The snapshot's run: the active one, or the last one that ended. */
	run: RunInfo | null;
	rollcall: Answer[];
	/** The discussion of the table shown (use-room.ts `said`). */
	messages: Message[];
	objections: Objection[];
	/** The room has a project folder. */
	linked: boolean;
};

const S = {
	de: {
		noTask: "Noch keine Aufgabe. Schreib, wofür der Plan ist.", makeTask: "Aufgabe anlegen",
		noOwn: "Noch keine eigenen Modelle: Einstellungen, „Mein Modellzugang“.",
		noModels: "Keine Modelle frei; eine Administratorin schaltet sie frei.",
		asked: (who: string, what: string) => `Wartet auf deine Antwort: ${who} fragt: „${what}“`, toQuestion: "Zur Frage",
		busy: "Die KIs arbeiten", askedN: (n: number) => `${n} ${n === 1 ? "Frage" : "Fragen"} an dich`,
		endBudgetNone: "Lauf endete: Budget verbraucht, bevor ein Dokument fertig war. Erhöhe das Budget, etwa auf 1.000.000 Tokens und ca. 5 $, und arbeite weiter.",
		rollcall: (n: number, of: number) => `Appell: ${n} von ${of} Modellen da.`,
		review: (r: number, a: number, of: number, at: string) => `Abstimmung Runde ${r}: ${a} von ${of} dafür${at ? `, Einwände bei ${at}` : ""}.`,
		revise: (r: number, open: number, at: string) => `Überarbeitung Runde ${r}: ${open} Einw${open === 1 ? "and" : "ände"} offen${at ? ` (${at})` : ""}.`,
		working: (phase: string, r: number) => `Lauf: ${phase}${r ? `, Runde ${r}` : ""}.`, toPlan: "Zum Plan",
		endBudget: (v: number) => `Lauf endete: Budget erreicht, Fassung ${v} liegt vor. Übernehmen?`,
		endRounds: (n: number, v: number) => `Lauf endete: keine Mehrheit in ${n} Runde${n === 1 ? "" : "n"}, Fassung ${v} liegt vor.`, goOn: "Weiterarbeiten",
		endModels: (n: number, note: string) => `Lauf endete: nur ${n} Modell${n === 1 ? "" : "e"} antwortete${n === 1 ? "" : "n"}${note ? ` (${note})` : ""}.`, check: "Modelle prüfen",
		endOther: (why: string, v: number) => `Lauf endete: ${why}${v ? `, Fassung ${v} liegt vor` : ""}.`,
		saved: (v: number, path: string) => `Fassung ${v} angenommen, gespeichert als ${path}.`, download: "Herunterladen",
		notSaved: (v: number) => `Fassung ${v} angenommen, noch nicht im Projektordner.`, save: "Speichern",
		accepted: (v: number) => `Fassung ${v} angenommen.`,
		draft: (v: number) => `Fassung ${v} liegt vor, noch nicht angenommen.`, adopt: "Ergebnis übernehmen",
		start: "Die Aufgabe steht. Wähle die Modelle und starte einen Lauf.", toStart: "Lauf starten",
		viewer: "Du siehst zu.",
	},
	en: {
		noTask: "No task yet. Write what the plan is for.", makeTask: "Create the task",
		noOwn: "No models of your own yet: Settings, \"My model access\".",
		noModels: "No models allowed; an administrator allows them.",
		asked: (who: string, what: string) => `Waiting for your answer: ${who} asks: "${what}"`, toQuestion: "To the question",
		busy: "The models are at work", askedN: (n: number) => `${n} question${n === 1 ? "" : "s"} for you`,
		endBudgetNone: "The run ended: budget used up before a document was done. Raise the budget, to about 1,000,000 tokens and about $5, and work on.",
		rollcall: (n: number, of: number) => `Roll call: ${n} of ${of} models here.`,
		review: (r: number, a: number, of: number, at: string) => `Ballots round ${r}: ${a} of ${of} for it${at ? `, objections at ${at}` : ""}.`,
		revise: (r: number, open: number, at: string) => `Revision round ${r}: ${open} objection${open === 1 ? "" : "s"} open${at ? ` (${at})` : ""}.`,
		working: (phase: string, r: number) => `Run: ${phase}${r ? `, round ${r}` : ""}.`, toPlan: "To the plan",
		endBudget: (v: number) => `The run ended: budget reached, version ${v} is there. Take it over?`,
		endRounds: (n: number, v: number) => `The run ended: no majority in ${n} round${n === 1 ? "" : "s"}, version ${v} is there.`, goOn: "Work on",
		endModels: (n: number, note: string) => `The run ended: only ${n} model${n === 1 ? "" : "s"} answered${note ? ` (${note})` : ""}.`, check: "Check the models",
		endOther: (why: string, v: number) => `The run ended: ${why}${v ? `, version ${v} is there` : ""}.`,
		saved: (v: number, path: string) => `Version ${v} accepted, saved as ${path}.`, download: "Download",
		notSaved: (v: number) => `Version ${v} accepted, not in the project folder yet.`, save: "Save",
		accepted: (v: number) => `Version ${v} accepted.`,
		draft: (v: number) => `Version ${v} is there, not accepted yet.`, adopt: "Take the result over",
		start: "The task is set. Choose the models and start a run.", toStart: "Start a run",
		viewer: "You are watching.",
	},
} as const;

const cut = (s: string, n: number) => { const one = s.replace(/\s+/g, " ").trim(); return one.length > n ? `${one.slice(0, n - 1)}…` : one; };

/** The questions to the person nobody answered yet, oldest first (panes.tsx shows each as "Frage an dich"). */
export function openQuestions(messages: Message[]): Message[] {
	return messages.filter((m) => m.kind === "question" && m.to === "person" && m.thread === m.msgId
		&& !messages.some((x) => x.thread === m.msgId && x.msgId !== m.msgId && x.model === "human")).sort((a, b) => a.ts - b.ts);
}

/** The first question to the person nobody answered yet. */
export const openQuestion = (messages: Message[]): Message | null => openQuestions(messages)[0] ?? null;

/** The sections open objections stand at, by their headings (at most three). */
function objectedAt(block: Block, objections: Objection[]): { open: number; at: string } {
	const open = objections.filter((o) => o.state === "open");
	const titles = [...new Set(open.map((o) => block.doc?.sections.find((x) => x.sectionId === o.sectionId)?.title ?? o.sectionId))];
	return { open: open.length, at: titles.slice(0, 3).join(", ") + (titles.length > 3 ? " …" : "") };
}

/** The heading of the start form's fold while a run is going ("Lauf · Abstimmung Runde 2"), else null. */
export function runHeading(lang: Lang, run: RunInfo | null, blockId: string | undefined): string | null {
	if (!run?.active || run.blockId !== blockId) return null;
	const phase = T[lang].phase[run.phase] ?? run.phase, r = run.round ?? 0;
	return `${lang === "de" ? "Lauf" : "Run"} · ${phase}${r ? ` ${lang === "de" ? "Runde" : "round"} ${r}` : ""}`;
}

/** What a run has used so far against its budget: tokens, and dollars where it cost any or the budget names them
 *  ("Budget 41.200 von 100.000 Tokens, 0,24 $ von 5,00 $"). */
export function spent(lang: Lang, run: RunInfo): string {
	const de = lang === "de", of = de ? "von" : "of";
	const n = (x: number, d = 0) => x.toLocaleString(de ? "de-DE" : "en-US", { maximumFractionDigits: d, minimumFractionDigits: d });
	const usd = (x: number) => (de ? `${n(x, 2)} $` : `$${n(x, 2)}`);
	const tok = `${n(run.usage.tokens)}${run.budget.tokens ? ` ${of} ${n(run.budget.tokens)}` : ""} ${de ? "Tokens" : "tokens"}`;
	const cost = run.budget.usd || run.usage.costUsd ? `, ${usd(run.usage.costUsd)}${run.budget.usd ? ` ${of} ${usd(run.budget.usd)}` : ""}` : "";
	return `${de ? "Budget" : "budget"} ${tok}${cost}`;
}

export function nextStep(o: StepInput): Step {
	const s = S[o.lang], b = o.block, act = <A extends StepAction>(a: A, label: string) => (o.canWrite ? { action: a, label } : {});
	if (!b) return o.canWrite ? { tone: "idle", line: s.noTask, action: "task", label: s.makeTask } : { tone: "idle", line: s.viewer };
	if (!o.models) return { tone: "warn", line: o.own ? s.noOwn : s.noModels };
	const run = o.run && o.run.blockId === b.blockId ? o.run : null;
	const alias = (m: string) => run?.aliases[m] ?? m;
	const qs = o.canWrite ? openQuestions(o.messages) : [], q = qs[0];
	// a run going on: the models work on by themselves, also while questions to the person are open (they are listed
	// above the room, client/forum/OpenQuestions.tsx); the line says both
	if (run?.active) {
		const r = run.round ?? 0, money = spent(o.lang, run), work = (said: string, plan = true): Step => {
			const line = `${s.busy} · ${said.replace(/\.$/, "")} · ${money}`;
			return qs.length ? { tone: "ask", line: `${line} · ${s.askedN(qs.length)}`, action: "question", label: s.toQuestion }
				: { tone: "work", line, ...(plan ? { action: "plan" as const, label: s.toPlan } : {}) };
		};
		if (run.phase === "rollcall") {
			const here = new Set(o.rollcall.filter((a) => a.runId === run.runId).map((a) => a.model)).size;
			return work(s.rollcall(here, run.models.length), false);
		}
		const obj = objectedAt(b, o.objections);
		if (run.phase === "review" && run.ballots) return work(s.review(run.ballots.round, run.ballots.approve, run.ballots.of, obj.at));
		if (run.phase === "revise") return work(s.revise(r, obj.open, obj.at));
		return work(s.working(T[o.lang].phase[run.phase] ?? run.phase, r));
	}
	// no run: a question to the person comes first
	if (q) return { tone: "ask", line: s.asked(alias(q.model), cut(q.text, 80)), action: "question", label: s.toQuestion };
	// accepted: what the person does with it
	if (b.accepted) {
		const v = b.accepted.version, saved = b.saved && b.saved.docVersion === v ? b.saved : null;
		if (saved) return { tone: "done", line: s.saved(v, saved.path.split("/").at(-1)!), ...act("download", s.download) };
		if (o.linked) return { tone: "done", line: s.notSaved(v), ...act("save", s.save) };
		return { tone: "done", line: s.accepted(v), ...act("download", s.download) };
	}
	const version = b.result?.version ?? b.heads[b.table] ?? 0;
	if (run?.ended) {
		if (run.ended === "budget" && version) return { tone: "warn", line: s.endBudget(version), ...act("adopt", s.adopt) };
		if (run.ended === "budget") return { tone: "warn", line: s.endBudgetNone, ...act("continue", s.goOn) };
		if (run.ended === "rounds") return { tone: "warn", line: s.endRounds((run.roundsBefore ?? 0) + (run.round ?? 0), version), ...act("continue", s.goOn) };
		if (run.ended === "models") {
			const here = new Set(o.rollcall.filter((a) => a.runId === run.runId).map((a) => a.model)).size;
			return { tone: "warn", line: s.endModels(here, cut(run.note ?? "", 80)), ...act("check", s.check) };
		}
		return { tone: "warn", line: s.endOther(T[o.lang].endedBy[run.ended] ?? run.ended, version), ...(version ? act("adopt", s.adopt) : act("continue", s.goOn)) };
	}
	if (version) return { tone: "idle", line: s.draft(version), ...act("adopt", s.adopt) };
	return o.canWrite ? { tone: "idle", line: s.start, action: "continue", label: s.toStart } : { tone: "idle", line: s.viewer };
}
