// Text from people and models goes through these on the web and agents processes: each must take linear time, or one
// long run of blanks or dashes stalls the process for every room (code audit 2026-11-30, findings 9 and 14).
import assert from "node:assert/strict";
import { test } from "node:test";
import { headingTitle, parseSaved, withoutRule } from "../server/export.ts";
import { cleanText } from "../server/plandoc.ts";
import { verdictOf } from "../server/keyword.ts";
import { messageLine, parseMessages } from "../server/talk.ts";

const fast = (what: string, f: () => unknown) => { const t0 = performance.now(); f(); const ms = performance.now() - t0; assert.ok(ms < 300, `${what}: ${ms.toFixed(0)} ms`); };

test("long runs of blanks and dashes take linear time", () => {
	const blanks = " ".repeat(200_000);
	fast("cleanText", () => cleanText(`a${blanks}b`));
	fast("parseMessages", () => parseMessages(`question${blanks}x\nnote to${blanks}#ab12${blanks}y`));
	fast("headingTitle", () => headingTitle(`## a${blanks}b`));
	fast("withoutRule", () => withoutRule(`${"-".repeat(200_000)}x`));
	fast("parseSaved", () => parseSaved(`# t\n## a${blanks}b\ntext\n${"-".repeat(100_000)}x`, "Intro"));
	fast("verdictOf", () => verdictOf(`BALLOT${blanks}x\n${"-\n".repeat(100_000)}`, "BALLOT", ["APPROVE", "REJECT"]));
});

test("the same results as before", () => {
	assert.equal(cleanText("a  \t\r\nb \n\n  c  "), "a\nb\n\n  c");
	assert.deepEqual(messageLine("question to M2 on #ab12:  why?")?.slice(1), ["question", "M2", "ab12", "why?"]);
	assert.deepEqual(messageLine("agree   #ab12 :ok")?.slice(1), ["agree", undefined, "ab12", "ok"]);
	assert.equal(messageLine("questions: no"), null);
	assert.equal(headingTitle("## Title ##"), "Title");
	assert.equal(headingTitle("### not"), null);
	assert.equal(headingTitle("## ###"), "#");
	assert.equal(withoutRule("text\n\n---\n"), "text");
	assert.equal(withoutRule("text --"), "text --");
	assert.equal(verdictOf("Here it is.\n**BALLOT:** approve", "BALLOT", ["APPROVE", "REJECT"]), "approve");
	assert.equal(verdictOf("my BALLOT: APPROVE", "BALLOT", ["APPROVE", "REJECT"]), undefined);
	assert.equal(verdictOf("PREFER:\n\n  Y", "PREFER", ["X", "Y"], true), "Y");
	assert.equal(verdictOf("PREFER: Xavier", "PREFER", ["X", "Y"], true), undefined);
});
