// Step 7 so far (docs/siedeln.en.md): food shortens the rest, a jetty needs water and a net, a lighthouse widens its fire.
import "./test-env.ts";
import { inDoorway } from "../server/engine/occupancy.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { FOREVER, type SpaceLike } from "phi-spaces";
import { resolvePrototype, spawn } from "../server/engine/prototypes.ts";
import { loadWorld } from "../server/engine/world.ts";
import type { CharacterFields, FireChainFields, SatedFields, WorkRestFields } from "../server/model.ts";
import { workRestMs } from "../server/settings.ts";
import type { ServerFrame } from "../server/gateway.ts";
import { cellsOfObject, eventually, lightFire, placeFootprint, Player, startServer, arrived } from "./stack.ts";
import { worldNowOf } from "../server/engine/clock.ts";
import { loanTick, shopPrice } from "../server/engine/commands/shop.ts";
import { buildSweep } from "../server/engine/commands/build.ts";
import { chainsOf, chainTick, coversOf, flameOf, fogTick, isLit, roomsAround } from "../server/engine/fire.ts";
import { showTick } from "../server/engine/commands/festival.ts";
import { boardAt } from "../server/engine/commands/passage.ts";
import { alongWay, baysOf, berth, linerOf, nextStop, seaWays, SHIP_LENGTH, lane, shipComes, shipPlace, shipState, timetable } from "../server/engine/liner.ts";

const w = await loadWorld();
async function does(p: Player, line: string, text: string | RegExp, ms = 30_000): Promise<string> {
	const from = p.frames.length;
	p.send(line);
	const f = await p.until((f) => f.t === "msg" && (typeof text === "string" ? f.m.text.includes(text) : text.test(f.m.text)), ms, from);
	return (f as Extract<ServerFrame, { t: "msg" }>).m.text;
}
const give = async (s: SpaceLike, charId: string, proto: string, n = 1) => { const p = (await eventually(() => resolvePrototype(s, proto), 10_000, proto))!; for (let i = 0; i < n; i++) await spawn(s, null, w, p, { location: charId, x: -1, y: -1 }); };
const restLeft = async (s: SpaceLike, charId: string) => (((await s.readAll({ type: "WorkRest", fields: { charId } }))[0]?.fields as unknown as WorkRestFields).untilWorldMs) - (await worldNowOf(s));

test("eating lasts by the food and shortens the rest; a net at a jetty catches; only with net, jetty and water", { timeout: 180_000 }, async () => {
	const srv = await startServer();
	try {
		const s = srv.stack.space;
		await lightFire(s, 600_000, "feuer-bucht");
		const p = new Player(srv.url);
		assert.equal((await p.post("/api/register", { name: "Ole", password: "geheim-123" })).status, 200);
		const me = (await p.play()).me.charId;
		const c = (await arrived(s, me))!.fields as unknown as CharacterFields;
		assert.match(await does(p, "wirf netz", "neben"), /direkt neben einem Steg/);
		await s.write({ type: "Building", fields: { buildId: "st", plan: "steg", name: "Steg", room: c.room, x: c.x + 1, y: c.y, w: 1, h: 1, owner: "o", ownerName: "O", accountId: "o", beaconId: "feuer-bucht", points: 1, by: {}, untilWorldMs: FOREVER, builtAt: 0 } as never }, null, FOREVER);
		assert.match(await does(p, "wirf netz", "Netz"), /brauchst du ein Netz/);
		await give(s, me, "netz");
		await does(p, "wirf netz", "aus dem Wasser");
		const plain = await restLeft(s, me);
		assert.ok(plain > 0.9 * (await workRestMs(s)));
		assert.match(await does(p, "wirf netz", "müde"), /müde/);
		assert.equal(await s.count({ type: "Item", fields: { location: me, proto: "netz" } }), 1, "the net holds");

		await give(s, me, "treibholz");
		assert.match(await does(p, "iss treibholz", "satt"), /macht nicht satt/);
		await give(s, me, "brot", 3);
		await does(p, "iss brot", "isst Brot");
		const one = (await s.readAll({ type: "Sated", fields: { charId: me } }))[0]!.fields as unknown as SatedFields;
		await does(p, "iss brot", "isst Brot");
		await does(p, "iss brot", "isst Brot");
		const full = (await s.readAll({ type: "Sated", fields: { charId: me } }))[0]!.fields as unknown as SatedFields;
		assert.equal((await s.readAll({ type: "Sated" })).length, 1);
		assert.ok(full.untilWorldMs - (await worldNowOf(s)) <= w.food!.maxWorldMs, "only a day ahead");
		assert.ok(full.untilWorldMs > one.untilWorldMs);
		await s.takeIfExists({ type: "WorkRest", fields: { charId: me } }, 0);
		await does(p, "wirf netz", "aus dem Wasser");
		const fed = await restLeft(s, me);
		assert.ok(fed <= (await workRestMs(s)) / w.food!.restFactor, `${fed}`);
	} finally { await srv.close(); }
});

test("a jetty goes only to the water; a lighthouse adds its light and covers the rooms around it", { timeout: 180_000 }, async () => {
	const srv = await startServer();
	try {
		const s = srv.stack.space;
		await lightFire(s, 600_000, "feuer-bucht");
		const p = new Player(srv.url);
		assert.equal((await p.post("/api/register", { name: "Ole", password: "geheim-123" })).status, 200);
		const me = (await p.play()).me.charId;
		const c = (await arrived(s, me))!.fields as unknown as CharacterFields;
		assert.match(await does(p, "bau steg 2 12", /Wasser|passt keine?|steckt/), /Wasser/);
		await s.write({ type: "LightUse", fields: { beaconId: "feuer-bucht", used: 20 } as never }, null, FOREVER, { unique: ["beaconId"] });
		assert.match(await does(p, "bau regentonne", "Licht"), /Licht des Feuers reicht/);
		await s.write({ type: "Building", fields: { buildId: "turm", plan: "leuchtturm", name: "Leuchtturm", room: c.room, x: 1, y: 14, w: 1, h: 1, owner: "o", ownerName: "O", accountId: "o", beaconId: "feuer-bucht", points: 3, by: {}, untilWorldMs: FOREVER, builtAt: 0 } as never }, null, FOREVER);
		assert.doesNotMatch(await does(p, "bau regentonne", /steckt eine Baustelle ab|passt keine?/), /Licht/);
		// it also covers the rooms one way from its own, on its island: the fire there and its fog
		const around = roomsAround(w, "klippenpfad", 1);
		assert.ok(around.includes("klippenkopf") && around.every((r) => w.rooms.find((x) => x.roomId === r)?.island === w.rooms.find((x) => x.roomId === "klippenpfad")!.island), around.join());
		assert.ok(!(await coversOf(s, w)).get("feuer-bucht")!.includes("klippenkopf"), "the tower in the bay reaches the path, which the fire already covers");
		await s.write({ type: "Building", fields: { buildId: "turm2", plan: "leuchtturm", name: "Leuchtturm", room: "klippenpfad", x: 1, y: 1, w: 1, h: 1, owner: "o", ownerName: "O", accountId: "o", beaconId: "feuer-bucht", points: 3, by: {}, untilWorldMs: FOREVER, builtAt: 0 } as never }, null, FOREVER);
		const cover = await coversOf(s, w);
		assert.ok(cover.get("feuer-bucht")!.includes("klippenkopf"), "a tower on the path reaches the head");
		assert.ok(cover.get("feuer-anleger")!.includes("klippenkopf") && !cover.get("feuer-anleger")!.includes("graue-bucht"), "the other fire keeps its rooms");
		const fog = async (room: string) => Number((await s.readAll({ type: "Fog", fields: { room } }))[0]!.fields.level);
		for (const e of await s.readAll({ type: "Fog", fields: { room: "klippenkopf" } })) await s.takeIfExists({ id: e.id }, 0);
		await s.write({ type: "Fog", fields: { room: "klippenkopf", level: 3 } as never }, null, FOREVER);
		assert.ok(!isLit(await flameOf(s, "feuer-anleger"), await worldNowOf(s)), "the head's own fire is out");
		await fogTick(s, w, 60_000);
		assert.equal(await fog("klippenkopf"), 2, "the bay's fire clears the head through the tower");
	} finally { await srv.close(); }
});

test("a jetty is built on the water from the shore, clear of the ship's berth, and one rows ashore beside it", { timeout: 180_000 }, async () => {
	const srv = await startServer();
	try {
		const s = srv.stack.space;
		await lightFire(s, 600_000, "feuer-bucht");
		const p = new Player(srv.url);
		assert.equal((await p.post("/api/register", { name: "Pia", password: "geheim-123" })).status, 200);
		const me = (await p.play()).me.charId;
		const c = (await arrived(s, me))!.fields as unknown as CharacterFields;
		const room = w.rooms.find((r) => r.roomId === c.room)!, g = room.ground, wet = (x: number, y: number) => g[y]?.[x] === "~", land = (x: number, y: number) => g[y]?.[x] !== undefined && g[y]![x] !== "~";
		const b = berth(g, room.spawn)!, ship = { x: b.x - 1, y: b.y - 1, w: (b.along === "x" ? SHIP_LENGTH : 1) + 2, h: (b.along === "y" ? SHIP_LENGTH : 1) + 2 };
		const inShip = (x: number, y: number) => x >= ship.x && x < ship.x + ship.w && y >= ship.y && y < ship.y + ship.h;
		// two water cells in a row, the first beside the land; and two out in open water, nowhere near it
		let pier: { x: number; y: number } | null = null, open: { x: number; y: number } | null = null;
		for (let y = 0; y < g.length; y++) for (let x = 1; x < g[0]!.length - 1; x++) {
			if (!wet(x, y) || !wet(x + 1, y) || inShip(x, y) || inShip(x + 1, y)) continue;
			const near = [[x - 1, y], [x, y - 1], [x, y + 1], [x + 2, y], [x + 1, y - 1], [x + 1, y + 1]].some(([a, z]) => land(a!, z!));
			if (near && land(x - 1, y)) pier ??= { x, y };
			if (!near && ![[x, y - 1], [x, y + 1], [x + 1, y - 1], [x + 1, y + 1]].some(([a, z]) => g[z!]?.[a!] === undefined)) open ??= { x, y };
		}
		assert.ok(pier && open, "the bay has a shore and open water");
		assert.match(await does(p, "bau steg 2 12", /Wasser|passt keine?|steckt/), /Wasser/, "not on the beach");
		assert.match(await does(p, `bau steg ${open!.x} ${open!.y}`, /Ufer|passt keine?|steckt/), /Ufer/, "not out at sea");
		assert.match(await does(p, `bau steg ${b.x} ${b.y}`, /Schiff|Ufer|passt keine?|steckt/), /Schiff|Ufer/, "not where the ship lies");
		// the shore cell before it names the jetty in the water (the menu sends the cell one clicks, often where one stands)
		assert.match(await does(p, `bau steg ${pier!.x - 1} ${pier!.y}`, /steckt|passt keine?/), /steckt eine Baustelle ab/);
		const site = (await s.readAll({ type: "Site", fields: { accountId: (await s.readAll({ type: "Character", fields: { charId: me } }))[0]!.fields.accountId } }))[0]!.fields as unknown as { x: number; y: number; w: number; h: number };
		for (let y = site.y; y < site.y + site.h; y++) for (let x = site.x; x < site.x + site.w; x++) assert.ok(wet(x, y), `${x} ${y} is water`);
		// a jetty of old on the beach goes onto the water beside it, with its plot
		const old = { x: pier!.x - 2, y: pier!.y, w: 2, h: 1 };
		if (land(old.x, old.y) && land(old.x + 1, old.y)) {
			for (const e of await s.readAll({ type: "Site" })) await s.takeIfExists({ id: e.id }, 0);
			for (const e of await s.readAll({ type: "Footprint", fields: { room: c.room } })) {
				const f = e.fields as { of: string; x: number; y: number; w: number; h: number };
				let onWater = false;
				for (let y = f.y; y < f.y + f.h; y++) for (let x = f.x; x < f.x + f.w; x++) onWater ||= wet(x, y);
				if (f.of !== "old-jetty" && onWater) await s.takeIfExists({ id: e.id }, 0);
			}
			await placeFootprint(s, c.room, "old-jetty", old);
			await s.write({ type: "Building", fields: { buildId: "old-jetty", plan: "steg", name: "Steg", room: c.room, ...old, owner: "o", ownerName: "O", accountId: "o", beaconId: "feuer-bucht", points: 1, by: {}, untilWorldMs: FOREVER, builtAt: 0 } as never }, null, FOREVER);
			await buildSweep(s, w);
			const moved = (await s.readAll({ type: "Building", fields: { buildId: "old-jetty" } }))[0]!.fields as unknown as { x: number; y: number; w: number; h: number };
			for (let y = moved.y; y < moved.y + moved.h; y++) for (let x = moved.x; x < moved.x + moved.w; x++) assert.ok(wet(x, y), `moved: ${x} ${y} is water`);
			const plots = await cellsOfObject(s, "old-jetty");
			assert.equal(plots.length, 2);
			assert.ok(plots.every((k) => { const [x, y] = k.split(",").map(Number); return wet(x!, y!); }), plots.join(" "));
		} else assert.fail("the test wants two cells of beach before the pier");
	} finally { await srv.close(); }
});

test("signal fires in the light of two fires are a chain: while both burn they share their light, and the island's run counts", { timeout: 180_000 }, async () => {
	const srv = await startServer();
	try {
		const s = srv.stack.space;
		await lightFire(s, 600_000, "feuer-bucht");
		await lightFire(s, 600_000, "feuer-anleger");
		const p = new Player(srv.url);
		assert.equal((await p.post("/api/register", { name: "Ole", password: "geheim-123" })).status, 200);
		await p.play();
		const island = w.rooms.find((r) => r.roomId === "graue-bucht")!.island!;
		const signal = (id: string, room: string, beaconId: string) => s.write({ type: "Building", fields: { ...house(id, "signalfeuer", "Signalfeuer", room, 1, 1, "o"), beaconId } as never }, null, FOREVER);
		// two in the light of one fire are no chain
		await signal("sig1", "graue-bucht", "feuer-bucht");
		await signal("sig2", "klippenpfad", "feuer-bucht");
		assert.deepEqual(await chainsOf(s, w), []);
		assert.match(await does(p, "signalfeuer", "Signalfeuer"), /keine Signalfeuer eine Kette/);
		// one beside them in the light of the other fire links both
		await signal("sig3", "klippenkopf", "feuer-anleger");
		const [chain] = await chainsOf(s, w);
		assert.deepEqual([chain!.fires, chain!.rooms, chain!.lit], [["feuer-anleger", "feuer-bucht"], ["graue-bucht", "klippenkopf", "klippenpfad"], true]);
		const anleger = w.beacons.find((b) => b.beaconId === "feuer-anleger")!.covers;
		let cover = await coversOf(s, w);
		assert.ok(anleger.every((r) => cover.get("feuer-bucht")!.includes(r)) && cover.get("feuer-anleger")!.includes("graue-bucht"), "each fire has the rooms of both");
		await chainTick(s, w, 60_000);
		const run = async () => (await s.readAll({ type: "FireChain", fields: { island } }))[0]!.fields as unknown as FireChainFields;
		assert.ok((await run()).since > 0);
		await chainTick(s, w, 60_000);
		assert.equal(await s.count({ type: "FireChain" }), 1, "a tick that finds nothing new writes nothing new");
		assert.match(await does(p, "signalfeuer", "Kette"), /die Kette brennt/);
		// the run began two world hours ago; the anleger fire went out one hour ago: it ran one hour
		const now = await worldNowOf(s);
		const e = (await s.readAll({ type: "FireChain", fields: { island } }))[0]!;
		await s.takeIfExists({ id: e.id }, 0);
		await s.write({ type: "FireChain", fields: { ...e.fields, since: now - 2 * 3600_000 } as never }, null, FOREVER);
		for (const f of await s.readAll({ type: "Flame", fields: { beaconId: "feuer-anleger" } })) await s.takeIfExists({ id: f.id }, 0);
		await s.write({ type: "Flame", fields: { beaconId: "feuer-anleger", until: now - 3600_000, litAt: now - 3 * 3600_000 } as never }, null, FOREVER);
		assert.equal((await chainsOf(s, w))[0]!.lit, false);
		cover = await coversOf(s, w);
		assert.ok(!cover.get("feuer-bucht")!.includes("klippenkopf") && !cover.get("feuer-anleger")!.includes("graue-bucht"), "a broken chain shares nothing");
		await chainTick(s, w, 60_000);
		const after = await run();
		assert.equal(after.since, 0);
		assert.equal(Math.round(after.best / 60_000), 60, `${after.best}`);
		assert.match(await does(p, "signalfeuer", "Kette"), /unterbrochen; aus: Feuerkorb am Anleger\./);
		assert.match(await does(p, "signalfeuer", "Am längsten"), /1\. Graue Insel \(1 Weltstunde\)/);
	} finally { await srv.close(); }
});

const house = (id: string, plan: string, name: string, room: string, x: number, y: number, accountId: string) => ({ buildId: id, plan, name, room, x, y, w: 1, h: 1, owner: "o", ownerName: "O", accountId, beaconId: "feuer-bucht", points: 1, by: {}, untilWorldMs: FOREVER, builtAt: 0 });

test("a shop prices by its shelf, pays from its till and mints nothing; a loan frees its pledge when repaid and loses it when not; a boat rows between jetties", { timeout: 240_000 }, async () => {
	assert.equal(shopPrice(4, 0, 10), 8);
	assert.equal(shopPrice(4, 10, 10), 2);
	const srv = await startServer();
	try {
		const s = srv.stack.space;
		const p = new Player(srv.url);
		assert.equal((await p.post("/api/register", { name: "Ole", password: "geheim-123" })).status, 200);
		const me = (await p.play()).me.charId;
		const c = (await arrived(s, me))!.fields as unknown as CharacterFields;
		const coins = (at: string) => s.count({ type: "Item", fields: { location: at, proto: w.currency } });
		await s.write({ type: "Building", fields: house("shop", "kaufhaus", "Kaufhaus", c.room, c.x + 1, c.y, "o") as never }, null, FOREVER);
		await give(s, me, "fisch", 2);
		assert.match(await does(p, "laden verkaufe fisch", "Kasse"), /zu leer/);
		await give(s, "shop", w.currency, 4);
		const before = await coins(me);
		await does(p, "laden verkaufe fisch", "verkaufst");
		const paid = (await coins(me)) - before;
		assert.ok(paid > 0);
		assert.equal((await coins("shop")) + paid, 4, "coins only moved");
		assert.match(await does(p, "laden", "Regal"), /Fisch \(1\)/);
		await give(s, me, w.currency, 6);
		await does(p, "laden kaufe fisch", "kaufst");
		assert.equal(await s.count({ type: "Item", fields: { location: "shop", proto: "fisch" } }), 0);
		assert.ok(Number((await s.readAll({ type: "Building", fields: { buildId: "shop" } }))[0]!.fields.turnover) > 0);
		// a settlement's tax: on top of the price, into its warehouse
		await s.write({ type: "Settlement", fields: { settlementId: "st", name: "Ort", nameKey: "ort", room: c.room, founder: "o", founderName: "O", members: [], closed: false, at: 0, tax: 2 } as never }, null, FOREVER);
		await s.write({ type: "Building", fields: house("lager", "lagerhaus", "Lagerhaus", c.room, c.x + 3, c.y, "o") as never }, null, FOREVER);
		await give(s, "shop", "fisch", 1); await give(s, me, w.currency, 10);
		const purse = await coins(me);
		assert.match(await does(p, "laden kaufe fisch", "Steuer"), /^2 Münzen Steuer gehen ins Lager der Siedlung\.$/);
		assert.equal(await coins("lager"), 2, "the tax lies in the warehouse");
		assert.equal(purse - (await coins(me)), shopPrice(w.shop!.prices.fisch!, 1, w.shop!.full) + 2, "price and tax");
		for (const e of [...await s.readAll({ type: "Settlement", fields: { settlementId: "st" } }), ...await s.readAll({ type: "Building", fields: { buildId: "lager" } })]) await s.takeIfExists({ id: e.id }, 0);
		// a delivery order: the owner posts it, the board shows it, anyone delivers and is paid from the till; promised coins
		// are spoken for
		const q = new Player(srv.url);
		assert.equal((await q.post("/api/register", { name: "Wirtin", password: "geheim-123" })).status, 200);
		const owner = (await q.play()).me.charId;
		const oc = (await arrived(s, owner))!.fields as unknown as CharacterFields;
		const acc = String((await s.readAll({ type: "Character", fields: { charId: owner } }))[0]!.fields.accountId);
		for (const e of await s.readAll({ type: "Building", fields: { buildId: "shop" } })) await s.takeIfExists({ id: e.id }, 0);
		await s.write({ type: "Building", fields: house("shop", "kaufhaus", "Kaufhaus", c.room, c.x + 1, c.y, acc) as never }, null, FOREVER);
		assert.equal(oc.room, c.room);
		await s.write({ type: "Character", fields: { ...(await s.take({ type: "Character", fields: { charId: owner } }, 5_000))!.fields, x: c.x + 1, y: c.y + 1 } }, null, FOREVER);
		const till0 = await coins("shop");
		assert.match(await does(q, `laden bestelle 3 fisch für ${till0 + 1}`, "frei"), /müssen \d+ Münzen frei/);
		assert.match(await does(q, "laden bestelle 3 fisch für 1", "bestellt"), /bestellt 3× Fisch zu 1 Münze/);
		assert.match(await does(p, "laden", "Bestellt"), /Bestellt .*: 3× Fisch zu 1 Münze/);
		assert.ok(w.orders.rooms.includes(c.room), "a board hangs at the start");
		assert.match(await does(p, "order", "Kaufhäuser"), /Kaufhaus von O \(.+\): 3× Fisch zu 1 Münze/);
		if (till0 > 3) assert.match(await does(q, `laden entnehme ${till0}`, "versprochen"), /3 Münzen für Bestellungen versprochen/);
		assert.match(await does(q, "laden liefere fisch", "eigene"), /Die eigene Bestellung beliefert man nicht/);
		await give(s, me, "fisch", 4);
		const had = await coins(me);
		assert.match(await does(p, "laden liefere fisch", "lieferst"), /lieferst 3× Fisch ans Kaufhaus und bekommst 3 Münzen/);
		assert.equal((await coins(me)) - had, 3);
		assert.equal(await s.count({ type: "ShopOrder" }), 0, "the order is filled");
		assert.match(await does(p, "laden liefere fisch", "bestellt"), /hat Kaufhaus nicht bestellt/);
		assert.match(await does(p, "laden einlegen 1", "gehört"), /gehört dem Besitzer/);
		// an order of a store that fell is not shown on the board
		assert.match(await does(q, "laden bestelle 2 tang für 1", "bestellt"), /bestellt 2× Tang/);
		for (const e of await s.readAll({ type: "Building", fields: { buildId: "shop" } })) await s.takeIfExists({ id: e.id }, 0);
		assert.doesNotMatch(await does(p, "order", "Auftrag"), /Kaufhäuser/);
		await q.leave();
		for (const e of await s.readAll({ type: "Building", fields: { buildId: "shop" } })) await s.takeIfExists({ id: e.id }, 0);

		await s.write({ type: "Building", fields: house("bank", "kontor", "Kontor", c.room, c.x + 1, c.y, "o") as never }, null, FOREVER);
		await give(s, "bank", w.currency, 10);
		await give(s, me, "perle", 1);
		assert.match(await does(p, "kredit 99 gegen perle", "höchstens"), /höchstens 14 Münzen/);
		const held = await coins(me);
		await does(p, "kredit 10 gegen perle", "Du leihst");
		assert.equal((await coins(me)) - held, 10);
		assert.equal(await s.count({ type: "Item", fields: { location: me, proto: "perle" } }), 0);
		assert.match(await does(p, "kredit 1 gegen fisch", "schon"), /schon einen Kredit/);
		await does(p, "tilge", "Pfand wieder");
		assert.equal(await s.count({ type: "Item", fields: { location: me, proto: "perle" } }), 1);
		assert.equal(await coins("bank"), 11, "ten back and a tenth");
		await does(p, "kredit 2 gegen perle", "Du leihst");
		const e = (await s.readAll({ type: "Loan" }))[0]!;
		await s.takeIfExists({ id: e.id }, 0);
		await s.write({ type: "Loan", fields: { ...e.fields, untilWorldMs: 1 } as never }, null, FOREVER);
		assert.equal(await loanTick(s, w, 60_000), 1);
		assert.equal(await s.count({ type: "Item", fields: { location: "bank", proto: "perle" } }), 1, "the pledge went to the house");
		assert.equal(await s.count({ type: "Loan" }), 0);
		// the house fell while the loan ran: repaying takes no coins (nobody is owed them), the pledge comes back
		await give(s, me, "perle", 1);
		await does(p, "kredit 2 gegen perle", "Du leihst");
		const bank = (await s.readAll({ type: "Building", fields: { buildId: "bank" } }))[0]!;
		await s.takeIfExists({ id: bank.id }, 0);
		const kept = await coins(me);
		assert.match(await does(p, "tilge", "Pfand wieder"), /Kontor steht nicht mehr/);
		assert.equal(await coins(me), kept, "no coin is lost");
		assert.equal(await s.count({ type: "Item", fields: { location: me, proto: "perle" } }), 1);
		assert.equal(await s.count({ type: "Loan" }), 0);
		await s.write({ type: bank.type, fields: bank.fields }, null, FOREVER);
		// a bill of exchange: its coins lie at it, the house keeps the fee, any counting house pays it out
		const bills = () => s.readAll({ type: "Item", fields: { location: me, proto: "wechsel" } });
		await give(s, me, w.currency, 12);
		const purse0 = await coins(me), till1 = await coins("bank");
		assert.match(await does(p, `wechsel ${w.bank!.note!.max + 1}`, "hält"), /hält 1 bis/);
		assert.match(await does(p, "wechsel 10", "schreibt"), /Wechsel über 10 Münzen; 1 Münze behält es/);
		const [bill] = await bills();
		assert.equal(bill!.fields.name, "Wechsel über 10 Münzen");
		assert.equal(await coins(String(bill!.fields.itemId)), 10, "the coins lie at the bill");
		assert.equal(purse0 - (await coins(me)), 11);
		assert.equal((await coins("bank")) - till1, 1, "the fee");
		assert.match(await does(p, "wechsel", "trägst"), /1 Wechsel über zusammen 10 Münzen/);
		assert.match(await does(p, "wechsel einlösen", "zahlt"), /zahlt dir den Wechsel aus: 10 Münzen/);
		assert.equal((await bills()).length, 0);
		assert.equal(await coins(String(bill!.fields.itemId)), 0);
		assert.equal(purse0 - (await coins(me)), 1, "only the fee is gone, to the house");

		const other = w.rooms.find((r) => r.island === w.rooms.find((x) => x.roomId === c.room)!.island && r.roomId !== c.room)!;
		await s.write({ type: "Building", fields: house("j1", "steg", "Steg", c.room, c.x, c.y + 1, "o") as never }, null, FOREVER);
		assert.match(await does(p, `rudere ${other.name}`, "Ruderboot"), /brauchst du ein Ruderboot/);
		await give(s, me, "ruderboot");
		// the world's own jetties at the landings are everybody's: one rows there with nobody having built one
		assert.match(await does(p, "rudere", "Stege gibt es in"), /^Stege gibt es in: Fischerdorf, Klippenkopf, Anleger\.$/);
		assert.match(await does(p, "rudere hier", "keinen anderen Steg"), /In diesem Ort/);
		await s.write({ type: "Building", fields: house("j2", "steg", "Steg", other.roomId, other.spawn.x, other.spawn.y, "o") as never }, null, FOREVER);
		await s.write({ type: "Building", fields: house("j3", "steg", "Steg", c.room, c.x + 7, c.y + 1, "o") as never }, null, FOREVER);
		assert.match(await does(p, "rudere", "Stege gibt es in"), /„rudere hier“/);
		for (const there of [c.x + 7, c.x]) {
			await does(p, "rudere hier", "am Steg an");
			await eventually(async () => Math.abs(Number((await s.readAll({ type: "Character", fields: { charId: me } }))[0]!.fields.x) - there) <= 2, 10_000, "at the other jetty of this place");
		}
		// the hatch: beside the jetty, up to 8 things in a rowing boat; they go with it
		const boat = String((await s.readAll({ type: "Item", fields: { location: me, proto: "ruderboot" } }))[0]!.fields.itemId);
		await give(s, me, "tang", 10);
		assert.match(await does(p, "luke lade 9 tang", "Luke"), /^Du lädst 8× Tang in die Luke von Ruderboot\. Mehr passt nicht hinein\.$/);
		assert.match(await does(p, "luke", "(8/8)"), /8× Tang/);
		assert.match(await does(p, "luke entlade 3 tang", "aus der Luke"), /Du holst 3× Tang/);
		assert.equal(await s.count({ type: "Item", fields: { location: boat } }), 5);
		// a boat with cargo is not sold: a trader or a store would take it, and its cargo would be lost
		const at = (await s.readAll({ type: "Character", fields: { charId: me } }))[0]!.fields as unknown as CharacterFields;
		for (const e of await s.readAll({ type: "Building", fields: { buildId: "shop" } })) await s.takeIfExists({ id: e.id }, 0);
		await s.write({ type: "Building", fields: house("shop", "kaufhaus", "Kaufhaus", at.room, at.x - 1, at.y, "o") as never }, null, FOREVER);
		assert.match(await does(p, "laden verkaufe ruderboot", "Luke"), /In der Luke von Ruderboot liegt noch etwas/);
		assert.match(await does(p, "markt biete ruderboot für 5", "Luke"), /In der Luke von Ruderboot liegt noch etwas/);
		assert.equal(await s.count({ type: "Item", fields: { location: boat } }), 5, "the cargo stays in the boat");
		assert.equal(await s.count({ type: "Item", fields: { location: me, proto: "ruderboot" } }), 1, "and the boat with its owner");
		await does(p, `rudere ${other.name}`, "am Steg an");
		await eventually(async () => (await s.readAll({ type: "Character", fields: { charId: me } }))[0]?.fields.room === other.roomId, 10_000, "rowed over");
		assert.equal(await s.count({ type: "Item", fields: { location: boat } }), 5, "the cargo came along");
		assert.match(await does(p, "luke entlade alle", "aus der Luke"), /Du holst 5× Tang/);
	} finally { await srv.close(); }
});

test("a regatta starts at a jetty, a boat stays with its owner and the sailing boat beats the rowing boat; a sailing boat crosses to another island", { timeout: 240_000 }, async () => {
	const srv = await startServer();
	try {
		const s = srv.stack.space;
		const [a, b] = [new Player(srv.url), new Player(srv.url)];
		assert.equal((await a.post("/api/register", { name: "Ole", password: "geheim-123" })).status, 200);
		assert.equal((await b.post("/api/register", { name: "Ute", password: "geheim-123" })).status, 200);
		const [ma, mb] = [(await a.play()).me.charId, (await b.play()).me.charId];
		const char = async (id: string) => (await eventually(async () => (await s.readAll({ type: "Character", fields: { charId: id } }))[0], 10_000, id))!.fields as unknown as CharacterFields & { accountId: string };
		const [ca, cb] = [(await arrived(s, ma)).fields as unknown as CharacterFields & { accountId: string }, (await arrived(s, mb)).fields as unknown as CharacterFields & { accountId: string }];
		const accounts = (await s.readAll({ type: "Account" })).map((e) => e.fields as { accountId: string; name: string });
		const id = (n: string) => accounts.find((x) => x.name === n)!.accountId;
		const put = (bid: string, plan: string, x: number, y: number, acc: string) => s.write({ type: "Building", fields: house(bid, plan, plan, ca.room, x, y, acc) as never }, null, FOREVER);
		for (const [i, acc] of [id("Ole"), id("Ole"), id("Ute")].entries()) await put(`hut${i}`, "huette", 1 + i, 15, acc);
		await does(a, "siedlung gründen Neuhafen", "gründet die Siedlung");
		await put("ja", "steg", ca.x + 1, ca.y, "o");
		await put("jb", "steg", cb.x + 1, cb.y, "o");
		await does(a, "fest regatta", "eine Regatta");
		await give(s, ma, "segelboot");
		await give(s, mb, "ruderboot");
		await does(a, "zeige segelboot", "zur Regatta");
		await does(b, "zeige ruderboot", "zur Regatta");
		assert.equal(await s.count({ type: "Item", fields: { location: ma, proto: "segelboot" } }), 1, "the boat stays");
		const e = (await s.readAll({ type: "Show" }))[0]!;
		await s.takeIfExists({ id: e.id }, 0);
		await s.write({ type: "Show", fields: { ...e.fields, endsWorldMs: 1 } as never }, null, FOREVER, { unique: ["room"] });
		const from = a.frames.length;
		assert.equal(await showTick(s, w, 60_000), 1);
		await a.until((f) => f.t === "msg" && /Regatta von Neuhafen ist zu Ende: Ole gewinnt mit Segelboot/.test(f.m.text), 10_000, from);
		assert.match(await does(a, "segle", "segeln"), /segeln nach/);
		const island = w.rooms.find((r) => r.island && r.island !== w.rooms.find((x) => x.roomId === ca.room)!.island)!.island!;
		await does(a, `segle ${island}`, /legst in .* an/);
		await eventually(async () => (await char(ma)).room !== ca.room, 10_000, "sailed");
	} finally { await srv.close(); }
});

test("the large ship has a berth in every bay: open water clear of the shore, near where newcomers start", () => {
	const bays = [...baysOf(w.rooms).values()];
	assert.equal(bays.length, new Set(w.rooms.filter((r) => !r.goal).map((r) => r.island)).size, "a bay on every island");
	for (const bay of bays) {
		const b = berth(bay.ground, bay.spawn!);
		if (!b) assert.fail(`a berth in ${bay.roomId}`);
		for (let i = 0; i < SHIP_LENGTH; i++) { const x: number = b.x + (b.along === "x" ? i : 0), y: number = b.y + (b.along === "y" ? i : 0); assert.equal(bay.ground[y]![x], "~", `${bay.roomId} ${x},${y} is water`); }
	}
});

test("one large ship sails a loop over the bays: each lies a while, the legs take their time, and the order is round the map", () => {
	const t = linerOf(w)!;
	assert.equal(t.stops.length, new Set(w.rooms.filter((r) => !r.goal).map((r) => r.island)).size, "a stop on every island");
	assert.equal(t.cycleMs, t.legMs.reduce((a, l) => a + t.stayMs + l, 0));
	// at every moment it lies at one stop or sails between two, and only one bay has it
	for (let m = 0; m < t.cycleMs; m += 7 * 60_000) {
		const st = shipState(t, m);
		assert.equal(t.stops.filter((_, i) => shipComes(t, m, i) === 0).length, st.lies === null ? 0 : 1);
		assert.ok(st.f >= 0 && st.f < 1 && st.leftMs > 0);
	}
	// the wait for a bay ends exactly when it lies there
	for (let i = 0; i < t.stops.length; i++) { const wait = shipComes(t, 3 * t.cycleMs + 1234, i); assert.equal(shipComes(t, 3 * t.cycleMs + 1234 + wait, i), 0); if (wait) assert.ok(shipComes(t, 3 * t.cycleMs + 1234 + wait - 1, i) > 0); }
	// the same order wherever the rooms are listed from
	const byIsland = new Map<string, typeof w.rooms>();
	for (const r of w.rooms) byIsland.set(r.island ?? "", [...(byIsland.get(r.island ?? "") ?? []), r]);
	assert.deepEqual(timetable([...byIsland.values()].reverse().flat(), w.liner!)!.stops.map((x) => x.island), t.stops.map((x) => x.island), "the islands may be listed in any order");
});

test("on the overview the ship's way goes over the water from bay to bay, never over an island", () => {
	// the overview's grid (client/Atlas.tsx): a pixel per cell, each room 24×16 at its place, sea between them
	const t = linerOf(w)!, rooms = (w.allRooms ?? w.rooms).filter((r) => r.map), W = 24, H = 16;
	const x0 = Math.min(...rooms.map((r) => r.map!.x)), y0 = Math.min(...rooms.map((r) => r.map!.y));
	const cols = Math.max(...rooms.map((r) => r.map!.x)) - x0 + 1, rows = Math.max(...rooms.map((r) => r.map!.y)) - y0 + 1, gw = cols * W, gh = rows * H;
	const wet = new Uint8Array(gw * gh).fill(1);
	for (const r of rooms) r.ground.forEach((row, y) => [...row].forEach((c, x) => { const px = (r.map!.x - x0) * W + x, py = (r.map!.y - y0) * H + y; if (px < gw && py < gh) wet[py * gw + px] = c === "~" ? 1 : 0; }));
	const water = (x: number, y: number) => wet[Math.round(y) * gw + Math.round(x)] === 1;
	const ways = seaWays(t, gw, gh, (x, y) => wet[y * gw + x] === 1, (st) => ({ x: (st.x - x0 + 0.5) * W, y: (st.y - y0 + 0.5) * H }));
	assert.equal(ways.length, t.stops.length, "a way for every leg");
	ways.forEach((way, i) => {
		assert.ok(way.length >= 2, `leg ${i} has a way`);
		for (let j = 1; j < way.length; j++) {
			const a = way[j - 1]!, b = way[j]!, n = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) * 4);
			for (let k = 0; k <= n; k++) assert.ok(water(a.x + ((b.x - a.x) * k) / n, a.y + ((b.y - a.y) * k) / n), `leg ${t.stops[i]!.island} → ${t.stops[(i + 1) % t.stops.length]!.island} crosses land`);
		}
		// the ship on it: at the start, halfway and at the end, heading along it
		assert.deepEqual({ x: alongWay(way, 0).x, y: alongWay(way, 0).y }, way[0]);
		assert.deepEqual({ x: alongWay(way, 1).x, y: alongWay(way, 1).y }, way.at(-1));
		assert.ok(water(alongWay(way, 0.5).x, alongWay(way, 0.5).y));
	});
});

test("a passenger of the large ship sails with it to the island and lands there: fare, hidden aboard, no walking, the landing", { timeout: 180_000 }, async () => {
	const t = linerOf(w)!, srv = await startServer();
	try {
		const s = srv.stack.space;
		const p = new Player(srv.url);
		assert.equal((await p.post("/api/register", { name: "Ole", password: "geheim-123" })).status, 200);
		const me = (await p.play()).me.charId;
		const read = async () => (await eventually(async () => (await s.readAll({ type: "Character", fields: { charId: me } }))[0], 10_000, me))!.fields as unknown as CharacterFields;
		const c = await read(), here = t.stops.findIndex((x) => x.room === c.room);
		assert.ok(here >= 0, "newcomers start in a bay");
		const target = t.stops[(here + 2) % t.stops.length]!, startOf = (i: number) => { let m = 0; for (let k = 0; k < i; k++) m += t.stayMs + t.legMs[k]!; return m; };
		const at = async (m: number) => { const e = (await s.readAll({ type: "WorldClock" }))[0]!; await s.takeIfExists({ id: e.id }, 0); await s.write({ type: "WorldClock", fields: { ...e.fields, worldAnchorMs: m, realAnchorMs: Date.now() } as never }, null, FOREVER); };
		const base = t.cycleMs * 10;
		await at(base + startOf(here) + t.stayMs + 60_000); // it has left
		assert.match(await does(p, "fahrplan", "Schiff"), /Hier liegt es in etwa/);
		assert.match(await does(p, `einschiffen ${target.island}`, "Schiff"), /liegt nicht hier/);
		await at(base + startOf(here) + 60_000); // it lies here
		assert.match(await does(p, `einschiffen ${target.island}`, "kostet"), /kostet 3 Münzen/);
		await give(s, me, w.currency, w.liner!.fare);
		await does(p, `einschiffen ${target.island}`, /Das Schiff legt ab/);
		const aboard = (await read()).aboard!;
		assert.equal(aboard.to, target.room);
		assert.equal(aboard.arriveWorldMs, base + startOf((here + 2) % t.stops.length), "it lands when the ship lies at the island");
		assert.equal(await s.count({ type: "Passage", fields: { charId: me } }), 1);
		assert.equal(await s.count({ type: "Item", fields: { location: me, proto: w.currency } }), 0, "the fare is paid");
		assert.match(await does(p, "step 1 0", /Du bist an Bord/), /fährst nach/);
		assert.match(await does(p, "ausschiffen", /Du bist an Bord/), /Ankunft in etwa/, "not before the ship is there");
		await at(aboard.arriveWorldMs + 1000);
		await does(p, "ausschiffen", /kommst in .* an/);
		const landed = await eventually(async () => { const x = await read(); return x.aboard ? undefined : x; }, 10_000, "landed");
		assert.equal(landed!.room, target.room);
		assert.equal(await s.count({ type: "Passage", fields: { charId: me } }), 0);
	} finally { await srv.close(); }
});

test("aboard the large ship a passenger eats, fishes over the rail and sleeps in a bunk, told to itself alone; the landing wakes it rested", { timeout: 180_000 }, async () => {
	const t = linerOf(w)!, srv = await startServer();
	try {
		const s = srv.stack.space;
		const p = new Player(srv.url), q = new Player(srv.url);
		assert.equal((await p.post("/api/register", { name: "Passagier", password: "geheim-123" })).status, 200);
		assert.equal((await q.post("/api/register", { name: "Zuschauer", password: "geheim-123" })).status, 200);
		const me = (await p.play()).me.charId;
		await q.play();
		const read = async () => (await eventually(async () => (await s.readAll({ type: "Character", fields: { charId: me } }))[0], 10_000, me))!.fields as unknown as CharacterFields;
		const c = await read(), here = t.stops.findIndex((x) => x.room === c.room), n = t.stops.length;
		const target = t.stops[(here + 2) % n]!, startOf = (i: number) => { let m = 0; for (let k = 0; k < i; k++) m += t.stayMs + t.legMs[k]!; return m; };
		const at = async (m: number) => { const e = (await s.readAll({ type: "WorldClock" }))[0]!; await s.takeIfExists({ id: e.id }, 0); await s.write({ type: "WorldClock", fields: { ...e.fields, worldAnchorMs: m, realAnchorMs: Date.now() } as never }, null, FOREVER); };
		const base = t.cycleMs * 10;
		await at(base + startOf(here) + 60_000); // it lies here
		await give(s, me, w.currency, w.liner!.fare);
		await give(s, me, "bratwurst");
		await give(s, me, w.fishing!.net);
		await does(p, `einschiffen ${target.island}`, /Das Schiff legt ab/);
		const heard = q.frames.length;
		// eating: sated as on land
		assert.match(await does(p, "iss bratwurst", /Bratwurst/), /^Du isst Bratwurst\.$/);
		assert.equal(await s.count({ type: "Sated", fields: { charId: me } }), 1);
		// fishing over the rail, without a jetty, with the rest after it
		assert.match(await does(p, "wirf netz", /aus dem Wasser/), /über die Reling/);
		assert.equal(await s.count({ type: "WorkRest", fields: { charId: me } }), 1);
		assert.match(await does(p, "wirf netz", /müde/), /noch müde/);
		// a bunk: any command wakes, as in a house
		assert.match(await does(p, "schlafe", /Koje/), /schläfst ein/);
		assert.equal(await s.count({ type: "Sleep", fields: { charId: me } }), 1);
		assert.match(await does(p, "look", /wachst auf/), /Schlaf/);
		assert.equal(await s.count({ type: "Sleep", fields: { charId: me } }), 0);
		// asleep at the landing: the landing wakes it, rested by the long sleep, and lands it
		await does(p, "schlafe", /Koje/);
		const aboard = (await read()).aboard!;
		await at(aboard.arriveWorldMs + 1000);
		assert.match(await does(p, "ausschiffen", /wachst auf/), /Ausgeruht/);
		const landed = await eventually(async () => { const x = await read(); return x.aboard ? undefined : x; }, 10_000, "landed");
		assert.equal(landed!.room, target.room);
		assert.equal(await s.count({ type: "Rested", fields: { charId: me } }), 1);
		// the other player in the bay heard nothing of what the passenger did aboard
		assert.ok(!q.frames.slice(heard).some((f) => f.t === "msg" && /Bratwurst|Reling|Koje/.test(f.m.text)), "told to the passenger alone");
	} finally { await srv.close(); }
});

test("the deck of the large ship: passengers see one another and hear what is said there; the bay hears none of it, and they none of the bay", { timeout: 180_000 }, async () => {
	const t = linerOf(w)!, srv = await startServer();
	try {
		const s = srv.stack.space;
		const join = async (name: string) => { const p = new Player(srv.url); assert.equal((await p.post("/api/register", { name, password: "geheim-123" })).status, 200); return { p, me: (await p.play()).me.charId }; };
		const a = await join("Deckgast"), b = await join("Mitfahrerin"), c = await join("Strandgast");
		const room = String((await eventually(async () => (await s.readAll({ type: "Character", fields: { charId: a.me } }))[0], 10_000, a.me))!.fields.room);
		const here = t.stops.findIndex((x) => x.room === room), target = t.stops[(here + 2) % t.stops.length]!, startOf = (i: number) => { let m = 0; for (let k = 0; k < i; k++) m += t.stayMs + t.legMs[k]!; return m; };
		const at = async (m: number) => { const e = (await s.readAll({ type: "WorldClock" }))[0]!; await s.takeIfExists({ id: e.id }, 0); await s.write({ type: "WorldClock", fields: { ...e.fields, worldAnchorMs: m, realAnchorMs: Date.now() } as never }, null, FOREVER); };
		await at(t.cycleMs * 10 + startOf(here) + 60_000); // it lies here
		for (const x of [a, b]) await give(s, x.me, w.currency, w.liner!.fare);
		await does(a.p, `einschiffen ${target.island}`, /Das Schiff legt ab/);
		// the first passenger's page shows the deck: itself, and not the one still on the shore
		const seen = (p: Player, id: string, from = 0) => p.frames.slice(from).some((f) => (f.t === "char" && f.c.charId === id) || (f.t === "hello" && f.chars.some((ch) => ch.charId === id)));
		const fromA = a.p.frames.length;
		await does(b.p, `einschiffen ${target.island}`, /Das Schiff legt ab/);
		// the second comes aboard: the first sees it on deck, and the second's page shows the first
		await a.p.until((f) => f.t === "char" && f.c.charId === b.me && !!f.c.aboard, 10_000, fromA);
		const hello = [...b.p.frames].reverse().find((f) => f.t === "hello") as Extract<ServerFrame, { t: "hello" }>;
		assert.ok(hello.chars.some((ch) => ch.charId === a.me), "the deck the second passenger's page shows has the first on it");
		assert.ok(!hello.chars.some((ch) => ch.charId === c.me), "and not the one on the shore");
		// what is said on deck: the passengers hear it, the bay not; what is said in the bay: the passengers not
		const heardB = b.p.frames.length, heardC = c.p.frames.length;
		a.p.send("say Ahoi an Deck");
		await b.p.until((f) => f.t === "msg" && /Deckgast: Ahoi an Deck/.test(f.m.text), 10_000, heardB);
		c.p.send("say Moin in der Bucht");
		await c.p.until((f) => f.t === "msg" && /Moin in der Bucht/.test(f.m.text), 10_000, heardC);
		await new Promise((r) => setTimeout(r, 1500));
		assert.ok(!c.p.frames.slice(heardC).some((f) => f.t === "msg" && /Ahoi an Deck/.test(f.m.text)), "the bay does not hear the deck");
		assert.ok(!b.p.frames.slice(heardB).some((f) => f.t === "msg" && /Moin in der Bucht/.test(f.m.text)), "the deck does not hear the bay");
		assert.ok(!seen(c.p, a.me, 0) || c.p.frames.some((f) => f.t === "gone" && f.charId === a.me), "the shore does not see the passengers");
		// the first lands: it is gone from the deck of the second
		const left = b.p.frames.length;
		await at((await eventually(async () => ((await s.readAll({ type: "Character", fields: { charId: a.me } }))[0]?.fields as unknown as CharacterFields | undefined)?.aboard, 10_000, "aboard"))!.arriveWorldMs + 1000);
		await does(a.p, "ausschiffen", /kommst in .* an/);
		await b.p.until((f) => f.t === "gone" && f.charId === a.me, 10_000, left);
	} finally { await srv.close(); }
});

test("working the passage: anheuern without the fare, the tasks aboard and the galley; landing with a task owed costs the fare, or a debt that the next einschiffen pays", { timeout: 240_000 }, async () => {
	const t = linerOf(w)!, srv = await startServer();
	try {
		const s = srv.stack.space;
		const p = new Player(srv.url);
		assert.equal((await p.post("/api/register", { name: "Matrose", password: "geheim-123" })).status, 200);
		const me = (await p.play()).me.charId;
		const read = async () => (await eventually(async () => (await s.readAll({ type: "Character", fields: { charId: me } }))[0], 10_000, me))!.fields as unknown as CharacterFields;
		const c = await read(), at0 = t.stops.findIndex((x) => x.room === c.room), n = t.stops.length;
		const startOf = (i: number) => { let m = 0; for (let k = 0; k < i; k++) m += t.stayMs + t.legMs[k]!; return m; };
		const at = async (m: number) => { const e = (await s.readAll({ type: "WorldClock" }))[0]!; await s.takeIfExists({ id: e.id }, 0); await s.write({ type: "WorldClock", fields: { ...e.fields, worldAnchorMs: m, realAnchorMs: Date.now() } as never }, null, FOREVER); };
		const coins = async () => s.count({ type: "Item", fields: { location: me, proto: w.currency } });
		const landAt = async () => { const a = (await read()).aboard!; await at(a.arriveWorldMs + 1000); await does(p, "ausschiffen", /kommst in .* an/); return eventually(async () => { const x = await read(); return x.aboard ? undefined : x; }, 10_000, "landed"); };
		let base = t.cycleMs * 10;
		// 1. signed on, the tasks done: no fare
		await at(base + startOf(at0) + 60_000);
		assert.match(await does(p, `anheuern ${t.stops[(at0 + 1) % n]!.island}`, /angeheuert/), /eine Aufgabe an Bord/);
		assert.equal((await read()).aboard!.crew?.owed, 1);
		assert.match(await does(p, "schrubbe", /Heuer|glänzen/), /.+/);
		await eventually(async () => (await read()).aboard?.crew?.owed === 0, 10_000, "the task counted");
		assert.equal(await s.count({ type: "Deed", fields: { kind: "schiff" } }), 1, "a deed for the reputation");
		// the galley: the list, buying with too few coins, buying, cooking a fish
		assert.match(await does(p, "kombüse", /Smutje hat/), /Zwieback \(1 Münze\), Fischsuppe \(2 Münzen\)/);
		assert.match(await does(p, "kombüse zwieback", /kostet/), /1 Münze/);
		await give(s, me, w.currency, 2); await give(s, me, "fisch");
		assert.match(await does(p, "kombüse zwieback", /kaufst/), /Zwieback/);
		assert.match(await does(p, "kombüse koche", /kocht/), /Fischsuppe/);
		assert.equal(await s.count({ type: "Item", fields: { location: me, proto: "fischsuppe" } }), 1);
		assert.equal(await coins(), 0);
		// splicing needs a rope
		assert.match(await does(p, "spleiße", /brauchst/), /Tangseil/);
		await landAt();
		assert.equal(await coins(), 0, "the passage cost nothing");
		// 2. signed on, nothing done, no coins: a debt; anheuern refused while it stands; einschiffen pays it with the fare
		const now = (await read()).room, i2 = t.stops.findIndex((x) => x.room === now);
		base += t.cycleMs;
		await at(base + startOf(i2) + 60_000);
		await does(p, `anheuern ${t.stops[(i2 + 1) % n]!.island}`, /angeheuert/);
		await landAt();
		assert.match(p.frames.filter((f) => f.t === "msg").map((f) => (f as Extract<ServerFrame, { t: "msg" }>).m.text).join(" | "), /schuldest der Reederei 3 Münzen/);
		assert.equal((await s.readAll({ type: "ShipDebt", fields: { charId: me } }))[0]?.fields.coins, 3);
		const roomi3 = (await read()).room, i3 = t.stops.findIndex((x) => x.room === roomi3);
		base += t.cycleMs;
		await at(base + startOf(i3) + 60_000);
		assert.match(await does(p, `anheuern ${t.stops[(i3 + 1) % n]!.island}`, /schuldest/), /erst wieder/);
		await give(s, me, w.currency, w.liner!.fare);
		assert.match(await does(p, `einschiffen ${t.stops[(i3 + 1) % n]!.island}`, /kostet|legt ab/), /dazu deine Schuld bei der Reederei: 6 Münzen/);
		await give(s, me, w.currency, 3);
		await does(p, `einschiffen ${t.stops[(i3 + 1) % n]!.island}`, /Das Schiff legt ab/);
		assert.equal(await s.count({ type: "ShipDebt", fields: { charId: me } }), 0, "the debt is paid");
		assert.equal(await coins(), 0);
		// 3. signed on, nothing done, with coins: the fare is taken at the landing
		await landAt();
		const roomi4 = (await read()).room, i4 = t.stops.findIndex((x) => x.room === roomi4);
		base += t.cycleMs;
		await at(base + startOf(i4) + 60_000);
		await give(s, me, w.currency, 4);
		await does(p, `anheuern ${t.stops[(i4 + 1) % n]!.island}`, /angeheuert/);
		await landAt();
		assert.equal(await coins(), 1, "the fare taken after all");
	} finally { await srv.close(); }
});

test("the board aboard: orders of the harbour masters by the loop, one at a time, delivered at the landing or in the island's bay, the pay and a deed; given back", { timeout: 240_000 }, async () => {
	const t = linerOf(w)!, srv = await startServer();
	try {
		const s = srv.stack.space;
		const p = new Player(srv.url);
		assert.equal((await p.post("/api/register", { name: "Ladegast", password: "geheim-123" })).status, 200);
		const me = (await p.play()).me.charId;
		const read = async () => (await eventually(async () => (await s.readAll({ type: "Character", fields: { charId: me } }))[0], 10_000, me))!.fields as unknown as CharacterFields;
		const n = t.stops.length;
		const startOf = (i: number) => { let m = 0; for (let k = 0; k < i; k++) m += t.stayMs + t.legMs[k]!; return m; };
		const at = async (m: number) => { const e = (await s.readAll({ type: "WorldClock" }))[0]!; await s.takeIfExists({ id: e.id }, 0); await s.write({ type: "WorldClock", fields: { ...e.fields, worldAnchorMs: m, realAnchorMs: Date.now() } as never }, null, FOREVER); };
		const coins = async () => s.count({ type: "Item", fields: { location: me, proto: w.currency } });
		const landAt = async () => { const a = (await read()).aboard!; await at(a.arriveWorldMs + 1000); await does(p, "ausschiffen", /kommst in .* an/); return eventually(async () => { const x = await read(); return x.aboard ? undefined : x; }, 10_000, "landed"); };
		// a loop from `k` on whose board has an order for the island after stop `i`: its time in the bay of `i`, the order's number
		const loopFor = (i: number, k: number) => { for (;; k++) { const m = k * t.cycleMs + startOf(i) + 60_000, j = boardAt(w, t, m).findIndex((o) => o.island === t.stops[(i + 1) % n]!.island); if (j >= 0) return { m, j, o: boardAt(w, t, m)[j]! }; } };
		const room0 = (await read()).room, i0 = t.stops.findIndex((x) => x.room === room0);
		// 1. aboard: the board, a number not on it, an order taken, a second refused
		const l1 = loopFor(i0, 10);
		await at(l1.m);
		await give(s, me, w.currency, w.liner!.fare);
		await does(p, `einschiffen ${l1.o.island}`, /Das Schiff legt ab/);
		const list = await does(p, "tafel", /Aufträge der Hafenmeister/);
		for (const o of boardAt(w, t, l1.m)) assert.ok(list.includes(`${o.island} sucht ${o.count} ×`), list);
		assert.match(await does(p, "tafel 9", /An der Tafel hängen/), /sucht/);
		assert.match(await does(p, `tafel ${l1.j + 1}`, /nimmst den Auftrag/), new RegExp(`${l1.o.count} × .* nach ${l1.o.island} für ${l1.o.pay} Münzen`));
		assert.deepEqual((await read()).shipOrder, l1.o);
		await p.until((f) => f.t === "char" && f.c.charId === me && f.c.shipOrder?.island === l1.o.island, 10_000);
		assert.match(await does(p, "tafel 1", /schon einen Auftrag/), /tafel ab/);
		// 2. landing without all of it: the order stays; on land in the bay `tafel` delivers once it is all there
		await give(s, me, l1.o.proto, l1.o.count - 1);
		await landAt();
		assert.match(p.frames.filter((f) => f.t === "msg").map((f) => (f as Extract<ServerFrame, { t: "msg" }>).m.text).join(" | "), /fehlen dir noch 1 ×/);
		assert.deepEqual((await read()).shipOrder, l1.o);
		assert.match(await does(p, "tafel", /fehlen dir noch/), /wartet darauf/);
		await give(s, me, l1.o.proto);
		assert.match(await does(p, "tafel", /Hafenmeister von/), new RegExp(`zahlt dir ${l1.o.pay} Münzen`));
		assert.equal((await read()).shipOrder, undefined);
		assert.equal(await coins(), l1.o.pay);
		assert.equal(await s.count({ type: "Item", fields: { location: me, proto: l1.o.proto } }), 0);
		assert.equal(await s.count({ type: "Deed", fields: { kind: "schiff" } }), 1, "a deed for the reputation");
		assert.match(await does(p, "tafel", /hängt an Bord/), /Tafel/);
		// 3. the next order delivered with the landing itself, its pay in the bag before the fare of a crew member is asked
		const room1 = (await read()).room, i1 = t.stops.findIndex((x) => x.room === room1), l2 = loopFor(i1, Math.floor(l1.m / t.cycleMs) + 1);
		await at(l2.m);
		await does(p, `anheuern ${l2.o.island}`, /angeheuert/);
		await does(p, `tafel ${l2.j + 1}`, /nimmst den Auftrag/);
		await give(s, me, l2.o.proto, l2.o.count);
		const before = await coins();
		await landAt();
		await eventually(async () => (await coins()) === before + l2.o.pay - w.liner!.fare || undefined, 10_000, "delivered and the fare taken");
		assert.match(p.frames.filter((f) => f.t === "msg").map((f) => (f as Extract<ServerFrame, { t: "msg" }>).m.text).join(" | "), new RegExp(`Hafenmeister von ${l2.o.island} nimmt`));
		assert.equal(await s.count({ type: "ShipDebt", fields: { charId: me } }), 0);
		// 4. given back
		const room2 = (await read()).room, i2 = t.stops.findIndex((x) => x.room === room2), l3 = loopFor(i2, Math.floor(l2.m / t.cycleMs) + 1);
		await at(l3.m);
		await does(p, `anheuern ${l3.o.island}`, /angeheuert/);
		await does(p, "tafel 1", /nimmst den Auftrag/);
		assert.match(await does(p, "tafel ab", /gibst den Auftrag zurück/), /Münzen/);
		assert.equal((await read()).shipOrder, undefined);
		assert.match(await does(p, "tafel ab", /keinen Auftrag/), /Tafel/);
	} finally { await srv.close(); }
});

test("the next stop a passenger can leave at: the one after the bay boarded in while it still lies there, then each on the way, never the destination", () => {
	const t = linerOf(w)!, n = t.stops.length, startOf = (i: number) => { let m = 0; for (let k = 0; k < i; k++) m += t.stayMs + t.legMs[k]!; return m; };
	const base = t.cycleMs * 10, from = t.stops[0]!.room, to = t.stops[3 % n]!.room;
	const lying = nextStop(t, base + 60_000, from, to)!;
	assert.equal(lying.i, 1 % n, "lying in the bay boarded in: the next one");
	assert.equal(lying.inMs, startOf(1) - 60_000);
	const sailing = nextStop(t, base + startOf(1) + t.stayMs + 1_000, from, to)!;
	assert.equal(sailing.i, 2 % n, "past stop 1: stop 2");
	const there = nextStop(t, base + startOf(2) + 1_000, from, to)!;
	assert.deepEqual([there.i, there.inMs], [2 % n, 0], "lying at stop 2 now: leave at once");
	assert.equal(nextStop(t, base + startOf(2) + t.stayMs + 1_000, from, to), null, "the next is the destination itself");
});

test("a passenger can leave the large ship at the next stop on the way instead of sailing to the end", { timeout: 180_000 }, async () => {
	const t = linerOf(w)!, srv = await startServer();
	try {
		const s = srv.stack.space;
		const p = new Player(srv.url);
		assert.equal((await p.post("/api/register", { name: "Ina", password: "geheim-123" })).status, 200);
		const me = (await p.play()).me.charId;
		const read = async () => (await eventually(async () => (await s.readAll({ type: "Character", fields: { charId: me } }))[0], 10_000, me))!.fields as unknown as CharacterFields;
		const c = await read(), here = t.stops.findIndex((x) => x.room === c.room), n = t.stops.length;
		const target = t.stops[(here + 2) % n]!, next = t.stops[(here + 1) % n]!, startOf = (i: number) => { let m = 0; for (let k = 0; k < i; k++) m += t.stayMs + t.legMs[k]!; return m; };
		const at = async (m: number) => { const e = (await s.readAll({ type: "WorldClock" }))[0]!; await s.takeIfExists({ id: e.id }, 0); await s.write({ type: "WorldClock", fields: { ...e.fields, worldAnchorMs: m, realAnchorMs: Date.now() } as never }, null, FOREVER); };
		const base = t.cycleMs * 10;
		await at(base + startOf(here) + 60_000); // it lies here
		await give(s, me, w.currency, w.liner!.fare);
		await does(p, `einschiffen ${target.island}`, /Das Schiff legt ab/);
		assert.equal((await read()).aboard!.from, c.room, "the bay it was boarded in is kept");
		assert.match(await does(p, "ausschiffen nächster", /nächsten Halt/), new RegExp(`beim nächsten Halt aus: ${next.island}`));
		const aboard = (await read()).aboard!;
		assert.equal(aboard.to, next.room);
		assert.equal(aboard.arriveWorldMs, base + startOf((here + 1) % n), "it leaves when the ship lies at that stop");
		assert.equal((await s.readAll({ type: "Passage", fields: { charId: me } }))[0]!.fields.to, next.room, "the landing comes there by itself");
		assert.match(await does(p, "ausschiffen nächster", /Ziel/), /schon dein Ziel/, "the next stop is the destination now");
		await at(aboard.arriveWorldMs + 1000);
		await does(p, "ausschiffen", /kommst in .* an/);
		const landed = await eventually(async () => { const x = await read(); return x.aboard ? undefined : x; }, 10_000, "landed");
		assert.equal(landed!.room, next.room);
	} finally { await srv.close(); }
});

test("the ship runs into its bay and out again instead of appearing and vanishing", () => {
	const t = linerOf(w)!, here = 2, start = (() => { let m = 0; for (let k = 0; k < here; k++) m += t.stayMs + t.legMs[k]!; return m; })(), glide = Math.min(10 * 60_000, t.legMs[here]! / 3);
	assert.deepEqual(shipPlace(t, start + 1000, here), { phase: "lies", away: 0 });
	const leaving = shipPlace(t, start + t.stayMs + glide / 2, here);
	assert.ok(leaving.phase === "leaving" && leaving.away > 0 && leaving.away < 1);
	assert.equal(shipPlace(t, start + t.stayMs + glide + 60_000, here).phase, "away");
	assert.equal(shipPlace(t, start - glide / 4, here).phase, "arriving");
	assert.ok(shipPlace(t, start - glide / 4, here).away < 0.5, "close to the berth just before it lies");
	// it never jumps: the distance changes a little each minute, in and out
	let last = 0;
	for (let m = 0; m <= glide; m += 60_000) { const a = shipPlace(t, start + t.stayMs + m, here).away; assert.ok(a >= last && a - last < 0.35); last = a; }
	// the way out: towards the open edge; water that reaches the edge wins over a longer pond
	const sea = ["~~~~~~~~~~", "~~~~~~~~~~", "~~~~~~~~~~"];
	assert.deepEqual(lane(sea, { x: 3, y: 1, along: "x" }), { sx: 1, sy: 0, dist: 3 + 4 });
	const bay = ["..~~~~~~~~", "..~~~~~~~~", ".......~~~"];
	assert.equal(lane(bay, { x: 3, y: 0, along: "x" }).sx, 1, "the open end, not the shore");
});

test("at a ferry's landing the world's own jetty is everybody's: one sets off there and lands clear of the way out", { timeout: 180_000 }, async () => {
	const srv = await startServer();
	try {
		const s = srv.stack.space, p = new Player(srv.url);
		assert.equal((await p.post("/api/register", { name: "Rudi", password: "geheim-123" })).status, 200);
		const me = (await p.play()).me.charId;
		const own = w.scenery!.filter((x) => x.model === "steg" && x.fixed), islandOf = (room: string) => w.rooms.find((r) => r.roomId === room)!.island;
		assert.deepEqual([...new Set(w.rooms.filter((r) => !r.goal).map((r) => r.island))].filter((i) => !own.some((j) => islandOf(j.room) === i)), [], "every island has one");
		await give(s, me, "ruderboot"); await give(s, me, "netz");
		const e = (await s.take({ type: "Character", fields: { charId: me } }, 5_000))!;
		await s.write({ type: "Character", fields: { ...e.fields, room: "fischerdorf", x: 4, y: 8 } } as never, null, FOREVER);
		await p.until((f) => f.t === "hello" && f.room.roomId === "fischerdorf", 15_000);
		await does(p, "wirf netz", "aus dem Wasser");
		await does(p, "rudere klippenkopf", "am Steg an");
		const c = await eventually(async () => { const x = (await s.readAll({ type: "Character", fields: { charId: me } }))[0]?.fields; return x?.room === "klippenkopf" ? x : null; }, 10_000, "rowed over");
		assert.ok(!inDoorway(w.exits.filter((x) => x.room === "klippenkopf"), c as never), `${c!.x},${c!.y}`);
		await p.leave();
	} finally { await srv.close(); }
});
