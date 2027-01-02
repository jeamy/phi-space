// The sizes (docs/siedeln.en.md): a full room grows by a strip on a free side, a fire's light grows with the people who build
// there, one account keeps five animal houses, cattle come with the town.
import "./test-env.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { FOREVER, NO_WAIT, type SpaceLike } from "phi-spaces";
import { pinTerrain } from "../server/engine/room-growth.ts";
import { freeSide, grownDecor, grownGround, growthStep, growthTick } from "../server/engine/commands/growth.ts";
import { loadIntoSpace } from "../server/engine/loader.ts";
import { roadCellsEntries, roadEntries, roadReport } from "../server/engine/commands/road.ts";
import { saveSettings } from "../server/settings.ts";
import { loadWorld, walkable } from "../server/engine/world.ts";
import { initialClock } from "../server/engine/worldtime.ts";
import { WORLD_LOCK, type CharacterFields, type RoomFields, type RoomGrowthFields, type RouteFields } from "../server/model.ts";
import type { ServerFrame } from "../server/gateway.ts";
import { eventually, lightFire, placeFootprint, Player, startServer, startStack, arrived } from "./stack.ts";
import { resolvePrototype, spawn } from "../server/engine/prototypes.ts";
import { worstOf, writeWorstGrowth } from "./growth-worst.ts";
import { writeRoomLock } from "../server/engine/room-lock.ts";

const w = await loadWorld();
const room = (ground: string[]): RoomFields => ({ roomId: "r", name: "Testwiese", desc: "", ground });
const grass = (wide: number, high: number) => Array.from({ length: high }, () => ",".repeat(wide));

test("a room grows east first, then south, respecting limits and extending paths at exits", () => {
	assert.deepEqual(grownGround(["ab", "cd"], { east: 1, south: 1 }, ","), ["ab,", "cd,", ",,,"]);
	assert.deepEqual(grownDecor(["  "], { east: 1, south: 0 }), ["   "]);
	assert.equal(freeSide(w, room(grass(24, 16)), []), "east");
	assert.equal(freeSide(w, room(grass(24, 16)), [{ x: 23, y: 5 }]), "east");
	assert.equal(freeSide(w, room(grass(24, 16)), [{ x: 23, y: 5 }, { x: 4, y: 15 }]), "east");
	assert.equal(freeSide(w, room(grass(48, 16)), []), "south");
	assert.equal(freeSide(w, room(grass(48, 32)), []), null, "the largest a room gets");
	assert.equal(freeSide(w, room(Array.from({ length: 16 }, () => ",".repeat(23) + "~")), []), "east", "inserts land before the coast");
});

test("a full room grows once, what it grew stays in its entry, and the next count waits for land to fill", { timeout: 120_000 }, async () => {
	const stack = await startStack({ worlds: 0 });
	try {
		const s = stack.space;
		await s.write({ type: "WorldClock", fields: initialClock(w.id, 12, Date.now(), 1) as never }, null, FOREVER);
		await s.write({ type: "Room", fields: room(grass(24, 16)) as never }, null, FOREVER);
		await writeRoomLock(s, null, "r");
		assert.equal(await growthTick(s, w, 60_000), 0, "empty: nothing grows");
		for (let i = 0; i < 200; i++) await placeFootprint(s, "r", `b-${i}`, { x: i % 24, y: Math.floor(i / 24) });
		const both = await Promise.all([growthTick(s, w, 60_000), growthTick(s, w, 60_000)]);
		assert.equal(both[0]! + both[1]!, 1, "two workers grow it once");
		const r = (await s.readAll({ type: "Room", fields: { roomId: "r" } }))[0]!.fields as unknown as RoomFields;
		assert.equal(r.ground[0]!.length, 28);
		assert.equal(((await s.readAll({ type: "RoomGrowth" }))[0]!.fields as unknown as RoomGrowthFields).east, 4);
		assert.equal(await growthTick(s, w, 60_000), 0, "now less than half is taken");
	} finally { await stack.close(); }
});

test("the worst case (tests/growth-worst.ts): every room full, every seam tried, none grows; a free row lets one grow", { timeout: 180_000 }, async () => {
	const stack = await startStack({ worlds: 0 });
	try {
		const s = stack.space;
		await s.write({ type: "WorldClock", fields: initialClock(w.id, 12, Date.now(), 1) as never }, null, FOREVER);
		const worst = await writeWorstGrowth(s, w, 2);
		assert.deepEqual([worst.width, worst.height, worst.candidates], [w.growth!.maxW - w.growth!.strip, w.growth!.maxH - w.growth!.strip, 38]);
		assert.equal(await growthTick(s, w, 60_000), 0, "no seam is valid");
		assert.equal((await s.readAll({ type: "RoomGrowth" })).length, 0);
		// the first row free to the east edge: the outermost x seam reaches the free part, and that room grows
		for (let x = 0; x < worst.width; x++) await s.takeIfExists({ type: "Footprint", fields: { room: worst.rooms[0]!, of: worstOf(x, 0) } }, NO_WAIT);
		assert.equal(await growthTick(s, w, 60_000), 1);
	} finally { await stack.close(); }
});

async function does(p: Player, line: string, text: string | RegExp, ms = 30_000): Promise<string> {
	const from = p.frames.length;
	p.send(line);
	const f = await p.until((f) => f.t === "msg" && (typeof text === "string" ? f.m.text.includes(text) : text.test(f.m.text)), ms, from);
	return (f as Extract<ServerFrame, { t: "msg" }>).m.text;
}
const give = async (s: SpaceLike, charId: string, proto: string) => { const p = (await eventually(() => resolvePrototype(s, proto), 10_000, proto))!; await spawn(s, null, w, p, { location: charId, x: -1, y: -1 }); };

test("a fire carries 20 and grows with a builder; five animal houses are the most, ten other buildings in the fishing village; cattle wait for the town", { timeout: 180_000 }, async () => {
	const srv = await startServer();
	try {
		const s = srv.stack.space;
		await lightFire(s, 600_000, "feuer-bucht");
		const p = new Player(srv.url);
		assert.equal((await p.post("/api/register", { name: "Ole", password: "geheim-123" })).status, 200);
		const me = (await p.play()).me.charId;
		const c = (await arrived(s, me))!.fields as unknown as CharacterFields & { accountId: string };
		const accountId = (await s.readAll({ type: "Character", fields: { charId: me } }))[0]!.fields.accountId as string | undefined;
		await s.write({ type: "LightUse", fields: { beaconId: "feuer-bucht", used: 20 } as never }, null, FOREVER, { unique: ["beaconId"] });
		assert.match(await does(p, "bau regentonne", "Licht"), /Licht des Feuers reicht/);
		const key = accountId ?? (await s.readAll({ type: "Account" })).map((e) => e.fields as { accountId: string; name: string }).find((a) => a.name === "Ole")?.accountId ?? c.accountId;
		await s.write({ type: "FireBuilder", fields: { beaconId: "feuer-bucht", accountId: "someone", atWorldMs: Date.now() * 2 } as never }, null, FOREVER);
		assert.doesNotMatch(await does(p, "bau regentonne", /steckt eine Baustelle ab|passt keine?/), /Licht/, "a builder here widened the light");
		for (const e of await s.readAll({ type: "Site" })) await s.takeIfExists({ id: e.id }, 0);
		for (const i of [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]) await s.write({ type: "Building", fields: { buildId: `stall${i}`, plan: "huehnerstall", name: "Hühnerstall", room: c.room, x: 1, y: 1 + i, w: 1, h: 1, owner: me, ownerName: "Ole", accountId: key, beaconId: "feuer-bucht", points: 1, by: {}, untilWorldMs: FOREVER, builtAt: 0 } as never }, null, FOREVER);
		assert.match(await does(p, "bau hühnerstall", "Ställe"), /Mehr als 10 Ställe, Gehege und Bienenstöcke/);
		// the animal houses do not count towards the buildings: ten in the fishing village (the operator's setting), then no more
		for (let i = 0; i < 10; i++) await s.write({ type: "Building", fields: { buildId: `hut${i}`, plan: "huette", name: "Hütte", room: "nowhere", x: i, y: 0, w: 1, h: 1, owner: me, ownerName: "Ole", accountId: key, beaconId: "feuer-bucht", points: 1, by: {}, untilWorldMs: FOREVER, builtAt: 0 } as never }, null, FOREVER);
		assert.match(await does(p, "bau hütte", "Bauten"), /Mehr als 10 Bauten hat hier niemand \(Fischerdorf\); Steg, Regentonne/);
		assert.doesNotMatch(await does(p, "bau regentonne", /steckt eine Baustelle ab|passt keine?|Licht|Bauten/), /Mehr als/, "a rain barrel does not count");
		for (const e of await s.readAll({ type: "Site" })) await s.takeIfExists({ id: e.id }, 0);
		for (let i = 0; i < 10; i++) await s.takeIfExists({ type: "Building", fields: { buildId: `hut${i}` } }, 0);
		await s.write({ type: "Building", fields: { buildId: "pen", plan: "gehege", name: "Gehege", room: c.room, x: c.x + 1, y: c.y, w: 1, h: 1, owner: me, ownerName: "Ole", accountId: key, beaconId: "feuer-bucht", points: 2, by: {}, untilWorldMs: FOREVER, builtAt: 0 } as never }, null, FOREVER);
		await give(s, me, "rind");
		assert.match(await does(p, "einstallen rind", "braucht"), /Kühe braucht/);
	} finally { await srv.close(); }
});


test("room growth refreshes the open map and atlas with the persisted fire position", { timeout: 120_000 }, async () => {
	const srv = await startServer();
	const p = new Player(srv.url);
	try {
		assert.equal((await p.post("/api/register", { name: "Wachstum", password: "geheim-123" })).status, 200);
		const hello = await p.play(), s = srv.stack.space, roomId = hello.room.roomId;
		const width = hello.room.ground[0]!.length, height = hello.room.ground.length;
		const txn = (await s.createTransaction(10_000)).id;
		try {
			await pinTerrain(s, txn);
			const r = (await s.takeIfExists({ type: "Room", fields: { roomId } }, 0, { txn }))!;
			await s.write({ type: "Room", fields: { ...r.fields, ground: grass(width, height) } as never }, txn, FOREVER);
			const fire = (await s.takeIfExists({ type: "Beacon", fields: { room: roomId } }, 0, { txn }))!;
			await s.write({ type: "Beacon", fields: { ...fire.fields, x: width - 1, y: 8 } as never }, txn, FOREVER);
			await s.write({ type: "Exit", fields: { exitId: "growth-edge", name: "Test edge", aliases: [], desc: "", location: roomId, destination: roomId, x: width - 1, y: 8, arrive: { x: 1, y: 8 }, locks: "" } }, txn, FOREVER);
			await s.commit(txn);
		} catch (e) { await s.abort(txn).catch(() => {}); throw e; }
		const from = p.frames.length;
		await eventually(async () => {
			if (((await s.readAll({ type: "Room", fields: { roomId } }))[0]!.fields.ground as string[])[0]!.length > width) return true;
			await growthTick(s, { ...w, growth: { ...w.growth!, fullShare: 0 } }, 60_000);
			return false;
		}, 30_000, "the room grew");
		const changed = await p.until((f) => f.t === "hello" && f.room.roomId === roomId && f.room.ground[0]!.length > width, 10_000, from) as Extract<ServerFrame, { t: "hello" }>;
		assert.equal(changed.objs.find((o) => o.kind === "beacon")!.x, width - 1 + w.growth!.strip);
		const atlas = await p.until((f) => f.t === "atlas" && !!f.atlas.rooms.find((r) => r.roomId === roomId && r.ground[0]!.length > width), 10_000, from) as Extract<ServerFrame, { t: "atlas" }>;
		assert.ok(atlas.atlas.rooms.find((r) => r.roomId === roomId)!.fires.some((f) => f.x === width - 1 + w.growth!.strip));
	} finally { await p.leave().catch(() => {}); await srv.close(); }
});

test("a room built up to its edge grows too: what the only seam would cut keeps its place, its end on the new grass", () => {
	const small = { ...w, growth: { ...w.growth!, minW: 0, minH: 20 } }, r = { ...room(grass(24, 16)), spawn: { x: 1, y: 1 } };
	const pens = Array.from({ length: 3 }, (_, i) => ({ x: 3 + i * 6, y: 7 + i * 3, w: 3, h: 3 })), entry = (type: string, f: object) => ({ id: "", type, types: [type], fields: { room: "r", ...f } }) as never;
	const exit = entry("Exit", { location: "r", x: 10, y: 15, destination: "s" });
	const of = (rects: typeof pens) => growthStep(small, r, [exit, ...rects.flatMap((p) => [entry("Building", p), entry("Footprint", { of: "x", ...p })])]);
	assert.deepEqual([of(pens)?.axis, of(pens)?.at], ["y", 13], "no seam is cut where one is free");
	const edge = of([{ x: 3, y: 7, w: 3, h: 3 }, { x: 9, y: 10, w: 3, h: 3 }, { x: 15, y: 12, w: 3, h: 3 }, { x: 19, y: 8, w: 3, h: 3 }]);
	assert.deepEqual([edge?.axis, edge?.at], ["y", 14], "the third stands over the seam and stays");
});

test("every place grows to twice its size on its own, a strip a run, and a road through the seam stays one way; the operator can keep that off", { timeout: 180_000 }, async () => {
	const stack = await startStack({ worlds: 0 });
	try {
		const s = stack.space, cells = (room: string, y: number, from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => ({ room, x: from + i, y }));
		await s.write({ type: "WorldClock", fields: initialClock(w.id, 12, Date.now(), 1) as never }, null, FOREVER);
		await s.write({ type: WORLD_LOCK.type, fields: WORLD_LOCK.fields }, null, FOREVER);
		await loadIntoSpace(s, w);
		// a road out of the bay's east door into the next room, bent at the door
		const r: RouteFields = { routeId: "r1", pair: "graue-bucht klippenpfad", island: "Graue Insel", rooms: ["graue-bucht", "klippenpfad"], names: ["Graue Bucht", "Klippenpfad"], cells: [...cells("graue-bucht", 9, 12, 20), ...cells("graue-bucht", 8, 21, 23), ...cells("klippenpfad", 8, 0, 18)], state: "built", planner: "c", plannerName: "C", accountId: "a", voters: [], yes: [], no: [], voteUntil: 0, needs: [], work: 5, workNeed: 5, by: {}, untilWorldMs: FOREVER, at: 0, points: 2 };
		for (const e of [...roadEntries(r), ...roadCellsEntries(r)]) await s.write(e as never, null, FOREVER);
		await placeFootprint(s, "graue-bucht", "hut", { x: 18, y: 13, w: 2, h: 2 });
		const all = async (type: string) => (await s.readAll({ type })).map((e) => e.fields as Record<string, any>);
		// beds behind both seams: their plants go with them
		const plant = (x: number, y: number) => ({ x, y, sort: "moehre", stage: 0, dueWorldMs: 9e15 }), far = [["graue-bucht", 21, 12], ["duenen", 21, 12], ["klippenpfad", 3, 12]] as const;
		for (const [room, x, y] of far) {
			await s.write({ type: "Bed", fields: { bedId: `bed-${room}`, room, x, y, w: 2, h: 2, owner: "c", ownerName: "C", accountId: "a", beaconId: "", points: 0, sponsors: [], plants: [plant(x, y), plant(x + 1, y + 1)], wateredWorldMs: 0, weedy: false, dueWorldMs: 9e15, untilWorldMs: 9e15, at: 0 } } as never, null, FOREVER);
			await placeFootprint(s, room, `bed-${room}`, { x, y, w: 2, h: 2 });
		}
		assert.equal(await growthTick(s, w, 60_000), 0, "switched off, nothing full: nothing grows");
		await saveSettings(s, { "land.min": 1 });
		for (let i = 0; i < 10; i++) await growthTick(s, w, 60_000);
		const rooms = await all("Room");
		assert.ok(rooms.every((x) => x.ground[0].length === (w.rooms.find((r) => r.roomId === x.roomId)!.goal ? 24 : 40)), "all as wide as they are to be, but the islands for nature");
		assert.ok(rooms.filter((x) => x.ground.length === 28).length >= 30, "and high, but for those the sea leaves no meadow to the south");
		assert.equal(await growthTick(s, w, 60_000), 0, "then they rest");
		const beds = (await all("Bed")).filter((b) => b.ownerName === "C");
		assert.ok(beds.filter((b) => { const at = far.find((f) => f[0] === b.room)!; return b.x !== at[1] || b.y !== at[2]; }).length >= 2, "beds moved");
		for (const b of beds) assert.deepEqual(b.plants.map((p: { x: number; y: number }) => [p.x - b.x, p.y - b.y]), [[0, 0], [1, 1]], b.room);
		const route = (await all("Route"))[0] as RouteFields;
		assert.deepEqual(roadReport((await Promise.all(["Route", "Road", "RoadCells"].map((type) => s.readAll({ type })))).flat() as never), []);
		for (const id of r.rooms) {
			const way = route.cells.filter((c) => c.room === id), ground = rooms.find((x) => x.roomId === id)!.ground;
			way.forEach((c, i) => { if (i) assert.ok(Math.abs(c.x - way[i - 1]!.x) + Math.abs(c.y - way[i - 1]!.y) <= 2 && Math.max(Math.abs(c.x - way[i - 1]!.x), Math.abs(c.y - way[i - 1]!.y)) === 1, `${id}: a gap at ${JSON.stringify(c)}`); assert.ok(walkable(w, ground, c.x, c.y), `${id}: ${JSON.stringify(c)} is no land`); });
		}
		// it still ends at the door
		const door = (await all("Exit")).find((e) => e.location === "graue-bucht" && e.destination === "klippenpfad")!, last = route.cells.filter((c) => c.room === "graue-bucht").at(-1)!;
		assert.ok(Math.max(Math.abs(door.x - last.x), Math.abs(door.y - last.y)) <= 1, `the road ends at ${last.x},${last.y}, the door is at ${door.x},${door.y}`);
	} finally { await stack.close(); }
});
