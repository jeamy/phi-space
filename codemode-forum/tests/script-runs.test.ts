// A room keeps its newest script runs (server/scripts.ts pruneScriptRuns): reads list the oldest entries first, so
// before, a room past 500 runs showed the oldest 500 and never its newest (code audit 3.6).
import test from "node:test";
import assert from "node:assert/strict";
import { connectSpace } from "phi-spaces";
import { pruneScriptRuns, scriptRunsOf, type ScriptRun } from "../server/scripts.ts";
import { startStack, type Stack } from "./stack.ts";

let stack: Stack;
test.before(async () => { stack = await startStack(); });
test.after(async () => { await stack?.close(); });

test("past the limit the oldest runs go and the newest are listed", async (t) => {
	const conn = connectSpace(stack.spec), space = conn.space;
	t.after(() => conn.close());
	const run = (session: string, i: number): ScriptRun => ({ session, blockId: "b1", scriptId: `s${String(i).padStart(8, "0")}`, code: "1", language: "js", result: { ok: true, value: i } as never, by: "lea", ts: 1_000 + i });
	for (let i = 1; i <= 12; i++) {
		await space.write({ type: "ScriptRun", fields: run("room-a", i) as never }, null, 60_000);
		await pruneScriptRuns(space, "room-a", 10);
	}
	await space.write({ type: "ScriptRun", fields: run("room-b", 1) as never }, null, 60_000);
	const a = await scriptRunsOf(space, "room-a");
	assert.deepEqual(a.map((r) => r.ts - 1_000), [12, 11, 10, 9, 8, 7, 6, 5, 4, 3]);
	assert.equal(await pruneScriptRuns(space, "room-a", 10), 0);
	assert.equal((await scriptRunsOf(space, "room-b")).length, 1, "another room keeps its runs");
});
