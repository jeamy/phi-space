// The numbers of a block's newest run (server/compare.ts strategyOf): reads list the oldest entries first, so before,
// a block with more than 50 finished runs showed the 50th run's numbers on the page and in the export (code audit 3.6).
import test from "node:test";
import assert from "node:assert/strict";
import { connectSpace } from "phi-spaces";
import { strategyOf, type PlanResult, type PlanStrategyStat } from "../server/compare.ts";
import { startStack, type Stack } from "./stack.ts";

let stack: Stack;
test.before(async () => { stack = await startStack(); });
test.after(async () => { await stack?.close(); });

const stat = (blockId: string, i: number) => ({ session: "room", blockId, runId: `r${i}`, models: ["m"], tables: {}, base: "A", how: "only", result: { table: "A", version: i }, ts: 1_000 + i }) as unknown as PlanStrategyStat;

test("the stat of the block's result, however many runs came before", async (t) => {
	const conn = connectSpace(stack.spec), space = conn.space;
	t.after(() => conn.close());
	for (let i = 1; i <= 60; i++) await space.write({ type: "PlanStrategyStat", fields: stat("b1", i) as never }, null, 60_000);
	const result: PlanResult = { session: "room", blockId: "b1", runId: "r60", table: "A", version: 60, ts: 1_060 };
	await space.write({ type: "PlanResult", fields: result as never }, null, 60_000);
	assert.equal((await strategyOf(space, "room", "b1"))?.runId, "r60");
	// a block without a result (a store from before results were kept one per block): the newest of the first stats
	for (let i = 1; i <= 3; i++) await space.write({ type: "PlanStrategyStat", fields: stat("b2", i) as never }, null, 60_000);
	assert.equal((await strategyOf(space, "room", "b2"))?.runId, "r3");
	assert.equal(await strategyOf(space, "room", "b3"), null);
});
