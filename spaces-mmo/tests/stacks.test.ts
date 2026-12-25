// Stacks in a chest (docs/stapel-plan-2026-12-25.en.md): the rules see the same things with and without them.
import "./test-env.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { FOREVER, NO_WAIT, PhiSpaces, openOwnMemoryHost, type SpaceLike } from "phi-spaces";
import { BACKGROUND_CONTEXT } from "phi-spaces/context";
import { compactPlaces, compactStacks, stacked, StackViews, unstackAll } from "../server/engine/stacks.ts";
import { moveThings } from "../server/engine/transfer.ts";
import { loadWorld } from "../server/engine/world.ts";

const w = await loadWorld();
const thing = (itemId: string, proto: string, location: string, more: Record<string, unknown> = {}) => ({ type: "Flower", types: ["Item", "Object"], fields: { itemId, name: proto, proto, location, x: -1, y: -1, glyph: { shape: "diamond", color: "#fff" }, ...more } as never });

async function chest() {
	const host = openOwnMemoryHost(), space = new PhiSpaces(host, BACKGROUND_CONTEXT) as unknown as SpaceLike;
	for (let i = 0; i < 150; i++) await space.write(thing(`r${i}`, "rose", "c"), null, FOREVER);
	for (let i = 0; i < 3; i++) await space.write(thing(`k${i}`, "kohl", "c"), null, FOREVER);
	await space.write(thing("s1", "spaten", "c", { wear: 3 }), null, FOREVER);
	await space.write(thing("one", "nelke", "c"), null, FOREVER);
	await space.write(thing("e1", "rose", "elsewhere"), null, FOREVER);
	return { space, close: () => host.close(BACKGROUND_CONTEXT) };
}
/** What a rule sees at a place: how many of each kind. */
async function seen(space: SpaceLike, location = "c") {
	const n: Record<string, number> = {}, ids = new Set<string>();
	for (const e of await space.readAll({ type: "Item", fields: { location } })) { n[String(e.fields.proto)] = (n[String(e.fields.proto)] ?? 0) + 1; ids.add(String(e.fields.itemId)); }
	return { n, ids: ids.size };
}
const before = { n: { rose: 150, kohl: 3, spaten: 1, nelke: 1 }, ids: 155 };

test("like things go into one stack each, and the rules see what they saw; a second round changes nothing", async () => {
	const { space, close } = await chest();
	try {
		assert.equal(await compactStacks(space, w, "c"), 153);
		assert.equal(await space.count({ type: "Stack" }), 4, "150 roses in three stacks of at most 64, three cabbages in one");
		assert.equal(await space.count({ type: "Item", fields: { location: "c" } }), 2, "the worn spade and the single flower stay");
		const view = stacked(space);
		assert.deepEqual(await seen(view), before);
		assert.equal(await view.count({ type: "Item", fields: { location: "c" } }), 155);
		assert.equal(await view.count({ type: "Item", fields: { location: "c", proto: "rose" } }), 150);
		assert.equal((await view.readAll({ type: "Item", fields: { location: "c", proto: "rose" } }, { limit: 5 })).length, 5);
		assert.equal(await compactStacks(space, w, "c"), 0);
		// what comes in later joins its stack
		await space.write(thing("late", "rose", "c"), null, FOREVER);
		assert.equal(await compactStacks(space, w, "c"), 1);
		assert.equal(await view.count({ type: "Item", fields: { location: "c", proto: "rose" } }), 151);
	} finally { await close(); }
});

test("a thing keeps its id in a stack and out of it; an aborted take leaves the stack", async () => {
	const { space, close } = await chest();
	try {
		const view = stacked(space);
		// read before the sweep, taken after it: the race a command and the sweep can run
		const roses = (await view.readAll({ type: "Item", fields: { location: "c", proto: "rose" } })).slice(0, 10);
		await compactStacks(space, w, "c");
		for (const r of roses) {
			const t = await view.takeIfExists({ type: "Item", fields: { itemId: r.fields.itemId, location: "c" } }, NO_WAIT);
			assert.equal(t?.fields.itemId, r.fields.itemId);
			await view.write({ type: t!.type, types: t!.types.slice(1), fields: { ...t!.fields, location: "me" } as never }, null, FOREVER);
			assert.equal(await view.takeIfExists({ type: "Item", fields: { itemId: r.fields.itemId, location: "c" } }, NO_WAIT), null, "taken once only");
		}
		assert.equal(await view.count({ type: "Item", fields: { location: "c", proto: "rose" } }), 140);
		assert.equal(await space.count({ type: "Item", fields: { location: "me" } }), 10);

		const txn = (await view.createTransaction(30_000)).id;
		for (let i = 0; i < 3; i++) assert.ok(await view.takeIfExists({ type: "Item", fields: { location: "c", proto: "kohl" } }, NO_WAIT, { txn }));
		assert.equal(await view.takeIfExists({ type: "Item", fields: { location: "c", proto: "kohl" } }, NO_WAIT, { txn }), null);
		await view.abort(txn);
		assert.equal(await view.count({ type: "Item", fields: { location: "c", proto: "kohl" } }), 3);
		// by the id of the view's entry too
		const [k] = await view.readAll({ type: "Item", fields: { location: "c", proto: "kohl" } });
		assert.ok(await view.takeIfExists({ id: k!.id }, NO_WAIT));
		assert.equal(await view.count({ type: "Item", fields: { location: "c", proto: "kohl" } }), 2);
	} finally { await close(); }
});

test("the web process sees the same things, under the same ids, before and after the sweep", async () => {
	const { space, close } = await chest();
	try {
		const views = new StackViews(), shown = new Map<string, string>(), owner = new Map<string, string>();
		let rev = 0;
		const follow = async () => {
			const ch = await space.changes(rev);
			for (const b of ch.batches) for (const op of views.translate("r", b.ops as never)) {
				if (op.op === "put" && op.types.includes("Item")) { shown.set(String(op.fields.itemId), String(op.fields.location)); owner.set(op.id, String(op.fields.itemId)); }
				else if (op.op === "del") { const item = owner.get(op.id); owner.delete(op.id); if (item && ![...owner.values()].includes(item)) shown.delete(item); }
			}
			rev = ch.next;
		};
		await follow();
		const before = [...shown].sort();
		await compactStacks(space, w, "c");
		await follow();
		assert.deepEqual([...shown].sort(), before);
		const view = stacked(space);
		const [one] = await view.readAll({ type: "Item", fields: { location: "c", proto: "rose" } });
		assert.ok(await view.takeIfExists({ type: "Item", fields: { itemId: one!.fields.itemId, location: "c" } }, NO_WAIT));
		await follow();
		assert.equal(shown.has(String(one!.fields.itemId)), false);
		assert.equal(shown.size, before.length - 1);
	} finally { await close(); }
});

test("the way back gives every thing again, each with an id of its own", async () => {
	const { space, close } = await chest();
	try {
		await compactStacks(space, w, "c");
		assert.equal(await unstackAll(space), 153);
		assert.equal(await space.count({ type: "Stack" }), 0);
		assert.deepEqual(await seen(space), before);
	} finally { await close(); }
});

test("a thing asked for by its id alone is found in a stack: nobody makes it a second time", async () => {
	const { space, close } = await chest();
	try {
		await compactStacks(space, w, "c");
		const view = stacked(space);
		assert.equal(await view.count({ type: "Item", fields: { itemId: "r7" } }), 1);
		assert.equal((await view.readIfExists({ type: "Item", fields: { itemId: "r7" } }, NO_WAIT))?.fields.location, "c");
		assert.equal(await view.count({ type: "Item", fields: { itemId: "nobody" } }), 0);
	} finally { await close(); }
});

test("a pack crosses to another space with its stacks, and a move done again after a break writes nothing twice", async () => {
	const a = await chest(), b = await chest();
	try {
		await compactPlaces(a.space, w, false);
		await compactStacks(a.space, w, "c");
		const stacks = await a.space.readAll({ type: "Stack" });
		// an earlier try got one stack over and broke off before it took it here
		const s = stacks[0]!.fields as unknown as { ids: string[] };
		await b.space.write({ type: "Stack", fields: { ...(stacks[0]!.fields as object), location: "d" } as never }, null, FOREVER);
		assert.equal(await moveThings(stacked(a.space), stacked(b.space), "c", "d"), 155 - s.ids.length);
		assert.equal(await stacked(a.space).count({ type: "Item", fields: { location: "c" } }), 0);
		assert.equal(await a.space.count({ type: "Stack" }), 0);
		assert.deepEqual(await seen(stacked(b.space), "d"), before);
		assert.ok((await b.space.count({ type: "Stack" })) >= 3, "the stacks went over as stacks");
	} finally { await a.close(); await b.close(); }
});

test("with packs the sweep gathers what a figure carries, too", async () => {
	const { space, close } = await chest();
	try {
		await space.write({ type: "Character", fields: { charId: "c" } as never }, null, FOREVER);
		assert.equal(await compactPlaces(space, w, false), 0);
		assert.equal(await compactPlaces(space, w, true), 153);
		assert.deepEqual(await seen(stacked(space)), before);
	} finally { await close(); }
});
