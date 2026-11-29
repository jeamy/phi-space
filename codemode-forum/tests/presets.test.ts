// The two ways of working of the start form (docs/forum-bedienung-plan-2026-11-29.en.md, 4.3): each maps to its way
// and rounds and back; a room's setting that is neither is its own.
import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_PRESET, presetOf, presetParams } from "../client/lib/presets.ts";

test("both ways map there and back; Gründlich keeps the room's rounds", () => {
	assert.deepEqual(presetParams("quick"), { way: "parallel", rounds: 2 });
	assert.deepEqual(presetParams("quick", 5), { way: "parallel", rounds: 2 });
	assert.deepEqual(presetParams("thorough"), { way: "both", rounds: 2 });
	assert.deepEqual(presetParams("thorough", 4), { way: "both", rounds: 4 });
	for (const p of ["quick", "thorough"] as const) { const q = presetParams(p, 3); assert.equal(presetOf(q.way, q.rounds), p); }
});

test("a room's way that is neither is its own setting; no way is the page's default", () => {
	assert.equal(presetOf("turns", 2), "own");
	assert.equal(presetOf("parallel", 3), "own");
	assert.equal(presetOf("parallel", 2, true), "own"); // a vote
	assert.equal(presetOf("parallel", undefined), "quick");
	assert.equal(presetOf(undefined, undefined), DEFAULT_PRESET);
	assert.equal(presetOf("", 5), "own");
});
