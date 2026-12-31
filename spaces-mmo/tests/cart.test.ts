// Roads and carts, step 8 (docs/siedeln.en.md, engine/commands/cart.ts, road.ts): a road is planned, voted on and built from
// plaza to plaza and links its two rooms, a cart goes only by road, a room at a time on the clock, with its cargo.
import "./test-env.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { FOREVER, type SpaceLike } from "phi-spaces";
import { inDoorway } from "../server/engine/occupancy.ts";
import { cartTick, roadLinks, roadPath } from "../server/engine/commands/cart.ts";
import { buildSweep } from "../server/engine/commands/build.ts";
import { resolvePrototype, spawn } from "../server/engine/prototypes.ts";
import { loadWorld } from "../server/engine/world.ts";
import type { CartFields, CharacterFields, ExitFields, RoadFields, RouteFields } from "../server/model.ts";
import { roadCellsEntries, roadTick } from "../server/engine/commands/road.ts";
import type { ServerFrame } from "../server/gateway.ts";
import { cellsOfObject, eventually, heldCells, lightFire, placeFootprint, Player, startServer, arrived } from "./stack.ts";

const w = await loadWorld();
async function does(p: Player, line: string, text: string | RegExp, ms = 30_000): Promise<string> {
	const from = p.frames.length;
	p.send(line);
	const f = await p.until((f) => f.t === "msg" && (typeof text === "string" ? f.m.text.includes(text) : text.test(f.m.text)), ms, from);
	return (f as Extract<ServerFrame, { t: "msg" }>).m.text;
}
const give = async (s: SpaceLike, charId: string, proto: string) => { const p = (await eventually(() => resolvePrototype(s, proto), 10_000, proto))!; await spawn(s, null, w, p, { location: charId, x: -1, y: -1 }); };

test("a way through the roads, or none", () => {
	const links = new Map([["a", new Set(["b"])], ["b", new Set(["a", "c"])], ["c", new Set(["b"])], ["z", new Set<string>()]]);
	assert.deepEqual(roadPath(links, "a", "c"), ["b", "c"]);
	assert.deepEqual(roadPath(links, "a", "b"), ["b"]);
	assert.equal(roadPath(links, "a", "z"), null);
});

/** A finished road between two rooms, as road.ts writes it (the Route alone: what carts follow). */
const builtRoad = async (s: SpaceLike, a: string, b: string) => { const r: RouteFields = { routeId: `road-${a}`, pair: [a, b].sort().join("|"), island: w.rooms.find((r) => r.roomId === a)!.island!, rooms: [a, b], names: [a, b], cells: [], state: "built", planner: "o", plannerName: "O", accountId: "o", voters: [], yes: [], no: [], voteUntil: 0, needs: [], work: 0, workNeed: 0, by: {}, untilWorldMs: FOREVER, at: 0, points: 2 }; await s.write({ type: "Route", fields: r as never }, null, FOREVER); for (const e of roadCellsEntries(r)) await s.write(e as never, null, FOREVER); };

test("a road is planned from plaza to plaza, the settlers of both rooms vote, it is built together and then carts follow it; nothing is built on its cells", { timeout: 180_000 }, async () => {
	const srv = await startServer({ worldEnv: { SPACES_MMO_EPOCH_FORCE: "2" } });
	try {
		const s = srv.stack.space;
		const a = new Player(srv.url), b = new Player(srv.url), g = new Player(srv.url);
		assert.equal((await a.post("/api/register", { name: "Ole", password: "geheim-123" })).status, 200);
		assert.equal((await b.post("/api/register", { name: "Mia", password: "geheim-123" })).status, 200);
		assert.equal((await g.post("/api/guest", {})).status, 200);
		const me = (await a.play()).me.charId, her = (await b.play()).me.charId;
		await g.play();
		await lightFire(s, 600_000, "feuer-bucht");
		const ch = async (id: string) => (await eventually(async () => (await s.readAll({ type: "Character", fields: { charId: id } }))[0], 10_000, id))!.fields as unknown as CharacterFields;
		const c = (await arrived(s, me)).fields as unknown as CharacterFields, d = (await arrived(s, her)).fields as unknown as CharacterFields;
		const x = (await s.readAll({ type: "Exit", fields: { location: c.room } })).map((e) => e.fields as unknown as ExitFields).find((e) => w.rooms.some((r) => r.roomId === e.destination && r.island === w.rooms.find((q) => q.roomId === c.room)!.island))!;
		const to = w.rooms.find((r) => r.roomId === x.destination)!;
		// a hut each, one here and one there: both vote
		const hut = (id: string, owner: CharacterFields, room: string) => s.write({ type: "Building", fields: { buildId: id, plan: "huette", name: "Hütte", room, x: 0, y: 0, w: 2, h: 2, owner: owner.charId, ownerName: owner.name, accountId: owner.accountId, beaconId: "feuer-bucht", points: 1, by: {}, untilWorldMs: FOREVER, builtAt: 0 } as never }, null, FOREVER);
		await hut("h-a", c, c.room); await hut("h-b", d, to.roomId);
		assert.match(await does(g, `straße plane ${to.name}`, "registrierte"), /registrierte Spieler/, "not a guest");
		assert.match(await does(a, "straße plane", "Wohin"), new RegExp(to.name));
		assert.match(await does(a, `straße plane ${to.name}`, "plant eine Straße"), /stimmen mit „straße ja“/);
		const route = async () => (await s.readAll({ type: "Route" }))[0]?.fields as unknown as RouteFields | undefined;
		const r = (await route())!;
		assert.equal(r.state, "vote");
		assert.deepEqual([...r.voters].sort(), [c.accountId, d.accountId].sort());
		assert.deepEqual(r.yes, [c.accountId], "the planner votes yes");
		// the trace: from the middle here to the door, from where one arrives there to the middle; each cell walkable and next to the one before
		const here = r.cells.filter((q) => q.room === c.room), there = r.cells.filter((q) => q.room === to.roomId);
		assert.deepEqual(here.at(-1), { room: c.room, x: x.x, y: x.y });
		assert.deepEqual(there[0], { room: to.roomId, x: x.arrive.x, y: x.arrive.y });
		for (const leg of [here, there]) for (let i = 1; i < leg.length; i++) assert.equal(Math.abs(leg[i]!.x - leg[i - 1]!.x) + Math.abs(leg[i]!.y - leg[i - 1]!.y), 1);
		assert.equal((await s.readAll({ type: "Road" })).length, 2, "a part for each room");
		assert.ok(!(await heldCells(s, c.room)).has(`${here[0]!.x},${here[0]!.y}`), "its cells stay walkable");
		assert.match(await does(a, `straße plane ${to.name}`, "abgestimmt"), /schon abgestimmt/);
		// nothing goes on the trace
		const grass = here.find((q) => w.rooms.find((rr) => rr.roomId === c.room)!.ground[q.y]![q.x] !== ":") ?? here[0]!;
		assert.match(await does(a, `bau regentonne ${grass.x} ${grass.y}`, "passt keine"), /Straße|Weg/);
		// one vote each, and it stands: the planner voted yes when planning
		assert.match(await does(a, "straße nein", "nur einmal"), /Du hast schon für diese Straße gestimmt; jeder stimmt nur einmal/);
		assert.deepEqual((await route())!.votedBy, [c.charId], "the page hides the vote from who cast it");
		// the guest has no vote; Mia's yes decides it
		assert.match(await does(g, "straße nein", "Siedler"), /stimmen die Siedler/);
		assert.match(await does(b, "straße ja", "beschlossen"), /Jetzt wird gebaut/);
		const built = (await route())!;
		assert.equal(built.state, "build");
		const stone = built.needs.find((n) => n.proto === "stein")!;
		assert.equal(stone.count, Math.ceil(built.cells.length / 2));
		assert.equal(await roadLinks(s, w).then((l) => l.get(c.room)?.has(to.roomId) ?? false), false, "not yet a road for carts");
		// beside the trace one delivers and works; each work paves further
		// one walks on the trace: two cells inside the door
		const near = here[Math.max(0, here.length - 3)]!;
		a.send(`move ${near.x} ${near.y}`);
		await eventually(async () => { const m = await ch(me); return m.x === near.x && m.y === near.y; }, 15_000, "on the trace");
		for (let i = 0; i < stone.count; i++) await give(s, me, "stein");
		await give(s, me, "treibholz"); await give(s, me, "treibholz");
		assert.match(await does(a, "liefere stein", "Straße zwischen"), /Du lieferst/);
		assert.match(await does(a, "liefere treibholz an die straße", "Straße zwischen"), /Du lieferst/);
		for (let i = 0; i < built.workNeed; i++) {
			await s.takeIfExists({ type: "WorkRest", fields: { charId: me } }, 0);
			await does(a, "arbeite", "pflastert");
			if (i === 0) assert.ok((((await s.readAll({ type: "Road", fields: { room: c.room } }))[0]!.fields as unknown as RoadFields).paved) > 0, "the first stretch is paved");
		}
		await eventually(async () => (await route())?.state === "built", 10_000, "the road stands");
		assert.ok((await roadLinks(s, w)).get(c.room)?.has(to.roomId), "it links the two rooms");
		assert.ok((await roadLinks(s, w)).get(to.roomId)?.has(c.room), "both ways");
		await a.until((f) => f.t === "obj" && f.o.kind === "road" && f.o.roadState === "built", 10_000, 0); // a page sees it finished
	} finally { await srv.close(); }
});

test("two plan the same road at once: one road stands", { timeout: 120_000 }, async () => {
	const srv = await startServer({ worldEnv: { SPACES_MMO_EPOCH_FORCE: "2" } });
	try {
		const s = srv.stack.space;
		const a = new Player(srv.url), b = new Player(srv.url);
		assert.equal((await a.post("/api/register", { name: "Ole", password: "geheim-123" })).status, 200);
		assert.equal((await b.post("/api/register", { name: "Mia", password: "geheim-123" })).status, 200);
		const me = (await a.play()).me.charId, her = (await b.play()).me.charId;
		const ch = async (id: string) => (await eventually(async () => (await s.readAll({ type: "Character", fields: { charId: id } }))[0], 10_000, id))!.fields as unknown as CharacterFields;
		const c = (await arrived(s, me)).fields as unknown as CharacterFields, d = (await arrived(s, her)).fields as unknown as CharacterFields;
		assert.equal(c.room, d.room);
		const x = (await s.readAll({ type: "Exit", fields: { location: c.room } })).map((e) => e.fields as unknown as ExitFields).find((e) => w.rooms.some((r) => r.roomId === e.destination && r.island === w.rooms.find((q) => q.roomId === c.room)!.island))!;
		const to = w.rooms.find((r) => r.roomId === x.destination)!;
		for (const [id, o] of [["h-a", c], ["h-b", d]] as const) await s.write({ type: "Building", fields: { buildId: id, plan: "huette", name: "Hütte", room: c.room, x: 0, y: 0, w: 2, h: 2, owner: o.charId, ownerName: o.name, accountId: o.accountId, beaconId: "feuer-bucht", points: 1, by: {}, untilWorldMs: FOREVER, builtAt: 0 } as never }, null, FOREVER);
		const said = /plant eine Straße|schon abgestimmt|wird schon gebaut|plant gerade jemand anderes/;
		const [one, two] = await Promise.all([does(a, `straße plane ${to.name}`, said), does(b, `straße plane ${to.name}`, said)]);
		assert.equal(await s.count({ type: "Route" }), 1, `${one} / ${two}`);
	} finally { await srv.close(); }
});

test("a vote that ends with as many no as yes drops the road; the single road cells of old are swept away with their light", { timeout: 120_000 }, async () => {
	const srv = await startServer({ worldEnv: { SPACES_MMO_EPOCH_FORCE: "2" } });
	try {
		const s = srv.stack.space;
		const x: RouteFields = { routeId: "road-x", pair: "a|b", island: "Graue Insel", rooms: ["graue-bucht", "klippenpfad"], names: ["Graue Bucht", "Klippenpfad"], cells: [], state: "vote", planner: "o", plannerName: "O", accountId: "o", voters: ["o", "p"], yes: ["o"], no: ["p"], voteUntil: 1, needs: [], work: 0, workNeed: 3, by: {}, untilWorldMs: 1, at: 0, points: 2 };
		await s.write({ type: "Route", fields: x as never }, null, FOREVER);
		for (const e of roadCellsEntries(x)) await s.write(e as never, null, FOREVER);
		await roadTick(s, w, 60_000);
		assert.equal(await s.count({ type: "Route" }), 0);
		await s.write({ type: "LightUse", fields: { beaconId: "feuer-bucht", used: 5 } as never }, null, FOREVER, { unique: ["beaconId"] });
		await placeFootprint(s, "graue-bucht", "old-road", { x: 3, y: 12 });
		await s.write({ type: "Building", fields: { buildId: "old-road", plan: "strasse", name: "Straße", room: "graue-bucht", x: 3, y: 12, w: 1, h: 1, owner: "o", ownerName: "O", accountId: "o", beaconId: "feuer-bucht", points: 1, by: {}, untilWorldMs: FOREVER, builtAt: 0 } as never }, null, FOREVER);
		await buildSweep(s, w);
		assert.equal(await s.count({ type: "Building", fields: { plan: "strasse" } }), 0, "gone");
		assert.equal(await s.count({ type: "Ruin", fields: { buildId: "old-road" } }), 0, "no ruin");
		assert.equal((await cellsOfObject(s, "old-road")).length, 0, "its cell is free");
		assert.equal(Number((await s.readAll({ type: "LightUse", fields: { beaconId: "feuer-bucht" } }))[0]!.fields.used), 4, "its light is back");
	} finally { await srv.close(); }
});

test("a room holds one station: a second is refused, built or staked", { timeout: 120_000 }, async () => {
	const srv = await startServer({ worldEnv: { SPACES_MMO_EPOCH_FORCE: "4" } });
	try {
		const s = srv.stack.space;
		const p = new Player(srv.url);
		assert.equal((await p.post("/api/register", { name: "Ole", password: "geheim-123" })).status, 200);
		const me = (await p.play()).me.charId;
		await lightFire(s, 600_000, "feuer-bucht");
		const c = (await arrived(s, me))!.fields as unknown as CharacterFields;
		await s.write({ type: "Building", fields: { buildId: "st", plan: "bahnhof", name: "Bahnhof", room: c.room, x: 0, y: 0, w: 3, h: 2, owner: "o", ownerName: "O", accountId: "o", beaconId: "feuer-bucht", points: 1, by: {}, untilWorldMs: FOREVER, builtAt: 0 } as never }, null, FOREVER);
		assert.match(await does(p, "bau bahnhof", /höchstens einen|Baustelle ab|passt keine?/), /höchstens einen Bau „Bahnhof“/);
		await s.take({ type: "Building", fields: { buildId: "st" } }, 5_000);
		assert.doesNotMatch(await does(p, "bau bahnhof", /höchstens einen|Baustelle ab|passt keine?/), /höchstens einen/, "the room is free again");
	} finally { await srv.close(); }
});

test("freight by rail: sent while the train stands, for one fare; it waits at the station for its sender, and when the station falls it becomes the sender's estate", { timeout: 180_000 }, async () => {
	const srv = await startServer();
	try {
		const s = srv.stack.space;
		const p = new Player(srv.url);
		assert.equal((await p.post("/api/register", { name: "Ole", password: "geheim-123" })).status, 200);
		const me = (await p.play()).me.charId;
		const c = (await arrived(s, me))!.fields as unknown as CharacterFields;
		const here = w.rooms.find((r) => r.roomId === c.room)!, there = w.rooms.find((r) => r.island === here.island && r.roomId !== c.room)!;
		const station = (id: string, room: string, x: number, y: number) => s.write({ type: "Building", fields: { buildId: id, plan: "bahnhof", name: "Bahnhof", room, x, y, w: 1, h: 1, owner: "o", ownerName: "O", accountId: "o", beaconId: "feuer-bucht", points: 1, by: {}, untilWorldMs: FOREVER, builtAt: 0 } as never }, null, FOREVER);
		await station("a", c.room, c.x + 1, c.y);
		await station("b", there.roomId, there.spawn.x, there.spawn.y);
		const every = w.rail!.everyWorldMs!, at = async (m: number) => { const e = (await s.readAll({ type: "WorldClock" }))[0]!; await s.takeIfExists({ id: e.id }, 0); await s.write({ type: "WorldClock", fields: { ...e.fields, worldAnchorMs: m, realAnchorMs: Date.now(), rate: 0.001 } as never }, null, FOREVER); };
		await at(every * 10);
		for (let i = 0; i < 5; i++) await give(s, me, "treibholz");
		const wood = () => s.count({ type: "Item", fields: { proto: "treibholz" } });
		const all = await wood();
		assert.match(await does(p, `zug sende 3 treibholz nach ${there.name}`, "kostet"), /Eine Fracht kostet 1 Münze/);
		await give(s, me, w.currency);
		assert.match(await does(p, `zug sende 3 treibholz nach ${there.name}`, "als Fracht"), /3× Treibholz als Fracht nach/);
		assert.equal(await s.count({ type: "Item", fields: { location: me, proto: "treibholz" } }), 2);
		assert.equal(await s.count({ type: "Item", fields: { location: me, proto: w.currency } }), 0, "the fare is paid");
		const f = (await s.readAll({ type: "Freight" }))[0]!.fields;
		assert.equal(f.room, there.roomId);
		assert.equal(await s.count({ type: "Item", fields: { location: String(f.freightId) } }), 3);
		// at the other station: fetched into the pack
		const moveTo = async (room: string, x: number, y: number) => { const e = (await s.take({ type: "Character", fields: { charId: me } }, 5_000))!; await s.write({ type: "Character", fields: { ...e.fields, room, x, y } }, null, FOREVER); };
		await moveTo(there.roomId, there.spawn.x + 1, there.spawn.y);
		assert.match(await does(p, "zug", "Fracht für dich"), /3 Stück/);
		assert.match(await does(p, "zug abholen", "Fracht vom Bahnsteig"), /3 Stück/);
		assert.equal(await s.count({ type: "Item", fields: { location: me, proto: "treibholz" } }), 5);
		assert.equal(await s.count({ type: "Freight" }), 0);
		// sent again, and the station falls: the sender's estate on the spot
		await give(s, me, w.currency);
		await moveTo(c.room, c.x, c.y);
		await does(p, `zug sende alle treibholz nach ${there.name}`, "als Fracht");
		const g = (await s.readAll({ type: "Freight" }))[0]!.fields;
		await s.take({ type: "Building", fields: { buildId: "b" } }, 5_000);
		await buildSweep(s, w);
		assert.equal(await s.count({ type: "Freight" }), 0);
		assert.equal(await s.count({ type: "Item", fields: { location: `est-${g.freightId}`, proto: "treibholz" } }), 5, "all of it waits as an estate");
		assert.equal(await wood(), all, "nothing lost or doubled");
	} finally { await srv.close(); }
});

test("a cart goes only by road, alone, with its cargo; its owner unloads it there", { timeout: 180_000 }, async () => {
	const srv = await startServer();
	try {
		const s = srv.stack.space;
		const p = new Player(srv.url);
		assert.equal((await p.post("/api/register", { name: "Ole", password: "geheim-123" })).status, 200);
		const me = (await p.play()).me.charId;
		const c = (await arrived(s, me))!.fields as unknown as CharacterFields;
		const x = (await s.readAll({ type: "Exit", fields: { location: c.room } })).map((e) => e.fields as unknown as ExitFields).find((e) => w.rooms.some((r) => r.roomId === e.destination))!;
		const to = w.rooms.find((r) => r.roomId === x.destination)!;
		await give(s, me, "karren");
		await give(s, me, "treibholz");
		await does(p, "karren stelle", "Karren ab");
		await does(p, "karren lade treibholz", "auf dem Karren");
		assert.match(await does(p, `karren fahre ${to.name}`, "Straße"), /keine Straße/);
		await builtRoad(s, c.room, to.roomId);
		assert.deepEqual([...(await roadLinks(s, w)).get(c.room) ?? []].includes(to.roomId), true);
		await does(p, `karren fahre ${to.name}`, "schickst");
		assert.match(await does(p, "karren lade treibholz", /unterwegs|kein Karren|nichts/), /./);
		const e = (await s.readAll({ type: "Cart" }))[0]!, cart = e.fields as unknown as CartFields;
		await s.takeIfExists({ id: e.id }, 0);
		await s.write({ type: "Cart", fields: { ...cart, dueWorldMs: 1 } as never }, null, FOREVER);
		const from = p.frames.length;
		assert.equal(await cartTick(s, w, 60_000), 1);
		const there = (await s.readAll({ type: "Cart" }))[0]!.fields as unknown as CartFields;
		assert.deepEqual([there.room, there.path.length, there.dueWorldMs], [to.roomId, 0, FOREVER]);
		assert.equal(await s.count({ type: "Item", fields: { location: there.cartId } }), 1, "the cargo went with it");
		// it stands clear of the ways out; one left in a doorway (from before) is pushed aside with the next round
		const doors = w.exits.filter((e) => e.room === to.roomId);
		assert.ok(!inDoorway(doors, there), `${there.x},${there.y}`);
		const parked = (await s.takeIfExists({ type: "Cart", fields: { cartId: there.cartId } }, 0))!;
		await s.write({ type: "Cart", fields: { ...parked.fields, x: doors[0]!.x, y: doors[0]!.y } } as never, null, FOREVER);
		assert.equal(await cartTick(s, w, 60_000), 1);
		const aside = (await s.readAll({ type: "Cart" }))[0]!.fields as unknown as CartFields;
		assert.ok(!inDoorway(doors, aside) && aside.room === to.roomId && aside.dueWorldMs === FOREVER);
		await cartTick(s, w, 60_000);
		await p.until((f) => f.t === "obj" && f.o.kind === "cart" && f.o.location === c.room, 10_000, 0); // a page saw it in its room
	} finally { await srv.close(); }
});

test("a cart on a standing route loads from its owner's chest at one end, unloads into the chest at the other, comes back and never goes empty", { timeout: 180_000 }, async () => {
	const srv = await startServer();
	try {
		const s = srv.stack.space;
		const p = new Player(srv.url);
		assert.equal((await p.post("/api/register", { name: "Ole", password: "geheim-123" })).status, 200);
		const me = (await p.play()).me.charId;
		const c = (await arrived(s, me))!.fields as unknown as CharacterFields;
		const x = (await s.readAll({ type: "Exit", fields: { location: c.room } })).map((e) => e.fields as unknown as ExitFields).find((e) => w.rooms.some((r) => r.roomId === e.destination))!;
		const to = w.rooms.find((r) => r.roomId === x.destination)!;
		const hut = (id: string, room: string, at: { x: number; y: number }) => s.write({ type: "Building", fields: { buildId: id, plan: "huette", name: "Hütte", room, x: at.x, y: at.y, w: 2, h: 2, owner: me, ownerName: "Ole", accountId: c.accountId, beaconId: "feuer-bucht", points: 1, by: {}, untilWorldMs: FOREVER, builtAt: 0 } as never }, null, FOREVER);
		await give(s, me, "karren");
		await does(p, "karren stelle", "Karren ab");
		await builtRoad(s, c.room, to.roomId);
		assert.match(await does(p, `karren pendel ${to.name}`, "Truhe"), /an beiden Enden einen Bau mit Truhe/);
		await hut("hut-a", c.room, { x: 0, y: 0 });
		await hut("hut-b", to.roomId, { x: 0, y: 0 });
		for (const proto of ["treibholz", "treibholz", "treibholz", "stein", w.currency]) await give(s, "hut-a", proto);
		assert.match(await does(p, `karren pendel ${to.name} mit treibholz`, "pendelt"), /pendelt jetzt zwischen .+ und /);
		const cart = async () => (await s.readAll({ type: "Cart" }))[0]!.fields as unknown as CartFields;
		const tick = async () => { const e = (await s.readAll({ type: "Cart" }))[0]!; await s.takeIfExists({ id: e.id }, 0); await s.write({ type: "Cart", fields: { ...e.fields, dueWorldMs: 1 } as never }, null, FOREVER); await cartTick(s, w, 60_000); return cart(); };
		const at = (where: string, proto: string) => s.count({ type: "Item", fields: { location: where, proto } });
		let f = await tick();
		assert.deepEqual([f.room, f.path], [c.room, [to.roomId]], "loaded, off it goes");
		assert.equal(await at(f.cartId, "treibholz"), 3);
		assert.equal((await at("hut-a", "stein")) + (await at("hut-a", w.currency)), 2, "only what the route names; never coins");
		f = await tick();
		assert.deepEqual([f.room, f.path.length], [to.roomId, 0]);
		assert.ok(f.dueWorldMs < FOREVER, "on a route it works where it arrives");
		f = await tick();
		assert.equal(await at("hut-b", "treibholz"), 3, "unloaded into the chest there");
		assert.deepEqual(f.path, [c.room], "and back");
		f = await tick();
		f = await tick();
		assert.deepEqual([f.room, f.path], [c.room, []], "nothing to carry: it waits");
		await give(s, "hut-a", "treibholz");
		f = await tick();
		assert.deepEqual(f.path, [to.roomId], "something again: it goes");
		assert.match(await does(p, "karren", "pendelt"), /pendelt zwischen/);
		assert.match(await does(p, "karren halt", "nicht mehr"), /pendelt nicht mehr/);
		assert.equal((await cart()).route, undefined);
	} finally { await srv.close(); }
});

test("the island railway: from station to station of an island, for its fare, while the timetable has the train there", { timeout: 180_000 }, async () => {
	const srv = await startServer();
	try {
		const s = srv.stack.space;
		const p = new Player(srv.url);
		assert.equal((await p.post("/api/register", { name: "Ole", password: "geheim-123" })).status, 200);
		const me = (await p.play()).me.charId;
		const c = (await arrived(s, me))!.fields as unknown as CharacterFields;
		const here = w.rooms.find((r) => r.roomId === c.room)!, there = w.rooms.find((r) => r.island === here.island && r.roomId !== c.room)!;
		const station = (id: string, room: string, x: number, y: number) => s.write({ type: "Building", fields: { buildId: id, plan: "bahnhof", name: "Bahnhof", room, x, y, w: 1, h: 1, owner: "o", ownerName: "O", accountId: "o", beaconId: "feuer-bucht", points: 1, by: {}, untilWorldMs: FOREVER, builtAt: 0 } as never }, null, FOREVER);
		assert.match(await does(p, "zug", "Bahnh"), /nur an Bahnhöfen/);
		await station("a", c.room, c.x + 1, c.y);
		await station("b", there.roomId, there.spawn.x, there.spawn.y);
		await station("b2", there.roomId, there.spawn.x + 2, there.spawn.y);
		// the timetable: the train stands at the stations the first half of each period
		const every = w.rail!.everyWorldMs!, at = async (m: number) => { const e = (await s.readAll({ type: "WorldClock" }))[0]!; await s.takeIfExists({ id: e.id }, 0); await s.write({ type: "WorldClock", fields: { ...e.fields, worldAnchorMs: m, realAnchorMs: Date.now(), rate: 0.001 } as never }, null, FOREVER); };
		await at(every * 10 + every * 0.75);
		assert.match(await does(p, "zug", "fährt nach"), /Der Zug kommt in etwa \d+ Weltminuten/);
		assert.match(await does(p, `zug ${there.name}`, "kommt erst"), /kommt erst in etwa/);
		await at(every * 10);
		// two stations in a room are one stop
		assert.match(await does(p, "zug", "fährt nach"), new RegExp(`fährt nach: ${there.name}, für .*steht am Bahnsteig`));
		assert.match(await does(p, `zug ${there.name}`, "kostet"), /kostet 1 Münze/);
		await give(s, me, w.currency);
		await does(p, `zug ${there.name}`, "aus dem Zug");
		assert.equal(((await s.readAll({ type: "Character", fields: { charId: me } }))[0]!.fields as unknown as CharacterFields).room, there.roomId);
		assert.equal(await s.count({ type: "Item", fields: { location: me, proto: w.currency } }), 0);
	} finally { await srv.close(); }
});
