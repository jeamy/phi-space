// A run in the shared space, carried out by agent processes without any coordinator. The mechanics are taken over from
// codemode-chat/server/run.ts (slots, work items, the run as its own lock, `pending`, the budget admitted before each
// model call); the kinds of work are the forum's own.
//
//   ForumRun     the run: its parameters, what it shows (info) and the count of its open items; `unique` per room.
//                It is also the run's lock: whoever changes it takes it under its own transaction and writes it back.
//   AgentSlot    one per agent: an agents process takes it under a long transaction and works as that agent until the
//                run is over (a process that dies lets the transaction lapse, and another takes the slot).
//   WorkItem     work of the run. So far: `rollcall`, one per model, in which the model says that it is there (the
//                opening every run has); `describe`, on a task with pictures that are not described yet, one per
//                picture, by the first model at the table that takes pictures (images.ts ImageNote); `kickoff`, one per model at the table, in which it says how it understands
//                the brief and may ask and propose (talk.ts); `reply`, one per model that owes the table an answer or
//                a vote; `person`, which waits for the person's answers until its deadline; `outline`, in which one model proposes the document's sections; `draft`, one
//                per section, in which that model writes it. The kinds of the joint work follow with their phases.
//                `check`, in which the checker process runs the mechanical checks on the newest version (checks.ts);
//                `revise`, one per section the checker found something in, in which the writer mends it. A check
//                follows the drafts and every round of revisions, at most CHECK_ROUNDS times.
//                Table B (review.ts): `outline` is one per model, `pick` lets each name the outline it prefers, the
//                sections are dealt out and drafted side by side, and `review`, one per model and round, has each
//                read the whole document and raise objections, which the revisions of the round take up.
//                Table A (section 7 of the plan): one model writes the outline and the first draft; then the turn
//                goes round the table. `turn`, for one model with a deadline: it reads the whole document and
//                objects, and the sections it objected to and those with open objections of the others it revises
//                itself (`revise` items of its own) before the turn passes on. A turn nobody takes in time, or that
//                fails, passes on. After the turns of a round every model writes its ballot (`review`).
//   TableRun     a run with both tables (section 7 of the plan) is three kinds of run entries: the ForumRun, which
//                waits (`waiting`) while its tables work, and one TableRun per table (run id `<run>-A`, `<run>-B`),
//                each a run as above with its own slots, items and share of the budget, at the same time. When a
//                table ends it tells the ForumRun in the same commit (tableEnded). When both are through, the
//                ForumRun has `compare` items, one per model: the blind comparison (compare.ts), which names the
//                base. What the other document does better becomes proposals at the base's table, and a third
//                TableRun (`<run>-F`), the joint final round, votes on them, works the agreed ones in and holds one
//                last round of ballots. Its end ends the ForumRun, with the result and the PlanStrategyStat.
//   ReadStep     a step of an item's reading in the task's sources: the calls its model asked for and what they
//                returned (calls.ts). Kept per item, so an agent that takes the item over does not read again.
//   RollCall     a model's answer to the roll call.
//   ForumRunDone how a run ended (its info), for the page after the ForumRun is gone.
//   ForumLine    a system line of the room (a run started, how it ended).
//
// An agent does an item inside one transaction: take the item, ask the model process (callModel), write the result,
// update the ForumRun, commit. A crash rolls all of it back and the item is there again: every item is done exactly
// once, and a model call that already ran is not paid twice (its answer waits for the retry). A call's usage is booked
// on the run in the commit that takes its LlmResult (success or failure), so exactly once. The ForumRun counts the
// items not done yet (`pending`) in the same commits that write and finish them: the run is over when that count is 0,
// whatever another agent holds right now.
import { randomBytes } from "node:crypto";
import { NO_WAIT, UniqueConflict, type SpaceLike } from "phi-spaces";
import type { Usage } from "./llm.ts";
import { otherTable, mayView, parseViews, viewedOf } from "./calls.ts";
import { mayRead, parseOutline, parseReads, parseSection, READING, readSteps, ROLLCALL_CHARS, sourcesOf, type CallKind, type LlmCall, type LlmResultEntry, type ReadStep } from "./calls.ts";
import { researchOn, webResultsOf } from "./research.ts";
import { askScript, parseRun, pruneScriptRuns, pythonProblem, resultText, scriptIdOf, scriptLimits, scriptsOn, type ScriptRun } from "./scripts.ts";
import { citedLinks, linksToVote, parseSourceVotes, proposeRefs, refsOf, tableDecides, unacceptedIn, unacceptedLine, type SourceVote } from "./register.ts";
import { askSources } from "./source-host.ts";
import type { SourceId } from "./sources.ts";
import { askChecker, sourceFiles } from "./check-host.ts";
import type { PlanCheck } from "./checks.ts";
import { ballotsOf, counts, parseBallot, quoted, SETTLED_FROM_ROUND, stalled, stands, tally, type PlanAccept, type PlanBallot, type RoundMark } from "./ballots.ts";
import { criteriaOf } from "./plantask.ts";
import { fullDoc } from "./plandoc.ts";
import { newMsgId, type PlanMessage } from "./talk.ts";
import { baseOf, comparesOf, other, parseCompare, pointsFor, sides, type PlanCompare, type PlanResult, type PlanStrategyStat, type TableId } from "./compare.ts";
import { deal, objectionsOf, outlinesOf, parsePick, parseReview, pickedOutline, type OutlinePick, type PlanObjection, type PlanOutline } from "./review.ts";
import { FATAL_LLM, MIN_MODELS, modelWaitMs, personWaitMs, replyWaitMs, turnWaitMs } from "./limits.ts";
/** How long this run's table waits for the person: the room's setting, cut to the ceiling of now, else the environment's. */
const waitFor = (r: { params: { personWaitMs?: number } }) => r.params.personWaitMs === undefined ? personWaitMs() : Math.min(r.params.personWaitMs, personWaitMs());
import { decide, decisionsOf, keep, messagesOf, owed, parseKickoff, parseMessages, takeoverOf, type Said } from "./talk.ts";
import { DocRefused, headOf, writeVersion, type PlanDoc } from "./plandoc.ts";
import type { PlanTask } from "./plantask.ts";
import { keepAlive, readExisting, StillHeld, takeAll, takeExisting } from "./space.ts";
import { RoomLocked } from "./sealed-space.ts";
import { cleanNote, imagesOf, notesOf, VIEWING, type ImageNote } from "./images.ts";
import { callType, seeingModels, slotType } from "./payer.ts";

export const rid = () => randomBytes(4).toString("hex");
/** The entry type of a run: a table of a run with both tables (its id ends in the table) is a TableRun. */
export const runType = (runId: string) => (runId.includes("-") ? "TableRun" : "ForumRun");
/** The share of a run's budget each of its two tables gets; the rest is for the comparison and the final round. */
export const TABLE_SHARE = 0.45;

/** What the page shows of a run. `aliases`: the name each model has at the table (M1, M2, …), drawn per run. */
export type RunInfo = { startedAt?: number; active: boolean; runId: string; blockId: string;
	/** The table the run works at: A, where one model writes, or B, where the models write at the same time and
	 *  review each other. At B: the review round the run is in, of how many, and the objections so far. */
	table: "A" | "B"; round?: number; rounds?: number; objections?: { raised: number; open: number }; models: string[]; perModel: number; aliases: Record<string, string>;
	/** Where the run is: the roll call, the outline, the drafts of the sections, or through with them. */
	phase: "rollcall" | "describe" | "kickoff" | "discuss" | "outline" | "pick" | "draft" | "check" | "turn" | "review" | "revise" | "stalled" | "accepted" | "done" | "tables" | "compare" | "final";
	/** A run with both tables: how each table stands, the versions compared, the base and why (how many models prefer
	 *  which document), the final round, and the result. */
	both?: boolean; tables?: Partial<Record<TableId, TableInfo>>; compare?: Record<TableId, number>;
	base?: { table: TableId; how: "accepted" | "compared" | "only"; version: number; prefer?: Record<TableId, number> };
	final?: { points: number; agreed?: number; accepted?: boolean; active?: TableInfo }; result?: { table: TableId; version: number };
	/** Table A: the model that has the turn. */
	turn?: string;
	/** Table B: the ballots of the newest round (how many of the table approve), and the version the table accepted. */
	ballots?: { round: number; approve: number; of: number }; accepted?: { version: number; round: number; approvals: number; of: number };
	/** The newest mechanical check of the document in this run: the version, whether it passed, how many failures, and
	 *  the how-manieth check of the run it was. */
	check?: { version: number; ok: boolean; failures: number; round: number };
	/** The models that answered the roll call: the table. And what the table said: messages kept, decisions taken. */
	present?: string[]; talk?: { messages: number; decisions: number };
	/** The model that writes the first draft (the first by its name at the table among those that answered the roll
	 *  call), and how far its document is: the table, the newest version, its sections and how many are written. */
	writer?: string; doc?: { table: string; version: number; sections: number; written: number };
	items: { open: number; done: number }; usage: { tokens: number; costUsd: number };
	/** Limits of the run's model calls; whichever is reached first ends it. */
	budget: { tokens?: number; usd?: number }; note?: string;
	/** On a document earlier runs already voted on: how many rounds of ballots they held. They count towards the round
	 *  from which a new objection against an unchanged section no longer blocks (ballots.ts SETTLED_FROM_ROUND). */
	roundsBefore?: number;
	/** The ballots now are the closing ones: no revision follows them (after the last round's revisions at table B, or a
	 *  run that only votes). */
	closing?: boolean;
	/** Why the run ended, when it was not stopped and did not finish its work: the budget, or fewer than three models
	 *  answered the roll call. */
	ended?: "budget" | "models" | "pictures" | "checks" | "rounds" | "stalled" | "other" };
/** What the page shows of one table of a run with both. */
export type TableInfo = Pick<RunInfo, "phase" | "round" | "rounds" | "accepted" | "ended" | "usage" | "doc" | "ballots" | "objections" | "turn" | "present" | "note" | "check" | "items" | "roundsBefore" | "closing"> & { active: boolean };
const TABLE_KEYS = ["phase", "round", "rounds", "accepted", "ended", "usage", "doc", "ballots", "objections", "turn", "present", "note", "check", "items", "roundsBefore", "closing"] as const;
export const tableInfo = (i: RunInfo, active: boolean): TableInfo => ({ active, ...Object.fromEntries(TABLE_KEYS.filter((k) => i[k] !== undefined).map((k) => [k, i[k]])) } as TableInfo);
/** What a run was started with. `way`: how its table works (else table A takes turns, table B writes in parallel).
 *  `both`: a run with both tables. `parent`: the run a table belongs to; `final`: its joint final round. */
export type RunParams = { way?: "turns" | "parallel"; both?: boolean; parent?: string; final?: boolean;
	/** The run only votes: one round of ballots on the written document as it is, no revisions. */
	vote?: boolean; runId: string; blockId: string; table: "A" | "B"; rounds: number; startedAt: number; models: string[]; perModel: number; aliases: Record<string, string>; lang: "de" | "en"; budget: { tokens?: number; usd?: number };
	/** Who started it: a visitor's usage counts against the day's allowance of their address; an admin's does not. */
	client?: { ip: string; admin: boolean };
	/** How the models get the task's pictures and whether they are described first, fixed when the run starts
	 *  (images.ts pictureMode, describeMode); missing: inline and described, as every run before VIEW. */
	pictures?: "inline" | "view"; describe?: "all" | "none";
	/** The room's owner whose storage the run adds to (storage.ts); none: no limit. */
	store?: string;
	/** How long the table waits for the person in this run (the room's setting; else FORUM_PERSON_WAIT_S). */
	personWaitMs?: number };
export type RunEntry = { session: string; runId: string; params: RunParams; info: RunInfo;
	/** Work items written and not done yet (a waiting item that goes back stays counted), and how many of them the
	 *  phase still waits for before the next one begins. */
	pending: number; phaseLeft: number;
	/** Who writes which section (by section id), and the checks since the last review round began. */
	owners?: Record<string, string>; checks?: number;
	/** Table B: how the rounds of ballots ended so far (to see when the table is stuck), and the version of the last. */
	history?: RoundMark[]; balloted?: number;
	/** A round of ballots that has a majority only once the models that owe the table a reply have given it: the
	 *  replies come first, then its ballots are counted again (afterReplies). */
	recount?: { round: number; version: number; changed: Array<{ sectionId: string; model: string }>; first: boolean };
	/** Table A: the models whose turn is still to come in this round, in their order. */
	turns?: string[];
	/** A run with both tables: the tables it waits for, and the one whose version was accepted first. */
	waiting?: number; first?: TableId;
	/** The budget held by model calls in flight, per item (released when the item books its call), and the calls
	 *  booked so far (their average is what the next call is expected to cost). */
	reserved?: Record<string, { tokens: number; usd: number }>; booked?: number; ts: number };
export type WorkKind = "rollcall" | "describe" | "kickoff" | "reply" | "person" | "outline" | "pick" | "draft" | "check" | "turn" | "review" | "revise" | "compare";
/** `onlyModel`: only an agent of that model may take it, until its `deadline` has passed: then any agent takes it to
 *  close it. `table`, `sectionId`: the document and section it works on. `threads`: what a reply is owed to. */
export type WorkItem = { session: string; runId: string; itemId: string; kind: WorkKind; ts: number; onlyModel?: string; notBefore?: number; tries?: number; table?: string; sectionId?: string; threads?: string[]; deadline?: number;
	/** describe: the picture. */
	imageId?: string;
	/** revise: the objections it is to take up, and the models that raised them, whose agents do not take it. */
	objections?: string[]; notModels?: string[] };
export type Slot = { session: string; runId: string; agent: number; model: string };
/** A model's answer to the roll call. */
export type RollCall = { session: string; runId: string; model: string; alias: string; agent: number; text: string; usage?: Usage; ts: number };

/** An item's and a slot's transaction lease (renewed while they are worked on): a dead agent's work is back within it
 *  (FORUM_AGENT_LEASE_MS, default 60 s). */
export const ITEM_LEASE_MS = Math.max(1000, Number(process.env.FORUM_AGENT_LEASE_MS || 60_000));
/** Failed tries of an item before it is given up (it then counts as done, with nothing handed in). */
const MAX_TRIES = 3;
/** A failure that trying again will not mend. */
const FINAL = /is not allowed|has no |the run's budget is used up|kept for the ballots|stopped \d+ times while|is gone$|came too late/i;
/** Checks of a document in one run: the one after the drafts, and one after each of two rounds of revisions. */
export const CHECK_ROUNDS = 3;
/** Review rounds a run at table B may have at most. */
export const MAX_ROUNDS = 8;
/** Hard deaths of an agents process during an item's model call after which the item is given up. */
const MAX_DEATHS = 2;
/** What an item's model call used, for a failure after it (the call's result goes back with the item's aborted
 *  transaction, and the next try asks anew: this usage is booked with the failure). */
const paid = new WeakMap<WorkItem, Usage | undefined>();
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** The run is gone (stopped, or ended by another agent): the work in progress is dropped. */
class RunGone extends Error {}
/** The run still has work: it is not ended. */
class NotOver extends Error {}
/** A model call that failed: the item is tried again (a new call), given up, or the run ends as over budget. `usage`:
 *  what the call used before it failed, booked with whatever this item does next. */
class ModelFailed extends Error { usage?: Usage; constructor(message: string, usage?: Usage) { super(message); this.usage = usage; } }
/** A call that must wait: the run's budget is taken up by the calls in flight. Not a failed try. */
class Wait extends Error {}

const itemEntry = (it: WorkItem) => ({ type: "WorkItem", fields: it as never });
const newItem = (run: { session: string; runId: string }, kind: WorkKind, more: Partial<WorkItem> = {}): WorkItem =>
	({ session: run.session, runId: run.runId, itemId: `${run.runId}-${Date.now().toString(36)}${rid()}`, kind, ts: Date.now(), ...more });

/** How a run's table works: the models write at the same time (table B, and every final round), or take turns. */
const parallel = (r: { params: RunParams }) => (r.params.way ?? (r.params.table === "B" ? "parallel" : "turns")) === "parallel";

/** A system line of the room. */
export async function systemLine(space: SpaceLike, txn: string | null, ttl: number, session: string, text: string): Promise<void> {
	await space.write({ type: "ForumLine", fields: { session, text, ts: Date.now() } }, txn, ttl);
}

/** The run's ForumRun as it is now (null: gone). One another agent holds for a moment is waited for; one held for
 *  longer throws StillHeld (it is not gone). */
export async function readRun(space: SpaceLike, session: string, runId: string): Promise<RunEntry | null> {
	return ((await readExisting(space, { type: runType(runId), fields: { session, runId } }))?.fields as unknown as RunEntry | undefined) ?? null;
}

/** Changes the ForumRun in `txn` (taken and written back: the lock of the run). RunGone when it is not there. */
async function updateRun(space: SpaceLike, txn: string, ttl: number, session: string, runId: string, fn: (r: RunEntry) => void | Promise<void>): Promise<RunEntry> {
	const e = await takeExisting(space, { type: runType(runId), fields: { session, runId } }, { txn });
	if (!e) throw new RunGone();
	const r = structuredClone(e.fields as unknown as RunEntry);
	await fn(r);
	await space.write({ type: runType(runId), fields: { ...r, ts: Date.now() } as never }, txn, ttl);
	return r;
}

/** Whether a run's model calls have used up its budget (tokens or dollars, whichever comes first). */
const overBudget = (r: RunEntry) => { const b = r.info.budget, u = r.info.usage; return (b.tokens !== undefined && u.tokens >= b.tokens) || (b.usd !== undefined && u.costUsd >= b.usd); };
/** Books a call's usage on the run and releases the budget the item held for it (`keep`: the item goes on with
 *  another call and holds it still); over the budget the run ends once its open items are done. */
const book = (r: RunEntry, usage: Usage | undefined, itemId: string, keep = false) => {
	if (usage) { r.info.usage = { tokens: r.info.usage.tokens + usage.total, costUsd: r.info.usage.costUsd + usage.costUsd }; r.booked = (r.booked ?? 0) + 1; }
	if (!keep && r.reserved?.[itemId]) { const { [itemId]: _held, ...rest } = r.reserved; r.reserved = rest; }
	if (overBudget(r)) r.info.ended ??= "budget";
};
/** An item is done (in the run's update): it no longer counts as open. */
const done = (r: RunEntry) => { r.pending--; r.info.items = { open: Math.max(0, r.pending), done: r.info.items.done + 1 }; };

/** What a call is expected to cost before the run has booked any (tokens; dollars stay unknown until then). */
const FIRST_CALL_TOKENS = 4000;
/** What the next call is expected to cost: the run's average per booked call. */
const estimate = (r: RunEntry) => (r.booked ? { tokens: Math.ceil(r.info.usage.tokens / r.booked), usd: r.info.usage.costUsd / r.booked } : { tokens: FIRST_CALL_TOKENS, usd: 0 });

/** The kinds of work that revise a written document. Their calls leave a reserve of the budget for one more round of
 *  ballots, so a run does not spend its last tokens on revisions nobody votes on. */
const REVISING: ReadonlySet<WorkKind> = new Set<WorkKind>(["revise", "reply", "turn"]);
/** A ballot reads the whole document and is dearer than the run's average call: the reserve counts it this much. */
const BALLOT_WEIGHT = 1.5;
/** What one round of ballots of the models at the table is expected to cost. */
export const ballotReserve = (r: Pick<RunEntry, "booked" | "info">) => {
	const n = r.info.present?.length ?? 0, e = estimate(r as RunEntry);
	return { tokens: Math.ceil(n * e.tokens * BALLOT_WEIGHT), usd: n * e.usd * BALLOT_WEIGHT };
};

/** Admits a model call of an item against the run's budget, under the run's lock and committed before the call: the
 *  call may go when what was booked plus what the calls in flight hold stays below the budget, and then holds its
 *  estimate itself. Otherwise it waits (Wait) for those calls to book; once the booked usage alone reaches the budget
 *  the run is over (ModelFailed). An item that comes back after a crash finds its own reservation and goes. So the
 *  run ends at most one call's estimate (plus the estimates' error) beyond its budget. A revising call also leaves the
 *  reserve for a round of ballots: when nothing is in flight and its call would reach into it, the item is given up
 *  (its objections stay open) and the run goes on to the ballots. */
async function admit(d: AgentDeps, it: WorkItem): Promise<void> {
	let verdict = "go" as "go" | "wait" | "over" | "kept";
	await inTxn(d.space, d.open, (t) => updateRun(d.space, t, d.ttl, it.session, it.runId, (r) => {
		const b = r.info.budget;
		if (r.reserved?.[it.itemId]) return;
		if (r.info.ended || overBudget(r)) { verdict = "over"; return; }
		const held = Object.values(r.reserved ?? {});
		const tokens = r.info.usage.tokens + held.reduce((n, x) => n + x.tokens, 0), usd = r.info.usage.costUsd + held.reduce((n, x) => n + x.usd, 0);
		if ((b.tokens !== undefined && tokens >= b.tokens) || (b.usd !== undefined && usd >= b.usd)) { verdict = "wait"; return; }
		if (REVISING.has(it.kind)) {
			const keep = ballotReserve(r), e = estimate(r);
			if ((b.tokens !== undefined && tokens + e.tokens + keep.tokens > b.tokens) || (b.usd !== undefined && usd + e.usd + keep.usd > b.usd)) { verdict = held.length ? "wait" : "kept"; return; }
		}
		r.reserved = { ...r.reserved, [it.itemId]: estimate(r) };
	}));
	if (verdict === "wait") throw new Wait();
	if (verdict === "over") throw new ModelFailed("the run's budget is used up");
	if (verdict === "kept") throw new ModelFailed("the budget left is kept for the ballots");
}

/** The closing line of a run (how it ended, how far it got). */
async function closingLine(space: SpaceLike, r: RunEntry, how: "finished" | "stopped"): Promise<string> {
	if (r.params.both) {
		const cost = `${r.info.usage.tokens} tokens${r.info.usage.costUsd ? `, $${r.info.usage.costUsd.toFixed(4)}` : ""}`, b = r.info.base, f = r.info.final;
		const one = (t: TableId) => { const x = r.info.tables?.[t]; return !x ? `table ${t} did not finish` : x.accepted ? `table ${t} agreed on version ${x.accepted.version} in round ${x.accepted.round}` : `table ${t} did not agree${x.ended ? ` (${x.ended === "other" ? "the other table agreed first" : x.ended})` : ""}`; };
		const base = b ? `; base: table ${b.table} (${b.how === "accepted" ? "the only one that agreed" : b.how === "only" ? "the only document" : "the comparison"}${b.prefer ? `, preferred by ${b.prefer[b.table]} of ${b.prefer.A + b.prefer.B}` : ""})` : "";
		const fin = f ? `; final round: ${f.agreed ?? 0} of ${f.points} points taken over, ${f.accepted ? "accepted" : "not accepted, the base stays"}` : "";
		return `Run ${how}${r.info.ended === "budget" ? " (budget used up)" : ""}: ${one("A")}, ${one("B")}${base}${fin}${r.info.result ? `; result: table ${r.info.result.table}, version ${r.info.result.version}` : "; no result"} (${cost})`;
	}
	const present = await space.count({ type: "RollCall", fields: { session: r.session, runId: r.runId } });
	const why = r.info.ended === "budget" ? " (budget used up)" : r.info.ended === "models" ? ` (fewer than ${MIN_MODELS} models answered)` : r.info.ended === "pictures" ? " (the task has pictures and no model that answered the roll call takes them)" : r.info.ended === "checks" ? " (the document does not pass the checks: no ballots on it)" : r.info.ended === "rounds" ? ` (no majority within ${r.params.rounds} round${r.params.rounds === 1 ? "" : "s"})` : r.info.ended === "stalled" ? " (the table is stuck and the person did not answer)" : r.info.ended === "other" ? " (the other table agreed first)" : "";
	const cost = `${r.info.usage.tokens} tokens${r.info.usage.costUsd ? `, $${r.info.usage.costUsd.toFixed(4)}` : ""}`;
	const doc = r.info.doc, writer = r.params.aliases[r.info.writer ?? ""];
	const talk = r.info.talk ? `; ${r.info.talk.messages} messages, ${r.info.talk.decisions} decision${r.info.talk.decisions === 1 ? "" : "s"}` : "";
	const check = r.info.check ? (r.info.check.ok ? ", checks passed" : `, ${r.info.check.failures} check failure${r.info.check.failures === 1 ? "" : "s"} left`) : "";
	const acc = r.info.accepted, agreed = acc ? `; accepted in round ${acc.round} by ${acc.approvals} of ${acc.of} models` : "";
	const o = r.info.objections, rounds = r.info.round ? `; ${r.info.round} ${!parallel(r) ? "round" : "review round"}${r.info.round === 1 ? "" : "s"}${!parallel(r) ? " of turns" : ""}, ${o?.raised ?? 0} objection${o?.raised === 1 ? "" : "s"}${o?.open ? `, ${o.open} open` : ""}` : "";
	const draft = !doc ? "" : parallel(r) ? `${talk}; the table wrote ${doc.written} of ${doc.sections} sections (version ${doc.version}${check})${rounds}${agreed}` : `${talk}; ${writer} wrote ${doc.written} of ${doc.sections} sections of the first draft (version ${doc.version}${check})${rounds}${agreed}`;
	return `Run ${how}${why}: ${r.runId.endsWith("-F") ? `${r.params.models.length} models` : `${present} of ${r.params.models.length} models answered the roll call`}${draft || talk} (${cost})`;
}

/** A run's left-over items and slots go, in `txn`. */
async function sweep(space: SpaceLike, txn: string, session: string, runId: string): Promise<void> {
	for (let n = 0; n < 2000 && (await space.take({ type: "WorkItem", fields: { session, runId } }, NO_WAIT, { txn })); n++);
	for (const type of ["AgentSlot", "OwnSlot"]) for (let n = 0; n < 200 && (await space.take({ type, fields: { session, runId } }, NO_WAIT, { txn })); n++);
}
/** What a table used is the run's, and how it stands is kept with the run. */
function roll(p: RunEntry, child: RunEntry): void {
	p.info.usage = { tokens: p.info.usage.tokens + child.info.usage.tokens, costUsd: p.info.usage.costUsd + child.info.usage.costUsd };
	p.booked = (p.booked ?? 0) + (child.booked ?? 0);
	if (child.params.final) { if (p.info.final) { const { active: _a, ...rest } = p.info.final; p.info.final = rest; } }
	else p.info.tables = { ...p.info.tables, [child.params.table]: tableInfo(child.info, false) };
}

/** Closes a run whose entry is already taken in `txn`: its left-over items and slots go and its closing line is
 *  written. A table's line names the table; a room's run leaves a ForumRunDone, and one with both tables its result
 *  and its PlanStrategyStat. */
async function closeRun(space: SpaceLike, txn: string, ttl: number, r: RunEntry, how: "finished" | "stopped"): Promise<void> {
	const { session, runId } = r;
	await sweep(space, txn, session, runId);
	const line = await closingLine(space, r, how);
	if (r.params.parent) return systemLine(space, txn, ttl, session, line.replace(/^Run/, r.params.final ? "Final round" : `Table ${r.params.table}`));
	if (r.params.both && r.info.result && r.info.base && how === "finished") {
		const key = { session, blockId: r.params.blockId, runId }, t = r.info.tables ?? {}, f = r.info.final;
		const result: PlanResult = { ...key, ...r.info.result, ts: Date.now() };
		const stat: PlanStrategyStat = { ...key, models: r.params.models, base: r.info.base.table, how: r.info.base.how, ...(r.info.base.prefer ? { prefer: r.info.base.prefer } : {}), result: r.info.result, ts: Date.now(),
			tables: Object.fromEntries((["A", "B"] as const).filter((x) => t[x]).map((x) => [x, { rounds: t[x]!.round ?? 0, tokens: t[x]!.usage.tokens, costUsd: t[x]!.usage.costUsd, accepted: !!t[x]!.accepted, approvals: t[x]!.accepted?.approvals ?? t[x]!.ballots?.approve ?? 0, ...(t[x]!.ended ? { ended: t[x]!.ended } : {}) }])),
			...(f ? { final: { points: f.points, agreed: f.agreed ?? 0, accepted: !!f.accepted } } : {}) };
		// only the newest result counts (`chosenOf`, `resultOf`), and reads see a block's first ones only: older ones go
		await takeAll(space, { type: "PlanResult", fields: { session, blockId: r.params.blockId } }, { txn });
		await space.write({ type: "PlanResult", fields: result as never }, txn, ttl);
		await space.write({ type: "PlanStrategyStat", fields: stat as never }, txn, ttl);
	}
	await takeAll(space, { type: "ForumRunDone", fields: { session } }, { txn });
	await space.write({ type: "ForumRunDone", fields: { session, runId, info: { ...r.info, startedAt: r.params.startedAt, active: false, items: { ...r.info.items, open: 0 } }, how, ts: Date.now() } as never }, txn, ttl);
	// a stop must work in an encrypted room that is closed too: only its closing line, which would be sealed, is left out
	await systemLine(space, txn, ttl, session, line).catch((e) => { if (how !== "stopped" || !(e instanceof RoomLocked)) throw e; });
}

/** Ends a run in `txn`: its entry goes (taken: only one ender succeeds), its left-over items and slots go, a
 *  ForumRunDone keeps how it ended, and the closing line is written. A run with both tables takes its tables with it;
 *  a table that finished tells its run (tableEnded). False when the run was already gone; StillHeld when another
 *  transaction holds it for long; NotOver (abort the transaction) when `over` says it still has work. */
export async function endRun(space: SpaceLike, txn: string, ttl: number, session: string, runId: string, how: "finished" | "stopped", over?: (r: RunEntry) => Promise<boolean>): Promise<boolean> {
	const e = await takeExisting(space, { type: runType(runId), fields: { session, runId } }, { txn });
	if (!e) return false;
	const r = structuredClone(e.fields as unknown as RunEntry);
	if (over && !(await over(r))) throw new NotOver();
	if (r.params.both) for (const t of ["A", "B", "F"]) {
		const c = await takeExisting(space, { type: "TableRun", fields: { session, runId: `${runId}-${t}` } }, { txn });
		if (!c) continue;
		await sweep(space, txn, session, `${runId}-${t}`);
		roll(r, c.fields as unknown as RunEntry);
	}
	await closeRun(space, txn, ttl, r, how);
	if (r.params.parent && how === "finished") await tableEnded(space, txn, ttl, r);
	return true;
}

/** A table of a run with both tables has ended, in the commit that ends it: the run takes over what it used and how
 *  it stands. The first table whose version was accepted is remembered (the other then finishes the round it is in).
 *  When both are through the run compares the two documents, if there are two and budget is left: one `compare` item
 *  per model, with slots of the run's own. With one document that one is the result. When the final round ends, the
 *  run ends with it: the result is the version the final round agreed on, else the base as it was. */
async function tableEnded(space: SpaceLike, txn: string, ttl: number, child: RunEntry): Promise<void> {
	const { session } = child, runId = child.params.parent!;
	const e = await takeExisting(space, { type: "ForumRun", fields: { session, runId } }, { txn });
	if (!e) return; // the run is gone (stopped)
	const p = structuredClone(e.fields as unknown as RunEntry);
	roll(p, child);
	p.waiting = Math.max(0, (p.waiting ?? 1) - 1);
	if (child.params.final) {
		const base = p.info.base!, ok = !!child.info.accepted;
		p.info.final = { ...p.info.final!, agreed: child.info.talk?.decisions ?? 0, accepted: ok };
		p.info.result = { table: base.table, version: ok ? child.info.accepted!.version : base.version };
		p.info.phase = "done";
		return closeRun(space, txn, ttl, p, "finished");
	}
	if (child.info.accepted && !p.first) p.first = child.params.table;
	if (p.waiting > 0) { await space.write({ type: "ForumRun", fields: { ...p, ts: Date.now() } as never }, txn, ttl); return; }
	// both tables are through: what is there to compare? A document counts when every section of it is written
	const docs: Partial<Record<TableId, number>> = {}, t = p.info.tables ?? {};
	for (const x of ["A", "B"] as const) {
		const head = await headOf(space, { session, blockId: p.params.blockId, table: x }, undefined, txn);
		if (head && head.sections.every((y) => y.rev > 1)) docs[x] = t[x]?.accepted?.version ?? head.version;
	}
	const have = Object.keys(docs) as TableId[];
	if (have.length < 2 || overBudget(p)) {
		// one document: it is the result. Two and no budget to compare them: the one that agreed, else the cheaper
		const pick = have.length === 2 ? baseOf({ accepted: { A: !!t.A?.accepted, B: !!t.B?.accepted }, compares: [], tokens: { A: t.A?.usage.tokens ?? 0, B: t.B?.usage.tokens ?? 0 } }) : null;
		const table = pick?.table ?? have[0];
		if (table) { p.info.base = { table, how: pick ? pick.how : "only", version: docs[table]! }; p.info.result = { table, version: docs[table]! }; p.info.table = table; }
		if (overBudget(p)) p.info.ended ??= "budget";
		// no result: the tables' own reason is the run's (each table has its share of the budget, so the run's whole
		// budget is rarely used up when both have used theirs; the page then says why)
		const why = [t.A?.ended, t.B?.ended].filter((x) => x && x !== "other");
		if (!table && why.length) p.info.ended ??= why.includes("budget") ? "budget" : why[0];
		p.info.phase = "done";
		return closeRun(space, txn, ttl, p, "finished");
	}
	const at = new Set([...(t.A?.present ?? []), ...(t.B?.present ?? [])]), models = p.params.models.filter((m) => at.has(m));
	const items = models.map((model) => newItem(p, "compare", { onlyModel: model }));
	p.info.compare = docs as Record<TableId, number>;
	p.info.phase = "compare"; p.pending = p.phaseLeft = items.length;
	p.info.items = { open: items.length, done: p.info.items.done };
	await space.write({ type: "ForumRun", fields: { ...p, ts: Date.now() } as never }, txn, ttl);
	for (const [agent, model] of models.entries()) await space.write({ type: slotType(p.params), fields: { session, runId, agent, model } }, txn, ttl);
	for (const x of items) await space.write(itemEntry(x), txn, ttl);
	await systemLine(space, txn, ttl, session, `Both tables are through: ${models.length} models compare the two documents blind (table A version ${docs.A}, table B version ${docs.B})`);
}

/** A run with both tables, every model has compared the documents: the base is named (compare.ts baseOf). What the
 *  other document does better goes to the base's table as proposals, and the joint final round begins: a table run
 *  of its own on the base's document, with what is left of the budget. Without such points, or without budget, the
 *  base is the result. */
async function afterCompare(d: AgentDeps, txn: string, p: RunEntry): Promise<void> {
	const { space } = d, t = p.info.tables ?? {}, versions = p.info.compare!, compares = await comparesOf(space, p.session, p.runId, txn);
	const b = baseOf({ accepted: { A: !!t.A?.accepted, B: !!t.B?.accepted }, compares, tokens: { A: t.A?.usage.tokens ?? 0, B: t.B?.usage.tokens ?? 0 } });
	const base = b.table, points = pointsFor(compares, base), budget = p.info.budget;
	p.info.base = { table: base, how: b.how, version: versions[base], prefer: b.prefer };
	p.info.table = base;
	await systemLine(space, txn, d.ttl, p.session, `The base is table ${base}'s document (${b.how === "accepted" ? "the only table that agreed" : `${b.prefer[base]} of ${compares.length} models prefer it`}); ${points.length} point${points.length === 1 ? "" : "s"} of the other document for the final round`);
	const left = { ...(budget.tokens !== undefined ? { tokens: budget.tokens - p.info.usage.tokens } : {}), ...(budget.usd !== undefined ? { usd: budget.usd - p.info.usage.costUsd } : {}) };
	const doc = { session: p.session, blockId: p.params.blockId, table: base }, head = await headOf(space, doc, undefined, txn);
	if (!points.length || !head || p.info.ended || (left.tokens ?? 1) <= 0 || (left.usd ?? 1) <= 0) { p.info.result = { table: base, version: versions[base] }; p.info.phase = "done"; return; }
	// the points as proposals of the table to itself; every model votes on each
	const runId = `${p.runId}-F`, key = { session: p.session, runId }, threads: string[] = [];
	for (const [n, x] of points.entries()) {
		const msgId = newMsgId();
		const m: PlanMessage = { ...doc, runId, msgId, thread: msgId, kind: "proposal", author: "comparison", model: "table", round: 0, ts: Date.now() + n,
			text: `Take over from the other document, section "${x.fromTitle}", into the section "${x.intoTitle}": ${x.text}`, takeover: { table: other(base), version: versions[other(base)], sectionId: x.from, title: x.fromTitle, into: x.into } };
		await space.write({ type: "PlanMessage", fields: m as never }, txn, d.ttl);
		threads.push(msgId);
	}
	const { both: _b, ...rest } = p.params, present = t[base]?.present?.length ? t[base]!.present! : p.params.models;
	const params: RunParams = { ...rest, runId, table: base, way: "parallel", rounds: 1, parent: p.runId, final: true, budget: left, startedAt: Date.now() };
	const items = present.map((model) => newItem(key, "reply", { onlyModel: model, table: base, threads, deadline: Date.now() + replyWaitMs() }));
	const info: RunInfo = { active: true, runId, blockId: p.params.blockId, table: base, rounds: 1, models: p.params.models, perModel: p.params.perModel, aliases: p.params.aliases, phase: "revise", present, writer: present[0]!,
		doc: { table: base, version: head.version, sections: head.sections.length, written: head.sections.length }, items: { open: items.length, done: 0 }, usage: { tokens: 0, costUsd: 0 }, budget: left };
	const owners = Object.fromEntries(head.sections.map((x) => [x.sectionId, present.includes(x.model) ? x.model : present[0]!]));
	await space.write({ type: "TableRun", fields: { ...key, params, info, pending: items.length, phaseLeft: items.length, owners, ts: Date.now() } as never }, txn, d.ttl);
	let agent = 0;
	for (const model of present) for (let i = 0; i < p.params.perModel; i++) await space.write({ type: slotType(p.params), fields: { ...key, agent: agent++, model } }, txn, d.ttl);
	for (const x of items) await space.write(itemEntry(x), txn, d.ttl);
	p.info.final = { points: points.length };
	p.info.phase = "final"; p.waiting = 1;
}

/** Runs `fn` in a fresh transaction (renewed while it runs, aborted on any failure, listed in `open` so a shutdown can
 *  abort it). */
async function inTxn<T>(space: SpaceLike, open: Set<string>, fn: (txn: string) => Promise<T>): Promise<T> {
	const t = await space.createTransaction(ITEM_LEASE_MS);
	open.add(t.id);
	const stop = keepAlive(space, t.id, ITEM_LEASE_MS);
	try { const v = await fn(t.id); await space.commit(t.id); return v; }
	// a refused abort (the space's call rate) is tried once more after its window: else the transaction keeps what it took
	// (the run entry, the item) until its lease lapses
	catch (e) { await space.abort(t.id).catch(() => pause(1100).then(() => space.abort(t.id)).catch(() => {})); throw e; }
	finally { stop(); open.delete(t.id); }
}

/** Asks the model process for a call and waits for its answer, in `txn`: the answer is taken in the item's
 *  transaction, so if the item is cut off it stays for the next try. The call's id belongs to the item (and its try),
 *  so a repeated item finds the answer from before (or the call still waiting: written `unique`) instead of paying for
 *  a second call. `until`: a deadline of the caller's own, after which it waits no longer. */
export async function callModel(space: SpaceLike, txn: string, call: LlmCall, until = Infinity): Promise<LlmResultEntry> {
	const tmpl = { type: "LlmResult", fields: { callId: call.callId } };
	let r = await space.take(tmpl, NO_WAIT, { txn });
	if (!r) {
		try { await space.write({ type: callType(call), fields: call as never }, null, modelWaitMs() + 60_000, { unique: ["callId"] }); }
		catch (e) { if (!(e instanceof UniqueConflict)) throw e; } // asked before, the answer is still coming
		const end = Math.min(until, Date.now() + modelWaitMs());
		while (!r && Date.now() < end) r = await space.take(tmpl, Math.min(20_000, Math.max(1, end - Date.now())), { txn });
		// given up: a call no model process has taken yet is withdrawn, so nobody pays for an answer nobody fetches
		if (!r) await space.take({ type: callType(call), fields: { callId: call.callId } }, NO_WAIT).catch(() => null);
	}
	return (r?.fields as unknown as LlmResultEntry | undefined) ?? { callId: call.callId, session: call.session, ok: false, error: Date.now() >= until ? "the reply came too late" : "the model process did not answer in time", ts: Date.now() };
}

/** How long an agent of a run in a closed encrypted room waits before it looks again. */
const LOCKED_PAUSE_MS = 2_000;

export type AgentDeps = { space: SpaceLike; ttl: number; open: Set<string>; stopping: () => boolean };

/** One agent of a run: takes the items it may do, one after the other, until the run is over (or the process stops). */
export async function agentLoop(d: AgentDeps, slot: Slot): Promise<void> {
	const { space } = d;
	while (!d.stopping()) {
		try {
			let run: RunEntry | null;
			try { run = await readRun(space, slot.session, slot.runId); }
			catch (e) { if (e instanceof StillHeld) { await pause(300); continue; } throw e; } // held for long: not gone
			if (!run) return;
			// a run with both tables that waits for a table has nothing for an agent of its own: the slot is used up
			if (run.waiting && !run.pending) return;
			if (await workOnce(d, slot, run.info.present ?? [])) continue;
			if (await maybeEnd(d, slot)) return;
			await pause(300);
		} catch (e) {
			// an encrypted room that is closed (sealed-space.ts): the run waits, its items stay as they were, until a
			// member opens the room again
			if (e instanceof RoomLocked) { await pause(LOCKED_PAUSE_MS); continue; }
			throw e;
		}
	}
}

/** May this agent take this item now? An item for one model waits for an agent of that model, until its deadline. A
 *  revision of objections is not for the models that raised them, unless every model at the table did. */
const eligible = (it: WorkItem, model: string, now: number, present: string[]) => (it.notBefore ?? 0) <= now && (!it.onlyModel || it.onlyModel === model || (!!it.deadline && now > it.deadline))
	&& !(it.notModels?.includes(model) && present.some((m) => !it.notModels!.includes(m)));

/** Takes and does one item this agent may do; false when there was none (or the only ones are not due yet). */
async function workOnce(d: AgentDeps, slot: Slot, present: string[]): Promise<boolean> {
	const { space } = d, now = Date.now();
	const rows = (await space.readAll({ type: "WorkItem", fields: { session: slot.session, runId: slot.runId } }, { limit: 500 }))
		.map((e) => ({ id: e.id, it: e.fields as unknown as WorkItem }))
		.filter(({ it }) => eligible(it, slot.model, now, present))
		.sort((a, b) => a.it.ts - b.it.ts);
	for (const { id, it } of rows) {
		try {
			const did = await inTxn(space, d.open, async (txn) => {
				if (!(await space.take({ id }, NO_WAIT, { txn }))) return null; // another agent took it first
				try { await execute(d, slot, it, txn); return "done" as const; }
				catch (e) {
					// the budget is held by calls in flight: the item goes back for a little while, not as a failed try
					if (e instanceof Wait) { await space.write(itemEntry({ ...it, notBefore: Date.now() + 2000 }), txn, d.ttl); return "waiting" as const; }
					if (!(e instanceof ModelFailed)) throw e;
					// handled in this transaction: the failed answer is used up, the item goes back or counts as done
					await failed(d, it, txn, e.message, e.usage);
					return "done" as const;
				}
			});
			if (did === null) continue;
			return did !== "waiting";
		} catch (e) {
			if (e instanceof RoomLocked) throw e; // the room closed: the item is back as it was, not a failed try
			if (e instanceof StillHeld) return true; // the run stayed held: the item is back, try again
			// the run is gone (stopped, ended): the item it came back with goes too, it would only wait for its TTL
			// (the answer of its call too, which came back with the aborted transaction, and a call nobody took yet)
			if (e instanceof RunGone) {
				await space.take({ id }, NO_WAIT).catch(() => null);
				for (const type of ["LlmResult", "LlmCall", "OwnCall"]) await takeAll(space, { type, fields: { session: it.session, itemId: it.itemId } }).catch(() => null);
				return false;
			}
			if (d.stopping()) return false;
			console.error("[agents] item failed", it.kind, (e as Error).message);
			// the failure is booked first (the try counts, what its call used is paid). Only then the answer of the try,
			// which came back with the aborted transaction, goes: the next try asks anew. If the booking itself fails,
			// the answer stays, the item is done again with it, and nothing paid is lost
			const booked = await inTxn(space, d.open, async (txn) => { if (await space.take({ id }, NO_WAIT, { txn })) await failed(d, it, txn, (e as Error).message, paid.get(it)); }).then(() => true, () => false);
			if (booked) await takeAll(space, { type: "LlmResult", fields: { session: it.session, itemId: it.itemId } }).catch(() => null);
			return true;
		}
	}
	return false;
}

/** A failed item, in `txn` (the item is already taken): after a fatal failure (the day's model calls used up) the run
 *  ends as over budget; a passing one is tried again later with a new call, at most MAX_TRIES times; otherwise the
 *  item counts as done with nothing handed in. What the failed call used is booked on the run either way. */
async function failed(d: AgentDeps, it: WorkItem, txn: string, why: string, usage?: Usage): Promise<void> {
	const { space } = d, tries = (it.tries ?? 0) + 1;
	if (!FATAL_LLM.test(why) && !FINAL.test(why) && tries < MAX_TRIES) {
		// under the run's lock also without a usage to book: a run that is gone (stopped while the call was out) throws
		// RunGone here, and the item goes with it instead of waiting for a try nobody makes
		await updateRun(space, txn, d.ttl, it.session, it.runId, (r) => book(r, usage, it.itemId));
		await space.write(itemEntry({ ...it, tries, notBefore: Date.now() + 2000 * tries }), txn, d.ttl);
		return;
	}
	await updateRun(space, txn, d.ttl, it.session, it.runId, async (r) => {
		book(r, usage, it.itemId);
		if (FATAL_LLM.test(why)) r.info.ended ??= "budget";
		const who = r.params.aliases[it.onlyModel ?? ""] ?? "a model", reason = why.slice(0, 120);
		r.info.note = it.kind === "rollcall" ? `${who} did not answer the roll call (${reason})` : it.kind === "describe" ? `${who} did not describe a picture (${reason}); the table knows it by its name only` : it.kind === "kickoff" ? `${who} said nothing at the kickoff (${reason})` : it.kind === "reply" ? `${who} did not reply to the table (${reason}); the run goes on without its reply` : it.kind === "outline" ? `${who} wrote no outline (${reason}); the run ends without a document` : it.kind === "check" ? `the document could not be checked (${reason})` : it.kind === "turn" ? `${who} did not take its turn (${reason}); the turn passes on` : it.kind === "compare" ? `${who} did not compare the documents (${reason})` : `${who} did not write a section (${reason}); it keeps what it is to say`;
		await finish(d, txn, r, it);
	});
}

/** A model call of an item; ModelFailed when it does not answer. The call id carries the item's try. */
async function ask(d: AgentDeps, txn: string, it: WorkItem, slot: Slot, run: RunEntry, n: number, kind: CallKind, more: Partial<LlmCall> = {}, until = Infinity): Promise<Record<string, unknown>> {
	await admit(d, it);
	// an agents process that dies hard during the call leaves its ItemStart behind: an item that took down MAX_DEATHS
	// processes is given up instead of taking down the next one (a graceful stop cancels the marker)
	const k = { session: it.session, runId: it.runId, itemId: it.itemId };
	const deaths = await d.space.count({ type: "ItemStart", fields: k });
	if (deaths >= MAX_DEATHS) throw new ModelFailed(`the agents process stopped ${deaths} times while working on this item`);
	const start = await d.space.write({ type: "ItemStart", fields: k }, null, modelWaitMs() + 120_000);
	let res: LlmResultEntry;
	try { res = await callModel(d.space, txn, { callId: `${it.itemId}-t${it.tries ?? 0}-c${n}`, session: it.session, runId: it.runId, itemId: it.itemId, kind, agent: slot.agent, model: slot.model, lang: run.params.lang, ...(run.params.client ? { client: run.params.client } : {}), ...(run.params.store ? { store: run.params.store } : {}), ts: Date.now(), ...more }, until); }
	finally { await d.space.cancel(start.id).catch(() => {}); }
	if (!res.ok || !res.value) throw new ModelFailed(res.error ?? "the model call failed", res.usage);
	paid.set(it, res.usage ?? (res.value.usage as Usage | undefined));
	return res.value;
}

/** The work of an item that may read in the task's sources first (calls.ts): model calls in steps, each either a
 *  request for reading calls, which the sources process answers and a ReadStep keeps, or the work itself, which is
 *  returned. A step is kept and its call booked in one commit, so after a crash the next agent goes on behind the
 *  last kept step: nothing is read or booked twice. Without sources it is one call. */
async function work(d: AgentDeps, txn: string, it: WorkItem, slot: Slot, run: RunEntry, kind: CallKind, more: Partial<LlmCall>, until = Infinity): Promise<{ text: string; usage?: Usage }> {
	const { space } = d, sources = await sourcesOf(space, it.session, run.params.blockId);
	// a model may also search the web when research is on for the room (research.ts)
	const scripting = await scriptsOn(space);
	// pictures on request (VIEW, calls.ts): in such a run a model that takes pictures may ask for them in steps, as it reads
	const index = run.params.pictures === "view" && ["kickoff", "outline", "draft", "revise", "review", "turn"].includes(kind) ? await imagesOf(space, it.session, run.params.blockId) : [];
	const viewing = index.length > 0 && (await seeingModels(space, run.params.client)).has(slot.model);
	const reading = sources.length > 0 || scripting || viewing || (await researchOn(space, it.session, run.params.client));
	for (;;) {
		const steps = reading ? await readSteps(space, it.session, it.itemId) : [];
		// the steps before were booked as they were kept: the budget may be gone by now
		if (steps.length) { const now = await readRun(space, it.session, it.runId); if (!now) throw new RunGone(); if (now.info.ended || overBudget(now)) throw new ModelFailed("the run's budget is used up"); }
		const v = await ask(d, txn, it, slot, run, steps.length, kind, more, until) as { text: string; usage?: Usage };
		// a script (scripts.ts): run in the sandbox, kept as a ScriptRun with its step, its result shown as data
		const asked = scripting ? parseRun(String(v.text)) : null;
		// (asked anew for each program: what the prompt offered is no permission)
		const python = asked && asked.language !== "js" ? !(await pythonProblem(space, run.params.client)) : false;
		if (asked && asked.language !== "js" && !(asked.language === "python" && python)) {
			// a program in a language that may not be used: not run, and the model is told (a step like a reading, no run used up)
			if (!mayRead(steps)) throw new ModelFailed("the model asked to run a script when it had to hand in its work", v.usage);
			const step: ReadStep = { session: it.session, runId: it.runId, itemId: it.itemId, step: steps.length, slot: `${it.itemId}:${steps.length}`, requests: [`run ${asked.name}`], text: `> run ${asked.name}\nNot run: ${python ? "the sandbox runs JavaScript, in a \`\`\`js block, and Python, in a \`\`\`python block. Write the program in one of them" : "the sandbox runs JavaScript only, in a \`\`\`js block. Write the program in JavaScript"} or hand in your work.`, ...(v.usage ? { usage: v.usage } : {}), ts: Date.now() };
			await inTxn(space, d.open, async (t) => {
				try { await space.write({ type: "ReadStep", fields: step as never }, t, d.ttl, { unique: ["slot"] }); }
				catch (e) { if (e instanceof UniqueConflict) return; throw e; } // kept before (and booked with it)
				await updateRun(space, t, d.ttl, it.session, it.runId, (r) => book(r, v.usage, it.itemId, true));
			});
			paid.set(it, undefined);
			continue;
		}
		if (asked) {
			const { code } = asked, language = asked.language!;
			if (!mayRead(steps)) throw new ModelFailed("the model asked to run a script when it had to hand in its work", v.usage);
			const by = `${run.params.aliases[slot.model] ?? slot.model} (${slot.model})`, left = scriptLimits().perItem - steps.filter((x) => x.script).length;
			const requestId = `${it.itemId}-x${steps.length}-${rid()}`, scriptId = scriptIdOf(requestId);
			const result = left > 0 ? await askScript(space, { session: it.session, blockId: run.params.blockId, code, by, requestId, language, ...(run.params.client ? { client: run.params.client } : {}) }) : null;
			const text = `> run script:${scriptId}\n\`\`\`${language}\n${code.slice(0, 4000)}\n\`\`\`\n${result ? resultText(result) : "Not run: this work has no runs left. Hand in your work."}`;
			const step: ReadStep = { session: it.session, runId: it.runId, itemId: it.itemId, step: steps.length, slot: `${it.itemId}:${steps.length}`, requests: [`run script:${scriptId}`], text: text.length > READING.resultBytes ? text.slice(0, READING.resultBytes) + "\n…" : text, ...(result ? { script: scriptId } : {}), ...(v.usage ? { usage: v.usage } : {}), ts: Date.now() };
			await inTxn(space, d.open, async (t) => {
				try { await space.write({ type: "ReadStep", fields: step as never }, t, d.ttl, { unique: ["slot"] }); }
				catch (e) { if (e instanceof UniqueConflict) return; throw e; } // kept before (and booked with it)
				if (result) { const { requestId: _r, session: _s, ts: _t, ...kept } = result; await space.write({ type: "ScriptRun", fields: { session: it.session, blockId: run.params.blockId, scriptId, code, language, result: kept, by, runId: it.runId, ts: Date.now() } satisfies ScriptRun as never }, t, d.ttl); }
				await updateRun(space, t, d.ttl, it.session, it.runId, (r) => book(r, v.usage, it.itemId, true));
			});
			if (result) await pruneScriptRuns(space, it.session).catch(() => 0);
			paid.set(it, undefined);
			continue;
		}
		const view = viewing ? parseViews(String(v.text), index) : null;
		if (view) {
			if (!mayView(steps)) throw new ModelFailed("the model asked for pictures when it had to hand in its work", v.usage);
			const had = new Set(viewedOf(steps)), fresh = view.ids.filter((id) => !had.has(id)).slice(0, VIEWING.perItem - had.size);
			const names = new Map(index.map((x) => [x.imageId, x.name]));
			const text = [
				fresh.length ? `> view ${fresh.join(", ")}\nAttached from your next message on: ${fresh.map((id) => `${id} (${names.get(id)})`).join(", ")}.` : "> view\nNo new picture: name pictures by their ids in the index.",
				...(view.unknown.length ? [`Not in the index: ${view.unknown.join("; ")}`] : []),
			].join("\n");
			const by = run.params.aliases[slot.model] ?? slot.model;
			const step: ReadStep = { session: it.session, runId: it.runId, itemId: it.itemId, blockId: run.params.blockId, step: steps.length, slot: `${it.itemId}:${steps.length}`, requests: fresh.map((id) => `view ${id}`), views: fresh, by, text, ...(v.usage ? { usage: v.usage } : {}), ts: Date.now() };
			await inTxn(space, d.open, async (t) => {
				try { await space.write({ type: "ReadStep", fields: step as never }, t, d.ttl, { unique: ["slot"] }); }
				catch (e) { if (e instanceof UniqueConflict) return; throw e; } // kept before (and booked with it)
				await updateRun(space, t, d.ttl, it.session, it.runId, (r) => book(r, v.usage, it.itemId, true));
			});
			paid.set(it, undefined);
			continue;
		}
		const reads = reading ? parseReads(String(v.text), sources.map((x) => x.sourceId)) : null;
		if (!reads) return v;
		if (!mayRead(steps)) throw new ModelFailed("the model asked to read when it had to hand in its work", v.usage);
		const texts: string[] = [];
		for (const r of reads) {
			let text: string;
			// a call on a source the task does not have is answered here; a search is asked by its model
			if (r.call.op !== "web" && !sources.some((x) => x.sourceId === r.sourceId)) { texts.push(`> ${r.line}\nThe task has no such source.`); continue; }
			const call = r.call.op === "web" ? { ...r.call, by: `${run.params.aliases[slot.model] ?? slot.model} (${slot.model})`, ...(run.params.client ? { client: run.params.client } : {}) } : r.call;
			try { text = (await askSources(space, { requestId: `${it.itemId}-s${steps.length}-${texts.length}-${rid()}`, session: it.session, blockId: run.params.blockId, op: "call", sourceId: r.sourceId as SourceId, call, ts: Date.now() })).text ?? ""; }
			catch (e) { if (e instanceof RoomLocked) throw e; throw new ModelFailed(`the sources did not answer: ${(e as Error).message}`, v.usage); }
			texts.push(`> ${r.line}\n${text.length > READING.resultBytes ? text.slice(0, READING.resultBytes) + "\n…" : text}`);
		}
		if (!reads.length) texts.push("(none of your lines was a reading call: use list, read or search)");
		const step: ReadStep = { session: it.session, runId: it.runId, itemId: it.itemId, step: steps.length, slot: `${it.itemId}:${steps.length}`, requests: reads.map((r) => r.line), text: texts.join("\n\n"), ...(v.usage ? { usage: v.usage } : {}), ts: Date.now() };
		await inTxn(space, d.open, async (t) => {
			try { await space.write({ type: "ReadStep", fields: step as never }, t, d.ttl, { unique: ["slot"] }); }
			catch (e) { if (e instanceof UniqueConflict) return; throw e; } // kept before (and booked with it)
			await updateRun(space, t, d.ttl, it.session, it.runId, (r) => book(r, v.usage, it.itemId, true));
		});
		paid.set(it, undefined); // booked with the step: a failure after it has nothing of this call to book
	}
}

const docOf = (r: RunEntry) => ({ session: r.session, blockId: r.params.blockId, table: r.params.table });
/** Who writes which section: at table A the writer all of them, at table B the models at the table in turn. */
const ownersFor = (r: RunEntry, sectionIds: string[], first = r.info.writer!) => (parallel(r) ? deal(sectionIds, r.info.present ?? [first], r.params.aliases, first) : Object.fromEntries(sectionIds.map((id) => [id, r.info.writer!])));
const draftsFor = (r: RunEntry, sectionIds: string[]) => sectionIds.map((sectionId) => newItem(r, "draft", { onlyModel: r.owners?.[sectionId] ?? r.info.writer!, table: r.params.table, sectionId }));

/** The items that begin the writing, in the run's update: the outline (at table B one of every model, unless the
 *  person fixed the headings), or on a block that has a document from an earlier run the sections that still only
 *  say what they are to say (their first revision). */
async function writing(d: AgentDeps, r: RunEntry): Promise<WorkItem[]> {
	const table = r.params.table, head = await headOf(d.space, docOf(r));
	if (!head) {
		const task = (await readExisting(d.space, { type: "PlanTask", fields: { session: r.session, blockId: r.params.blockId } }))?.fields as unknown as PlanTask | undefined;
		r.info.phase = "outline";
		return (parallel(r) && !task?.outline.length ? r.info.present ?? [] : [r.info.writer!]).map((model) => newItem(r, "outline", { onlyModel: model, table }));
	}
	const open = head.sections.filter((x) => x.rev === 1);
	r.owners ??= ownersFor(r, head.sections.map((x) => x.sectionId));
	r.info.doc = { table, version: head.version, sections: head.sections.length, written: head.sections.length - open.length };
	// the rounds of ballots earlier runs held on this document count on: a new run does not start the target moving again
	const earlier = new Set((await ballotsOf(d.space, docOf(r))).filter((x) => x.runId !== r.runId).map((x) => `${x.runId}:${x.round}`)).size;
	if (earlier) r.info.roundsBefore = earlier;
	// every section is written: the document is checked (again)
	r.info.phase = open.length ? "draft" : "check";
	return open.length ? draftsFor(r, open.map((x) => x.sectionId)) : [newItem(r, "check", { table })];
}

/** What follows the roll call (and the descriptions of the pictures), in the run's update: a block without a document
 *  begins with the kickoff, every model at the table says how it understands the brief; a block that has one goes on
 *  writing it. */
async function opening(d: AgentDeps, r: RunEntry): Promise<WorkItem[]> {
	if (await headOf(d.space, docOf(r))) return writing(d, r);
	r.info.phase = "kickoff";
	return (r.info.present ?? []).map((model) => newItem(r, "kickoff", { onlyModel: model, table: r.params.table }));
}

/** The proposals with a majority become decisions, in the run's update. A decided proposal to take over a section of
 *  the other table's document becomes work: an objection of the table to its own section, with the origin, which no
 *  reviser can decline. Its revisions are returned, to be done now, by whichever model takes them. */
async function settleTalk(d: AgentDeps, txn: string, r: RunEntry): Promise<WorkItem[]> {
	const messages = await messagesOf(d.space, docOf(r), txn);
	const decisions = decide(messages, await decisionsOf(d.space, docOf(r), txn), r.info.present ?? [], docOf(r));
	const made: PlanObjection[] = [];
	for (const x of decisions) {
		await d.space.write({ type: "PlanDecision", fields: x as never }, txn, d.ttl);
		const take = messages.find((m) => m.msgId === x.thread)?.takeover;
		if (!take) continue;
		const o: PlanObjection = { ...docOf(r), runId: r.runId, objId: `o${rid()}`, sectionId: take.into, defect: `The table decided: ${x.text}`, fix: `Work in what the section "${take.title}" of the other document does better, as far as it fits this document.`, author: "table", model: "table", round: r.info.round ?? 0, state: "open", origin: { table: take.table, version: take.version, sectionId: take.sectionId, title: take.title }, ts: Date.now() + made.length };
		await d.space.write({ type: "PlanObjection", fields: o as never }, txn, d.ttl);
		made.push(o);
	}
	r.info.talk = { messages: messages.filter((m) => m.runId === r.runId).length, decisions: (r.info.talk?.decisions ?? 0) + decisions.length };
	if (!made.length) return [];
	return [...new Set(made.map((o) => o.sectionId))].map((sectionId) => newItem(r, "revise", { table: r.params.table, sectionId, objections: made.filter((o) => o.sectionId === sectionId).map((o) => o.objId) }));
}

/** The proposals of a model's messages that ask to take over a section of the other table (talk.ts takeoverOf), with
 *  what they name looked up: the section there, in the version this table was shown, and the section here. */
async function withTakeovers(space: SpaceLike, run: RunEntry, own: PlanDoc, said: Said[]): Promise<Said[]> {
	if (!said.some((x) => x.kind === "proposal" && takeoverOf(x.text))) return said;
	const o = await otherTable(space, run);
	if (!o) return said;
	const find = (doc: PlanDoc, title: string) => doc.sections.find((x) => x.title.toLowerCase() === title.toLowerCase());
	return said.map((x) => {
		const t = x.kind === "proposal" ? takeoverOf(x.text) : null, from = t ? find(o.doc, t.from) : undefined, into = t ? find(own, t.into) : undefined;
		return from && into ? { ...x, takeover: { table: o.table, version: o.doc.version, sectionId: from.sectionId, title: from.title, into: into.sectionId } } : x;
	});
}

/** The table has talked, in the run's update: the proposals with a majority become decisions, and the writing begins. */
async function afterTalk(d: AgentDeps, txn: string, r: RunEntry): Promise<WorkItem[]> {
	await settleTalk(d, txn, r);
	return writing(d, r);
}

/** Table B, every outline is proposed: with several the table picks one, with one it is taken, with none the run has
 *  nothing to write along. */
async function afterOutlines(d: AgentDeps, txn: string, r: RunEntry): Promise<WorkItem[]> {
	const outlines = await outlinesOf(d.space, docOf(r), r.runId, txn);
	if (!outlines.length) { r.info.note = "nobody proposed an outline; the run ends without a document"; return []; }
	if (outlines.length === 1) return adopt(d, txn, r);
	r.info.phase = "pick";
	return (r.info.present ?? []).map((model) => newItem(r, "pick", { onlyModel: model, table: r.params.table }));
}

/** Table B, the table has picked: the outline most models named becomes the document's first version, and its
 *  sections are dealt out among the models at the table, beginning with the one who proposed it. */
async function adopt(d: AgentDeps, txn: string, r: RunEntry): Promise<WorkItem[]> {
	const outlines = await outlinesOf(d.space, docOf(r), r.runId, txn);
	const picks = (await d.space.readAll({ type: "OutlinePick", fields: { ...docOf(r), runId: r.runId } }, { limit: 20, txn })).map((e) => e.fields as unknown as OutlinePick);
	const chosen = pickedOutline(outlines, picks, r.params.aliases);
	if (!chosen) return [];
	const version = await writeVersion(d.space, txn, d.ttl, docOf(r), { author: chosen.author, model: chosen.model }, { changes: chosen.sections.map((x) => ({ title: x.title, text: x.intent })) });
	const ids = version.sections.map((x) => x.sectionId), votes = picks.filter((p) => p.choice === chosen.model && p.model !== chosen.model).length;
	r.owners = ownersFor(r, ids, chosen.model);
	r.info.doc = { table: r.params.table, version: version.version, sections: ids.length, written: 0 };
	r.info.phase = "draft";
	await systemLine(d.space, txn, d.ttl, r.session, outlines.length > 1 ? `The table writes along the outline of ${r.params.aliases[chosen.model]} (${votes} of ${picks.length} picks, ${outlines.length} outlines)` : `The table writes along the outline of ${r.params.aliases[chosen.model]}, the only one proposed`);
	return draftsFor(r, ids);
}

/** Table A: the turn passes on, to the next model of the round, or, when every model had it, to the ballots of all.
 *  From the second round on a model whose ballot of the round before counts as an approval is passed over while no
 *  objection is open: it has nothing to take up. */
async function passOn(d: AgentDeps, txn: string, r: RunEntry): Promise<WorkItem[]> {
	const table = r.params.table, round = r.info.round ?? 1, left = [...(r.turns ?? [])];
	const idle = round > 1 && !(await objectionsOf(d.space, docOf(r), txn)).some((o) => o.state === "open");
	const approved = idle ? new Set((await ballotsOf(d.space, docOf(r), txn)).filter((b) => b.runId === r.runId && b.round === round - 1 && b.counts).map((b) => b.model)) : new Set<string>();
	let next = left.shift();
	while (next && approved.has(next)) next = left.shift();
	r.turns = left; r.checks = 0;
	if (next) { r.info.turn = next; r.info.phase = "turn"; return [newItem(r, "turn", { onlyModel: next, table, deadline: Date.now() + turnWaitMs() })]; }
	delete r.info.turn;
	r.info.phase = "review";
	return (r.info.present ?? []).map((model) => newItem(r, "review", { onlyModel: model, table }));
}

/** The document is checked and its findings are dealt with. While the run has rounds left and the version passes the
 *  checks, the next round begins: at table B with the ballots of all, at table A with the turn, which goes round the
 *  table before the ballots (in the first round past the writer, whose turn the first draft was). At table A a check
 *  inside a round passes the turn on. Else the run has nothing more to do. */
async function afterCheck(d: AgentDeps, txn: string, r: RunEntry): Promise<WorkItem[]> {
	r.info.phase = "done";
	if (r.params.rounds === 0) return [];
	// a version that fails the checks gets no ballots
	if (r.info.check && !r.info.check.ok) { r.info.ended = "checks"; return []; }
	if (!parallel(r) && r.info.turn) return passOn(d, txn, r);
	// a run that only votes: one round of ballots on the document as it is, the closing one
	if (r.params.vote) {
		if (r.info.round) { r.info.ended = "rounds"; return []; }
		r.info.round = 1; r.checks = 0; r.info.closing = true; r.info.phase = "review";
		return (r.info.present ?? []).map((model) => newItem(r, "review", { onlyModel: model, table: r.params.table }));
	}
	if ((r.info.round ?? 0) >= r.params.rounds) {
		// table B ends its last round with revisions: the table votes once more on what they made of the document, and
		// nothing is revised after these closing ballots (table A's rounds end with ballots in any case)
		const head = parallel(r) && r.info.round && !r.info.closing ? await headOf(d.space, docOf(r)) : null;
		if (head && r.balloted !== undefined && head.version !== r.balloted) {
			r.info.round = (r.info.round ?? 0) + 1; r.checks = 0; r.info.closing = true; r.info.phase = "review";
			return (r.info.present ?? []).map((model) => newItem(r, "review", { onlyModel: model, table: r.params.table }));
		}
		r.info.ended = "rounds"; return [];
	}
	// a run with both tables: the other table agreed first, so this one finished the round it was in and begins no other
	// (its first round it has in any case: a document nobody voted on is not compared)
	if (r.params.parent && !r.params.final && r.info.round) {
		const p = await readRun(d.space, r.session, r.params.parent).catch(() => null);
		if (p?.first && p.first !== r.params.table) { r.info.ended = "other"; return []; }
	}
	r.info.round = (r.info.round ?? 0) + 1; r.checks = 0;
	if (!parallel(r)) { const present = r.info.present ?? []; r.turns = r.info.round === 1 ? present.filter((m) => m !== r.info.writer) : [...present]; return passOn(d, txn, r); }
	r.info.phase = "review";
	return (r.info.present ?? []).map((model) => newItem(r, "review", { onlyModel: model, table: r.params.table }));
}

/** One revision for each section with open objections: it takes up all of them and is not for the models that
 *  raised them. */
const revisions = (r: RunEntry, all: PlanObjection[]): WorkItem[] => [...new Set(all.filter((o) => o.state === "open").map((o) => o.sectionId))].map((sectionId) => {
	const of = all.filter((o) => o.state === "open" && o.sectionId === sectionId);
	return newItem(r, "revise", { table: r.params.table, sectionId, objections: of.map((o) => o.objId), notModels: [...new Set(of.map((o) => o.model))] });
});

/** Table B, every model has written its ballot: the table has agreed (ballots.ts tally), or the open objections go
 *  to their revisions and what was said to the table is answered, or the table is stuck: then it asks the person. */
async function afterReview(d: AgentDeps, txn: string, r: RunEntry): Promise<WorkItem[]> {
	const doc = docOf(r), table = r.params.table, round = r.info.round ?? 1, present = r.info.present ?? [];
	const all = await objectionsOf(d.space, doc, txn), head = (await headOf(d.space, doc))!;
	r.info.objections = { raised: all.filter((o) => o.runId === r.runId).length, open: all.filter(stands).length };
	const ballots = (await ballotsOf(d.space, doc, txn)).filter((x) => x.runId === r.runId && x.round === round);
	const said = (await messagesOf(d.space, doc, txn)).filter((m) => m.runId === r.runId && m.round === round), owing = owed(said, present, r.params.aliases).byModel;
	// the sections that changed since the last round of ballots, each with who wrote it as it is now
	const before = r.balloted ? await headOf(d.space, doc, r.balloted) : null;
	const changed = head.sections.filter((x) => before?.sections.find((y) => y.sectionId === x.sectionId)?.rev !== x.rev).map((x) => ({ sectionId: x.sectionId, model: x.model }));
	const barred = all.filter((o) => o.state === "open" && (o.model === "human" || o.model === "checker")).length;
	const t = tally({ present, ballots, owing: [...owing.keys()], changed, first: !before, barred });
	r.info.ballots = { round, approve: t.approvals.length, of: present.length };
	r.balloted = head.version;
	// the table's word on the sources it voted on in this round: once all ballots are in, so no vote goes unseen
	const votes = (await d.space.readAll({ type: "SourceVote", fields: { session: r.session, runId: r.runId, round } }, { limit: 500, txn })).map((e) => e.fields as unknown as SourceVote);
	for (const address of [...new Set(votes.map((v) => v.address))]) {
		const decided = await tableDecides(d.space, txn, d.ttl, r.session, address, votes.filter((v) => v.address === address), present, r.params.aliases);
		if (decided) await systemLine(d.space, txn, d.ttl, r.session, decided.state === "accepted" ? `The table kept the source "${decided.title}" (${decided.decidedBy})` : `The table declined the source "${decided.title}": ${decided.reason}`);
	}
	if (t.accepted) return accept(d, txn, r, head.version, round, t.approvals);
	// the closing ballots: no majority, and nothing is revised after them
	if (r.info.closing) { r.info.ended = "rounds"; r.info.phase = "done"; return []; }
	r.history = [...(r.history ?? []), { round, standing: all.filter(stands).map((o) => o.objId).sort(), approvals: t.approvals.length }];
	// a majority that waits only for replies (a proposal or a question of this round, often one handed in with a later
	// ballot, which those who voted before could not have answered): the replies come first, nothing is revised, and
	// the ballots are counted again (afterReplies)
	if (owing.size && tally({ present, ballots, owing: [], changed, first: !before, barred }).accepted) {
		r.recount = { round, version: head.version, changed, first: !before };
		r.info.phase = "revise";
		return [...owing].map(([model, threads]) => newItem(r, "reply", { onlyModel: model, table, threads, deadline: Date.now() + replyWaitMs() }));
	}
	// table B: the open objections go to their revisions. Table A: they wait for the turns of the next round
	const items = parallel(r) ? revisions(r, all) : [];
	for (const [model, threads] of owing) items.push(newItem(r, "reply", { onlyModel: model, table, threads, deadline: Date.now() + replyWaitMs() }));
	if (!stalled(r.history)) {
		if (items.length) { r.info.phase = "revise"; return items; }
		if (!parallel(r) && all.some((o) => o.state === "open")) return afterCheck(d, txn, r);
	}
	return stuck(d, txn, r, all, head, t, round);
}

/** The table accepted a version by majority. */
async function accept(d: AgentDeps, txn: string, r: RunEntry, version: number, round: number, approvals: string[]): Promise<WorkItem[]> {
	const doc = docOf(r), of = (r.info.present ?? []).length;
	const entry: PlanAccept = { ...doc, version, by: "majority", approvals, of, round, ts: Date.now() };
	await takeAll(d.space, { type: "PlanAccept", fields: { session: doc.session, blockId: doc.blockId, table: doc.table } }, { txn });
	await d.space.write({ type: "PlanAccept", fields: entry as never }, txn, d.ttl);
	r.info.accepted = { version, round, approvals: approvals.length, of };
	r.info.phase = "accepted";
	await systemLine(d.space, txn, d.ttl, r.session, `The table accepted version ${version} in round ${round}: ${approvals.map((m) => r.params.aliases[m]).sort().join(", ")} approve (${approvals.length} of ${of})`);
	// the report on sources (register.ts): what the accepted version cites that the room has not accepted
	const head = (await headOf(d.space, doc, version))!;
	const not = unacceptedIn(await refsOf(d.space, r.session, txn), r.params.blockId, await sourceFiles(d.space, r.session, r.params.blockId), (await fullDoc(d.space, head)).sections);
	if (not.length) await systemLine(d.space, txn, d.ttl, r.session, unacceptedLine(version, not));
	return [];
}

/** The replies a round of ballots waited for are in (afterReview, `recount`): its ballots are counted again, now
 *  without the threads that got their reply. Accepted, or the round goes on as any other: the open objections to their
 *  revisions (table B), or null: on as after the replies of any round. */
async function afterReplies(d: AgentDeps, txn: string, r: RunEntry): Promise<WorkItem[] | null> {
	const { round, version, changed, first } = r.recount!;
	delete r.recount;
	// what the replies decided comes first: a decision to take over a section of the other document changes this one,
	// so the version is not accepted as it is (its revisions now; the open objections wait for the next ballots)
	const take = await settleTalk(d, txn, r);
	if (take.length) { r.info.phase = "revise"; return take; }
	const doc = docOf(r), present = r.info.present ?? [];
	const all = await objectionsOf(d.space, doc, txn), head = (await headOf(d.space, doc))!;
	const ballots = (await ballotsOf(d.space, doc, txn)).filter((x) => x.runId === r.runId && x.round === round);
	const said = (await messagesOf(d.space, doc, txn)).filter((m) => m.runId === r.runId && m.round === round), owing = owed(said, present, r.params.aliases).byModel;
	const t = head.version === version
		? tally({ present, ballots, owing: [...owing.keys()], changed, first, barred: all.filter((o) => o.state === "open" && (o.model === "human" || o.model === "checker")).length })
		: { accepted: false, approvals: [] as string[], why: "the document changed" };
	r.info.ballots = { round, approve: t.approvals.length, of: present.length };
	if (t.accepted) return accept(d, txn, r, version, round, t.approvals);
	const last = r.history?.at(-1);
	if (last) last.approvals = t.approvals.length;
	if (stalled(r.history ?? [])) return stuck(d, txn, r, all, head, t, round);
	const items = parallel(r) ? revisions(r, all) : [];
	if (items.length) { r.info.phase = "revise"; return items; }
	return null;
}

/** Stuck: the same objections stand as a round ago and nobody more approves, or nobody approves and nothing is left
 *  to revise. The table asks the person, and goes on with their answer. */
async function stuck(d: AgentDeps, txn: string, r: RunEntry, all: PlanObjection[], head: NonNullable<Awaited<ReturnType<typeof headOf>>>, t: { approvals: string[]; why?: string }, round: number): Promise<WorkItem[]> {
	const doc = docOf(r), present = r.info.present ?? [];
	const standing = all.filter(stands), aliases = r.params.aliases;
	const question: PlanMessage = { ...doc, runId: r.runId, msgId: newMsgId(), thread: "", kind: "question", author: "the table", model: "table", to: "person", round,
		text: `The table is stuck after round ${round}: ${t.approvals.length} of ${present.length} approve version ${head.version} (${t.why ?? "no majority"}).${standing.length ? ` Still standing:\n${standing.map((o) => `- ${aliases[o.model] ?? "the person"} on "${head.sections.find((x) => x.sectionId === o.sectionId)?.title ?? "?"}": ${o.defect}${o.state === "declined" ? " (the reviser found it wrong)" : ""}`).join("\n")}` : ""}\nHow shall the table go on?`, ts: Date.now() };
	question.thread = question.msgId;
	await d.space.write({ type: "PlanMessage", fields: question as never }, txn, d.ttl);
	if (waitFor(r) <= 0) { r.info.ended = "stalled"; r.info.phase = "done"; return []; }
	r.info.phase = "stalled";
	return [newItem(r, "person", { table: r.params.table, deadline: Date.now() + waitFor(r) })];
}

/** The table was stuck and asked the person: with their answer it goes on (the open objections to their revisions, or
 *  the next round); without one the run ends there. */
async function afterStall(d: AgentDeps, txn: string, r: RunEntry): Promise<WorkItem[]> {
	const messages = (await messagesOf(d.space, docOf(r), txn)).filter((m) => m.runId === r.runId || m.model === "human");
	if (owed(messages, r.info.present ?? [], r.params.aliases).person.length) { r.info.ended = "stalled"; r.info.phase = "done"; return []; }
	r.history = [];
	const items = parallel(r) ? revisions(r, await objectionsOf(d.space, docOf(r), txn)) : [];
	if (items.length) { r.info.phase = "revise"; return items; }
	return afterCheck(d, txn, r);
}

/** An item is done, in the run's update (`r`): it no longer counts as open, and when it was the last one its phase
 *  waited for, the next phase begins in this same transaction. `spawn`: items the item itself sets off. */
async function finish(d: AgentDeps, txn: string, r: RunEntry, it: WorkItem, spawn: WorkItem[] = []): Promise<void> {
	done(r);
	const items = [...spawn], table = r.params.table;
	let recounted: WorkItem[] | null = null;
	if (--r.phaseLeft <= 0 && !r.info.ended) {
		if (it.kind === "rollcall") {
			// whoever answered is at the table; the first of them by its name writes the outline and the first draft
			const present = (await d.space.readAll({ type: "RollCall", fields: { session: r.session, runId: r.runId } }, { limit: 50, txn })).map((e) => e.fields as unknown as RollCall).sort((a, b) => a.alias.localeCompare(b.alias)).map((x) => x.model);
			if (present.length < MIN_MODELS) r.info.ended = "models";
			else {
				r.info.present = present; r.info.writer = present[0]!;
				// pictures nobody described yet are described first, once, by a model at the table that takes them
				// (not when the run gives them on request without descriptions: their names and the sources describe them)
				const pictures = r.params.describe === "none" ? [] : await imagesOf(d.space, r.session, r.params.blockId, txn), notes = pictures.length ? await notesOf(d.space, r.session, r.params.blockId, txn) : new Map();
				const open = pictures.filter((x) => !notes.has(x.imageId));
				if (open.length) {
					const sees = await seeingModels(d.space, r.params.client), by = present.find((m) => sees.has(m));
					if (!by) r.info.ended = "pictures";
					else { r.info.phase = "describe"; items.push(...open.map((x) => newItem(r, "describe", { onlyModel: by, table, imageId: x.imageId }))); }
				} else items.push(...(await opening(d, r)));
			}
		} else if (it.kind === "describe") items.push(...(await opening(d, r)));
		else if (it.kind === "kickoff") {
			// what the table owes itself now: answers to the questions, a vote of every other model on each proposal, and
			// the person's answers, each with its deadline
			const messages = (await messagesOf(d.space, docOf(r), txn)).filter((m) => m.runId === r.runId);
			const o = owed(messages, r.info.present ?? [], r.params.aliases), now = Date.now();
			for (const [model, threads] of o.byModel) items.push(newItem(r, "reply", { onlyModel: model, table, threads, deadline: now + replyWaitMs() }));
			if (o.person.length && waitFor(r) > 0) items.push(newItem(r, "person", { table, deadline: now + waitFor(r) }));
			if (items.length) r.info.phase = "discuss"; else items.push(...(await afterTalk(d, txn, r)));
		} else if ((it.kind === "reply" || it.kind === "person") && r.info.phase === "discuss") items.push(...(await afterTalk(d, txn, r)));
		else if (it.kind === "person") items.push(...(await afterStall(d, txn, r)));
		// table B: the outlines are in (an item of table A sets off its drafts itself: spawn)
		else if (it.kind === "outline") { if (!spawn.length) items.push(...(await afterOutlines(d, txn, r))); }
		else if (it.kind === "pick") items.push(...(await adopt(d, txn, r)));
		// after the drafts and after every round of revisions (with the replies of a review round) the document is checked
		// (what the table just decided to take over from the other table is revised first; a final round in which the
		// table agreed to none of the points has nothing to do)
		// the replies a majority of ballots waited for: its ballots are counted again (afterReplies)
		else if (it.kind === "reply" && r.recount && (recounted = await afterReplies(d, txn, r))) items.push(...recounted);
		else if (it.kind === "draft" || it.kind === "revise" || it.kind === "reply") {
			const take = r.info.round || r.params.final ? await settleTalk(d, txn, r) : [];
			if (take.length) { r.info.phase = "revise"; items.push(...take); }
			else if (r.params.final && !r.info.round && !(await objectionsOf(d.space, docOf(r), txn)).some((o) => o.runId === r.runId)) { r.info.phase = "done"; r.info.note = "the table agreed to none of the points: the base stays as it is"; }
			else { r.info.phase = "check"; items.push(newItem(r, "check", { table })); }
		}
		else if (it.kind === "compare") await afterCompare(d, txn, r);
		// a check sets off the revisions of what it found (spawn), or the next review round, or was the last thing to do
		else if (it.kind === "check") { if (spawn.length) r.info.phase = "revise"; else items.push(...(await afterCheck(d, txn, r))); }
		// table A: a turn with nothing to revise (or one nobody took) passes on; else its revisions come first (spawn)
		else if (it.kind === "turn") { if (spawn.length) r.info.phase = "revise"; else items.push(...(await passOn(d, txn, r))); }
		else if (it.kind === "review") items.push(...(await afterReview(d, txn, r)));
	}
	// a comparison that ends with the budget still names the base: the result
	if (it.kind === "compare" && r.phaseLeft <= 0 && r.info.ended && !r.info.base) await afterCompare(d, txn, r);
	if (items.length) {
		r.phaseLeft = items.length; r.pending += items.length;
		r.info.items = { ...r.info.items, open: r.pending };
		for (const x of items) await d.space.write(itemEntry(x), txn, d.ttl);
	}
}

/** Whether a round is one from which a new objection against an unchanged section no longer blocks: the rounds of
 *  ballots earlier runs held on the document count on (ballots.ts SETTLED_FROM_ROUND). */
export const settledAt = (run: { info: Pick<RunInfo, "roundsBefore"> }, round: number) => (run.info.roundsBefore ?? 0) + round >= SETTLED_FROM_ROUND;

/** The sections of `head` that did not change since the model's last ballot on this document (in any run). */
async function unchangedSince(space: SpaceLike, doc: { session: string; blockId: string; table: string }, head: PlanDoc, model: string, txn: string): Promise<Set<string>> {
	const last = (await ballotsOf(space, doc, txn)).filter((x) => x.model === model).sort((a, b) => a.ts - b.ts).at(-1);
	const before = last ? await headOf(space, doc, last.version) : null;
	return new Set(before ? head.sections.filter((x) => before.sections.find((y) => y.sectionId === x.sectionId)?.rev === x.rev).map((x) => x.sectionId) : []);
}

/** Does an item in `txn`. A run that ended (budget, too few models) only drains its items. */
async function execute(d: AgentDeps, slot: Slot, it: WorkItem, txn: string): Promise<void> {
	const { space } = d;
	const run = await readRun(space, it.session, it.runId);
	if (!run) throw new RunGone();
	const who = { author: `agent-${slot.agent}`, model: slot.model }, doc = { session: it.session, blockId: run.params.blockId, table: run.params.table }, round = run.info.round ?? 0;
	let usage: Usage | undefined, spawn: WorkItem[] = [], version: PlanDoc | undefined, note: string | undefined, checked: Omit<PlanCheck, "session"> | undefined, declined = false;
	/** A model's text that cannot be used was paid all the same: the failure carries the usage. */
	const usable = <T>(fn: () => T): T => { try { return fn(); } catch (e) { throw new ModelFailed((e as Error).message, usage); } };
	if (run.info.ended) { /* nothing more is asked of the models */ }
	else if (it.kind === "rollcall") {
		const v = await ask(d, txn, it, slot, run, 0, "rollcall") as { text: string; usage?: Usage };
		usage = v.usage;
		const answer: RollCall = { session: it.session, runId: it.runId, model: slot.model, alias: run.params.aliases[slot.model] ?? "?", agent: slot.agent, text: String(v.text).trim().slice(0, ROLLCALL_CHARS), ...(usage ? { usage } : {}), ts: Date.now() };
		await space.write({ type: "RollCall", fields: answer as never }, txn, d.ttl);
	} else if (it.kind === "describe") {
		const v = await ask(d, txn, it, slot, run, 0, "describe", { imageId: it.imageId ?? "" }) as { text: string; usage?: Usage };
		usage = v.usage;
		const text = usable(() => { const t = cleanNote(v.text); if (!t) throw new Error("the description is empty"); return t; });
		// a person's description written meanwhile counts: the model's is not written over it
		const note: ImageNote = { session: it.session, blockId: run.params.blockId, imageId: it.imageId ?? "", text, by: run.params.aliases[slot.model] ?? "a model", model: slot.model, ts: Date.now() };
		if (!(await notesOf(space, it.session, run.params.blockId, txn)).has(note.imageId)) await space.write({ type: "ImageNote", fields: note as never }, txn, d.ttl);
	} else if (it.kind === "kickoff") {
		const v = await work(d, txn, it, slot, run, "kickoff", { table: doc.table });
		usage = v.usage;
		const k = usable(() => parseKickoff(String(v.text)));
		await keep(space, txn, d.ttl, doc, { ...who, runId: it.runId, round: 0, aliases: run.params.aliases }, [{ kind: "understanding", text: k.understanding }, ...k.messages]);
	} else if (it.kind === "reply") {
		// past its deadline another model's agent closes it: the table does not wait for this reply any longer
		if (slot.model !== it.onlyModel) note = `${run.params.aliases[it.onlyModel ?? ""] ?? "a model"} did not reply to the table in time; the run goes on without its reply`;
		else {
			const v = await ask(d, txn, it, slot, run, 0, "reply", { table: doc.table, threads: it.threads ?? [] }, it.deadline) as { text: string; usage?: Usage };
			usage = v.usage;
			// only answers and votes, and only on what was asked of it
			await keep(space, txn, d.ttl, doc, { ...who, runId: it.runId, round, aliases: run.params.aliases }, parseMessages(String(v.text)).filter((m) => (m.kind === "answer" || m.kind === "vote") && (it.threads ?? []).includes(m.thread ?? "")));
		}
	} else if (it.kind === "person") {
		// waits for the person's answers; what is not answered at the deadline becomes an assumption (talk.ts)
		const messages = (await messagesOf(space, doc)).filter((m) => m.runId === it.runId || m.model === "human");
		if (owed(messages, run.info.present ?? [], run.params.aliases).person.length && Date.now() < (it.deadline ?? 0)) throw new Wait();
	} else if (it.kind === "outline") {
		const task = (await readExisting(space, { type: "PlanTask", fields: { session: it.session, blockId: run.params.blockId } }))?.fields as unknown as PlanTask | undefined;
		if (!task) throw new ModelFailed("the task is gone");
		const v = await work(d, txn, it, slot, run, "outline", { table: doc.table });
		usage = v.usage;
		const sections = usable(() => parseOutline(String(v.text), task.outline));
		if (parallel(run) && !task.outline.length) {
			// table B: a proposal; the table picks among them (finish)
			const proposal: PlanOutline = { ...doc, runId: it.runId, ...who, sections, ts: Date.now() };
			await space.write({ type: "PlanOutline", fields: proposal as never }, txn, d.ttl);
		} else {
			// the first version: every section with what it is to say, until its draft replaces that
			try { version = await writeVersion(space, txn, d.ttl, doc, who, { changes: sections.map((s) => ({ title: s.title, text: s.intent })) }); }
			catch (e) { if (e instanceof DocRefused) throw new ModelFailed(e.message, usage); throw e; }
		}
	} else if (it.kind === "pick") {
		const v = await ask(d, txn, it, slot, run, 0, "pick", { table: doc.table }) as { text: string; usage?: Usage };
		usage = v.usage;
		// the name at the table of the one whose outline it prefers; a pick of nobody at the table, or of itself, is none
		const choice = Object.entries(run.params.aliases).find(([, alias]) => alias === parsePick(String(v.text)))?.[0];
		if (choice && choice !== slot.model) { const pick: OutlinePick = { ...doc, runId: it.runId, model: slot.model, choice, ts: Date.now() }; await space.write({ type: "OutlinePick", fields: pick as never }, txn, d.ttl); }
	} else if (it.kind === "review") {
		const head = await headOf(space, doc);
		if (!head) throw new ModelFailed("the document is gone");
		const v = await work(d, txn, it, slot, run, "review", { table: doc.table });
		usage = v.usage;
		const b = usable(() => parseBallot(String(v.text), head.sections));
		const task = (await readExisting(space, { type: "PlanTask", fields: { session: it.session, blockId: run.params.blockId } }))?.fields as unknown as PlanTask | undefined;
		const plan = (await fullDoc(space, head)).sections.map((x) => `${x.title}\n${x.text}`).join("\n\n");
		const rated = b.criteria.map((c) => (c.met ? { ...c, backed: quoted(plan, c.text) } : c));
		// what became of its own objections: what it says, and with an approval everything a revision took up
		const all = await objectionsOf(space, doc, txn), mine = all.filter((o) => o.model === slot.model);
		for (const o of mine) {
			const said = b.confirm.find((c) => c.objId === o.objId)?.verdict ?? (b.vote === "approve" && o.state === "resolved" ? "resolved" : undefined);
			const state = said === "withdrawn" && (stands(o) || o.state === "resolved") ? "withdrawn" : said === "resolved" && o.state === "resolved" ? "confirmed" : said === "open" && o.state === "resolved" ? "open" : undefined;
			if (!state) continue;
			const e = await space.take({ type: "PlanObjection", fields: { ...doc, objId: o.objId } }, NO_WAIT, { txn });
			if (e) await space.write({ type: "PlanObjection", fields: { ...o, state, ...(state === "open" ? { reopened: (o.reopened ?? 0) + 1 } : {}) } as never }, txn, d.ttl);
			o.state = state;
		}
		// new objections block, except from the third round on (earlier runs' rounds on this document count) against a
		// section that did not change since its last ballot on this document, in this run or an earlier one
		const unchanged = await unchangedSince(space, doc, head, slot.model, txn), settled = settledAt(run, round);
		let blocking = 0;
		for (const [n, o] of b.objections.entries()) {
			const state = settled && unchanged.has(o.sectionId) ? "note" : "open";
			if (state === "open") blocking++;
			const objection: PlanObjection = { ...doc, runId: it.runId, objId: `o${rid()}`, ...o, ...who, round, state, ts: Date.now() + n };
			await space.write({ type: "PlanObjection", fields: objection as never }, txn, d.ttl);
		}
		const standing = mine.filter(stands).length, verdict = counts({ vote: b.vote, criteria: rated }, { criteria: criteriaOf(task ?? { criteria: [] }).length, blocking, standing });
		// a rejection gives the table something to do: an objection, a criterion not met, or an objection of its own that stands
		if (b.vote === "reject" && !b.objections.length && !standing && rated.every((c) => c.met)) usable(() => { throw new Error("the ballot rejects without an objection or a criterion that is not met"); });
		const ballot: PlanBallot = { ...doc, runId: it.runId, round, version: head.version, slot: `${doc.blockId}:${doc.table}:${it.runId}:${round}:${slot.model}`, ...who, vote: b.vote, ...verdict, criteria: rated, ts: Date.now() };
		await space.write({ type: "PlanBallot", fields: ballot as never }, txn, d.ttl, { unique: ["slot"] });
		// what it says to the table beside its ballot: questions, proposals, notes
		await keep(space, txn, d.ttl, doc, { ...who, runId: it.runId, round, aliases: run.params.aliases }, await withTakeovers(space, run, head, parseMessages(b.messages).filter((m) => m.kind === "question" || m.kind === "proposal" || m.kind === "note")));
		// its word on the sources the version cites that nobody decided yet (register.ts); the round's tally decides them
		const said = parseSourceVotes(String(v.text));
		if (said.length) {
			const sections = (await fullDoc(space, head)).sections, results = await webResultsOf(space, it.session, run.params.blockId);
			const asked = new Set(linksToVote(await refsOf(space, it.session), run.params.blockId, sections, results).map((x) => x.address));
			// what the version cites is in the register before the table decides on it
			await proposeRefs(space, d.ttl, it.session, "a model", citedLinks(await refsOf(space, it.session), [{ blockId: run.params.blockId, sections }], results));
			for (const sv of said.filter((x) => asked.has(x.address)))
				await space.write({ type: "SourceVote", fields: { session: it.session, blockId: run.params.blockId, runId: it.runId, round, address: sv.address, model: slot.model, keep: sv.keep, ...(sv.why ? { why: sv.why } : {}), ts: Date.now() } satisfies SourceVote as never }, txn, d.ttl);
		}
	} else if (it.kind === "compare") {
		const versions = run.info.compare, at = (t: TableId) => headOf(space, { ...doc, table: t }, versions?.[t]);
		const [a, b] = [await at("A"), await at("B")];
		if (!versions || !a || !b) throw new ModelFailed("a document to compare is gone");
		const v = await ask(d, txn, it, slot, run, 0, "compare") as { text: string; usage?: Usage };
		usage = v.usage;
		const c = usable(() => parseCompare(String(v.text), sides(run.params.aliases[slot.model] ?? "M1"), { A: a.sections, B: b.sections }));
		const entry: PlanCompare = { session: it.session, blockId: run.params.blockId, runId: it.runId, ...who, ...c, ts: Date.now() };
		await space.write({ type: "PlanCompare", fields: entry as never }, txn, d.ttl);
	} else if (it.kind === "turn") {
		// past its deadline another model's agent closes it: the turn passes on
		if (slot.model !== it.onlyModel) note = `${run.params.aliases[it.onlyModel ?? ""] ?? "a model"} did not take its turn in time; the turn passes on`;
		else {
			const head = await headOf(space, doc);
			if (!head) throw new ModelFailed("the document is gone");
			const v = await work(d, txn, it, slot, run, "turn", { table: doc.table }, it.deadline);
			usage = v.usage;
			const said = parseReview(String(v.text), head.sections);
			const unchanged = await unchangedSince(space, doc, head, slot.model, txn), settled = settledAt(run, round);
			const open = (await objectionsOf(space, doc, txn)).filter((o) => o.state === "open");
			for (const [n, o] of said.objections.entries()) {
				const objection: PlanObjection = { ...doc, runId: it.runId, objId: `o${rid()}`, ...o, ...who, round, state: settled && unchanged.has(o.sectionId) ? "note" : "open", ts: Date.now() + n };
				await space.write({ type: "PlanObjection", fields: objection as never }, txn, d.ttl);
				if (objection.state === "open") open.push(objection);
			}
			await keep(space, txn, d.ttl, doc, { ...who, runId: it.runId, round, aliases: run.params.aliases }, await withTakeovers(space, run, head, parseMessages(said.messages).filter((m) => m.kind === "question" || m.kind === "proposal" || m.kind === "note")));
			// in the same turn it revises the sections it objected to and takes up what the others objected to
			spawn = head.sections.map((x) => x.sectionId).filter((id) => open.some((o) => o.sectionId === id))
				.map((sectionId) => newItem(run, "revise", { onlyModel: slot.model, table: doc.table, sectionId, objections: open.filter((o) => o.sectionId === sectionId).map((o) => o.objId), deadline: Date.now() + turnWaitMs() }));
		}
	} else if (it.kind === "revise" && it.onlyModel && slot.model !== it.onlyModel) {
		// a revision of a turn, past its deadline: its objections stay open for the next turn
		note = `${run.params.aliases[it.onlyModel] ?? "a model"} did not revise a section in its turn in time; its objections stay open`;
	} else if (it.kind === "check") {
		// no model: the checker process reads the newest version and says what a program can tell about it
		checked = await askChecker(space, { requestId: `${it.itemId}-t${it.tries ?? 0}-${rid()}`, ...doc, ttl: d.ttl, ts: Date.now() });
	} else {
		const ref = (await headOf(space, doc))?.sections.find((s) => s.sectionId === it.sectionId);
		if (!ref) throw new ModelFailed("the section is gone");
		const v = await work(d, txn, it, slot, run, it.kind === "revise" ? "revise" : "draft", { table: doc.table, sectionId: ref.sectionId, ...(it.objections ? { objections: it.objections } : {}) }, it.deadline);
		usage = v.usage;
		const text = usable(() => parseSection(String(v.text), ref.title));
		// a section the table decided to take over from the other table names where its content comes from
		const taken = it.objections?.length ? (await objectionsOf(space, doc)).filter((o) => it.objections!.includes(o.objId)) : [];
		const origin = taken.filter((o) => o.origin).map((o) => `table ${o.origin!.table}, version ${o.origin!.version}, section "${o.origin!.title}"`).join("; ");
		// against the revision the model saw: a section revised meanwhile throws StaleSection, and the item is tried anew
		try { version = await writeVersion(space, txn, d.ttl, doc, who, { changes: [{ sectionId: ref.sectionId, base: ref.rev, text, ...(origin ? { origin } : {}) }] }); }
		catch (e) {
			// a reviser that leaves the section as it is declines the objections: they stay, as declined. What the person
			// objected to cannot be declined: the section must change
			if (e instanceof DocRefused && it.objections?.length && /nothing changed/.test(e.message)) {
				if (taken.some((o) => o.model === "human" || o.model === "table")) throw new ModelFailed("the person objected to this section, or the table decided to change it: it cannot be left as it is", usage);
				// nor what more than half of the other models object to: one reviser does not overrule the table
				const raisers = new Set(taken.filter((o) => o.model !== slot.model).map((o) => o.model));
				if (raisers.size * 2 > run.params.models.length - 1) throw new ModelFailed("more than half of the other models object to this section: it cannot be left as it is", usage);
				declined = true;
			}
			else if (e instanceof DocRefused) throw new ModelFailed(e.message, usage);
			else throw e;
		}
		// the objections the revision took up are no longer open
		for (const objId of it.objections ?? []) {
			const e = await space.take({ type: "PlanObjection", fields: { ...doc, objId } }, NO_WAIT, { txn });
			if (e) await space.write({ type: "PlanObjection", fields: { ...(e.fields as object), state: !declined ? "resolved" : (e.fields as unknown as PlanObjection).model === slot.model ? "withdrawn" : "declined", ...(version ? { revisedIn: version.version } : {}) } as never }, txn, d.ttl);
		}
	}
	// answers of tries that were cut off (they came back with their transactions) go with the item
	await takeAll(space, { type: "LlmResult", fields: { session: it.session, itemId: it.itemId } }, { txn });
	await updateRun(space, txn, d.ttl, it.session, it.runId, async (r) => {
		book(r, usage, it.itemId);
		if (note) r.info.note = note;
		if (version) r.info.doc = { table: doc.table, version: Math.max(version.version, r.info.doc?.version ?? 0), sections: version.sections.length, written: version.version >= (r.info.doc?.version ?? 0) ? version.sections.filter((x) => x.rev > 1).length : r.info.doc!.written };
		if (checked) {
			const n = r.checks = (r.checks ?? 0) + 1;
			r.info.check = { version: checked.version, ok: checked.ok, failures: checked.failures.length, round: n };
			// what it found goes back to whoever writes the section, while the run has checks left (in this review round)
			const sections = [...new Set(checked.failures.map((f) => f.sectionId).filter((x): x is string => !!x))];
			if (!checked.ok && n < CHECK_ROUNDS && !r.info.ended) spawn = sections.map((sectionId) => newItem(r, "revise", { onlyModel: r.owners?.[sectionId] ?? r.info.writer!, table: doc.table, sectionId }));
		}
		// table A: whoever revised a section in its turn is the one the checker's findings in it go to
		if (it.kind === "revise" && version && !parallel(r) && it.sectionId) r.owners = { ...r.owners, [it.sectionId]: slot.model };
		if (it.kind === "outline" && version) { const ids = version.sections.map((x) => x.sectionId); r.owners = ownersFor(r, ids); spawn = draftsFor(r, ids); r.info.phase = "draft"; }
		if (it.kind === "revise" && it.objections?.length) { const all = await objectionsOf(space, doc, txn); r.info.objections = { raised: all.filter((o) => o.runId === r.runId).length, open: all.filter(stands).length }; }
		await finish(d, txn, r, it, spawn);
	});
}

/** No work left: the run is over, and this agent ends it (only one succeeds: the ForumRun is taken). Whether it is
 *  over is decided under its lock from what was committed: an item another agent holds right now is still counted.
 *  True when the run is gone. */
async function maybeEnd(d: AgentDeps, slot: Slot): Promise<boolean> {
	const { space } = d, k = { session: slot.session, runId: slot.runId };
	const r = await readRun(space, slot.session, slot.runId);
	if (!r) return true;
	const empty = async (txn: string | null) => (await space.count({ type: "WorkItem", fields: k }, txn)) === 0;
	if (r.waiting) return true; // it waits for a table, which ends it
	if (r.pending > 0 || !(await empty(null))) return false;
	// still nothing to do under the lock: the counter as committed, and no item in sight
	await inTxn(space, d.open, (txn) => endRun(space, txn, d.ttl, slot.session, slot.runId, "finished", async (now) => now.pending <= 0 && !now.waiting && (await empty(txn))))
		.catch((e) => { if (!(e instanceof RunGone || e instanceof NotOver || e instanceof StillHeld)) throw e; });
	try { return !(await readRun(space, slot.session, slot.runId)); }
	catch (e) { if (e instanceof StillHeld) return false; throw e; }
}

/** The names the models have at the table: M1, M2, … in an order drawn for this run, so no model is treated by its
 *  reputation. */
export function drawAliases(models: string[], random: () => number = Math.random): Record<string, string> {
	const order = models.map((m) => ({ m, r: random() })).sort((a, b) => a.r - b.r);
	return Object.fromEntries(order.map(({ m }, i) => [m, `M${i + 1}`]));
}

/** The work of starting a run in `txn`: the ForumRun (one per room), `perModel` slots per model, and the first items:
 *  the roll call, one per model. What follows it begins when its last item is done (finish). */
export async function startSpaceRun(space: SpaceLike, txn: string, ttl: number, run: { session: string; params: RunParams }): Promise<RunInfo> {
	const p = run.params, key = { session: run.session, runId: p.runId };
	if (p.both) {
		// the run waits; each table is a run of its own on its share of the budget, both at the same time
		const info: RunInfo = { active: true, runId: p.runId, blockId: p.blockId, table: "B", both: true, rounds: p.rounds, models: p.models, perModel: p.perModel, aliases: p.aliases, phase: "tables", tables: {}, items: { open: 0, done: 0 }, usage: { tokens: 0, costUsd: 0 }, budget: p.budget };
		await space.write({ type: "ForumRun", fields: { ...key, params: p, info, pending: 0, phaseLeft: 0, waiting: 2, ts: Date.now() } as never }, txn, ttl, { unique: ["session"] });
		const { both: _b, ...rest } = p;
		const budget = { ...(p.budget.tokens !== undefined ? { tokens: Math.floor(p.budget.tokens * TABLE_SHARE) } : {}), ...(p.budget.usd !== undefined ? { usd: p.budget.usd * TABLE_SHARE } : {}) };
		for (const table of ["A", "B"] as const) await startSpaceRun(space, txn, ttl, { session: run.session, params: { ...rest, runId: `${p.runId}-${table}`, table, way: table === "B" ? "parallel" : "turns", parent: p.runId, budget } });
		return info;
	}
	const items = p.models.map((model) => newItem(key, "rollcall", { onlyModel: model }));
	const info: RunInfo = { active: true, runId: p.runId, blockId: p.blockId, table: p.table, ...(p.table === "B" || p.rounds ? { rounds: p.rounds } : {}), models: p.models, perModel: p.perModel, aliases: p.aliases, phase: "rollcall", items: { open: items.length, done: 0 }, usage: { tokens: 0, costUsd: 0 }, budget: p.budget };
	await space.write({ type: runType(p.runId), fields: { ...key, params: p, info, pending: items.length, phaseLeft: items.length, ts: Date.now() } as never }, txn, ttl, p.parent ? {} : { unique: ["session"] });
	let agent = 0;
	for (const model of p.models) for (let i = 0; i < p.perModel; i++) await space.write({ type: slotType(p), fields: { ...key, agent: agent++, model } }, txn, ttl);
	for (const x of items) await space.write(itemEntry(x), txn, ttl);
	return info;
}
