// Requests of locked rooms keep no one waiting (server/sealed-space.ts takeOpen, onlyLocked): before, only the oldest
// hundred were looked at, so a hundred requests of a room without its key here held up every newer request of every
// room (code audit 3.6).
import test from "node:test";
import assert from "node:assert/strict";
import { connectSpace } from "phi-spaces";
import { onlyLocked, takeOpen } from "../server/sealed-space.ts";
import { startStack, type Stack } from "./stack.ts";

let stack: Stack;
test.before(async () => { stack = await startStack(); });
test.after(async () => { await stack?.close(); });

test("an open request behind 150 of a locked room is found and taken", async (t) => {
	const conn = connectSpace(stack.spec), space = conn.space;
	t.after(() => conn.close());
	// sealed entries of a room this process has no key for (no grant in the space)
	for (let i = 0; i < 150; i++) await space.write({ type: "ProbeRequest", fields: { session: "locked-room", requestId: `l${i}`, _sealed: "x" } }, null, 60_000);
	assert.equal(await onlyLocked(space, { type: "ProbeRequest" }), true);
	await space.write({ type: "ProbeRequest", fields: { session: "open-room", requestId: "o1" } }, null, 60_000);
	assert.equal(await onlyLocked(space, { type: "ProbeRequest" }), false);
	const txn = await space.createTransaction(30_000);
	const got = await takeOpen(space, { type: "ProbeRequest" }, txn.id);
	assert.equal(got?.fields.requestId, "o1");
	await space.commit(txn.id);
	assert.equal(await space.count({ type: "ProbeRequest" }), 150, "the locked room's requests stay for a process with its key");
});
