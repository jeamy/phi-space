// Compost, care for hire, large orders and the village's stock (docs/handel-plan-2026-12-29.en.md steps 2 and 3).
import "./test-env.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { FOREVER, type SpaceLike } from "phi-spaces";
import type { ServerFrame } from "../server/gateway.ts";
import { careOpen, careTick } from "../server/engine/commands/care.ts";
import { compostNow } from "../server/engine/commands/compost.ts";
import { advance, thirstOf } from "../server/engine/commands/garden.ts";
import { feastTick, stockGoal } from "../server/engine/commands/village.ts";
import { decayNowOf, patienceOf, worldNowOf } from "../server/engine/clock.ts";
import { resolvePrototype, spawn } from "../server/engine/prototypes.ts";
import { sweepTick } from "../server/engine/sweep.ts";
import { loadWorld } from "../server/engine/world.ts";
import type { BedFields, BuildingFields, CareFields, DeedFields, FeastFields, VillageStockFields } from "../server/model.ts";
import { basePrice } from "../shared/tradeship.ts";
import { arrived, eventually, placeFootprint, Player, startServer } from "./stack.ts";

const w = await loadWorld(), cd = w.compost!, H = 3600_000, DAY = 24 * H;
const room = "graue-bucht";
async function does(p: Player, line: string, text: string | RegExp, ms = 30_000): Promise<string> {
	const from = p.frames.length;
	p.send(line);
	const f = await p.until((f) => f.t === "msg" && (typeof text === "string" ? f.m.text.includes(text) : text.test(f.m.text)), ms, from);
	return (f as Extract<ServerFrame, { t: "msg" }>).m.text;
}
const give = async (s: SpaceLike, at: string, proto: string, n = 1) => { const p = (await eventually(() => resolvePrototype(s, proto), 10_000, proto))!; for (let i = 0; i < n; i++) await spawn(s, null, w, p, { location: at, x: -1, y: -1 }); };
const has = (s: SpaceLike, at: string, proto: string) => s.count({ type: "Item", fields: { location: at, proto } });
async function person(url: string, s: SpaceLike, name: string) {
	const p = new Player(url);
	assert.equal((await p.post("/api/register", { name, password: "geheim-123" })).status, 200);
	const me = (await p.play()).me.charId, c = (await arrived(s, me))!.fields as unknown as { accountId: string; x: number; y: number };
	return { p, me, acc: c.accountId, x: c.x, y: c.y };
}
async function building(s: SpaceLike, f: Partial<BuildingFields> & Pick<BuildingFields, "buildId" | "plan" | "name" | "x" | "y">): Promise<void> {
	await s.write({ type: "Building", fields: { room, w: 1, h: 1, owner: "o", ownerName: "O", accountId: "a", beaconId: "feuer-bucht", points: 1, by: {}, untilWorldMs: FOREVER, builtAt: 0, ...f } as never }, null, FOREVER);
}

test("a heap ripens its parts one after another, and a new load starts its own time", () => {
	const h = compostNow(cd, { raw: cd.per * 2 + 1, ready: 0, atWorldMs: 0 }, cd.everyWorldMs);
	assert.deepEqual(h, { raw: cd.per + 1, ready: 1, atWorldMs: cd.everyWorldMs });
	assert.deepEqual(compostNow(cd, h, cd.everyWorldMs * 50), { raw: 1, ready: 2, atWorldMs: cd.everyWorldMs * 50 });
	assert.deepEqual(compostNow(cd, undefined, 7), { raw: 0, ready: 0, atWorldMs: 7 });
});

test("compost on a bed: water for twice as long, faster growth", () => {
	const g = w.garden!, plant = () => ({ x: 0, y: 0, sort: "strandkohl", stage: 0 as const, dueWorldMs: 0 });
	const bed = (dung?: number) => ({ plants: [plant()], wateredWorldMs: 0, weedy: false, dueWorldMs: 0, ...(dung ? { dung } : {}) }) as unknown as BedFields;
	const poor = bed(), rich = bed(5), at = g.thirstWorldMs * 1.5;
	advance(g, poor, at, 0, () => 1); advance(g, rich, at, 0, () => 1);
	assert.deepEqual([poor.plants[0]!.stage, rich.plants[0]!.stage], [3, 1], "the poor one dried up");
	assert.equal(thirstOf(g, rich), 2 * thirstOf(g, poor));
	const fresh = bed(); advance(g, fresh, 0, 0, () => 1);
	assert.ok(rich.plants[0]!.dueWorldMs - at < fresh.plants[0]!.dueWorldMs, "it grows on sooner");
});

test("the large orders earn nobody anything with goods from the winter store", () => {
	const cost = (p: string) => Math.ceil(basePrice(w, p) * w.depot!.sellFactor);
	for (const f of w.village!.feasts) {
		const pay = Math.floor(basePrice(w, f.proto) * w.village!.payFactor);
		assert.ok(pay > 0 && cost(f.proto) >= pay, f.key);
		for (const r of w.recipes) if (r.makes === f.proto && !r.needs.some((n) => !basePrice(w, n.proto) && n.proto !== "wasserkanne")) assert.ok(r.needs.reduce((s, n) => s + cost(n.proto) * n.count, 0) >= pay * (r.count ?? 1), `${f.key}: ${r.key}`);
	}
});

test("compost: a heap takes waste from anyone, gives to its owner; the fertiliser goes on a bed; what spoils becomes waste; mowing", { timeout: 180_000 }, async () => {
	const srv = await startServer();
	try {
		const s = srv.stack.space, a = await person(srv.url, s, "Kompostine");
		await building(s, { buildId: "heap", plan: cd.plan, name: "Komposthaufen", x: a.x + 1, y: a.y, accountId: a.acc, owner: a.me, ownerName: "Kompostine" });
		await give(s, a.me, "tang", 5); await give(s, a.me, "kohl", 2);
		await does(a.p, "kompost fülle alle tang", "5 Tang auf den Kompost");
		await does(a.p, "kompost fülle alle kohl", "2 Kohl auf den Kompost");
		assert.deepEqual([await has(s, a.me, "tang"), await has(s, a.me, "kohl")], [0, 0]);
		await does(a.p, "kompost fülle münze", "Auf den Kompost kommen");
		// two pieces' worth of parts, ripe
		const e = (await s.take({ type: "Building", fields: { buildId: "heap" } }, 5_000))!;
		assert.equal((e.fields.compost as { raw: number }).raw, 9);
		await s.write({ type: "Building", fields: { ...e.fields, compost: { raw: 9, ready: 0, atWorldMs: (await worldNowOf(s)) - 2 * cd.everyWorldMs } } as never }, null, FOREVER);
		await does(a.p, "kompost nimm", "2 Superdünger");
		await s.write({ type: "Bed", fields: { bedId: "b1", room, x: a.x, y: a.y + 1, w: 2, h: 2, owner: a.me, ownerName: "Kompostine", accountId: a.acc, beaconId: "feuer-bucht", points: 1, sponsors: [], plants: [{ x: a.x, y: a.y + 1, sort: "moehre", stage: 2, dueWorldMs: FOREVER }], wateredWorldMs: await worldNowOf(s), weedy: true, dueWorldMs: FOREVER, untilWorldMs: FOREVER, at: 0 } as never }, null, FOREVER);
		await does(a.p, "dünge", "auf das Beet von Kompostine");
		await does(a.p, "dünge beet", "noch gut gedüngt");
		await does(a.p, "jäte", "1 Grünabfall");
		await does(a.p, "ernte", `${2 * w.garden!.perPlant! + 1} Möhre`);
		const bed = (await s.readAll({ type: "Bed", fields: { bedId: "b1" } }))[0]!.fields as unknown as BedFields;
		assert.equal(bed.dung, cd.bedPlants - 1);
		// a fish soup past its time
		await give(s, a.me, "huehnchen");
		const m = (await s.takeIfExists({ type: "Item", fields: { location: a.me, proto: "huehnchen" } }, 5_000))!, before = await has(s, a.me, cd.waste);
		await s.write({ type: m.type, types: m.types.slice(1), fields: { ...m.fields, turnsAtMs: 0 } as never }, null, FOREVER);
		await sweepTick(s, w);
		assert.equal(await has(s, a.me, cd.waste), before + 1);
		await a.p.leave();
	} finally { await srv.close(); }
});

/** A yard of `owner`: a hut with a chest, a thirsty bed with something ripe, a hungry coop. */
async function yard(s: SpaceLike, o: { me: string; acc: string; x: number; y: number }, name: string): Promise<void> {
	const own = { owner: o.me, ownerName: name, accountId: o.acc }, now = await worldNowOf(s), kept = await decayNowOf(s);
	await building(s, { buildId: "hut", plan: "huette", name: "Hütte", x: o.x + 3, y: o.y, w: 2, h: 2, ...own });
	await building(s, { buildId: "coop", plan: "huehnerstall", name: "Hühnerstall", x: o.x + 6, y: o.y, w: 2, h: 1, ...own, herd: { kind: "huhn", fedUntilWorldMs: now, atWorldMs: now, goods: 2, bred: 0 } });
	await give(s, "coop", "huhn", 4); await give(s, "hut", "tang", 100); await give(s, "hut", "muschelmesser", 1);
	const g = w.garden!, at = (x: number, stage: 0 | 1 | 2 | 3) => ({ x, y: o.y + 3, sort: "moehre", stage, dueWorldMs: FOREVER });
	await s.write({ type: "Bed", fields: { bedId: "bed", room, x: o.x, y: o.y + 3, w: 2, h: 2, ...own, beaconId: "feuer-bucht", points: 1, sponsors: [], plants: [at(o.x, 2), at(o.x + 1, 1)], wateredWorldMs: now - g.thirstWorldMs * 0.9 * (await patienceOf(s)), weedy: true, dueWorldMs: FOREVER, untilWorldMs: kept + 14 * DAY, at: 0 } as never }, null, FOREVER);
}
const careOf = async (s: SpaceLike) => (await s.readAll({ type: "Care" }))[0]?.fields as unknown as CareFields | undefined;
const setCare = async (s: SpaceLike, f: Partial<CareFields>) => { const e = (await s.take({ type: "Care" }, 5_000))!; await s.write({ type: "Care", fields: { ...e.fields, ...f } as never }, null, FOREVER); };

test("care for hire: one visit looks after everything from the owner's chest, a day is paid once; ending gives the rest back", { timeout: 240_000 }, async () => {
	const srv = await startServer();
	try {
		const s = srv.stack.space, a = await person(srv.url, s, "Urlauberin"), b = await person(srv.url, s, "Pfleger");
		await does(a.p, "pflegeauftrag biete 3 tage für 6", "nichts, was gepflegt");
		await yard(s, a, "Urlauberin");
		await does(a.p, "pflegeauftrag biete 3 tage für 6", "Dafür brauchst du 18 Münzen");
		await give(s, a.me, "muenze", 20);
		await does(a.p, "pflegeauftrag biete 3 tage für 6 schlachte 1 huhn", "Futter kommt aus deinen Truhen");
		const k = (await careOf(s))!;
		assert.deepEqual([k.left, await has(s, k.careId, "muenze"), await has(s, a.me, "muenze"), k.what], [3, 18, 2, "Beete, Tiere, schlachten: 1 Huhn"]);
		await does(a.p, "pflegeauftrag biete 1 tage für 2", "schon einen Pflegeauftrag");
		await does(a.p, "pflegeauftrag nimm 1", "dein eigener");
		await does(b.p, "pflegeauftrag nimm 1", "Du pflegst ab jetzt den Hof von Urlauberin");
		assert.deepEqual(await careOpen(s, w, (await careOf(s))!, null), [room]);
		await does(b.p, "pflegeauftrag arbeite", "Du bekommst 6 Münzen");
		assert.deepEqual(await careOpen(s, w, (await careOf(s))!, null), []);
		assert.equal(await has(s, b.me, "muenze"), 6);
		assert.deepEqual([await has(s, "hut", "moehre"), await has(s, "hut", "ei"), await has(s, "coop", "huhn"), await has(s, "hut", "huehnchen")], [2 * w.garden!.perPlant!, 2, 3, 1]);
		assert.ok((await has(s, "hut", "tang")) < 100, "the feed came from the owner's chest");
		const bed = (await s.readAll({ type: "Bed", fields: { bedId: "bed" } }))[0]!.fields as unknown as BedFields;
		assert.deepEqual([bed.weedy, bed.plants.map((p) => p.stage).sort()], [false, [0, 1]], "picked and sown again");
		await does(b.p, "pflegeauftrag arbeite", "für heute alles getan");
		assert.equal(await has(s, b.me, "muenze"), 6, "a day is paid once");
		await setCare(s, { lastDay: (await decayNowOf(s)) - 2 * DAY });
		await does(b.p, "pflegeauftrag arbeite", "Es bleiben 1 Tag");
		const deeds = (await s.readAll({ type: "Deed" })).map((e) => e.fields as unknown as DeedFields);
		assert.deepEqual([deeds.find((d) => d.kind === "pflege")?.points, deeds.find((d) => d.kind === "lohn")?.points], [4, 4]);
		await does(a.p, "pflegeauftrag ab", "du bekommst 6 Münzen zurück");
		assert.deepEqual([await careOf(s), await has(s, a.me, "muenze"), await has(s, b.me, "muenze")], [undefined, 8, 12], "no coin lost or made");
		await Promise.all([a.p.leave(), b.p.leave()]);
	} finally { await srv.close(); }
});

test("care for hire: a worker who stays away loses it, the helper takes over and does the days, the wage is used up", { timeout: 240_000 }, async () => {
	const srv = await startServer();
	try {
		const s = srv.stack.space, a = await person(srv.url, s, "Urlauberin"), b = await person(srv.url, s, "Pfleger");
		await yard(s, a, "Urlauberin");
		await give(s, a.me, "muenze", 12);
		await does(a.p, "pflegeauftrag biete 2 tage für 6 nur tiere", "Futter kommt aus deinen Truhen");
		await does(b.p, "pflegeauftrag nimm 1", "Du pflegst ab jetzt");
		await setCare(s, { dueWorldMs: 0 });
		// the world worker runs the same job beside this one: whoever comes first
		await eventually(async () => { await careTick(s, w); return !!(await careOf(s))?.helper; }, 20_000, "the helper takes it");
		await eventually(async () => { await careTick(s, w); return (await careOf(s))?.left === 1; }, 20_000, "its first day");
		assert.ok((await has(s, "hut", "ei")) >= 2 && (await has(s, "hut", "tang")) < 100);
		await setCare(s, { lastDay: (await decayNowOf(s)) - 2 * DAY });
		await eventually(async () => { await careTick(s, w); return !(await careOf(s)); }, 20_000, "its last day");
		assert.deepEqual([await has(s, a.me, "muenze"), await has(s, b.me, "muenze"), await has(s, "coop", "huhn")], [0, 0, 4]);
		await Promise.all([a.p.leave(), b.p.leave()]);
	} finally { await srv.close(); }
});

test("a large order is filled by several and thanks them; a full stock brings a festival and more light", { timeout: 240_000 }, async () => {
	const srv = await startServer();
	try {
		const s = srv.stack.space, a = await person(srv.url, s, "Bäckerin"), b = await person(srv.url, s, "Bäcker");
		await eventually(async () => { await feastTick(s, w); return (await s.count({ type: "Feast", fields: { room } })) === 1; }, 20_000, "an order at the board");
		await feastTick(s, w);
		assert.equal(await s.count({ type: "Feast", fields: { room } }), 1, "one a board");
		const e = (await s.take({ type: "Feast", fields: { room } }, 5_000))!, pay = 34;
		await s.write({ type: "Feast", fields: { ...e.fields, proto: "kuchen", name: "Kuchen", count: 10, pay } as never }, null, FOREVER);
		await give(s, a.me, "kuchen", 8); await give(s, b.me, "kuchen", 5);
		await does(a.p, "bestellung liefere alle", "7× Kuchen"); // at most 250 coins a delivery
		await does(b.p, "bestellung liefere alle", "Danke an Bäckerin, Bäcker");
		assert.deepEqual([await has(s, a.me, "muenze"), await has(s, b.me, "muenze"), await has(s, a.me, "kuchen"), await has(s, b.me, "kuchen")], [7 * pay, 3 * pay, 1, 2]);
		const fest = (await s.readAll({ type: "Deed", fields: { kind: "fest" } })).map((x) => (x.fields as unknown as DeedFields).points).sort((x, y) => x - y);
		assert.deepEqual(fest, [6, 14]);
		assert.equal(await s.count({ type: "Feast", fields: { room } }), 0);
		await does(a.p, "vorrat gib treibholz", "Du trägst nichts");
		await does(a.p, "vorrat gib 1 kuchen", "7 % gefüllt");
		// the button „Möhre“ gives a carrot, whatever seeds lie before it in the pack
		await give(s, b.me, "samen-moehre", 3); await give(s, b.me, "moehre", 2);
		await does(b.p, "vorrat gib 1 Möhre", "gefüllt");
		assert.deepEqual([await has(s, b.me, "samen-moehre"), await has(s, b.me, "moehre")], [3, 1]);
		await give(s, b.me, "brot", 100);
		await does(b.p, "vorrat gib alle brot", "Dorffest");
		const v = (await s.readAll({ type: "VillageStock" }))[0]!.fields as unknown as VillageStockFields;
		assert.deepEqual([v.level, v.points, stockGoal(w, 0), stockGoal(w, 1)], [1, 25, 300, 600]);
		assert.ok(v.festUntilWorldMs > (await worldNowOf(s)));
		// who gave what stays with the round that is full
		assert.deepEqual([v.by, v.past!.length, v.past![0]!.level, v.past![0]!.by.map((g) => [g.name, g.gave])], [[], 1, 1, [["Bäcker", { moehre: 1, brot: 100 }], ["Bäckerin", { kuchen: 1 }]]]);
		await give(s, a.me, "kuchen", 1); await does(a.p, "vorrat gib 1 kuchen", "gefüllt");
		await does(a.p, "vorrat", "Gegeben haben: Bäckerin (");
		const seen = await a.p.until((f) => f.t === "trade" && f.trade?.stock?.givers[0]?.gave[0]?.name === "Kuchen" && f.trade.stock.past[0]?.givers.length === 2) as unknown as { trade: { stock: { givers: unknown[] } } };
		assert.ok(!JSON.stringify(seen.trade.stock).includes("accountId"));
		await does(a.p, "vorrat", "Das Dorf feiert");
		await Promise.all([a.p.leave(), b.p.leave()]);
	} finally { await srv.close(); }
});

test("care does no harm and is always paid: winter, a high wage with much to do, bred feed, the leather of cattle, no endless reputation", { timeout: 300_000 }, async () => {
	const srv = await startServer();
	try {
		const s = srv.stack.space, a = await person(srv.url, s, "Urlauberin"), b = await person(srv.url, s, "Pfleger");
		await yard(s, a, "Urlauberin");
		const own = { owner: a.me, ownerName: "Urlauberin", accountId: a.acc }, now = await worldNowOf(s), g = w.garden!;
		// a bed that winter holds: its water lasts from the spring on
		const spring = now + 400 * DAY;
		const e = (await s.take({ type: "Bed", fields: { bedId: "bed" } }, 5_000))!;
		await s.write({ type: "Bed", fields: { ...e.fields, weedy: false, plants: [{ x: a.x, y: a.y + 3, sort: "moehre", stage: 1, dueWorldMs: spring }], wateredWorldMs: spring, dueWorldMs: spring } as never }, null, FOREVER);
		// four more full coops and a pen with a cow, and bees that could eat only a flower its owner bred
		for (let i = 0; i < 4; i++) { await building(s, { buildId: `coop${i}`, plan: "huehnerstall", name: "Hühnerstall", x: a.x + 6, y: a.y + 1 + i, w: 2, h: 1, ...own, herd: { kind: "huhn", fedUntilWorldMs: now, atWorldMs: now, goods: 11, bred: 0 } }); await give(s, `coop${i}`, "huhn", 6); }
		await building(s, { buildId: "pen", plan: "gehege", name: "Gehege", x: a.x + 9, y: a.y, w: 3, h: 3, ...own, herd: { kind: "rind", fedUntilWorldMs: now + 9 * DAY * (await patienceOf(s)), atWorldMs: now, goods: 8, bred: 0 } });
		await give(s, "pen", "rind", 3); // a house holds three yields an animal at most
		await building(s, { buildId: "hive", plan: "bienenstock", name: "Bienenstock", x: a.x + 9, y: a.y + 4, ...own, herd: { kind: "biene", fedUntilWorldMs: now, atWorldMs: now, goods: 0, bred: 0 } });
		await give(s, "hive", "bienenvolk", 1); await give(s, "hut", "strandnelke", 1); await give(s, "hut", "tang", 40);
		const f = (await s.take({ type: "Item", fields: { location: "hut", proto: "strandnelke" } }, 5_000))!;
		await s.write({ type: f.type, types: f.types.slice(1), fields: { ...f.fields, variety: { id: "v1", name: "Abendrot", color: "#aa3355", breeder: a.me, breederName: "Urlauberin" } } as never }, null, FOREVER);
		await give(s, a.me, "muenze", 200);
		await does(a.p, "pflegeauftrag biete 1 tage für 200", "Futter kommt aus deinen Truhen");
		await does(b.p, "pflegeauftrag nimm 1", "Du pflegst ab jetzt");
		await does(b.p, "pflegeauftrag lohn", "Erst");
		await does(b.p, "pflegeauftrag arbeite", "Du bekommst 200 Münzen");
		assert.deepEqual([await has(s, a.me, "muenze"), await has(s, b.me, "muenze"), await careOf(s)], [0, 200, undefined]);
		assert.equal(await has(s, "hut", "strandnelke"), 1, "the bred flower is no feed");
		assert.equal(await has(s, "hut", "leder"), 2, "eight pots of milk: two pieces of leather");
		const bed = (await s.readAll({ type: "Bed", fields: { bedId: "bed" } }))[0]!.fields as unknown as BedFields;
		assert.equal(bed.wateredWorldMs, spring, "water given in winter does not take the spring's away");
		advance(g, bed, spring, 0, () => 1);
		assert.equal(bed.plants[0]!.stage, 2);
		// contract after contract the same day: the wage each time, the reputation up to the day's most
		for (let i = 0; i < 11; i++) {
			await give(s, a.me, "muenze", 1);
			await does(a.p, "pflegeauftrag biete 1 tage für 1", "Futter kommt aus deinen Truhen");
			await does(b.p, "pflegeauftrag nimm 1", "Du pflegst ab jetzt");
			await does(b.p, "pflegeauftrag arbeite", "Du bekommst 1 Münze");
		}
		const deeds = (await s.readAll({ type: "Deed" })).map((x) => x.fields as unknown as DeedFields);
		assert.deepEqual([deeds.find((d) => d.kind === "pflege")!.points, deeds.find((d) => d.kind === "lohn")!.points], [20, 20]);
		await Promise.all([a.p.leave(), b.p.leave()]);
	} finally { await srv.close(); }
});

test("one gift may fill the stock more than once; what spoils at a figure of the game or on the ground is gone", { timeout: 180_000 }, async () => {
	const srv = await startServer();
	try {
		const s = srv.stack.space, a = await person(srv.url, s, "Köchin");
		await give(s, a.me, "festessen", 20); // 1100 worth: the first stock 300, the second 600
		await does(a.p, "vorrat gib alle festessen", "Dorffest");
		const v = (await s.readAll({ type: "VillageStock" }))[0]!.fields as unknown as VillageStockFields;
		assert.deepEqual([v.level, v.points], [2, 200]);
		for (const at of ["npc-kalle", room, a.me]) await give(s, at, "huehnchen");
		for (const m of await s.readAll({ type: "Item", fields: { proto: "huehnchen" } })) { const t = (await s.take({ id: m.id }, 5_000))!; await s.write({ type: t.type, types: t.types.slice(1), fields: { ...t.fields, turnsAtMs: 0 } as never }, null, FOREVER); }
		await sweepTick(s, w);
		await eventually(async () => (await s.count({ type: "Item", fields: { proto: "huehnchen" } })) === 0, 20_000, "all spoiled");
		assert.deepEqual([await has(s, "npc-kalle", cd.waste), await has(s, room, cd.waste), await has(s, a.me, cd.waste)], [0, 0, 1]);
		await a.p.leave();
	} finally { await srv.close(); }
});
