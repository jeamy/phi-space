// Wood under a building or a bed (big, 2027-01-02): the keeper of the Anleger walked to a piece inside a bed, was refused again and again and
// fed nothing, and six rooms lay in fog. The keeper takes it from beside the bed or leaves it (npc/economy.ts gather), and a newer world
// version lays a placed thing beside what was built on its cell (loader.ts). Also with SPACES_MMO_NPC_CMD and SPACES_MMO_WORLD_CMD.
import "./test-env.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { FOREVER, NO_WAIT } from "phi-spaces";
import { loadIntoSpace } from "../server/engine/loader.ts";
import { cellKey, claimedIn } from "../server/engine/occupancy.ts";
import { resolvePrototype, spawn } from "../server/engine/prototypes.ts";
import { loadWorld } from "../server/engine/world.ts";
import { eventually, startStack } from "./stack.ts";
import { worldNowOf } from "../server/engine/clock.ts";
import { decayNow, worldNow } from "../server/engine/worldtime.ts";
import type { WorldClockFields } from "../server/model.ts";

test("a keeper is not held up by wood it cannot reach, and takes wood from a bed from beside it", { timeout: 180_000 }, async () => {
	const stack = await startStack({ worldEnv: { SPACES_MMO_TIME_SCALE: "0.05", SPACES_MMO_NPCS: "mats" } });
	try {
		const w = await loadWorld(), s = stack.space, room = "anleger", def = w.npcs.find((n) => n.npcId === "mats")!;
		const wood = async () => (await s.readAll({ type: "Item", fields: { location: room } })).filter((e) => Object.keys(w.fire.fuel).includes(String(e.fields.proto)));
		for (const e of await wood()) await s.takeIfExists({ id: e.id }, NO_WAIT, {});
		const ground = w.rooms.find((r) => r.roomId === room)!.ground, claimed = await claimedIn(s, room);
		// two free squares of 3 × 3 in the room: a big building with wood in its middle, out of reach, the nearer one; a bed with wood on its edge
		const squares = ground.flatMap((row, y) => [...row].map((_, x) => ({ x, y }))).filter(({ x, y }) => Array.from({ length: 9 }, (_, i) => ({ x: x + (i % 3), y: y + Math.floor(i / 3) })).every((c) => ",.".includes(ground[c.y]?.[c.x] ?? "~") && !claimed.has(cellKey(c))))
			.sort((a, b) => Math.hypot(a.x - def.x, a.y - def.y) - Math.hypot(b.x - def.x, b.y - def.y));
		const near = squares[0]!, far = squares.find((q) => Math.abs(q.x - near.x) > 3 || Math.abs(q.y - near.y) > 3)!;
		assert.ok(near && far, "room for both");
		const p = (await resolvePrototype(s, "treibholz"))!;
		for (const [of, q] of [["big-1", near], ["bed-1", far]] as const) await s.write({ type: "Footprint", fields: { room, of, x: q.x, y: q.y, w: 3, h: 3 } } as never, null, FOREVER);
		await spawn(s, null, w, p, { itemId: "deep", location: room, x: near.x + 1, y: near.y + 1 });
		await spawn(s, null, w, p, { itemId: "edge", location: room, x: far.x, y: far.y + 1 });
		await stack.npcProcess();
		await eventually(async () => (await s.count({ type: "Item", fields: { itemId: "edge", location: room } })) === 0 || null, 120_000, "Mats takes the wood at the edge");
		assert.equal(await s.count({ type: "Item", fields: { itemId: "deep", location: room } }), 1);
	} finally { await stack.close(); }
});

test("a newer world lays a placed thing beside what stands on its cell", { timeout: 60_000 }, async () => {
	const stack = await startStack({ worldEnv: { SPACES_MMO_NPCS: "none" } });
	try {
		const w = await loadWorld(), s = stack.space, obj = w.objects.find((o) => o.itemId === "anleger-1")!;
		await s.takeIfExists({ type: "Item", fields: { itemId: obj.itemId } }, NO_WAIT, {});
		await s.write({ type: "Footprint", fields: { room: obj.room, of: "bed-x", x: obj.x, y: obj.y, w: 2, h: 2 } } as never, null, FOREVER);
		await loadIntoSpace(s, { ...w, version: w.version + 1 });
		const it = (await s.readAll({ type: "Item", fields: { itemId: obj.itemId } }))[0]!.fields as { x: number; y: number };
		assert.ok(!(await claimedIn(s, obj.room)).has(cellKey(it)), `lies at ${it.x},${it.y}`);
		assert.ok(Math.abs(it.x - obj.x) <= 3 && Math.abs(it.y - obj.y) <= 3);
	} finally { await stack.close(); }
});

test("a start leaves the fires burning in a world that lives 24 times as fast as it decays", { timeout: 60_000 }, async () => {
	const stack = await startStack({ worldEnv: { SPACES_MMO_NPCS: "none" } });
	try {
		const w = await loadWorld(), s = stack.space, real = Date.now();
		const clock = (await s.take({ type: "WorldClock" }, 5_000))!.fields as unknown as WorldClockFields;
		await s.write({ type: "WorldClock", fields: { ...clock, decayAnchorMs: decayNow(clock, real), decayRate: 1, realAnchorMs: real, worldAnchorMs: worldNow(clock, real), rate: 24 } as never }, null, FOREVER);
		const now = await worldNowOf(s), flame = (beaconId: string, until: number) => s.write({ type: "Flame", fields: { beaconId, until, litAt: now } as never }, null, FOREVER);
		for (const e of await s.readAll({ type: "Flame" })) await s.takeIfExists({ id: e.id }, NO_WAIT, {});
		await flame("feuer-bucht", now + 24 * w.fire.maxMs); // full: two hours on people's clock
		await flame("feuer-anleger", real + w.fire.maxMs * 1000); // dated in real time, from before there was a clock
		await loadIntoSpace(s, w);
		assert.deepEqual((await s.readAll({ type: "Flame" })).map((e) => e.fields.beaconId), ["feuer-bucht"]);
	} finally { await stack.close(); }
});

test("a newer world loads over rooms grown to their most: no transaction is larger than a commit carries", { timeout: 240_000 }, async () => {
	const stack = await startStack({ worldEnv: { SPACES_MMO_NPCS: "none" } });
	try {
		const w = await loadWorld(), s = stack.space, big = (rows: string[] | undefined, fill: string) => rows && Array.from({ length: 56 }, (_, y) => (rows[y] ?? "").padEnd(80, fill));
		const grown = { ...w, rooms: w.rooms.map((r) => ({ ...r, ground: big(r.ground, ",")!, ...(r.decor ? { decor: big(r.decor, " ")! } : { decor: big([""], " ")! }) })) };
		// twice: the second time what is taken out is as large as what is written
		for (const more of [1, 2]) assert.equal((await loadIntoSpace(s, { ...grown, version: w.version + more })).loaded, true);
		assert.equal(((await s.readAll({ type: "Room", fields: { roomId: "anleger" } }))[0]!.fields.ground as string[]).length, 56);
	} finally { await stack.close(); }
});

test("plants a growing room left outside their bed come back into it, row by row; what was sown since keeps its place", async () => {
	const { plantsInBed } = await import("../server/engine/commands/build.ts"), p = (x: number, y: number, sort: string) => ({ x, y, sort, stage: 0 as const, dueWorldMs: 0 });
	const bed = { x: 10, y: 12, w: 2, h: 2 };
	assert.equal(plantsInBed({ ...bed, plants: [p(10, 12, "a"), p(11, 13, "b")] }), null);
	assert.deepEqual(plantsInBed({ ...bed, plants: [p(11, 4, "c"), p(10, 12, "a"), p(10, 4, "b")] })!.map((q) => [q.sort, q.x, q.y]), [["c", 10, 13], ["a", 10, 12], ["b", 11, 12]]);
});
