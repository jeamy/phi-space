// The status line (docs/forum-bedienung-plan-2026-11-29.en.md, 4.5): one case for each row of its table, built from
// snapshot shapes as server/hub.ts sends them; a question to the person outranks a running ballot; a viewer gets the
// line without a button; the start form's heading while a run is going.
import test from "node:test";
import assert from "node:assert/strict";
import { nextStep, openQuestion, runHeading, type StepInput } from "../client/lib/next-step.ts";
import { T } from "../client/lib/texts.ts";
import type { Answer, Block, Message, Objection, RunInfo } from "../client/lib/forum-types.ts";

const block = (o: Partial<Block> = {}): Block => ({
	blockId: "b1", table: "B", heads: { B: 44 }, result: null, accepted: null, saved: null, brief: "Plan the sky app for a time and place.", lang: "de", outline: [], criteria: [], ts: 1, sources: [],
	talk: { messages: 0, decisions: 0, forPerson: 0 },
	doc: { table: "B", version: 44, versions: 44, bytes: 900, sections: [{ sectionId: "s1", rev: 2, title: "Ziel", hash: "h1", bytes: 100, author: "agent-0", model: "fake/alpha" }, { sectionId: "s3", rev: 3, title: "Risiken", hash: "h3", bytes: 100, author: "agent-1", model: "fake/beta" }] as never, check: { ok: true, failures: [] } as never },
	...o,
});
const run = (o: Partial<RunInfo> = {}): RunInfo => ({
	active: true, runId: "r1", blockId: "b1", table: "B", models: ["fake/alpha", "fake/beta", "fake/gamma"], perModel: 1, aliases: { "fake/alpha": "M1", "fake/beta": "M2", "fake/gamma": "M3" },
	phase: "draft", items: { open: 1, done: 3 }, usage: { tokens: 1000, costUsd: 0.01 }, budget: { tokens: 200_000 }, ...o,
});
const msg = (o: Partial<Message>): Message => ({ msgId: "m1", thread: "m1", kind: "note", author: "agent-1", model: "fake/beta", text: "", ts: 1, ...o });
const obj = (o: Partial<Objection>): Objection => ({ objId: "o1", sectionId: "s3", defect: "vague", fix: "name it", model: "fake/alpha", round: 2, state: "open", ...o });
const answer = (model: string): Answer => ({ runId: "r1", model, alias: "", agent: 0, text: "here", ts: 1 });
const input = (o: Partial<StepInput>): StepInput => ({ lang: "de", canWrite: true, models: 3, block: block(), run: null, rollcall: [], messages: [], objections: [], linked: true, ...o });
const QUESTION = msg({ msgId: "q1", thread: "q1", kind: "question", to: "person", text: "Für welche Zielgruppe ist die App gedacht?" });

test("every row of the table: the line and the button", () => {
	const rows: Array<[string, StepInput, string, string | undefined]> = [
		["no task", input({ block: null }), "Noch keine Aufgabe. Schreib, wofür der Plan ist.", "task"],
		["no model allowed", input({ models: 0 }), "Keine Modelle frei; eine Administratorin schaltet sie frei.", undefined],
		["a question to the person during a run", input({ run: run({ phase: "discuss" }), messages: [QUESTION] }), "Die KIs arbeiten · Lauf: Diskussion · Budget 1.000 von 200.000 Tokens, 0,01 $ · 1 Frage an dich", "question"],
		["a question to the person, the run ended", input({ run: run({ active: false, ended: "rounds" }), messages: [QUESTION] }), "Wartet auf deine Antwort: M2 fragt: „Für welche Zielgruppe ist die App gedacht?“", "question"],
		["roll call", input({ run: run({ phase: "rollcall" }), rollcall: [answer("fake/alpha"), answer("fake/beta"), answer("fake/beta")] }), "Die KIs arbeiten · Appell: 2 von 3 Modellen da · Budget 1.000 von 200.000 Tokens, 0,01 $", undefined],
		["ballots", input({ run: run({ phase: "review", round: 2, ballots: { round: 2, approve: 1, of: 3 } }), objections: [obj({}), obj({ objId: "o2", state: "resolved", sectionId: "s1" })] }), "Die KIs arbeiten · Abstimmung Runde 2: 1 von 3 dafür, Einwände bei Risiken · Budget 1.000 von 200.000 Tokens, 0,01 $", "plan"],
		["revision", input({ run: run({ phase: "revise", round: 2 }), objections: [obj({}), obj({ objId: "o2" }), obj({ objId: "o3", sectionId: "s1" })] }), "Die KIs arbeiten · Überarbeitung Runde 2: 3 Einwände offen (Risiken, Ziel) · Budget 1.000 von 200.000 Tokens, 0,01 $", "plan"],
		["ended at the budget", input({ run: run({ active: false, ended: "budget" }) }), "Lauf endete: Budget erreicht, Fassung 44 liegt vor. Übernehmen?", "adopt"],
		["ended at the budget, no document yet", input({ block: block({ heads: {}, doc: null }), run: run({ active: false, ended: "budget" }) }), "Lauf endete: Budget verbraucht, bevor ein Dokument fertig war. Erhöhe das Budget, etwa auf 1.000.000 Tokens und ca. 5 $, und arbeite weiter.", "continue"],
		["ended without a majority", input({ run: run({ active: false, ended: "rounds", round: 2, roundsBefore: 2 }) }), "Lauf endete: keine Mehrheit in 4 Runden, Fassung 44 liegt vor.", "continue"],
		["ended, too few models", input({ run: run({ active: false, ended: "models", note: "M3: Kontingent aufgebraucht" }), rollcall: [answer("fake/alpha"), answer("fake/beta")] }), "Lauf endete: nur 2 Modelle antworteten (M3: Kontingent aufgebraucht).", "check"],
		["accepted, saved", input({ block: block({ accepted: { version: 44, by: "person", approvals: [], of: 0 }, saved: { workspace: "sky", path: "plan/plan.md", fileVersion: 3, docVersion: 44, table: "B", by: "lea", ts: 2 } }) }), "Fassung 44 angenommen, gespeichert als plan.md.", "download"],
		["accepted, not saved", input({ block: block({ accepted: { version: 44, by: "majority", approvals: ["fake/alpha", "fake/beta"], of: 3 } }) }), "Fassung 44 angenommen, noch nicht im Projektordner.", "save"],
	];
	for (const [what, i, line, action] of rows) {
		const s = nextStep(i);
		assert.deepEqual([s.line, s.action], [line, action], what);
		if (action) assert.ok(s.label, `${what}: the button has a label`);
	}
});

test("a question to the person outranks a running ballot; an answered one does not", () => {
	const ballots = run({ phase: "review", round: 2, ballots: { round: 2, approve: 1, of: 3 } });
	assert.equal(nextStep(input({ run: ballots, messages: [QUESTION] })).action, "question");
	const answered = [QUESTION, msg({ msgId: "a1", thread: "q1", kind: "answer", model: "human", author: "lea", text: "Familien." })];
	assert.equal(openQuestion(answered), null);
	assert.equal(nextStep(input({ run: ballots, messages: answered })).action, "plan");
});

test("a viewer gets the line without a button; a run on another task is not this one's; English", () => {
	assert.equal(nextStep(input({ canWrite: false, run: run({ active: false, ended: "budget" }) })).action, undefined);
	assert.equal(nextStep(input({ canWrite: false, block: null })).action, undefined);
	// the question is the person's to answer: a viewer is not sent to it
	assert.notEqual(nextStep(input({ canWrite: false, run: run({ phase: "discuss" }), messages: [QUESTION] })).action, "question");
	assert.equal(nextStep(input({ run: run({ blockId: "other", phase: "review" }) })).line, "Fassung 44 liegt vor, noch nicht angenommen.");
	assert.equal(nextStep(input({ lang: "en", run: run({ active: false, ended: "budget" }) })).line, "The run ended: budget reached, version 44 is there. Take it over?");
});

test("the start form's heading follows the run", () => {
	assert.equal(runHeading("de", run({ phase: "review", round: 2 }), "b1"), "Lauf · Abstimmung Runde 2");
	assert.equal(runHeading("en", run({ phase: "review", round: 2 }), "b1"), `Run · ${T.en.phase.review} round 2`);
	assert.equal(runHeading("de", run({ active: false }), "b1"), null);
	assert.equal(runHeading("de", run({}), "other"), null);
});
