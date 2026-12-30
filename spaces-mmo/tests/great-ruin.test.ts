// What holds more things than one transaction can move (build.ts buildSweep, build.rs build_sweep): a house, a warehouse, freight and an
// estate past their term go in parts, nothing is lost, and the sweep gets on to what comes after them. The world process
// does it by itself, so the test holds for whichever engine runs (SPACES_MMO_WORLD_CMD).
import "./test-env.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { FOREVER, type SpaceLike } from "phi-spaces";
import { decayNowOf } from "../server/engine/clock.ts";
import { resolvePrototype, spawn } from "../server/engine/prototypes.ts";
import { loadWorld } from "../server/engine/world.ts";
import type { EstateFields } from "../server/model.ts";
import { arrived, eventually, placeFootprint, Player, startServer } from "./stack.ts";

const w = await loadWorld(), room = "graue-bucht", MANY = 400;

test("a house, a warehouse, freight and an estate with hundreds of things lapse, and the sweep goes on", { timeout: 240_000 }, async () => {
	const srv = await startServer();
	try {
		const s: SpaceLike = srv.stack.space;
		const shell = (await eventually(() => resolvePrototype(s, "muschel"), 20_000, "the world is loaded"))!, now = await eventually(() => decayNowOf(s), 20_000, "the clock");
		const fill = async (location: string, n: number) => { const ids: string[] = []; for (let i = 0; i < n; i += 50) ids.push(...(await Promise.all(Array.from({ length: Math.min(50, n - i) }, () => spawn(s, null, w, shell, { location, x: -1, y: -1 })))).map((x) => x.itemId)); return ids.sort(); };
		const at = async (location: string, more: object = {}) => (await s.readAll({ type: "Item", fields: { location, ...more } })).map((e) => String(e.fields.itemId)).sort();
		const own = { room, accountId: "a", ownerName: "O" };
		const building = (buildId: string, plan: string, x: number) => s.write({ type: "Building", fields: { ...own, buildId, plan, name: buildId, x, y: 14, w: 1, h: 1, owner: "o", beaconId: "feuer-bucht", points: 1, by: {}, untilWorldMs: 0, builtAt: 0 } as never }, null, FOREVER);
		// filled before they lapse: the world's sweep runs meanwhile
		const house = await fill("haus", MANY), store = await fill("lager", MANY), freight = await fill("fr", MANY);
		await fill("est-alt", MANY);
		await s.write({ type: "Settlement", fields: { settlementId: "s-1", name: "Graubucht", nameKey: "graubucht", room, founder: "o", founderName: "O", members: [], closed: false, at: 0 } as never }, null, FOREVER);
		await building("haus", "huette", 6);
		await building("lager", "lagerhaus", 3);
		await s.write({ type: "Freight", fields: { ...own, freightId: "fr", charId: "o", buildId: "no-station", untilWorldMs: 0 } as never }, null, FOREVER);
		await s.write({ type: "Estate", fields: { ...own, estateId: "est-alt", name: "Alt", untilWorldMs: 0 } as never }, null, FOREVER);
		// the last thing a sweep does: grain nobody fetched goes
		await s.write({ type: "MillLoad", fields: { loadId: "ml", buildId: "no-mill", room, x: 0, y: 0, w: 1, h: 1, charId: "o", name: "O", from: "weizen", to: "mehl", count: 1, readyWorldMs: 0, untilWorldMs: 0 } as never }, null, FOREVER);

		await eventually(async () => !(await s.count({ type: "Building", fields: { accountId: "a" } })), 60_000, "house and warehouse have fallen");
		await eventually(async () => !(await s.count({ type: "Freight" })) && !(await s.count({ type: "Estate", fields: { estateId: "est-alt" } })), 60_000, "freight and the old estate are through");
		await eventually(async () => !(await s.count({ type: "MillLoad" })), 60_000, "the sweep reaches its end");
		assert.equal(await s.count({ type: "Ruin", fields: { accountId: "a" } }), 2);
		assert.deepEqual(await at("est-haus"), house, "every thing of the house, none twice");
		assert.deepEqual(await at(room, { x: 3, y: 14 }), store, "the settlement's goods lie in the open");
		assert.deepEqual(await at("est-fr"), freight);
		for (const gone of ["haus", "lager", "fr", "est-alt"]) assert.deepEqual(await at(gone), [], gone);
		const estates = (await s.readAll({ type: "Estate" })).map((e) => e.fields as unknown as EstateFields);
		assert.deepEqual(estates.map((e) => [e.estateId, e.accountId, e.room, e.name]).sort(), [["est-fr", "a", room, "Fracht"], ["est-haus", "a", room, "haus"]], "one estate each");
		assert.ok(estates.every((e) => e.untilWorldMs > now), "their term begins now");
	} finally { await srv.close(); }
});

test("a full house torn down by its owner or by a vote: chest and floor wait as an estate where they lie, and all of it is fetched", { timeout: 300_000 }, async () => {
	const srv = await startServer(), p = new Player(srv.url);
	try {
		const s: SpaceLike = srv.stack.space, n = 250;
		assert.equal((await p.post("/api/register", { name: "Hausfrau", password: "geheim-123" })).status, 200);
		const me = (await p.play()).me.charId, c = (await arrived(s, me))!.fields as unknown as { accountId: string; x: number; y: number };
		const coin = (await eventually(() => resolvePrototype(s, w.currency), 20_000, "the world is loaded"))!, now = await decayNowOf(s);
		// coins weigh nothing: the pack has room for all of them, a transaction has not
		const fill = async (location: string) => { const ids: string[] = []; for (let i = 0; i < n; i += 50) ids.push(...(await Promise.all(Array.from({ length: 50 }, () => spawn(s, null, w, coin, { location, x: -1, y: -1 })))).map((x) => x.itemId)); return ids; };
		const at = async (location: string) => (await s.readAll({ type: "Item", fields: { location } })).map((e) => String(e.fields.itemId)).sort();
		const does = async (line: string, says: RegExp) => { const from = p.frames.length; p.send(line); const f = await p.until((x) => x.t === "msg" && x.m.kind !== "world" && !/^Hausfrau (?:sagt|betritt)/.test(x.m.text) && (says.test(x.m.text) || x.m.kind === "error"), 60_000, from); return (f as { m: { text: string } }).m.text; };
		const hut = async (buildId: string) => {
			const b = { buildId, plan: "huette", name: "Hütte", room, x: c.x + 1, y: c.y, w: 1, h: 1, owner: me, ownerName: "Hausfrau", accountId: c.accountId, beaconId: "feuer-bucht", points: 1, by: {}, untilWorldMs: FOREVER, builtAt: 0 };
			await s.write({ type: "Building", fields: b as never }, null, FOREVER);
			await placeFootprint(s, room, buildId, b);
			await eventually(async () => (await s.count({ type: "Room", fields: { roomId: `in-${buildId}` } })) === 1, 60_000, "the hut has its inside");
			return [...await fill(buildId), ...await fill(`in-${buildId}`)];
		};
		const gone = (buildId: string) => eventually(async () => !(await s.count({ type: "Room", fields: { roomId: `in-${buildId}` } })), 60_000, "its inside goes with it");
		const start = await at(me);

		const own = await hut("own");
		assert.match(await does("abriss hütte", /reißt die Hütte ab/), /Was in der Truhe lag, wartet hier auf Hausfrau \(„nachlass“\): 250 Dinge\./);
		await gone("own");
		assert.equal((await s.readAll({ type: "Estate", fields: { accountId: c.accountId } })).length, 2, "the chest and the floor");
		assert.match(await does("nachlass", /Nachlass/), /Du holst deinen Nachlass ab: 100 Dinge\.$/);
		// (the estate is out of sight while a command holds it, so the coins are what tells)
		const fetched = (ids: string[], what: string) => eventually(async () => { const has = new Set(await at(me)); return ids.every((id) => has.has(id)); }, 60_000, what);
		const noEstate = () => eventually(async () => !(await s.readAll({ type: "Estate", fields: { accountId: c.accountId } })).length, 20_000, "no empty estate stays");
		await fetched([...start, ...own], "every coin, the rest by itself");
		await noEstate();
		assert.deepEqual([await at("own"), await at("in-own")], [[], []]);

		const voted = await hut("voted");
		await s.write({ type: "Settlement", fields: { settlementId: "s-1", name: "Graubucht", nameKey: "graubucht", room, founder: me, founderName: "Hausfrau", members: [], closed: false, at: 0 } as never }, null, FOREVER);
		// the voters' huts, enough of them for the settlement to last (settlement.ts settlementTick)
		for (const [i, accountId] of ["v1", "v2", "v2"].entries()) await s.write({ type: "Building", fields: { buildId: `n-${i}`, plan: "huette", name: "Hütte", room, x: 1 + 3 * i, y: 1, w: 1, h: 1, owner: accountId, ownerName: accountId, accountId, beaconId: "feuer-bucht", points: 1, by: {}, untilWorldMs: FOREVER, builtAt: 0 } as never }, null, FOREVER);
		for (const accountId of ["v1", "v2"]) await s.write({ type: "Vote", fields: { motionId: "m-1", accountId, yes: true } as never }, null, FOREVER);
		await s.write({ type: "Motion", fields: { motionId: "m-1", room, settlementId: "s-1", settlementName: "Graubucht", by: "v1", byName: "V", kind: "abriss", text: "", endsWorldMs: now - 1, target: { buildId: "voted", name: "Hütte", ownerName: "Hausfrau" } } as never }, null, FOREVER);
		// the world counts votes in its job of the epochs, which is far off: its date is brought forward
		const epoch = (await s.take({ type: "WorldSchedule", fields: { scheduleId: "tick.epoch" } }, 20_000))!;
		await s.write({ type: "WorldSchedule", fields: { ...epoch.fields, dueWorldMs: 0 } as never }, null, FOREVER);
		await eventually(async () => !(await s.count({ type: "Building", fields: { buildId: "voted" } })), 90_000, "the vote takes it down");
		await gone("voted");
		await does("nachlass", /Nachlass/);
		await fetched([...own, ...voted], "every coin of the second hut too");
		await noEstate();
	} finally { await p.leave(); await srv.close(); }
});
