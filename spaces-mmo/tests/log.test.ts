// The game log (client/log.ts): the same error twice in a row shows once; everything else is kept.
import { test } from "node:test";
import assert from "node:assert/strict";
import { answersTo, appendLine, isForMe, LOG_LINES } from "../client/log.ts";

const line = (kind: string, text: string) => ({ kind, text });

test("the same error in a row shows once", () => {
	let log: Array<{ kind: string; text: string }> = [];
	for (let i = 0; i < 9; i++) log = appendLine(log, line("error", "Da geht es nicht weiter."));
	assert.equal(log.length, 1);
});

test("a different line in between, or another kind, keeps both", () => {
	let log = appendLine([], line("error", "Da geht es nicht weiter."));
	log = appendLine(log, line("info", "Die Flut spült Treibholz an."));
	log = appendLine(log, line("error", "Da geht es nicht weiter."));
	assert.equal(log.length, 3);
	log = appendLine(log, line("say", "hallo"));
	log = appendLine(log, line("say", "hallo"));
	assert.equal(log.length, 5, "only errors are folded");
});

test("the log keeps the last lines", () => {
	let log: Array<{ kind: string; text: string }> = [];
	for (let i = 0; i < LOG_LINES + 20; i++) log = appendLine(log, line("say", `z${i}`));
	assert.equal(log.length, LOG_LINES);
	assert.equal(log.at(-1)!.text, `z${LOG_LINES + 19}`);
});

test("coming and going is told apart from the rest of the log", async () => {
	const { isComing } = await import("../client/log.ts");
	for (const t of ["Strandläufer-5535 geht nach ost.", "Strandläufer-3559 kommt an.", "Kai kommt mit dem Kahn an.", "Du gehst nach möwenfels.", "Du kommst an."]) assert.ok(isComing(line("info", t)), t);
	for (const t of ["Die Flut spült Treibholz an.", "Bo: ich geht nach ost.", "Kai legt Treibholz ins Feuer."]) assert.ok(!isComing(line(t.startsWith("Bo") ? "say" : "info", t)), t);
});

test("the events in two parts: what is for the own figure, and what happens around it", () => {
	for (const l of [{ kind: "echo" }, { kind: "hint" }, { kind: "error" }, { kind: "info", mine: true as const }, { kind: "say", toMe: true as const }]) assert.equal(isForMe(l), true, JSON.stringify(l));
	for (const l of [{ kind: "say" }, { kind: "world" }, { kind: "info" }, { kind: "system" }]) assert.equal(isForMe(l), false, JSON.stringify(l));
});

test("log: the count of a part since the last line looked at; \"An dich\" counts only what others said or offered", async () => {
	const { newSince } = await import("../client/log.ts");
	const answer = () => ({ kind: "info", mine: true as const }), offer = { kind: "info", mine: true as const, toMe: true as const }, whisper = { kind: "say", toMe: true as const };
	const list = [answer(), offer, answer(), whisper, answer()];
	assert.equal(newSince(list, undefined), 0, "never looked: nothing new yet");
	assert.equal(newSince(list, list[0]), 4);
	assert.equal(newSince(list, list[0], { toMe: true }), 2, "the offer and the whisper, not the answers");
	assert.equal(newSince(list, list[3], { toMe: true }), 0);
	assert.equal(newSince(list, null, { toMe: true }), 2, "looked when the part was empty: all of it");
	assert.equal(newSince(list, answer()), 5, "a line no longer kept: all of it");
});

test("the tasks go by place: a place where its most urgent task is, its name left out within it", async () => {
	const { todosByPlace } = await import("../client/log.ts");
	const names: Record<string, string> = { kp: "Klippenpfad", w: "Werft", sw: "Salzwiesen" };
	const t = (room: string, text: string, rank: 0 | 1 | 2) => ({ id: `${room}:${text}`, room, text, rank, x: 0, y: 0 });
	const g = todosByPlace([
		t("sw", "In deinem Gehege in Salzwiesen (15 1) liegt Milch bereit.", 0),
		t("kp", "In deinem Zierbeet in Klippenpfad (10 11) sind 2 Pflanzen reif.", 0),
		t("w", "In deinem Beet in Werft (8 12) wächst Unkraut.", 1),
		t("kp", "Dein Beet in Klippenpfad (13 11) braucht bald Wasser.", 1),
	], (r) => names[r]!);
	assert.deepEqual(g.map((p) => [p.name, p.todos.length, p.rank]), [["Salzwiesen", 1, 0], ["Klippenpfad", 2, 0], ["Werft", 1, 1]]);
	assert.deepEqual(g[1]!.todos.map((x) => x.text), ["In deinem Zierbeet (10 11) sind 2 Pflanzen reif.", "Dein Beet (13 11) braucht bald Wasser."]);
});

test("the pack newest first: what came since the last picture stands first, a full picture brings nothing new", async () => {
	const { noteArrivals, byArrival } = await import("../client/arrivals.ts");
	const at = new Map<string, number>();
	let r = noteArrivals(null, [{ id: "a", name: "Tang" }, { id: "b", name: "Stein" }], at, 1);
	assert.equal(r.changed, false, "the first picture");
	r = noteArrivals(r.seen, [{ id: "a", name: "Tang" }, { id: "b", name: "Stein" }, { id: "c", name: "Ziege" }], at, 2);
	assert.equal(r.changed, true);
	r = noteArrivals(r.seen, [{ id: "a", name: "Tang" }, { id: "b", name: "Stein" }, { id: "c", name: "Ziege" }, { id: "d", name: "Stein" }], at, 3);
	assert.deepEqual(["Tang", "Ziege", "Stein", "Muschel"].sort(byArrival(at)), ["Stein", "Ziege", "Muschel", "Tang"]);
	r = noteArrivals(r.seen, [{ id: "c", name: "Ziege" }], at, 4);
	assert.equal(r.changed, false, "what leaves the pack changes nothing");
});

test("in the pack a seed stands right after what grows of it, in its place, whichever of them came last", async () => {
	const { byArrival } = await import("../client/arrivals.ts");
	const seeds = { "Dünenrosensamen": "Dünenrose", "Leinsamen": "Flachs" };
	const at = new Map([["Stein", 5], ["Dünenrosensamen", 9], ["Dünenrose", 1], ["Flachs", 3]]);
	assert.deepEqual(["Stein", "Leinsamen", "Dünenrose", "Flachs", "Dünenrosensamen", "Tang"].sort(byArrival(at, seeds)), ["Dünenrose", "Dünenrosensamen", "Stein", "Flachs", "Leinsamen", "Tang"]);
});

test("the answers to the latest command stand out: own lines and errors after it, not what others say or the echo", () => {
	const old = { kind: "info", text: "alt", mine: true as const }, log = [old, { kind: "echo", text: "> winterlager preis schaf" }, { kind: "info", text: "Kai kommt an." }, { kind: "info", text: "Schaf", mine: true as const }, { kind: "say", text: "Hallo", mine: true as const }, { kind: "error", text: "Nein" }];
	assert.deepEqual([...answersTo(log, old)].map((l) => l.text), ["Schaf", "Nein"]);
	assert.equal(answersTo(log, undefined).size, 0);
	assert.equal(answersTo(log.slice(1), old).size, 2, "the line before it is no longer kept");
});
