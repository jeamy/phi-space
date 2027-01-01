// A building's inside (engine/commands/interior.ts, docs/innenraeume.en.md): the owner goes into its hut, cooks at the
// hearth and uses the chest beside it inside; a stranger finds the door shut until invited, and is put out when the
// invitation is taken back; the inside is made once, by the sweep for a hut that stood before, and goes with its
// building, its people outside and what lay on its floor in the owner's estate.
import "./test-env.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { FOREVER, NO_WAIT, type SpaceLike } from "phi-spaces";
import { resolvePrototype, spawn } from "../server/engine/prototypes.ts";
import { loadWorld } from "../server/engine/world.ts";
import type { ServerFrame } from "../server/gateway.ts";
import { decayNowOf, worldNowOf } from "../server/engine/clock.ts";
import { decayNow, worldNow } from "../server/engine/worldtime.ts";
import type { WorldClockFields } from "../server/model.ts";
import { buildSweep } from "../server/engine/commands/build.ts";
import { eventually, Player, startServer } from "./stack.ts";

const w = await loadWorld();
async function does(p: Player, line: string, text: string | RegExp, ms = 40_000): Promise<string> {
	const from = p.frames.length;
	p.send(line);
	const f = await p.until((f) => f.t === "msg" && (typeof text === "string" ? f.m.text.includes(text) : text.test(f.m.text)), ms, from);
	return (f as Extract<ServerFrame, { t: "msg" }>).m.text;
}
async function give(space: SpaceLike, location: string, proto: string, count: number): Promise<void> {
	const p = (await eventually(() => resolvePrototype(space, proto), 10_000, `prototype ${proto}`))!;
	for (let i = 0; i < count; i++) await spawn(space, null, w, p, { location, x: -1, y: -1 });
}
const charOf = async (space: SpaceLike, charId: string) => (await eventually(async () => (await space.readAll({ type: "Character", fields: { charId } }))[0] ?? null, 10_000, `character ${charId}`))!.fields as { accountId: string; room: string; x: number; y: number; name: string };
async function hut(space: SpaceLike, buildId: string, owner: string, accountId: string, room: string, x: number, y: number): Promise<void> {
	const now = await worldNowOf(space);
	await space.write({ type: "Building", fields: { buildId, plan: "huette", name: "Hütte", room, x, y, w: 2, h: 2, owner, ownerName: "Wirtin", accountId, beaconId: "feuer-bucht", points: 1, by: {}, untilWorldMs: now + 7 * 24 * 3600_000, builtAt: now } as never }, null, FOREVER);
}

test("inside a hut: in, cook at the hearth, the chest beside it, guests by invitation, out; made by the sweep, gone with the building", { timeout: 240_000 }, async () => {
	const srv = await startServer();
	try {
		const s = srv.stack.space;
		const host = new Player(srv.url), guest = new Player(srv.url);
		assert.equal((await host.post("/api/register", { name: "Wirtin", password: "geheim-123" })).status, 200);
		assert.equal((await guest.post("/api/register", { name: "Besucher", password: "geheim-123" })).status, 200);
		const me = (await host.play()).me.charId, other = (await guest.play()).me.charId;
		const c = await charOf(s, me);
		await hut(s, "h-in", me, c.accountId, c.room, c.x + 1, c.y - 1);
		const inside = "in-h-in";

		// in: the room with its exit out and its four furnishings
		await does(host, "betrete", "Du kommst herein");
		assert.equal((await charOf(s, me)).room, inside);
		const room = (await s.readAll({ type: "Room", fields: { roomId: inside } }))[0]!.fields as { spawn: { x: number; y: number } };
		assert.deepEqual(room.spawn, w.building!.plans.find((p) => p.key === "huette")!.interior!.spawn);
		const exit = (await s.readAll({ type: "Exit", fields: { location: inside } })).map((e) => e.fields as { name: string; destination: string });
		assert.deepEqual(exit.map((x) => [x.name, x.destination]), [["hinaus", c.room]]);
		assert.deepEqual((await s.readAll({ type: "Scenery", fields: { room: inside } })).map((e) => String(e.fields.model)).sort(), ["bett", "herd", "tisch", "truhe"]);
		assert.match(await does(host, "betrete", "schon drinnen"), /hinaus/);

		// the hearth: away from it the recipe of the hut is refused with where to go, beside it it is made
		await give(s, me, "ei", 2);
		await give(s, me, "treibholz", 1);
		assert.match(await does(host, "craft ruehrei", "Herd"), /geh zu ihm/);
		host.send("move 2 2");
		await eventually(async () => { const f = await charOf(s, me); return f.x === 2 && f.y === 2 ? f : null; }, 10_000, "beside the hearth");
		await does(host, "craft ruehrei", "Rührei");
		assert.equal((await s.readAll({ type: "Item", fields: { location: me, proto: "ruehrei" } })).length, 1);
		// honey on bread at the same hearth: two honey breads
		await give(s, me, "honig", 1);
		await give(s, me, "brot", 1);
		await does(host, "craft honigbrot", "Honigbrot");
		assert.equal((await s.readAll({ type: "Item", fields: { location: me, proto: "honigbrot" } })).length, 2);
		// cabbage at the same hearth: soup and rolls, two of each
		await give(s, me, "kohl", 3); await give(s, me, "kartoffel", 1); await give(s, me, "wasserkanne", 1);
		await give(s, me, "schweinefleisch", 1); await give(s, me, "treibholz", 1);
		await does(host, "craft kohlsuppe", "Kohlsuppe");
		await does(host, "craft kohlroulade", "Kohlroulade");
		for (const proto of ["kohlsuppe", "kohlroulade"]) assert.equal((await s.readAll({ type: "Item", fields: { location: me, proto } })).length, 2, proto);

		// the chest: stored from anywhere (one's only chest), looked into beside it only
		await give(s, me, "muschel", 2);
		await does(host, "verstaue 1 muschel", "Truhe");
		assert.equal((await s.readAll({ type: "Item", fields: { location: "h-in", proto: "muschel" } })).length, 1);
		assert.match(await does(host, "truhe", "Geh zur Truhe"), /Truhe/);
		host.send("move 4 3");
		await eventually(async () => { const f = await charOf(s, me); return f.x === 4 && f.y === 3 ? f : null; }, 10_000, "beside the chest");
		await does(host, "truhe", "Muschel");
		await does(host, "entnimm muschel", "Muschel");
		assert.equal((await s.readAll({ type: "Item", fields: { location: "h-in", proto: "muschel" } })).length, 0);

		// the food cupboard: laid into the chest it stands at the back wall, on its cell, and opens the chest; taken out it is gone
		const cupboard = async () => (await s.readAll({ type: "Scenery", fields: { room: inside, model: "speiseschrank" } })).map((e) => [e.fields.x, e.fields.y]);
		const claims = async () => (await s.readAll({ type: "Footprint", fields: { room: inside, of: "f-h-in-speiseschrank" } })).length;
		await give(s, me, "speiseschrank", 1);
		await does(host, "verstaue speiseschrank", "Truhe");
		assert.deepEqual([await cupboard(), await claims()], [[[3, 1]], 1]);
		host.send("move 3 2");
		await eventually(async () => { const f = await charOf(s, me); return f.x === 3 && f.y === 2 ? f : null; }, 10_000, "beside the cupboard");
		await does(host, "truhe", "Speiseschrank");
		await does(host, "entnimm speiseschrank", "aus der Truhe");
		assert.deepEqual([await cupboard(), await claims()], [[], 0]);
		// one that came into the chest another way stands there when somebody goes in
		await does(host, "hinaus", /kommst an/);
		await s.takeIfExists({ type: "Item", fields: { location: me, proto: "speiseschrank" } }, NO_WAIT, {});
		await give(s, "h-in", "speiseschrank", 2);
		await does(host, "betrete", "Du kommst herein");
		assert.deepEqual([await cupboard(), await claims()], [[[3, 1]], 1]);

		// a stranger beside the hut: the door is shut; invited it goes in; uninvited it is put out
		guest.send(`move ${c.x} ${c.y}`);
		await eventually(async () => { const f = await charOf(s, other); return Math.max(Math.abs(f.x - (c.x + 1)), Math.abs(f.y - c.y)) <= 1 && f.room === c.room ? f : null; }, 10_000, "the guest beside the hut");
		assert.match(await does(guest, "betrete", "Die Tür ist zu"), /Wirtin/);
		await does(host, "einladen Besucher", "darf jetzt");
		assert.match(await does(host, "einladen", "dürfen"), /Besucher/);
		await does(guest, "betrete", "Du kommst herein");
		assert.equal((await charOf(s, other)).room, inside);
		await does(host, "ausladen Besucher", "darf nicht mehr");
		await eventually(async () => ((await charOf(s, other)).room === c.room ? true : null), 10_000, "the guest outside");
		assert.match(await does(guest, "betrete", "Die Tür ist zu"), /eingeladen/);

		// out by the door, in front of the hut
		await does(host, "hinaus", /kommst an/);
		const out = await charOf(s, me);
		assert.equal(out.room, c.room);
		assert.ok(out.x < c.x + 1 || out.x > c.x + 2 || out.y < c.y - 1 || out.y > c.y, "not on the hut");

		// gone with its building: whoever is inside stands outside, the floor's things are in the estate, the room is gone
		await does(host, "betrete", "Du kommst herein");
		await give(s, me, "muschel", 1);
		await does(host, "drop muschel", "legst");
		const b = await s.takeIfExists({ type: "Building", fields: { buildId: "h-in" } }, NO_WAIT, {});
		assert.ok(b);
		// the two clocks apart, the life clock 100 days ahead (a world that lives faster than it decays): a rest, a pause, a
		// blessing and a meal end on the life clock, an estate on the decay clock
		const clock = (await s.take({ type: "WorldClock" }, 5_000))!.fields as unknown as WorldClockFields, real = Date.now(), DAY = 24 * 3600_000;
		await s.write({ type: "WorldClock", fields: { ...clock, decayAnchorMs: decayNow(clock, real), decayRate: clock.decayRate ?? clock.rate, realAnchorMs: real, worldAnchorMs: worldNow(clock, real) + 100 * DAY } as never }, null, FOREVER);
		const life = await worldNowOf(s);
		for (const type of ["WorkRest", "Blessing", "BeamRest", "Sated"]) {
			for (const e of await s.readAll({ type })) await s.takeIfExists({ id: e.id }, NO_WAIT, {});
			await s.write({ type, fields: { charId: "over", untilWorldMs: life - 1 } as never }, null, FOREVER);
			await s.write({ type, fields: { charId: "held", untilWorldMs: life + DAY } as never }, null, FOREVER);
		}
		await buildSweep(s, w);
		for (const type of ["WorkRest", "Blessing", "BeamRest", "Sated"]) assert.deepEqual((await s.readAll({ type })).map((e) => e.fields.charId), ["held"], `${type}: what is over by the life clock goes, the rest stays`);
		const until = Number((await s.readAll({ type: "Estate", fields: { estateId: "est-in-h-in" } }))[0]!.fields.untilWorldMs), term = w.building!.estateWorldMs!;
		assert.ok(Math.abs(until - ((await decayNowOf(s)) + term)) < DAY, "the estate of the inside ends on the decay clock");
		assert.equal((await s.readAll({ type: "Room", fields: { roomId: inside } })).length, 0);
		assert.equal((await s.readAll({ type: "Exit", fields: { location: inside } })).length, 0);
		assert.equal((await s.readAll({ type: "Scenery", fields: { room: inside } })).length, 0);
		assert.equal((await charOf(s, me)).room, c.room);
		assert.equal((await s.readAll({ type: "Item", fields: { location: "est-in-h-in", proto: "muschel" } })).length, 1);

		// a hut that stood before: the sweep gives it its inside, once
		await hut(s, "h-alt", me, c.accountId, c.room, c.x + 1, c.y - 1);
		await buildSweep(s, w);
		await buildSweep(s, w);
		assert.equal((await s.readAll({ type: "Room", fields: { roomId: "in-h-alt" } })).length, 1);
		assert.equal((await s.readAll({ type: "Scenery", fields: { room: "in-h-alt" } })).length, 4);
		await host.leave(); await guest.leave();
	} finally { await srv.close(); }
});
