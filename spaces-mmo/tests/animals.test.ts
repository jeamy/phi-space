// Animals on the farm, step 3 part 3 (docs/siedeln.en.md "Tiere auf dem Hof", engine/commands/animals.ts): hens put into a
// coop give eggs only while fed; anyone feeds, only the owner puts in, takes out and collects; two fed ones get a young
// one; a pen keeps one kind; demolition gives the animals back.
import "./test-env.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { FOREVER, type SpaceLike } from "phi-spaces";
import { herdNow } from "../server/engine/commands/animals.ts";
import { guardedRooms, sheltered } from "../server/engine/commands/wild.ts";
import { resolvePrototype, spawn } from "../server/engine/prototypes.ts";
import { loadWorld, walkable } from "../server/engine/world.ts";
import { decayNowOf, patienceOf, worldNowOf } from "../server/engine/clock.ts";
import { decayNow, worldNow } from "../server/engine/worldtime.ts";
import { sweepTick } from "../server/engine/sweep.ts";
import { packMax } from "../server/engine/pack.ts";
import type { BedFields, BuildingFields, HerdFields, WorldClockFields } from "../server/model.ts";
import type { ServerFrame } from "../server/gateway.ts";
import { eventually, heldCells, placeFootprint, Player, startServer } from "./stack.ts";

const w = await loadWorld();
const d = w.animals!;
const kind = (k: string) => d.kinds.find((x) => x.key === k)!;
const DAY = 24 * 3600_000;

test("a herd brought up to now: fed time gives the yield (up to the nest's limit), hungry time nothing; two fed ones get a young one", () => {
	const hen = kind("huhn"), h = (over: Partial<HerdFields> = {}): HerdFields => ({ kind: "huhn", fedUntilWorldMs: 10 * DAY, atWorldMs: 0, goods: 0, bred: 0, ...over });
	assert.equal(herdNow(hen, d, h(), 3, 6, DAY).goods, 3, "three hens, a fed day: three eggs");
	assert.equal(herdNow(hen, d, h(), 3, 6, 9 * DAY).goods, 3 * d.nestMax, "the nest holds a few per hen");
	// Lux, 1 January 2027: four trout with twelve fish ready, one taken out, and three of the twelve were gone
	assert.equal(herdNow(hen, d, h({ goods: 12 }), 3, 6, DAY).goods, 12, "what lies there stays when one leaves, and nothing comes to it");
	assert.equal(herdNow(hen, d, h({ goods: 12 }), 0, 6, DAY).goods, 12, "also when all are gone");
	assert.equal(herdNow(hen, d, h({ goods: 8.5 }), 3, 6, 9 * DAY).goods, 9, "up to the limit of those left");
	assert.equal(herdNow(hen, d, h({ fedUntilWorldMs: 0 }), 3, 6, DAY).goods, 0, "hungry: nothing");
	assert.equal(herdNow(hen, d, h({ fedUntilWorldMs: DAY / 2 }), 2, 6, DAY).goods, 1, "fed half the day");
	assert.equal(herdNow(hen, d, h(), 2, 6, hen.breedWorldMs).born, 1, "two fed ones: a young one");
	assert.equal(herdNow(hen, d, h(), 1, 6, hen.breedWorldMs).born, 0, "one alone: none");
	assert.equal(herdNow(hen, d, h(), 6, 6, hen.breedWorldMs).born, 0, "a full house: none");
	assert.equal(herdNow(hen, d, h({ fedUntilWorldMs: 0 }), 3, 6, hen.breedWorldMs).born, 0, "hungry ones: none");
	assert.equal(herdNow(hen, d, h(), 5, 6, 3 * hen.breedWorldMs).born, 1, "never beyond the house");
});

test("fed geese keep the hares from every bed of their room; hungry ones or other animals do not", () => {
	const wd = w.wild!, house = (room: string, kind: string, fed: number) => ({ room, herd: { kind, fedUntilWorldMs: fed, atWorldMs: 0, goods: 0, bred: 0 } }) as BuildingFields;
	const g = guardedRooms(wd, [house("a", "gans", 10), house("b", "gans", 1), house("c", "huhn", 10)], 5);
	assert.deepEqual([...g], ["a"]);
	const bed = (room: string) => ({ room, x: 0, y: 0, w: 2, h: 2, fenced: false }) as BedFields;
	assert.equal(sheltered(wd, bed("a"), [], g), true);
	assert.equal(sheltered(wd, bed("b"), [], g), false);
});

type P = { p: Player; me: string; name: string };
async function player(url: string, name: string): Promise<P> {
	const p = new Player(url);
	assert.equal((await p.post("/api/register", { name, password: "geheim-123" })).status, 200);
	return { p, me: (await p.play()).me.charId, name };
}
async function does(p: Player, line: string, text: string | RegExp, ms = 40_000): Promise<string> {
	const from = p.frames.length;
	p.send(line);
	const f = await p.until((f) => f.t === "msg" && (typeof text === "string" ? f.m.text.includes(text) : text.test(f.m.text)), ms, from);
	return (f as Extract<ServerFrame, { t: "msg" }>).m.text;
}
async function give(space: SpaceLike, charId: string, proto: string, count: number): Promise<void> {
	const p = (await eventually(() => resolvePrototype(space, proto), 10_000, `prototype ${proto}`))!;
	for (let i = 0; i < count; i++) await spawn(space, null, w, p, { location: charId, x: -1, y: -1 });
}
const pack = async (space: SpaceLike, charId: string, proto: string) => (await space.readAll({ type: "Item", fields: { location: charId, proto } })).length;
async function building(space: SpaceLike, f: Partial<BuildingFields> & Pick<BuildingFields, "buildId" | "plan" | "name" | "x" | "y" | "w" | "h">): Promise<BuildingFields> {
	const b: BuildingFields = { room: "graue-bucht", owner: "o", ownerName: "O", accountId: "a", beaconId: "feuer-bucht", points: 1, by: {}, untilWorldMs: FOREVER, builtAt: 0, ...f };
	await placeFootprint(space, b.room, b.buildId, b);
	await space.write({ type: "Building", fields: b as never }, null, FOREVER);
	return b;
}
async function walkBeside(a: P, space: SpaceLike, b: BuildingFields, skip: Set<string>): Promise<void> {
	const room = w.rooms.find((r) => r.roomId === b.room)!, fire = w.beacons.find((x) => x.beaconId === b.beaconId)!;
	for (let y = b.y - 1; y <= b.y + b.h; y++) for (let x = b.x - 1; x <= b.x + b.w; x++) {
		if ((x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h) || skip.has(`${x},${y}`) || !walkable(w, room.ground, x, y) || Math.max(Math.abs(x - fire.x), Math.abs(y - fire.y)) <= 1) continue;
		skip.add(`${x},${y}`);
		for (const e of await space.readAll({ type: "Item", fields: { location: b.room } })) if (e.fields.x === x && e.fields.y === y) await space.takeIfExists({ id: e.id }, 0);
		a.p.send(`move ${x} ${y}`);
		if (await eventually(async () => { const c = (await space.readAll({ type: "Character", fields: { charId: a.me } }))[0]?.fields; return c?.x === x && c?.y === y; }, 15_000, "").then(() => true, () => false)) return;
	}
	throw new Error(`${a.name}: no cell beside ${b.name}`);
}
/** Moves the herd's clock back by `ms` (as if that much fed time had passed) and feeds it well ahead. */
async function timePasses(space: SpaceLike, buildId: string, ms: number): Promise<void> {
	const e = (await space.take({ type: "Building", fields: { buildId } }, 5_000))!;
	const b = e.fields as unknown as BuildingFields, now = await worldNowOf(space);
	await space.write({ type: "Building", fields: { ...b, herd: { ...b.herd!, atWorldMs: now - ms, fedUntilWorldMs: now + DAY } } as never }, null, FOREVER);
}

test("a hive: bee colonies eat flowers, give honey every other day and wax with every three pots", { timeout: 300_000 }, async () => {
	const srv = await startServer();
	try {
		const s = srv.stack.space;
		const ida = await player(srv.url, "Imkerin"), bo = await player(srv.url, "Blumenbo");
		const accountId = String((await s.readAll({ type: "Character", fields: { charId: ida.me } }))[0]!.fields.accountId);
		const hive = await building(s, { buildId: "stock-1", plan: "bienenstock", name: "Bienenstock", x: 16, y: 12, w: 1, h: 1, owner: ida.me, ownerName: ida.name, accountId });
		const taken = new Set<string>();
		await walkBeside(ida, s, hive, taken);
		await walkBeside(bo, s, hive, taken);
		await give(s, ida.me, "bienenvolk", 2);
		await give(s, ida.me, "huhn", 1);
		assert.match(await does(ida.p, "einstallen huhn", "wohnen"), /Hühner wohnen im Hühnerstall, nicht im Bienenstock/);
		await does(ida.p, "einstallen bienenvolk", "(1 Bienenvolk)");
		await does(ida.p, "einstallen bienen", "(2 Bienenvölker)");
		// they eat flowers, anyone feeds them
		await give(s, bo.me, "tang", 1);
		assert.match(await does(bo.p, "füttere tang", "mögen"), /Tang mögen Bienenvölker nicht; sie fressen Strandnelke, Dünenrose, Nebelblume, Hopfen/);
		// the seeds carry the alias "strandnelke" and their name begins with "strandnelken": a feed named is the flower
		await give(s, bo.me, "samen-strandnelke", 1);
		assert.match(await does(bo.p, "füttere strandnelken", "dabei"), /Strandnelke hast du nicht dabei\. Bienenvölker fressen Strandnelke/);
		await give(s, bo.me, "strandnelke", 2);
		assert.match(await does(bo.p, "füttere strandnelken", "satt für"), /Blumenbo füttert die Bienenvölker von Imkerin mit 2 Strandnelke; satt für etwa 24 Stunden/);
		// six fed days: three pots per colony (the most that waits), and a lump of wax with every three
		await timePasses(s, hive.buildId, 6 * DAY);
		assert.match(await does(ida.p, "sammle honig", "sammelst"), /Du sammelst 6 Honig, 2 Wachs im Stall/);
		assert.equal(await pack(s, ida.me, "honig"), 6);
		assert.equal(await pack(s, ida.me, "wachs"), 2);
		// honey is food; wax and linen make candles at a hut
		assert.match(await does(ida.p, "iss honig", "Honig"), /Honig/);
		await ida.p.leave(); await bo.p.leave();
	} finally { await srv.close(); }
});

test("a fish pond: young carp are put in, eat grain, and what grows is angled for and grilled; one kind a pond, and no frog comes to it", { timeout: 300_000 }, async () => {
	const srv = await startServer();
	try {
		const s = srv.stack.space, ina = await player(srv.url, "Anglerin");
		const accountId = String((await s.readAll({ type: "Character", fields: { charId: ina.me } }))[0]!.fields.accountId);
		const pond = await building(s, { buildId: "fischteich-1", plan: "fischteich", name: "Fischteich", x: 16, y: 12, w: 2, h: 2, owner: ina.me, ownerName: ina.name, accountId });
		await walkBeside(ina, s, pond, new Set());
		await give(s, ina.me, "setzkarpfen", 2); await give(s, ina.me, "setzforelle", 1); await give(s, ina.me, "huhn", 1);
		assert.match(await does(ina.p, "einstallen huhn", "wohnen"), /Hühner wohnen im Hühnerstall, nicht im Fischteich/);
		assert.match(await does(ina.p, "einsetzen setzkarpfen", "Teich"), /setzt einen Karpfen in den Teich \(1 Karpfen\)/);
		await does(ina.p, "einstallen setzkarpfen", "(2 Karpfen)");
		assert.match(await does(ina.p, "einstallen setzforelle", "eine Art"), /Hier stehen schon Karpfen; eine Art je Teich/);
		await give(s, ina.me, "muschel", 1); await give(s, ina.me, "weizen", 2);
		assert.match(await does(ina.p, "füttere muschel", "mögen"), /Muschel mögen Karpfen nicht; sie fressen Weizen/);
		assert.match(await does(ina.p, "füttere weizen", "satt für"), /mit 2 Weizen; satt für/);
		assert.match(await does(ina.p, "angle", "bereit"), /Noch kein Fisch bereit; das nächste in etwa/);
		await timePasses(s, pond.buildId, 3 * DAY);
		assert.match(await does(ina.p, "angle", "angelst"), /Du angelst 2 Karpfen aus dem Teich/);
		assert.equal(await pack(s, ina.me, "karpfen"), 2);
		assert.equal(await s.count({ type: "Item", fields: { location: pond.buildId, proto: "setzkarpfen" } }), 2, "the stock stays");
		await give(s, ina.me, "muschelmesser", 1);
		assert.match(await does(ina.p, "schlachte", "schlachtet"), /Fische schlachtet man nicht am Teich/);
		assert.match(await does(ina.p, "ausstallen", "Teich"), /nimmt einen Karpfen aus dem Teich/);
		assert.ok(w.recipes.some((r) => r.key === "grillkarpfen" && r.at === "huette") && w.food!.foods.grillkarpfen && !w.food!.foods.karpfen);
		assert.ok(!w.meadow!.kinds.some((k) => /frosch/.test(k.key) && k.needs.some((n) => n.of?.includes("fischteich"))));
		await ina.p.leave();
	} finally { await srv.close(); }
});

test("what lies ready is not lost when animals leave: it stays, goes along with the last one, and with the house torn down", { timeout: 300_000 }, async () => {
	const srv = await startServer();
	try {
		const s = srv.stack.space, anna = await player(srv.url, "Teichwirtin");
		const accountId = String((await s.readAll({ type: "Character", fields: { charId: anna.me } }))[0]!.fields.accountId);
		const pond = await building(s, { buildId: "teich-9", plan: "fischteich", name: "Fischteich", x: 16, y: 12, w: 2, h: 2, owner: anna.me, ownerName: anna.name, accountId });
		await walkBeside(anna, s, pond, new Set());
		const goods = async (n?: number) => {
			const e = (await s.readAll({ type: "Building", fields: { buildId: pond.buildId } }))[0]!, f = e.fields as unknown as BuildingFields;
			if (n !== undefined) { await s.take({ id: e.id }, 5_000); await s.write({ type: e.type, types: e.types.slice(1), fields: { ...f, herd: { ...f.herd!, goods: n } } as never }, null, FOREVER); }
			return Math.floor(f.herd?.goods ?? 0);
		};
		await give(s, anna.me, "setzforelle", 2);
		for (const n of [1, 2]) await does(anna.p, "einstallen setzforelle", `(${n} Forelle`);
		await goods(6);
		await does(anna.p, "ausstallen", "nimmt");
		assert.equal(await goods(), 6, "one trout left, and all six fish");
		const from = anna.p.frames.length;
		await does(anna.p, "ausstallen", "nimmt");
		await anna.p.until((f) => f.t === "msg" && /Du angelst 6 Forelle/.test(f.m.text), 10_000, from);
		assert.equal(await pack(s, anna.me, "forelle"), 6, "the last one brings them along");
		await give(s, anna.me, "setzforelle", 1);
		await does(anna.p, "einstallen setzforelle", "(1 Forelle)");
		await goods(3);
		await does(anna.p, "abriss fischteich", "reißt");
		assert.equal(await pack(s, anna.me, "forelle"), 9, "torn down: the three as well");
	} finally { await srv.close(); }
});

test("one's own pond becomes a fish pond; before that it says why no fish go in; fish ponds have a limit of their own", { timeout: 300_000 }, async () => {
	const srv = await startServer();
	try {
		const s = srv.stack.space, ina = await player(srv.url, "Teichfrau");
		const accountId = String((await s.readAll({ type: "Character", fields: { charId: ina.me } }))[0]!.fields.accountId), own = { owner: ina.me, ownerName: ina.name, accountId };
		const pond = await building(s, { buildId: "teich-1", plan: "teich", name: "Teich", x: 16, y: 12, w: 2, h: 2, ...own });
		await walkBeside(ina, s, pond, new Set());
		await give(s, ina.me, "setzforelle", 1);
		assert.match(await does(ina.p, "einstallen setzforelle", "Teich"), /wohnen Frösche und Libellen.*„fischteich“/);
		assert.match(await does(ina.p, "fischteich", "brauchst"), /2 Stein/);
		await give(s, ina.me, "stein", 2);
		await does(ina.p, "fischteich", "macht aus dem Teich einen Fischteich");
		assert.match(await does(ina.p, "einstallen setzforelle", "in den Teich"), /setzt eine Forelle in den Teich/);
		// what can be caught comes on top of those that live there
		const e = (await s.take({ type: "Building", fields: { buildId: "teich-1" } }, 5_000))!, goods = async (n: number) => { const x = (await s.take({ type: "Building", fields: { buildId: "teich-1" } }, 5_000))!; await s.write({ type: "Building", fields: { ...x.fields, herd: { ...(x.fields.herd as object), goods: n } } } as never, null, FOREVER); };
		await s.write({ type: "Building", fields: e.fields } as never, null, FOREVER);
		await goods(2);
		assert.match(await does(ina.p, "stall", "Platz für 6"), /1 Forelle \(Platz für 6\).* 2 Forellen kannst du angeln \(„angle“\); deine Zuchtfische bleiben im Teich\. Höchstens 3 sammeln sich an\./);
		await goods(3);
		await does(ina.p, "stall", "Mehr als 3 sammeln sich nicht an.");
		for (let i = 0; i < w.animals!.maxPonds! - 1; i++) await building(s, { buildId: `fern-${i}`, plan: "fischteich", name: "Fischteich", x: 2 + i * 3, y: 2, w: 2, h: 2, ...own });
		await s.takeIfExists({ type: "Building", fields: { buildId: "teich-1" } }, 0);
		await building(s, { buildId: "teich-2", plan: "teich", name: "Teich", x: 16, y: 12, w: 2, h: 2, ...own });
		await building(s, { buildId: "fern-9", plan: "fischteich", name: "Fischteich", x: 20, y: 2, w: 2, h: 2, ...own });
		await does(ina.p, "fischteich", "Mehr als 3 Fischteiche");
		await ina.p.leave();
	} finally { await srv.close(); }
});

test("beside two hives and a coop, a line with a building's cell (a menu entry) is for that building, no neighbour stands in", { timeout: 300_000 }, async () => {
	const srv = await startServer();
	try {
		const s = srv.stack.space;
		const ida = await player(srv.url, "Dreistall");
		const accountId = String((await s.readAll({ type: "Character", fields: { charId: ida.me } }))[0]!.fields.accountId);
		const own = { owner: ida.me, ownerName: ida.name, accountId };
		const herd = (kind: string): HerdFields => ({ kind, fedUntilWorldMs: 0, atWorldMs: await0, goods: 0, bred: 0 });
		const await0 = await worldNowOf(s);
		const one = await building(s, { buildId: "stock-a", plan: "bienenstock", name: "Bienenstock", x: 16, y: 12, w: 1, h: 1, ...own, herd: herd("biene") });
		const two = await building(s, { buildId: "stock-b", plan: "bienenstock", name: "Bienenstock", x: 18, y: 12, w: 1, h: 1, ...own });
		const coop = await building(s, { buildId: "stall-c", plan: "huehnerstall", name: "Hühnerstall", x: 17, y: 11, w: 2, h: 1, ...own, herd: herd("huhn") });
		await give(s, one.buildId, "bienenvolk", 1);
		await give(s, coop.buildId, "huhn", 1);
		ida.p.send("move 17 12");
		await eventually(async () => { const c = (await s.readAll({ type: "Character", fields: { charId: ida.me } }))[0]?.fields; return c?.x === 17 && c?.y === 12; }, 15_000, "beside all three");
		const fed = async (id: string) => ((await s.readAll({ type: "Building", fields: { buildId: id } }))[0]!.fields as unknown as BuildingFields).herd?.fedUntilWorldMs ?? 0;
		// the empty hive, chosen: a colony goes into it, not into the one beside with bees already
		await give(s, ida.me, "bienenvolk", 1);
		await does(ida.p, "einstallen bienenvolk @18,12", "(1 Bienenvolk)");
		assert.equal((await s.readAll({ type: "Item", fields: { location: two.buildId, proto: "bienenvolk" } })).length, 1);
		// feeding the hive that was clicked, not the coop (which has a herd as well)
		await give(s, ida.me, "strandnelke", 1);
		await does(ida.p, "füttere @18,12", "satt für");
		assert.ok((await fed(two.buildId)) > await0 && (await fed(coop.buildId)) === 0 && (await fed(one.buildId)) === 0);
		await give(s, ida.me, "tang", 1);
		await does(ida.p, "füttere @17,11", "Hühner");
		assert.ok((await fed(coop.buildId)) > await0 && (await fed(one.buildId)) === 0);
		// looking, taking out, mending: each at its cell
		assert.match(await does(ida.p, "stall @17,11", "Hühnerstall von"), /Hühnerstall von Dreistall: 1 Huhn/);
		await does(ida.p, "ausstallen @16,12", "aus dem Stall");
		assert.equal((await s.readAll({ type: "Item", fields: { location: one.buildId, proto: "bienenvolk" } })).length, 0);
		assert.equal((await s.readAll({ type: "Item", fields: { location: two.buildId, proto: "bienenvolk" } })).length, 1);
		await give(s, ida.me, "treibholz", 1);
		assert.match(await does(ida.p, "repariere @17,11", "bessert"), /Hühnerstall/);
		// a cell where none of them stands: refused, not another one beside
		assert.match(await does(ida.p, "füttere @3,3", "Stall"), /Stall/);
		await ida.p.leave();
	} finally { await srv.close(); }
});

test("a pen of pigs: they eat potatoes, not kelp, and root up a truffle every third day while fed; two of them soon get a piglet", { timeout: 300_000 }, async () => {
	const srv = await startServer();
	try {
		const s = srv.stack.space;
		const ole = await player(srv.url, "Schweineole"), bo = await player(srv.url, "Knollenbo");
		const accountId = String((await s.readAll({ type: "Character", fields: { charId: ole.me } }))[0]!.fields.accountId);
		const pen = await building(s, { buildId: "gehege-schwein", plan: "gehege", name: "Gehege", x: 4, y: 4, w: 3, h: 3, owner: ole.me, ownerName: ole.name, accountId, points: 2 });
		const taken = new Set<string>();
		await walkBeside(ole, s, pen, taken);
		await walkBeside(bo, s, pen, taken);
		await give(s, ole.me, "schwein", 2);
		await does(ole.p, "einstallen schwein", "(1 Schwein)");
		await does(ole.p, "einstallen schweine", "(2 Schweine)");
		await give(s, bo.me, "tang", 1);
		assert.match(await does(bo.p, "füttere tang", "mögen"), /Tang mögen Schweine nicht; sie fressen Kartoffel/);
		await give(s, bo.me, "kartoffel", 2);
		assert.match(await does(bo.p, "füttere", "satt für"), /Knollenbo füttert die Schweine von Schweineole mit 2 Kartoffel/);
		// six fed days: two truffles per pig, and a piglet (they breed every five days), which grows up first
		await timePasses(s, pen.buildId, 6 * DAY);
		assert.match(await does(ole.p, "einsammeln", "sammelst"), /Du sammelst 4 Trüffel/);
		assert.equal(await pack(s, ole.me, "trueffel"), 4);
		assert.match(await does(ole.p, "stall", "Schwein"), /2 Schweine und 1 Jungtier/);
		await ole.p.leave(); await bo.p.leave();
	} finally { await srv.close(); }
});

test("slaughtering: the owner with a knife takes one from the pen and gets what it gives; the last pair stays; bees, dogs and others' animals are not", { timeout: 300_000 }, async () => {
	const srv = await startServer();
	try {
		const s = srv.stack.space;
		const ole = await player(srv.url, "Schlachterole"), bo = await player(srv.url, "Nachbarbo");
		const accountId = String((await s.readAll({ type: "Character", fields: { charId: ole.me } }))[0]!.fields.accountId);
		const pen = await building(s, { buildId: "gehege-schlacht", plan: "gehege", name: "Gehege", x: 4, y: 4, w: 3, h: 3, owner: ole.me, ownerName: ole.name, accountId, points: 2 });
		const taken = new Set<string>();
		await walkBeside(ole, s, pen, taken);
		await walkBeside(bo, s, pen, taken);
		await give(s, ole.me, "schwein", 3);
		for (let i = 1; i <= 3; i++) await does(ole.p, "einstallen schwein", `(${i} Schwein`);
		assert.match(await does(ole.p, "schlachte", "brauchst"), /Zum Schlachten brauchst du Schlachtmesser oder Muschelmesser/);
		await give(s, ole.me, "muschelmesser", 1);
		await give(s, bo.me, "muschelmesser", 1);
		assert.match(await does(bo.p, "schlachte schwein", "gehören"), /Die Tiere gehören Schlachterole; schlachten darf nur, wem der Stall gehört/);
		assert.match(await does(ole.p, "schlachte schaf", "leben"), /Im Stall leben Schweine/);
		assert.match(await does(ole.p, "schlachte hund", "wachen"), /Hund und Katze wachen über den Hof/);
		assert.match(await does(ole.p, "schlachte schwein", "bekommst"), /Du bekommst 3 Schweinefleisch, 2 Speckseiten, 1 Schmalz, 1 Borsten/);
		assert.equal(await pack(s, ole.me, "schweinefleisch"), 3);
		assert.equal(await pack(s, ole.me, "speckseite"), 2);
		assert.equal((await s.readAll({ type: "Item", fields: { location: pen.buildId, proto: "schwein" } })).length, 2);
		const knife = (await s.readAll({ type: "Item", fields: { location: ole.me, proto: "muschelmesser" } }))[0]!.fields as { wear?: number };
		assert.equal(knife.wear, (w.prototypes.find((p) => p.key === "muschelmesser")!.wear ?? 1) - 1, "the knife wears by one");
		assert.match(await does(ole.p, "schlachte", "Paar"), /Es leben nur 2 Schweine im Stall; das letzte Paar bleibt/);
		// a hive's colonies are not slaughtered
		const hive = await building(s, { buildId: "stock-schlacht", plan: "bienenstock", name: "Bienenstock", x: 16, y: 12, w: 1, h: 1, owner: ole.me, ownerName: ole.name, accountId });
		await walkBeside(ole, s, hive, taken);
		await give(s, ole.me, "bienenvolk", 3);
		for (let i = 1; i <= 3; i++) await does(ole.p, "einstallen bienenvolk", "Bienen");
		assert.match(await does(ole.p, "schlachte", "geschlachtet"), /Bienenvölker werden nicht geschlachtet/);
		await ole.p.leave(); await bo.p.leave();
	} finally { await srv.close(); }
});

test("the butcher's trade (docs/schlachten.en.md): a butcher's knife first, a butcher's shop gives more; young ones grow up in the pen, fresh meat spoils; salt from the salt garden; a leather bag carries more", { timeout: 300_000 }, async () => {
	const srv = await startServer();
	try {
		const s = srv.stack.space;
		const ole = await player(srv.url, "Metzgerole");
		const accountId = String((await s.readAll({ type: "Character", fields: { charId: ole.me } }))[0]!.fields.accountId);
		const pen = await building(s, { buildId: "gehege-metzger", plan: "gehege", name: "Gehege", x: 4, y: 4, w: 3, h: 3, owner: ole.me, ownerName: ole.name, accountId, points: 2 });
		await building(s, { buildId: "metzgerei-1", plan: "metzgerei", name: "Metzgerei", x: 18, y: 4, w: 2, h: 2 });
		const taken = new Set<string>();
		await walkBeside(ole, s, pen, taken);
		// a piglet goes in like a pig and grows up there; it takes a place
		await give(s, ole.me, "schwein", 3);
		await give(s, ole.me, "ferkel", 2);
		assert.match(await does(ole.p, "einstallen ferkel", "heran"), /bringt Ferkel in den Stall \(.*1 Jungtier\); es wächst dort heran/);
		// a pen with only a young one in it is a pen of its kind: no other kind goes in
		await give(s, ole.me, "schaf", 1);
		assert.match(await does(ole.p, "einstallen schaf", "schon"), /Hier stehen schon Schweine; eine Art je Stall/);
		assert.ok(await s.takeIfExists({ type: "Item", fields: { location: ole.me, proto: "schaf" } }, 0, {}));
		for (let i = 1; i <= 3; i++) await does(ole.p, "einstallen schwein", `(${i} Schwein`);
		assert.match(await does(ole.p, "einstallen ferkel", "voll"), /Der Stall ist voll \(4\)/);
		assert.match(await does(ole.p, "stall", "Platz"), /3 Schweine und 1 Jungtier \(Platz für 4\)/);
		// both knives: the butcher's knife is taken, and the shop in the room gives one more piece of the first yield
		await give(s, ole.me, "muschelmesser", 1);
		await give(s, ole.me, "schlachtmesser", 1);
		assert.match(await does(ole.p, "schlachte", "bekommst"), /Du bekommst 4 Schweinefleisch, 2 Speckseiten, 1 Schmalz, 1 Borsten, 1 Knochen\. Die Metzgerei im Ort zerlegt es gut/);
		const wearOf = async (proto: string) => ((await s.readAll({ type: "Item", fields: { location: ole.me, proto } }))[0]!.fields as { wear?: number }).wear;
		assert.equal(await wearOf("schlachtmesser"), w.prototypes.find((p) => p.key === "schlachtmesser")!.wear! - 1);
		assert.equal(await wearOf("muschelmesser"), w.prototypes.find((p) => p.key === "muschelmesser")!.wear, "the shell knife is spared");
		// fresh meat carries when it spoils; the piglet when it grows up. Their time come, the sweep turns them
		const meat = (await s.readAll({ type: "Item", fields: { location: ole.me, proto: "schweinefleisch" } }))[0]!.fields as { itemId: string; turns?: boolean; turnsAtMs?: number };
		const kept = await decayNowOf(s);
		assert.equal(meat.turns, true);
		assert.ok(Math.abs(meat.turnsAtMs! - kept - 7 * DAY) < 60_000, "raw meat keeps seven days");
		assert.equal((await s.readAll({ type: "Item", fields: { location: ole.me, proto: "speck" } })).length, 0);
		await give(s, ole.me, "speck", 1);
		assert.equal(((await s.readAll({ type: "Item", fields: { location: ole.me, proto: "speck" } }))[0]!.fields as { turns?: boolean }).turns, undefined, "bacon keeps");
		const due = async (filter: Record<string, string>) => { for (const e of await s.readAll({ type: "Item", fields: filter })) { await s.takeIfExists({ id: e.id }, 0); await s.write({ type: "Item", fields: { ...e.fields, turnsAtMs: kept - 1 } as never }, null, FOREVER); } };
		await due({ location: ole.me, proto: "schweinefleisch" });
		await due({ location: pen.buildId, proto: "ferkel" });
		const from = ole.p.frames.length;
		await sweepTick(s, w);
		assert.equal(await pack(s, ole.me, "schweinefleisch"), 0, "the meat spoiled");
		assert.equal(await pack(s, ole.me, "speckseite"), 2, "what is not yet due stays");
		assert.equal((await s.readAll({ type: "Item", fields: { location: pen.buildId, proto: "ferkel" } })).length, 0);
		assert.equal((await s.readAll({ type: "Item", fields: { location: pen.buildId, proto: "schwein" } })).length, 3, "the piglet is a pig now");
		await ole.p.until((f) => f.t === "msg" && /Schweinefleisch ist verdorben, taugt aber noch für den Kompost/.test(f.m.text), 10_000, from);
		// beside the butcher's shop: an animal one carries, no pair kept; nothing carried, it says where one comes from
		const shop = (await s.readAll({ type: "Building", fields: { buildId: "metzgerei-1" } }))[0]!.fields as never;
		await walkBeside(ole, s, shop, taken);
		assert.match(await does(ole.p, "schlachte", "trägst kein Tier"), /ausstallen/);
		await give(s, ole.me, "huhn", 1);
		assert.match(await does(ole.p, "schlachte huhn", "bekommst"), /Du bekommst 2 Hähnchen, 2 Federn\. Die Metzgerei im Ort zerlegt es gut/);
		assert.equal(await pack(s, ole.me, "huhn"), 0);
		// salt: beside a salt garden, without a tool
		const salt = await building(s, { buildId: "salzgarten-1", plan: "salzgarten", name: "Salzgarten", x: 16, y: 12, w: 2, h: 2 });
		await walkBeside(ole, s, salt, taken);
		assert.match(await does(ole.p, "harke", "Salz"), /harkst 3 Salz aus dem Salzgarten/);
		assert.equal(await pack(s, ole.me, "salz"), 3);
		// a leather bag adds to what one carries, once however many
		const base = await packMax(s, w, ole.me);
		await give(s, ole.me, "ledertasche", 2);
		assert.equal(await packMax(s, w, ole.me), base + w.pack!.bags!.ledertasche!);
		await ole.p.leave();
	} finally { await srv.close(); }
});

test("a coop: hens put in by the owner lay while fed, anyone feeds, the owner collects; a young one comes; a pen keeps one kind; demolition gives them back", { timeout: 300_000 }, async () => {
	const srv = await startServer();
	try {
		const s = srv.stack.space;
		const anna = await player(srv.url, "Bäuerin"), bert = await player(srv.url, "Nachbar");
		const accountId = String((await s.readAll({ type: "Character", fields: { charId: anna.me } }))[0]!.fields.accountId);
		const coop = await building(s, { buildId: "stall-1", plan: "huehnerstall", name: "Hühnerstall", x: 16, y: 12, w: 2, h: 1, owner: anna.me, ownerName: anna.name, accountId });
		assert.match(await does(anna.p, "stall", "Stall"), /Geh direkt neben einen Stall \(Hühnerstall oder Gehege oder Bienenstock oder Fischteich\)/);
		const taken = new Set<string>();
		await walkBeside(anna, s, coop, taken);
		await walkBeside(bert, s, coop, taken);
		assert.match(await does(anna.p, "einstallen", "Tier"), /Du trägst kein Tier/);
		await give(s, anna.me, "huhn", 3);
		await give(s, anna.me, "schaf", 1);
		assert.match(await does(anna.p, "einstallen schaf", "wohnen"), /Schafe wohnen im Gehege, nicht im Hühnerstall/);
		await give(s, bert.me, "huhn", 1);
		assert.match(await does(bert.p, "einstallen huhn", "Besitzer"), /einstallen darf nur der Besitzer/);
		// a hive of hers right beside her too: the hen goes into the coop, not "Hühner wohnen im Hühnerstall, nicht im Bienenstock"
		const annaAt = (await s.readAll({ type: "Character", fields: { charId: anna.me } }))[0]!.fields as { x: number; y: number };
		const room = w.rooms.find((r) => r.roomId === "graue-bucht")!, bertAt = (await s.readAll({ type: "Character", fields: { charId: bert.me } }))[0]!.fields as { x: number; y: number };
		const plots = await heldCells(s, "graue-bucht");
		const spot = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]].map(([dx, dy]) => ({ x: annaAt.x + dx!, y: annaAt.y + dy! })).find((p) => walkable(w, room.ground, p.x, p.y) && !plots.has(`${p.x},${p.y}`) && !(p.x === bertAt.x && p.y === bertAt.y))!;
		const hive = await building(s, { buildId: "stock-neben", plan: "bienenstock", name: "Bienenstock", x: spot.x, y: spot.y, w: 1, h: 1, owner: anna.me, ownerName: anna.name, accountId });
		for (let i = 1; i <= 3; i++) await does(anna.p, "einstallen huhn", `(${i} ${i === 1 ? "Huhn" : "Hühner"})`);
		assert.equal(await s.count({ type: "Item", fields: { location: coop.buildId, proto: "huhn" } }), 3, "the hens lie in the coop");
		// bees in the hive beside the coop: what is collected comes from the house named, by its cell (the menu) or by what
		// it gives, never from the neighbour beside it
		await give(s, anna.me, "bienenvolk", 1);
		await does(anna.p, "einstallen bienenvolk", "(1 Bienenvolk)");
		assert.match(await does(anna.p, `einsammeln ${coop.x} ${coop.y}`, "Noch kein"), /Noch kein Ei bereit/);
		assert.match(await does(anna.p, `einsammeln ${hive.x} ${hive.y}`, "Noch kein"), /Noch kein Honig bereit/);
		assert.match(await does(anna.p, "einsammeln eier", "Noch kein"), /Noch kein Ei bereit/);
		assert.match(await does(anna.p, "sammle honig", "Noch kein"), /Noch kein Honig bereit/);
		assert.match(await does(anna.p, "einsammeln wolle", "Stall"), /Neben dir ist kein Stall von dir, dessen Tiere wolle geben/);
		assert.match(await does(anna.p, "einsammeln 0 0", "Stall"), /Dort steht neben dir kein Stall von dir mit Tieren/);
		for (const e of await s.readAll({ type: "Item", fields: { location: hive.buildId } })) await s.takeIfExists({ id: e.id }, 0);
		await s.takeIfExists({ type: "Building", fields: { buildId: hive.buildId } }, 0);
		await s.takeIfExists({ type: "Footprint", fields: { room: "graue-bucht", of: hive.buildId } }, 0);
		assert.match(await does(anna.p, "stall", "Hühnerstall von"), /3 Hühner \(Platz für 6\), hungrig/);
		assert.match(await does(anna.p, "einsammeln", "Noch kein"), /Noch kein Ei bereit; sie sind hungrig/);

		// anyone feeds: what the hens eat, a day at a time; with two kinds carried and none named it asks which, before it
		// takes anything; a count or "alle" feeds ahead, up to three days
		await give(s, bert.me, "ruebe", 1);
		assert.match(await does(bert.p, "füttere rübe", "mögen"), /Rübe mögen Hühner nicht; sie fressen Tang/);
		await give(s, bert.me, "tang", 12);
		await give(s, bert.me, "kohl", 1);
		assert.equal(await does(bert.p, "füttere", "Womit"), "Womit füttern? Du trägst 12 Tang, 1 Kohl: „füttere tang“ oder „füttere kohl“.");
		assert.equal(await pack(s, bert.me, "tang"), 12, "asking takes nothing");
		assert.match(await does(bert.p, "füttere kohl", "satt für"), /Nachbar füttert die Hühner von Bäuerin mit 1 Kohl; satt für etwa 8 Stunden/);
		assert.match(await does(bert.p, "füttere", "satt für"), /Nachbar füttert die Hühner von Bäuerin mit 3 Tang; satt für etwa 32 Stunden/);
		assert.equal(await pack(s, bert.me, "tang"), 9, "a day: one food for each hen");
		assert.match(await does(bert.p, "füttere 2 tang", "satt für"), /mit 2 Tang; satt für etwa 2 Tage/);
		// two weeks ahead at most: 42 foods for three hens, six of them given
		await give(s, bert.me, "tang", 50);
		assert.match(await does(bert.p, "füttere alle tang", "satt für"), /mit 36 Tang; satt für etwa 14 Tage/);
		assert.equal(await pack(s, bert.me, "tang"), 21, "only what fits");
		assert.match(await does(bert.p, "füttere tang", "satt"), /Die Hühner sind satt/);
		assert.match(await does(bert.p, "einsammeln", "sammelt"), /Was die Tiere von Bäuerin geben, sammelt Bäuerin/);

		// a fed day: an egg per hen, collected once
		await timePasses(s, coop.buildId, DAY);
		assert.match(await does(anna.p, "sammle eier", "sammelst"), /Du sammelst 3 Ei im Stall/);
		assert.equal(await pack(s, anna.me, "ei"), 3);
		assert.match(await does(anna.p, "einsammeln", "Noch kein"), /Noch kein Ei bereit; das nächste in etwa/);

		// fed long enough, two get a young one: a chick, which lays nothing yet
		await timePasses(s, coop.buildId, kind("huhn").breedWorldMs);
		assert.match(await does(anna.p, "stall", "Hühnerstall von"), /3 Hühner und 1 Jungtier/);
		assert.equal(await s.count({ type: "Item", fields: { location: coop.buildId, proto: "huhn" } }), 3);
		assert.equal(await s.count({ type: "Item", fields: { location: coop.buildId, proto: "kueken" } }), 1);
		assert.match(await does(anna.p, "einsammeln", "sammelst"), /Du sammelst 9 Ei/, "the nest held three per hen");
		assert.match(await does(anna.p, "ausstallen", "nimmt"), /Bäuerin nimmt ein Huhn aus dem Stall/);
		assert.equal(await pack(s, anna.me, "huhn"), 1);

		// demolished: the hens come back into the pack
		assert.match(await does(anna.p, "abriss hühnerstall", "reißt"), /Aus der Truhe: 3 Dinge/);
		assert.equal(await pack(s, anna.me, "huhn"), 3);
		assert.equal(await pack(s, anna.me, "kueken"), 1);

		// a pen: sheep or goats, not both
		const pen = await building(s, { buildId: "gehege-1", plan: "gehege", name: "Gehege", x: 4, y: 4, w: 3, h: 3, owner: anna.me, ownerName: anna.name, accountId, points: 2 });
		await walkBeside(anna, s, pen, taken);
		await give(s, anna.me, "ziege", 1);
		await does(anna.p, "einstallen schaf", "(1 Schaf)");
		assert.match(await does(anna.p, "einstallen ziege", "schon"), /Hier stehen schon Schafe; eine Art je Stall/);
		// the last sheep out, the pen is empty again: geese come in, and the page sees them
		await does(anna.p, "ausstallen", "nimmt ein Schaf");
		assert.equal((await s.readAll({ type: "Building", fields: { buildId: pen.buildId } }))[0]!.fields.herd, undefined);
		await give(s, anna.me, "gans", 2);
		for (let i = 0; i < 2; i++) await does(anna.p, "einstallen gans", "in den Stall");
		await anna.p.until((f) => f.t === "obj" && f.o.kind === "building" && f.o.plan === "gehege" && f.o.herd === "gans", 10_000);
		await give(s, anna.me, "gerste", 2);
		assert.match(await does(anna.p, "füttere", "satt für"), /füttert die Gänse von Bäuerin mit 2 Gerste/);

		// what the farm gives, made on: cloth, a blanket and a pillow at a loom, cheese at a hut's hearth
		const me = (await s.readAll({ type: "Character", fields: { charId: anna.me } }))[0]!.fields as unknown as { x: number; y: number };
		await give(s, anna.me, "wolle", 3);
		await give(s, anna.me, "spindel", 1);
		assert.match(await does(anna.p, "craft tuch", "nur direkt"), /Tuch macht man nur direkt neben einem Webstuhl/);
		await building(s, { buildId: "webstuhl-1", plan: "webstuhl", name: "Webstuhl", x: me.x + 1, y: me.y, w: 2, h: 1 });
		await does(anna.p, "craft tuch", "Tuch her");
		await give(s, anna.me, "tuch", 1);
		await give(s, anna.me, "daunen", 3);
		await does(anna.p, "craft decke", "Daunendecke her");
		assert.equal(await pack(s, anna.me, "decke"), 1);
		assert.equal(await pack(s, anna.me, "tuch"), 0);
		// a hen's or a duck's feathers, four in a cloth: a pillow
		await give(s, anna.me, "tuch", 1);
		await give(s, anna.me, "federn", 4);
		await does(anna.p, "craft kissen", "Federkissen her");
		assert.equal(await pack(s, anna.me, "kissen"), 1);
		assert.equal(await pack(s, anna.me, "federn"), 0);
		await give(s, anna.me, "milch", 3);
		await give(s, anna.me, "treibholz", 1);
		assert.match(await does(anna.p, "craft käse", "nur direkt"), /Käse macht man nur direkt neben einer Hütte/);
		// right beside the figure, on a side where it lies on no other building (the stack's occupancy check)
		const built = await heldCells(s, "graue-bucht");
		const hut = [{ x: me.x - 2, y: me.y - 1 }, { x: me.x + 1, y: me.y - 1 }, { x: me.x - 1, y: me.y + 1 }, { x: me.x - 1, y: me.y - 2 }].find((r) => [[0, 0], [1, 0], [0, 1], [1, 1]].every(([dx, dy]) => !built.has(`${r.x + dx!},${r.y + dy!}`)))!;
		await building(s, { buildId: "huette-1", plan: "huette", name: "Hütte", ...hut, w: 2, h: 2 });
		await does(anna.p, "craft käse", "Käse her");
		assert.equal(await pack(s, anna.me, "kaese"), 1);
	} finally { await srv.close(); }
});

test("with the second clock slower (patience 24, as on big: life 24, decay 1) a food keeps a hen a real day, not a real hour, as it does a dog; ahead for two weeks", { timeout: 300_000 }, async () => {
	const srv = await startServer();
	try {
		const s = srv.stack.space;
		// the rates of big: the world lives 24 times as fast as real time, the second clock runs in real time
		const clock = (await s.take({ type: "WorldClock" }, 5_000))!.fields as unknown as WorldClockFields, now = Date.now();
		await s.write({ type: "WorldClock", fields: { ...clock, decayAnchorMs: decayNow(clock, now), realAnchorMs: now, worldAnchorMs: worldNow(clock, now), rate: 24, decayRate: 1 } as never }, null, FOREVER);
		assert.equal(await patienceOf(s), 24);
		const anna = await player(srv.url, "Vorfuetterin");
		const accountId = String((await s.readAll({ type: "Character", fields: { charId: anna.me } }))[0]!.fields.accountId);
		const coop = await building(s, { buildId: "stall-vor", plan: "huehnerstall", name: "Hühnerstall", x: 16, y: 12, w: 2, h: 1, owner: anna.me, ownerName: anna.name, accountId });
		await walkBeside(anna, s, coop, new Set());
		await give(s, anna.me, "huhn", 1);
		await does(anna.p, "einstallen huhn", "(1 Huhn)");
		await give(s, anna.me, "tang", 30);
		// one hen, a food a day of the second clock, which is a real day there: a day without a count, then 13 more, two weeks at most
		assert.match(await does(anna.p, "füttere", "satt für"), /mit 1 Tang; satt für etwa 24 Stunden\./);
		assert.match(await does(anna.p, "füttere alle", "satt für"), /mit 13 Tang; satt für etwa 14 Tage\./);
		assert.match(await does(anna.p, "stall", "Hühnerstall von"), /satt noch 14 Tage/);
		await give(s, anna.me, "hund", 1);
		await does(anna.p, "einstallen hund", "wachen");
		await give(s, anna.me, "ei", 1);
		// a dog's food is a day of the second clock (24 world days), told as such: a real day too, so no second time
		assert.match(await does(anna.p, "füttere hund", "satt für"), /mit 1 Ei; satt für etwa 24 Stunden\./);
		assert.match(await does(anna.p, "wache", "Hier wachen"), /der Hund von Vorfuetterin am Bau \(Hühnerstall\), satt noch 24 Stunden[.;]/);
		await anna.p.leave();
	} finally { await srv.close(); }
});

test("two fed hens get a chick, not a hen: it takes a place and grows up on the second clock; pigs a piglet the same way", { timeout: 300_000 }, async () => {
	const srv = await startServer();
	try {
		const s = srv.stack.space;
		const hen = w.animals!.kinds.find((k) => k.key === "huhn")!;
		const ida = await player(srv.url, "Kuekenida");
		const accountId = String((await s.readAll({ type: "Character", fields: { charId: ida.me } }))[0]!.fields.accountId);
		const coop = await building(s, { buildId: "stall-kueken", plan: "huehnerstall", name: "Hühnerstall", x: 16, y: 12, w: 2, h: 1, owner: ida.me, ownerName: ida.name, accountId });
		await walkBeside(ida, s, coop, new Set());
		await give(s, ida.me, "huhn", 2);
		await does(ida.p, "einstallen huhn", "(1 Huhn)");
		await does(ida.p, "einstallen huhn", "(2 Hühner)");
		// fed for a breeding time already: the next look settles it
		const now = await worldNowOf(s);
		const e = (await s.take({ type: "Building", fields: { buildId: coop.buildId } }, 5_000))!;
		await s.write({ type: "Building", fields: { ...e.fields, herd: { kind: "huhn", fedUntilWorldMs: now + DAY, atWorldMs: now - hen.breedWorldMs, goods: 0, bred: 0 } } as never }, null, FOREVER);
		assert.match(await does(ida.p, "stall", "dazugekommen"), /Im Stall von Kuekenida ist ein Küken dazugekommen\./);
		assert.match(await does(ida.p, "stall", "Platz"), /2 Hühner und 1 Jungtier \(Platz für 6\)/);
		const inside = (await s.readAll({ type: "Item", fields: { location: coop.buildId } })).map((x) => x.fields as { proto: string; turnsAtMs?: number });
		assert.deepEqual(inside.map((i) => i.proto).sort(), ["huhn", "huhn", "kueken"]);
		const chick = inside.find((i) => i.proto === "kueken")!;
		assert.ok(Math.abs(chick.turnsAtMs! - (await decayNowOf(s)) - 3 * DAY) < 60_000, "it grows up in three days of the second clock");
		await ida.p.leave();
	} finally { await srv.close(); }
});
