// AP 0.1: the persistent test harness itself, and the first recovery regression on top of it.
import test from "node:test";
import assert from "node:assert/strict";
import type { StoreTx as Tx } from "../src/store/types.ts";
import { defineDoc } from "../src/store/documents.ts";
import { PhiSpaces, FOREVER, type Once } from "../src/index.ts";
import { Space } from "../src/doc.ts";
import * as core from "../src/core.ts";
import { forEachBackend, InjectedFault, ctx } from "./support/persistent.ts";

test("persistent home: committed writes survive close and crash", async () => {
	await forEachBackend(async (home) => {
		let h = await home.open();
		await new PhiSpaces(h, ctx).write({ type: "Job", fields: { n: 1 } }, null, FOREVER);
		await home.close(h);
		h = await home.open();
		await new PhiSpaces(h, ctx).write({ type: "Job", fields: { n: 2 } }, null, FOREVER);
		home.crash(h);
		h = await home.open();
		assert.equal(await new PhiSpaces(h, ctx).count({ type: "Job" }), 2);
	});
});

test("fault switch: failBeforeCommit writes nothing, loseAnswer is durable but reported as failed", async () => {
	await forEachBackend(async (home) => {
		let h = await home.open();
		home.faults.arm("failBeforeCommit");
		await assert.rejects(new PhiSpaces(h, ctx).write({ type: "Job", fields: { n: 1 } }, null, FOREVER), InjectedFault);
		home.crash(h);
		h = await home.open();
		assert.equal(await new PhiSpaces(h, ctx).count({ type: "Job" }), 0);
		home.faults.arm("loseAnswer");
		await assert.rejects(new PhiSpaces(h, ctx).write({ type: "Job", fields: { n: 2 } }, null, FOREVER), InjectedFault);
		home.crash(h);
		h = await home.open();
		assert.equal(await new PhiSpaces(h, ctx).count({ type: "Job" }), 1);
		assert.equal(home.faults.fired, 2);
	});
});

// The exactly-once hook a durable caller uses today: the outcome is recorded in the commit that decides it. A take
// whose answer is lost returns the same entry after a restart instead of taking a second one.
const Outcome = defineDoc<{ done: boolean; value: any }>({ kind: "test.outcome", version: 1, scope: "session", initial: () => ({ done: false, value: null }) });
const once: Once = {
	get: async (tx: Tx) => { const d = await tx.doc(Outcome); return d.done ? d.value : undefined; },
	set: async (tx: Tx, v) => { const d = await tx.doc(Outcome); d.done = true; d.value = v; },
};

test("take with lost answer: after reopen the retry returns the same entry, no second take", async () => {
	await forEachBackend(async (home) => {
		let h = await home.open();
		const s = new PhiSpaces(h, ctx);
		await s.write({ type: "Job", fields: { n: 1 } }, null, FOREVER);
		await s.write({ type: "Job", fields: { n: 2 } }, null, FOREVER);
		home.faults.arm("loseAnswer", (b) => b.ops.length > 0);
		await assert.rejects(s.take({ type: "Job" }, 0, { once }), InjectedFault);
		home.crash(h);
		h = await home.open();
		const retry = await new PhiSpaces(h, ctx).take({ type: "Job" }, 0, { once });
		assert.equal(retry?.fields.n, 1);
		assert.equal(await new PhiSpaces(h, ctx).count({ type: "Job" }), 1, "exactly one entry was taken");
	});
});


test("expiry after a failed commit: what the sweep found dead in it is found again", async () => {
	await forEachBackend(async (home) => {
		const host = await home.open();
		await host.commit(async (tx) => { const s = await tx.doc(Space); core.write(s, 1000, { type: "Job", fields: {} }, null, 100); }, ctx);
		await assert.rejects(host.commit(async (tx) => { const s = await tx.doc(Space); core.settle(s, 2000); assert.equal(s.entries.length, 0); throw new Error("the commit fails"); }, ctx), /the commit fails/);
		const after = await host.commit(async (tx) => { const s = await tx.doc(Space); core.settle(s, 2000); return s.entries.length; }, ctx);
		assert.equal(after, 0);
	});
});

// unique writes look at a field index carried from commit to commit (core.ts, uniqueHeld): it only narrows, the
// semantics are the scan's: exact type, a missing field is null, every entry counts (taken or uncommitted too)
test("unique writes: the field index keeps the scan's meaning across commits, batches, failures and reopening", async () => {
	await forEachBackend(async (home) => {
		let h = await home.open();
		let s = new PhiSpaces(h, ctx);
		const conflict = /unique entry already exists/;
		for (let i = 0; i < 300; i++) await s.write({ type: "Item", fields: { k: `k${i}`, n: i } }, null, FOREVER, { unique: ["k"] });
		await assert.rejects(s.write({ type: "Item", fields: { k: "k7", n: -1 } }, null, FOREVER, { unique: ["k"] }), conflict);
		await assert.rejects(s.write({ type: "Item", fields: { k: "k299" } }, null, FOREVER, { unique: ["k"] }), conflict);
		// two of a key in one batch: the second sees the first
		await assert.rejects(s.batch([{ op: "write", entry: { type: "Item", fields: { k: "b" } }, lease: FOREVER, unique: ["k"] },
			{ op: "write", entry: { type: "Item", fields: { k: "b" } }, lease: FOREVER, unique: ["k"] }]), conflict);
		assert.equal(await s.count({ type: "Item", fields: { k: "b" } }), 0);
		// exact type: a subtype's entry with the key does not count, and the key of another type does not either
		await s.write({ type: "Sub", types: ["Item"], fields: { k: "sub" } }, null, FOREVER);
		await s.write({ type: "Item", fields: { k: "sub" } }, null, FOREVER, { unique: ["k"] });
		await s.write({ type: "Other", fields: { k: "k7" } }, null, FOREVER, { unique: ["k"] });
		// numbers as deepEqual compares them; a null value equals a missing field (no index key: every entry is looked at)
		await s.write({ type: "Num", fields: { k: 0 } }, null, FOREVER, { unique: ["k"] });
		await assert.rejects(s.write({ type: "Num", fields: { k: -0 } }, null, FOREVER, { unique: ["k"] }), conflict);
		await s.write({ type: "Num", fields: { other: 1 } }, null, FOREVER);
		await assert.rejects(s.write({ type: "Num", fields: { k: null } }, null, FOREVER, { unique: ["k"] }), conflict);
		// an entry taken under an open transaction still counts until the transaction commits
		const txn = await s.createTransaction(60_000);
		assert.ok(await s.take({ type: "Item", fields: { k: "k3" } }, 0, { txn: txn.id }));
		await assert.rejects(s.write({ type: "Item", fields: { k: "k3" } }, null, FOREVER, { unique: ["k"] }), conflict);
		await s.commit(txn.id);
		await s.write({ type: "Item", fields: { k: "k3" } }, null, FOREVER, { unique: ["k"] });
		// a removal: the next commit works its values out anew and still finds every key
		assert.ok(await s.take({ type: "Item", fields: { k: "k10" } }, 0));
		await assert.rejects(s.write({ type: "Item", fields: { k: "k11" } }, null, FOREVER, { unique: ["k"] }), conflict);
		await s.write({ type: "Item", fields: { k: "k10" } }, null, FOREVER, { unique: ["k"] });
		// a commit that failed leaves no key behind (the store is reopened after it, as always after a failed commit; a
		// commit refused without failing the store is the batch above)
		home.faults.arm("failBeforeCommit");
		await assert.rejects(s.write({ type: "Item", fields: { k: "lost" } }, null, FOREVER, { unique: ["k"] }), InjectedFault);
		home.crash(h);
		h = await home.open();
		s = new PhiSpaces(h, ctx);
		await s.write({ type: "Item", fields: { k: "lost" } }, null, FOREVER, { unique: ["k"] });
		// an expired entry does not count
		await s.write({ type: "Item", fields: { k: "brief" } }, null, 1, { unique: ["k"] });
		await new Promise((r) => setTimeout(r, 20));
		await s.write({ type: "Item", fields: { k: "brief" } }, null, FOREVER, { unique: ["k"] });
		// reopened after a crash: nothing derived survives, the keys do
		home.crash(h);
		h = await home.open();
		s = new PhiSpaces(h, ctx);
		await assert.rejects(s.write({ type: "Item", fields: { k: "k250" } }, null, FOREVER, { unique: ["k"] }), conflict);
		await assert.rejects(s.write({ type: "Item", fields: { k: "lost" } }, null, FOREVER, { unique: ["k"] }), conflict);
		await s.write({ type: "Item", fields: { k: "new" } }, null, FOREVER, { unique: ["k"] });
		assert.equal(await s.count({ type: "Item" }), 300 + 1 + 1 + 1 + 1 + 1);
		await home.close(h);
	});
});
