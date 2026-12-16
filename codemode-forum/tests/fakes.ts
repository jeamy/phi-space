// The fake models of the tests, loaded by the model process (FORUM_LLM_MODULE, FORUM_TEST=1) and picked by room: every
// test runs in a room of its own, and the room's name up to the first "-" names the scenario. They talk to the test
// only through the space: what they saw goes into FakeCall entries (`log`), and a model that must hang until the test
// says so waits for a FakeGate entry.
import { createHash } from "node:crypto";
import type { SpaceLike } from "phi-spaces";
import type { LlmCall } from "../server/calls.ts";
import { callSignal, type TextAnswer, type TextCall } from "../server/llm.ts";
import { FOUND, MEMORY } from "./search-fake.ts";

type Log = (e: Record<string, unknown>) => Promise<void>;
type Team = { text: (c: TextCall, call: LlmCall) => Promise<TextAnswer> };

export const MODELS = ["fake/alpha", "fake/beta", "fake/gamma", "fake/delta"];
/** The models of the stack (a test may name its own: FORUM_FAKE_MODELS), else all of the fake ones. */
export async function models(): Promise<string[]> { const own = (process.env.FORUM_FAKE_MODELS ?? "").split(",").filter(Boolean); return own.length ? own : MODELS; }

/** The fake models that take pictures (FORUM_FAKE_IMAGE_MODELS names others; "none": no model takes them). */
export async function imageModels(): Promise<string[]> { const own = process.env.FORUM_FAKE_IMAGE_MODELS; return own === "none" ? [] : own ? own.split(",").filter(Boolean) : ["fake/alpha"]; }

/** A client's single call (direct.ts): what it got, so a test can see the prompt and the pictures arrived; a ranking
 *  call of transitsieve's arm B (its group or merge prompt) gets an answer in the JSON it asks for, each signal scored
 *  by a hash of its name, the two reference cases it names at 95 and 5 (codemode-forum/tests/transit-harness.ts). */
const direct = (c: TextCall) => {
	const pids = [...c.user.matchAll(/^Signal ([A-Z]{5}-\d{1,2}):/gm)].map((m) => m[1]!);
	const refs = /(\S+) is a clear planet transit and (\S+) is a clear false positive/.exec(c.user);
	const score = (p: string) => (p === refs?.[1] ? 95 : p === refs?.[2] ? 5 : 10 + (parseInt(createHash("sha256").update(p).digest("hex").slice(0, 6), 16) % 80));
	const ranked = [...pids].sort((a, b) => score(b) - score(a) || a.localeCompare(b));
	if (pids.length && c.user.includes('{"signals"')) return { text: JSON.stringify({ signals: pids.map((p) => ({ signal: p, score: score(p), rank: ranked.indexOf(p) + 1 })) }), model: c.model, usage: use(3000, 0.004) };
	if (pids.length && c.user.includes('{"order"')) return { text: JSON.stringify({ order: ranked }), model: c.model, usage: use(3000, 0.004) };
	return { text: JSON.stringify({ system: c.system, prompt: c.user, pictures: (c.images ?? []).map((x) => createHash("sha256").update(Buffer.from(x.data, "base64")).digest("hex")) }), model: c.model, usage: use(3000, 0.004) };
};
/** List prices of fake models, blended dollars per million tokens (FORUM_FAKE_PRICES="fake/alpha=1,…"; none by default). */
export async function prices(): Promise<Record<string, number>> { return Object.fromEntries((process.env.FORUM_FAKE_PRICES ?? "").split(",").filter(Boolean).map((x) => { const [l, v] = x.split("="); return [l!, Number(v)]; })); }
/** Fake models whose access stands for a subscription's sign-in (FORUM_FAKE_SUBSCRIPTIONS; none by default). */
export async function subscriptions(): Promise<string[]> { return (process.env.FORUM_FAKE_SUBSCRIPTIONS ?? "").split(",").filter(Boolean); }

export const use = (total: number, costUsd: number) => ({ input: total - 20, output: 20, cacheRead: 0, cacheWrite: 0, total, costUsd });
/** Waits until the test writes the room's FakeGate; like a real call it ends when its run is stopped (callSignal). */
const gate = async (space: SpaceLike, session: string) => {
	const signal = callSignal();
	while (!(await space.readIfExists({ type: "FakeGate", fields: { session } }, 500))) signal?.throwIfAborted();
};

const here = (c: TextCall) => ({ text: `${c.model} is here.`, model: c.model, usage: use(100, 0.01) });
/** The outline the fakes propose, and a section's body: it names the section and who wrote it. */
export const OUTLINE = ["Goal", "Steps", "Risks"];
const outline = (c: TextCall) => ({ text: OUTLINE.map((h) => `## ${h}\nWhat ${h.toLowerCase()} must say.`).join("\n\n"), model: c.model, usage: use(400, 0.04) });
const sectionOf = (c: TextCall) => /Write the section "([^"]+)"/.exec(c.user)?.[1] ?? "?";
/** A section's body; the one about the way names the plan's phase and how it is verified, as the checker asks. */
export const PHASE = "\n\nPhase 1: do it. Verified by a test that can fail.";
const draft = (c: TextCall) => ({ text: `The ${sectionOf(c).toLowerCase()} of the plan, written by ${c.model}.${/^(steps|weg)$/i.test(sectionOf(c)) ? PHASE : ""}`, model: c.model, usage: use(1000, 0.1) });
/** The section a revision is asked for, as the prompt shows it: a reviser that hands this back leaves it as it is. */
const asItIs = (c: TextCall) => /The section "[^"]+" as it is now:\n"""\n([\s\S]*?)\n"""/.exec(c.user)?.[1] ?? draft(c).text;
export const SLOPPY = "Phase 1: rewrite `missing.md`.\n\nPhase 2: ship it. Verified by a test.\n\n> `README.md`: a line that is not there\n\nSee [the goal](#goals).";
/** A kickoff without messages (150 tokens), and a reply that answers every question and agrees to every proposal it
 *  is asked about (250 tokens). */
const kickoff = (c: TextCall, messages: string[] = []) => ({ text: ["UNDERSTANDING", `${c.model} understands the brief.`, ...(messages.length ? ["MESSAGES", ...messages] : [])].join("\n"), model: c.model, usage: use(150, 0.015) });
const owedIn = (c: TextCall) => [...(c.user.split("You owe the table a reply to these:")[1] ?? "").matchAll(/^#([0-9a-f]{4}) (question|proposal)/gm)].map((m) => ({ id: m[1]!, kind: m[2]! }));
const reply = (c: TextCall, stance = "agree") => ({ text: owedIn(c).map((o) => (o.kind === "question" ? `answer #${o.id}: The answer of ${c.model}.` : `${stance} #${o.id}: Says ${c.model}.`)).join("\n"), model: c.model, usage: use(250, 0.025) });
/** Table B: a pick of the first outline offered (120 tokens), a review without objections (600), and a revision that
 *  says it is one. */
const pick = (c: TextCall, of = /Outline by (M\d+):/.exec(c.user)?.[1]) => ({ text: `PICK ${of}: It is the clearest.`, model: c.model, usage: use(120, 0.012) });
/** A ballot (600 tokens). It approves with words that are in every fake section ("of the plan, written"), or rejects
 *  with `objections`; `confirm` says what became of the model's own earlier objections (default: resolved, when it
 *  approves; nothing when it rejects). */
export const QUOTE = "of the plan, written";
const roundOf = (c: TextCall) => Number(/This is round (\d+) of the ballots/.exec(c.user)?.[1] ?? 1);
const ownIn = (c: TextCall) => [...(c.user.split("Your own earlier objections.")[1]?.split("\n\n")[0] ?? "").matchAll(/^#(o[0-9a-f]+) on /gm)].map((m) => m[1]!);
const review = (c: TextCall, objections: string[] = [], o: { confirm?: "resolved" | "not resolved: it is still wrong" | "withdrawn"; quote?: string; messages?: string[] } = {}) => {
	const n = (c.user.match(/^\d+ met: "<words of the plan>"/gm) ?? []).length, own = ownIn(c), approve = !objections.length && !(o.confirm ?? "").startsWith("not");
	const confirm = o.confirm ?? (approve ? "resolved" : undefined);
	return { text: [`BALLOT: ${approve ? "APPROVE" : "REJECT"}`, "CRITERIA", ...Array.from({ length: n }, (_, i) => (approve || i > 0 ? `${i + 1} met: "${o.quote ?? QUOTE}"` : `${i + 1} not met: see my objection`)), ...(own.length && confirm ? ["CONFIRM", ...own.map((id) => `#${id} ${confirm}`)] : []), ...(objections.length ? ["OBJECTIONS", ...objections] : []), ...(o.messages ? ["MESSAGES", ...o.messages] : [])].join("\n"), model: c.model, usage: use(600, 0.06) };
};
const revised = (c: TextCall) => { const d = draft(c); return { ...d, text: `${d.text}\n\nRevised by ${c.model}: the target is 256.` }; };
/** Table A: a turn (500 tokens) with these objections, or none. */
const turn = (c: TextCall, objections: string[] = [], messages: string[] = []) => ({ text: [...(objections.length ? objections : ["NO OBJECTIONS"]), ...(messages.length ? ["MESSAGES", ...messages] : [])].join("\n"), model: c.model, usage: use(500, 0.05) });
const turnRound = (c: TextCall) => Number(/It is your turn at the table \(round (\d+)\)/.exec(c.user)?.[1] ?? 1);
/** A run with both tables: a blind comparison (700 tokens) that prefers `prefer` on every criterion and names one
 *  thing each document does better. */
const compare = (c: TextCall, prefer: "X" | "Y" = "X") => {
	const n = (c.user.match(/^\d+ X: <why>/gm) ?? []).length;
	return { text: [`PREFER: ${prefer}`, "CRITERIA", ...Array.from({ length: n }, (_, i) => `${i + 1} ${prefer}: It is the clearer one.`), "BETTER", 'better Y: It names the phase and how it is verified. | from: "Steps" | into: "Steps"', 'better X: It says what is left out. | from: "Goal" | into: "Goal"', 'better X: no such section | from: "Nowhere" | into: "Goal"'].join("\n"), model: c.model, usage: use(700, 0.07) };
};
const answer = (c: TextCall, call: LlmCall) => (call.kind === "ping" ? { text: "OK", model: c.model, usage: use(10, 0.001) } : call.kind === "direct" ? direct(c) : call.kind === "rollcall" ? here(c) : call.kind === "compare" ? compare(c) : call.kind === "turn" ? turn(c) : call.kind === "kickoff" ? kickoff(c) : call.kind === "reply" ? reply(c) : call.kind === "outline" ? outline(c) : call.kind === "pick" ? pick(c) : call.kind === "review" ? review(c) : call.kind === "revise" ? revised(c) : draft(c));
/** Table B: the outline each model proposes, and the one all of them prefer (alpha's). */
const OUTLINES: Record<string, string[]> = { "fake/alpha": OUTLINE, "fake/beta": ["Aim", "Way", "Dangers"], "fake/gamma": ["First", "Second", "Third"] };
const proposal = (c: TextCall) => ({ text: (OUTLINES[c.model] ?? OUTLINE).map((h) => `## ${h}\nWhat ${h.toLowerCase()} must say.`).join("\n\n"), model: c.model, usage: use(400, 0.04) });
const pickGoal = (c: TextCall) => pick(c, /Outline by (M\d+):\n## Goal/.exec(c.user)?.[1] ?? /Outline by (M\d+):/.exec(c.user)?.[1]);
const OBJECT_GOAL = 'objection on "Goal": It does not name the target value. | fix: Name 256 as the target. | quote: "The goal of the plan"';
const OBJECT_WHY = 'objection on "goal": It gives no reason. | fix: Say why 256.';
/** The table-B scenarios: outlines of their own, alpha's picked; `ballot` says what a model answers in a round (null:
 *  it approves and confirms what was taken up). `hold`: the revision waits at the gate. */
type BallotOf = (model: string, round: number, c: TextCall) => ReturnType<typeof review> | null;
const tableB = (ballot: BallotOf, o: { hold?: boolean; revise?: (c: TextCall) => ReturnType<typeof draft> } = {}) => (s: string, space: SpaceLike, log: Log): Team => ({ text: async (c, call) => {
	await log({ model: c.model, kind: call.kind, callId: call.callId, prompt: c.user, ...(call.kind === "review" ? { round: roundOf(c) } : {}) });
	if (o.hold && call.kind === "revise") await gate(space, s);
	if (call.kind === "review") return ballot(c.model, roundOf(c), c) ?? review(c);
	return call.kind === "outline" ? proposal(c) : call.kind === "pick" ? pickGoal(c) : call.kind === "revise" && o.revise ? o.revise(c) : answer(c, call);
} });
/** The table-A scenarios, by the models' names at the table (the order of the turns; drawn anew for every run):
 *  `objects` says what a model objects to in its turn of a round (null: nothing), `ballot` what it answers in the
 *  ballots (null: it approves). `hold`: that model's turn waits at the gate; `holdRevise`: the revisions do. */
const seatOf = (c: TextCall) => /^You are (M\d+)\./.exec(c.user)?.[1] ?? "?";
const tableA = (objects: (seat: string, round: number) => string[] | null, o: { ballot?: BallotOf; hold?: string; holdRevise?: boolean } = {}) => (s: string, space: SpaceLike, log: Log): Team => ({ text: async (c, call) => {
	await log({ model: c.model, kind: call.kind, callId: call.callId, prompt: c.user, ...(call.kind === "review" ? { round: roundOf(c) } : call.kind === "turn" ? { round: turnRound(c) } : {}) });
	if ((call.kind === "turn" && o.hold === seatOf(c)) || (call.kind === "revise" && o.holdRevise)) await gate(space, s);
	if (call.kind === "turn") return turn(c, objects(seatOf(c), turnRound(c)) ?? []);
	if (call.kind === "review") return o.ballot?.(seatOf(c), roundOf(c), c) ?? review(c);
	return answer(c, call);
} });
/** The scenarios with both tables: every call is logged with its table. */
type Hook = (c: TextCall, call: LlmCall, space: SpaceLike, s: string) => Promise<ReturnType<typeof review> | null | void>;
const bothTables = (o: { ballot?: Hook; hold?: Hook; turn?: (c: TextCall) => ReturnType<typeof turn> | null } = {}) => (s: string, space: SpaceLike, log: Log): Team => ({ text: async (c, call) => {
	await log({ model: c.model, kind: call.kind, table: call.table ?? "", runId: call.runId ?? "", callId: call.callId, prompt: c.user });
	await o.hold?.(c, call, space, s);
	if (call.kind === "review") return (await o.ballot?.(c, call, space, s)) || review(c);
	if (call.kind === "turn") return o.turn?.(c) ?? turn(c);
	return answer(c, call);
} });
/** In the first round beta and gamma each object to the goal; alpha approves. */
const twoObject: BallotOf = (model, round, c) => (round === 1 && model !== "fake/alpha" ? review(c, [model === "fake/beta" ? OBJECT_GOAL : OBJECT_WHY], model === "fake/beta" ? { messages: ["note: The target value belongs in the goal."] } : {}) : null);

/** What the three models say at the kickoff of the talking scenarios: a proposal, a question to the table, a question
 *  to the person. */
const TALK: Record<string, string[]> = {
	"fake/alpha": ["proposal: Keep the tile size and scale the grid, because the art stays as it is."],
	"fake/beta": ["question: Which files hold the resolution?", "note: The README names src/world.ts."],
	"fake/gamma": ["question to person: May the save format change?"],
};

/** transitsieve's batch (its implementation plan, T8; tests/transit-harness.ts): the band's IDs as the brief lists them,
 *  the section "Ranking" with the fenced transit-ranking block in the reverse of that order, every other section
 *  without a measurement; every section carries the words the approving ballots quote. */
const BAND_IDS = /^The signals of the band, in the first screen's order: (.+)\.$/m;
const transitDraft = (c: TextCall) => {
	const section = sectionOf(c), ids = BAND_IDS.exec(c.user)?.[1]?.split(", ") ?? [];
	const first = Number(/ranks (\d+) to \d+/.exec(c.user)?.[1] ?? 11);
	const block = ["```transit-ranking", ...[...ids].reverse().map((id, i) => `${first + i} ${id}`), "```"].join("\n");
	const words = `The ${section.toLowerCase()} of the plan, written by ${c.model}.`;
	return { text: section === "Ranking" ? `${block}\n\n${words}` : words, model: c.model, usage: use(1000, 0.1) };
};
/** An approving ballot on a document: the prompt asks for "words of the document" there, which `review` does not count. */
const transitBallot = (c: TextCall) => {
	const n = (c.user.match(/^\d+ met: "<words of the document>"/gm) ?? []).length, own = ownIn(c);
	return { text: ["BALLOT: APPROVE", "CRITERIA", ...Array.from({ length: n }, (_, i) => `${i + 1} met: "${QUOTE}"`), ...(own.length ? ["CONFIRM", ...own.map((id) => `#${id} resolved`)] : [])].join("\n"), model: c.model, usage: use(600, 0.06) };
};
const scenarios: Record<string, (session: string, space: SpaceLike, log: Log) => Team> = {
	transit: (_s, _space, log) => ({ text: async (c, call) => {
		await log({ model: c.model, kind: call.kind, callId: call.callId });
		return call.kind === "draft" || call.kind === "revise" ? transitDraft(c) : call.kind === "review" ? transitBallot(c) : answer(c, call);
	} }),
	// every model answers the roll call (100 tokens and a cent each); the writer's outline has three sections (400
	// tokens), and each of its drafts costs 1000
	roll: (_s, _space, log) => ({ text: async (c, call) => { await log({ model: c.model, kind: call.kind, prompt: c.user, ...(call.sectionId ? { sectionId: call.sectionId } : {}) }); return answer(c, call); } }),
	// the models answer only once the test opens the gate (a run that is stopped, or whose processes restart, meanwhile)
	hold: (s, space, log) => ({ text: async (c, call) => { await log({ model: c.model, kind: call.kind }); await gate(space, s); return answer(c, call); } }),
	// the drafts are held at the gate; roll call and outline go through
	slow: (s, space, log) => ({ text: async (c, call) => { await log({ model: c.model, kind: call.kind }); if (call.kind === "draft") await gate(space, s); return answer(c, call); } }),
	// one model never answers properly: its call fails every time, and each failure was paid
	mute: (_s, _space, log) => ({ text: async (c, call) => {
		await log({ model: c.model, kind: call.kind });
		if (c.model === "fake/beta") throw Object.assign(new Error("empty answer"), { usage: use(50, 0.005) });
		return answer(c, call);
	} }),
	// the check of the models (tests/checks-models.test.ts): each model fails its own way, as providers say it
	lights: (_s, _space, log) => ({ text: async (c, call) => {
		await log({ model: c.model, kind: call.kind });
		if (c.model === "fake/beta") throw new Error("You exceeded your current quota, please check your plan and billing details.");
		if (c.model === "fake/gamma") throw new Error("429 Too Many Requests: Rate limit reached for requests");
		if (c.model === "fake/delta") throw new Error("Unsupported parameter: 'reasoning_effort' is not supported with this model.");
		return answer(c, call);
	} }),
	// dear answers: 3000 tokens each
	dear: (_s, _space, log) => ({ text: async (c, call) => { await log({ model: c.model, kind: call.kind }); return { ...answer(c, call), usage: use(3000, 0.3) }; } }),
	// both tables: everybody approves at both, the comparison prefers X (so two of three models table A), and the final
	// round takes over what the other document does better
	both: bothTables(),
	// the same, and after the final round's revision nobody approves any more
	keep: bothTables({ ballot: async (c) => (c.user.includes("Revised by") ? review(c, ['objection on "Risks": It names no risk of what was taken over. | fix: Name one.']) : null) }),
	// table A's drafts wait until table B has agreed; then M2 proposes in its turn to take over a section of table B
	swap: bothTables({ hold: async (c, call, space, s) => { if (call.kind === "draft" && call.table === "A") while (!(await space.count({ type: "PlanAccept", fields: { session: s, table: "B" } }))) await new Promise((r) => setTimeout(r, 100)); },
		turn: (c) => (seatOf(c) === "M2" ? turn(c, [], ['proposal: take over "Steps" into "Steps": It names the phase and how it is verified.']) : null) }),
	// table A: nobody objects in its turn, everybody approves
	turns: tableA(() => null),
	// table A: M2, the first to have the turn, objects to the goal and revises it itself; M1 and M3 object to the
	// steps in their ballots of the first round, which the first turn of the second round takes up
	around: tableA((seat, round) => (round === 1 && seat === "M2" ? [OBJECT_GOAL] : null), { ballot: (seat, round, c) => (round === 1 && seat !== "M2" ? review(c, ['objection on "Steps": Phase 1 is too coarse. | fix: Split it in two.']) : null) }),
	// table A: M2's turn never comes (it waits at a gate nobody opens)
	absent: tableA(() => null, { hold: "M2" }),
	// table A: M2 objects in its turn, and its revision waits at the gate
	ahold: tableA((seat, round) => (round === 1 && seat === "M2" ? [OBJECT_GOAL] : null), { holdRevise: true }),
	// table B: everybody approves the first version
	agree: tableB(() => null),
	// table B: beta and gamma object to the goal in the first round (beta says something to the table with it); it is
	// revised, they confirm, and everybody approves the second version
	tableb: tableB(twoObject),
	// the same, and the revision waits at the gate
	bhold: tableB(twoObject, { hold: true }),
	// all three object in the first round: two to one section, the third to another (and two lines that are no objection)
	crowd: tableB((model, round, c) => (round !== 1 ? null : review(c, model === "fake/alpha" ? ['objection on "Steps": Phase 1 is too coarse. | fix: Split it in two.', 'objection on "Nowhere": no such section | fix: none', "objection on \"Risks\": could be more detailed"] : [model === "fake/beta" ? OBJECT_GOAL : OBJECT_WHY]))),
	// approvals without evidence: alpha and beta quote words that are not in the plan
	bare: tableB((model, _round, c) => (model === "fake/gamma" ? null : review(c, [], { quote: "this all looks fine to me" }))),
	// everybody approves, and beta's ballot proposes something to the table, which alpha and gamma vote on only after
	// the ballots
	later: tableB((model, round, c) => (round === 1 && model === "fake/beta" ? review(c, [], { messages: ["proposal: Name 256 in the goal, because it is the target."] }) : null)),
	// the reviser leaves the sections as they are (one model objects to each); in the second round gamma withdraws its
	// objection, beta keeps its own
	declined: tableB((model, round, c) => (round === 1 && model !== "fake/alpha" ? review(c, [model === "fake/beta" ? OBJECT_GOAL : 'objection on "Risks": It gives no reason. | fix: Say why 256.']) : null) ?? (round === 2 && model !== "fake/alpha" ? review(c, [], { confirm: model === "fake/gamma" ? "withdrawn" : "not resolved: it is still wrong" }) : null), { revise: (c) => ({ ...draft(c), text: asItIs(c) }) }),
	// beta and gamma object to the same section, and the reviser hands it back as it was
	overruled: tableB(twoObject, { revise: (c) => ({ ...draft(c), text: asItIs(c) }) }),
	// beta and gamma object to the goal in rounds one and two; in round three beta objects to a section nobody touched
	settle: tableB((model, round, c) => (model === "fake/alpha" ? null : round === 1 ? review(c, [model === "fake/beta" ? OBJECT_GOAL : OBJECT_WHY]) : round === 2 ? review(c, ['objection on "Goal": The revision names the target, not the date. | fix: Name a date.'], { confirm: "resolved" }) : model === "fake/beta" ? review(c, ['objection on "Risks": It names no risk of the migration. | fix: Name one.'], { confirm: "resolved" }) : null),
		{ revise: (c) => { const d = draft(c); return { ...d, text: `${d.text}\n\nRevised by ${c.model} after ${(c.user.match(/^- M\d: /gm) ?? []).length} objections, text ${c.user.length}.` }; } }),
	// beta and gamma say after every revision that their objection is not resolved, until the person has spoken
	stuck: tableB((model, round, c) => (model === "fake/alpha" || c.user.includes("Take beta's point")) ? null : round === 1 ? review(c, [model === "fake/beta" ? OBJECT_GOAL : OBJECT_WHY]) : review(c, [], { confirm: "not resolved: it is still wrong" }),
		{ revise: (c) => { const d = draft(c); return { ...d, text: `${d.text}\n\nRevised by ${c.model}, prompt of ${c.user.length} characters.` }; } }),
	// the table talks at the kickoff (TALK); gamma disagrees with what it is asked to vote on
	talk: (_s, _space, log) => ({ text: async (c, call) => {
		await log({ model: c.model, kind: call.kind, prompt: c.user });
		return call.kind === "kickoff" ? kickoff(c, TALK[c.model]) : call.kind === "reply" ? reply(c, c.model === "fake/gamma" ? "disagree" : "agree") : answer(c, call);
	} }),
	// the same, and beta's reply never comes (it waits at a gate nobody opens)
	late: (s, space, log) => ({ text: async (c, call) => {
		await log({ model: c.model, kind: call.kind, prompt: c.user });
		if (call.kind === "reply" && c.model === "fake/beta") await gate(space, s);
		return call.kind === "kickoff" ? kickoff(c, TALK[c.model]) : answer(c, call);
	} }),
	// a writer whose way section fails the checker four ways at first (a file that is not there, a line that is not in
	// the file, a phase without a check, a link to nowhere), and mends them when it is told
	sloppy: (_s, _space, log) => ({ text: async (c, call) => {
		await log({ model: c.model, kind: call.kind, prompt: c.user });
		if (call.kind === "draft" && sectionOf(c) === "Steps") return { text: SLOPPY, model: c.model, usage: use(1000, 0.1) };
		if (call.kind === "revise") return { text: "Phase 1: rewrite `README.md` and add `notes/plan.md` (new). Verified by a test that can fail.\n\n> `README.md`: The resolution is 64.\n\nSee [the goal](#goal).", model: c.model, usage: use(1000, 0.1) };
		return answer(c, call);
	} }),
	// the same writer, who mends nothing: every revision has the same faults in other words
	stubborn: (s, space, log) => ({ text: async (c, call) => {
		const n = await space.count({ type: "FakeCall", fields: { session: s, kind: "revise" } });
		await log({ model: c.model, kind: call.kind });
		if (call.kind === "draft" && sectionOf(c) === "Steps") return { text: SLOPPY, model: c.model, usage: use(1000, 0.1) };
		if (call.kind === "revise") return { text: `${SLOPPY}\n\nRevision ${n + 1}.`, model: c.model, usage: use(1000, 0.1) };
		return answer(c, call);
	} }),
	// a task with sources: the writer reads before it writes. The outline's first answer asks for three reading calls,
	// each section's for one (200 tokens an asking answer); with what was read in the prompt it hands in
	read: (_s, _space, log) => ({ text: async (c, call) => {
		const read = c.user.includes("What you read so far");
		await log({ model: c.model, kind: call.kind, callId: call.callId, read, prompt: c.user });
		if (call.kind === "outline" && !read) return { text: "READ\nlist repo:/\nread repo:README.md\nsearch repo:resolution in *.ts", model: c.model, usage: use(200, 0.02) };
		if (call.kind === "draft" && !read) return { text: "```\nREAD\nread docs:requirements.md 2 1\n```", model: c.model, usage: use(200, 0.02) };
		return answer(c, call);
	} }),
	// a task with a copy of the room's workspace (files.test.ts): the outline lists it, reads a text, asks for a picture
	// it cannot read and searches
	workspace: (_s, _space, log) => ({ text: async (c, call) => {
		const read = c.user.includes("What you read so far");
		await log({ model: c.model, kind: call.kind, callId: call.callId, read, prompt: c.user });
		if (call.kind === "outline" && !read) return { text: "READ\nlist project/\nread project/needs.md\nread project/photo.jpg\nsearch Messier", model: c.model, usage: use(200, 0.02) };
		return answer(c, call);
	} }),
	// a task with pictures (images.test.ts): a model that takes them describes each before the kickoff; every call logs
	// how many pictures came with it and the descriptions its prompt shows
	pictures: (_s, _space, log) => ({ text: async (c, call) => {
		await log({ model: c.model, kind: call.kind, callId: call.callId, images: c.images?.length ?? 0, mimeTypes: (c.images ?? []).map((x) => x.mimeType), prompt: c.user });
		if (call.kind === "describe") return { text: `A sketch of the evening sky with Orion low in the south, described by ${c.model}.`, model: c.model, usage: use(300, 0.03) };
		return answer(c, call);
	} }),
	// pictures on request (view.test.ts): every call logs which pictures came with it (their SHA-256, in order); the model
	// that takes pictures asks for three of the index on its kickoff (every model at the table has one), then answers
	viewing: (_s, _space, log) => ({ text: async (c, call) => {
		await log({ model: c.model, kind: call.kind, callId: call.callId, images: c.images?.length ?? 0, hashes: (c.images ?? []).map((x) => createHash("sha256").update(Buffer.from(x.data, "base64")).digest("hex")), prompt: c.user });
		const ids = [...c.user.matchAll(/^- ([A-Za-z0-9_-]{8,40}): /gm)].map((m) => m[1]!);
		if (call.kind === "kickoff" && c.user.includes("a first line VIEW") && !c.user.includes("Attached to this message")) return { text: `VIEW\n${ids[4]}\n${ids[1]}\nnot-a-picture\n${ids[4]}\n${ids[7]}`, model: c.model, usage: use(200, 0.02) };
		return answer(c, call);
	} }),
	// the same, and a model that asks for twelve new pictures on every kickoff call until it may ask no more
	viewhog: (_s, _space, log) => ({ text: async (c, call) => {
		await log({ model: c.model, kind: call.kind, callId: call.callId, images: c.images?.length ?? 0, prompt: c.user });
		const ids = [...c.user.matchAll(/^- ([A-Za-z0-9_-]{8,40}): /gm)].map((m) => m[1]!);
		const attached = /Attached to this message, in this order: (.*)\./.exec(c.user)?.[1];
		const had = attached ? attached.split(", ").length : 0;
		if (call.kind === "kickoff" && c.user.includes("a first line VIEW")) return { text: `VIEW\n${ids.slice(had, had + 12).join("\n")}`, model: c.model, usage: use(200, 0.02) };
		return answer(c, call);
	} }),
	// the same, and an answer that follows a reading is held at the gate
	readhold: (s, space, log) => ({ text: async (c, call) => {
		const read = c.user.includes("What you read so far");
		await log({ model: c.model, kind: call.kind, callId: call.callId, read });
		if ((call.kind === "outline" || call.kind === "draft") && !read) return { text: "READ\nread README.md", model: c.model, usage: use(200, 0.02) };
		if (read) await gate(space, s);
		return answer(c, call);
	} }),
	// research (research.test.ts): the outline asks the web once; the Goal cites the result it found and an address it
	// knows from nowhere; every model keeps the found one and questions the other at the ballot
	research: (_s, _space, log) => ({ text: async (c, call) => {
		const read = c.user.includes("What you read so far");
		await log({ model: c.model, kind: call.kind, callId: call.callId, read, prompt: c.user });
		if (call.kind === "outline" && !read && c.user.includes("web <words")) return { text: "READ\nweb bright star catalogue", model: c.model, usage: use(200, 0.02) };
		if (call.kind === "draft" && sectionOf(c) === "Goal") { const d = draft(c); return { ...d, text: `${d.text} The stars come from ${FOUND}, the dates from ${MEMORY}.` }; }
		if (call.kind === "review" && c.user.includes("Sources this version cites")) { const r = review(c); return { ...r, text: `${r.text}\nSOURCES\nsource ${FOUND} keep\nsource ${MEMORY} question: nobody has opened it` }; }
		return answer(c, call);
	} }),
	// scripts (scripts.test.ts): the Goal's writer counts the bright stars of the uploaded catalogue with a script, then
	// writes the count and cites the run; its first program is in Python, which is not run
	script: (_s, _space, log) => ({ text: async (c, call) => {
		const ran = /> run script:(s[0-9a-f]{8})/.exec(c.user)?.[1], got = /It returned \(in \d+ ms\): (\d+)/.exec(c.user)?.[1];
		await log({ model: c.model, kind: call.kind, callId: call.callId, ran: ran ?? "", prompt: c.user });
		if (call.kind === "draft" && sectionOf(c) === "Goal" && c.user.includes("a first line RUN") && !c.user.includes("> run python")) return { text: "RUN\n```python\nprint(4)\n```", model: c.model, usage: use(200, 0.02) };
		if (call.kind === "draft" && sectionOf(c) === "Goal" && c.user.includes("a first line RUN") && !ran) return { text: 'RUN\n```js\nconst rows = (await read("docs:stars.csv")).trim().split("\\n").slice(1);\nconsole.log(rows.length + " rows");\nreturn rows.filter((r) => Number(r.split(",")[1]) < 6).length;\n```', model: c.model, usage: use(200, 0.02) };
		if (call.kind === "draft" && sectionOf(c) === "Goal" && ran) { const d = draft(c); return { ...d, text: `${d.text} ${got} stars are brighter than magnitude 6 (script:${ran}).` }; }
		return answer(c, call);
	} }),
	// Python (python-flow.test.ts): the Goal's writer asks for Ruby, then counts the bright stars in Python and again in
	// JavaScript, and cites both runs; where Python is refused, it goes on with JavaScript
	python: (_s, _space, log) => ({ text: async (c, call) => {
		await log({ model: c.model, kind: call.kind, callId: call.callId, prompt: c.user });
		if (call.kind !== "draft" || sectionOf(c) !== "Goal" || !c.user.includes("a first line RUN")) return answer(c, call);
		const run = (lang: string, code: string) => ({ text: `RUN\n\`\`\`${lang}\n${code}\n\`\`\``, model: c.model, usage: use(200, 0.02) });
		if (c.user.includes("may also be Python") && !c.user.includes("> run ruby")) return run("ruby", "puts 4");
		if (!c.user.includes("> run python") && !c.user.includes("```python\nrows")) return run("python", 'rows = (await read("docs:stars.csv")).strip().split("\\n")[1:]\nlen([r for r in rows if float(r.split(",")[1]) < 6])');
		if (!c.user.includes("```js\nconst rows")) return run("js", 'const rows = (await read("docs:stars.csv")).trim().split("\\n").slice(1);\nreturn rows.filter((r) => Number(r.split(",")[1]) < 6).length;');
		const d = draft(c);
		return { ...d, text: `${d.text} 4 stars are brighter than magnitude 6 (${[...c.user.matchAll(/> run (script:s[0-9a-f]{8})/g)].map((m) => m[1]).join(", ")}).` };
	} }),
	// a writer that reads as long as it may: the outline is handed in only when the prompt says it must be
	greedy: (_s, _space, log) => ({ text: async (c, call) => {
		const must = c.user.includes("You cannot read any more");
		await log({ model: c.model, kind: call.kind, must });
		if (call.kind === "outline" && !must) return { text: "READ\nlist /\nread README.md 1 1\nread README.md 2 1\nread nothing.md\nread too-many.md", model: c.model, usage: use(200, 0.02) };
		return answer(c, call);
	} }),
	// an outline nobody can use the first time (no headings), then a proper one; and one section far too long
	odd: (s, space, log) => ({ text: async (c, call) => {
		const n = await space.count({ type: "FakeCall", fields: { session: s, kind: call.kind } });
		await log({ model: c.model, kind: call.kind });
		if (call.kind === "outline" && n === 0) return { text: "I would start with the goal and go on from there.", model: c.model, usage: use(300, 0.03) };
		if (call.kind === "draft" && sectionOf(c) === "Risks") return { text: Array.from({ length: 400 }, (_, i) => `Risk ${i}: ${"x".repeat(90)}`).join("\n\n"), model: c.model, usage: use(1000, 0.1) };
		return answer(c, call);
	} }),
	// the first draft of "Steps" is longer than one result entry holds: a failed call, paid and booked once
	huge: (s, space, log) => ({ text: async (c, call) => {
		const n = call.kind === "draft" && sectionOf(c) === "Steps" ? await space.count({ type: "FakeCall", fields: { session: s, kind: "huge" } }) : 1;
		await log({ model: c.model, kind: n === 0 ? "huge" : call.kind });
		if (n === 0) return { text: "Step. ".repeat(12_000), model: c.model, usage: use(1000, 0.1) };
		return answer(c, call);
	} }),
};

/** A person's chat (chat.test.ts): the person's message says what the model does. "list": the rooms; "read R T": a
 *  task's document; "write R T S B text": a section against revision B; "start R T": a run proposed; "loop": tools
 *  until it may use no more; "bad": a request that cannot be read; "hold": an answer after 6 s; "fw", "fread W P", "fremove W P": FILES' tools; else a greeting. After a tool's result it answers
 *  with the result's start. */
const chatTeam = (log: Log): Team => ({ text: async (c, call) => {
	await log({ model: c.model, kind: call.kind, prompt: c.user });
	const said = (c.user.split("## The person\n").pop() ?? "").split("\n\n")[0]!.trim();
	const last = c.user.slice(c.user.lastIndexOf("\n## ") + 4);
	const tool = (name: string, args: Record<string, unknown>) => ({ text: `TOOL ${name}\n${JSON.stringify(args)}`, model: c.model, usage: use(100, 0.01) });
	const say = (text: string) => ({ text, model: c.model, usage: use(100, 0.01) });
	if (c.user.includes("You cannot use any more tools")) return say("Enough tools.");
	const [verb, ...w] = said.split(/\s+/);
	if (last.startsWith("Result of ") || last.startsWith("Run proposed")) {
		if (verb === "loop") return tool("forum_rooms", {});
		return say(`Done: ${last.slice(last.indexOf("\n") + 1).slice(0, 300)}`);
	}
	if (verb === "list" || verb === "loop") return tool("forum_rooms", {});
	if (verb === "read") return tool("forum_result", { room: w[0], task: w[1] });
	if (verb === "write") return tool("forum_section_write", { room: w[0], task: w[1], sectionId: w[2], base: Number(w[3]), text: w.slice(4).join(" ") });
	if (verb === "start") return tool("forum_run_start", { room: w[0], task: w[1], budgetUsd: 0.5 });
	if (verb === "fw") return tool("files_workspaces", {});
	if (verb === "fread") return tool("files_read", { workspace: w[0], path: w[1] });
	if (verb === "fremove") return tool("files_remove", { workspace: w[0], path: w[1], ...(w[2] ? { expectedVersion: Number(w[2]) } : {}) });
	if (verb === "hold") { await new Promise((r) => setTimeout(r, 6_000)); return say("Late."); }
	if (verb === "bad") return { text: "TOOL forum_rooms\n{nope", model: c.model, usage: use(100, 0.01) };
	return say(`Hello from ${c.model}.`);
} });

export function llmFor(session: string, o: { space: SpaceLike; log: Log }): Partial<Team> {
	if (session.startsWith("chat:")) return chatTeam(o.log);
	const make = scenarios[session.split("-")[0] ?? ""];
	return make ? make(session, o.space, o.log) : {};
}

/** A JPEG as the page's canvas makes one, by its segments (nothing here decodes it): JFIF, a frame of the given size,
 *  a scan of `fill` bytes. `exif`, `comment`: what a camera's file carries and the reduced copy must not. */
export function jpeg(width: number, height: number, o: { exif?: boolean; comment?: boolean; fill?: number } = {}): Buffer {
	const seg = (marker: number, body: Buffer) => Buffer.concat([Buffer.from([0xff, marker, (body.length + 2) >> 8, (body.length + 2) & 0xff]), body]);
	const sof = Buffer.from([8, height >> 8, height & 0xff, width >> 8, width & 0xff, 1, 1, 0x11, 0]);
	return Buffer.concat([
		Buffer.from([0xff, 0xd8]),
		seg(0xe0, Buffer.from("JFIF\0\x01\x01\0\0\x01\0\x01\0\0", "latin1")),
		...(o.exif ? [seg(0xe1, Buffer.from("Exif\0\0GPS 48.2N 16.4E", "latin1"))] : []),
		...(o.comment ? [seg(0xfe, Buffer.from("taken at home", "latin1"))] : []),
		seg(0xc0, sof),
		seg(0xda, Buffer.from([1, 1, 0, 0, 0x3f, 0])),
		Buffer.alloc(o.fill ?? 64, 0x55),
		Buffer.from([0xff, 0xd9]),
	]);
}
