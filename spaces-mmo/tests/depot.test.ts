// The winter store and the trade ship (docs/handel-plan-2026-12-29.en.md): somebody always buys, and nobody earns by carrying
// goods from the one to the other. The command walk over a week is rust/mmo-engine/tests/engine_walk.rs.
import "./test-env.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import type { SpaceLike } from "phi-spaces";
import type { ServerFrame } from "../server/gateway.ts";
import { resolvePrototype, spawn } from "../server/engine/prototypes.ts";
import { loadWorld } from "../server/engine/world.ts";
import { basePrice, dayOf, nextCall, payFor, wantsAt } from "../shared/tradeship.ts";
import { lotParts } from "../server/engine/commands/trade.ts";
import { eventually, Player, startServer } from "./stack.ts";

const w = await loadWorld(), ship = w.tradeShip!, depot = w.depot!;

test("the days are those of Central Europe, in winter and in summer time", () => {
	const name = new Intl.DateTimeFormat("en-US", { timeZone: "Europe/Berlin", weekday: "short" }), days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
	for (let t = Date.UTC(2026, 0, 1); t < Date.UTC(2031, 0, 1); t += 3600_000) assert.equal(days[dayOf(t).weekday], name.format(t), new Date(t).toISOString());
});

test("the ship calls at every market once a week, each on a day of its own, and seeks other things each week", () => {
	assert.deepEqual(ship.calls.map((c) => c.room).sort(), [...w.market.rooms].sort());
	assert.equal(new Set(ship.calls.map((c) => c.weekday)).size, ship.calls.length);
	const monday = Date.parse("2026-12-28T12:00:00Z");
	assert.deepEqual(ship.calls.map((c) => nextCall(ship, c.room, monday)!.inDays), ship.calls.map((c) => c.weekday));
	// what it is said to seek next Monday is what it seeks then
	const [first] = ship.calls, sunday = monday + 6 * 86_400_000, next = nextCall(ship, first!.room, sunday)!;
	assert.equal(next.inDays, 1);
	assert.equal(next.week, dayOf(sunday + 86_400_000).week);
	for (const c of ship.calls) {
		const seen = new Set<string>();
		for (let week = 0; week < ship.wants.length; week++) { const x = wantsAt(ship, c.room, week); assert.equal(new Set(x).size, ship.wanted); x.forEach((p) => seen.add(p)); }
		assert.equal(seen.size, ship.wants.length);
	}
});

test("the prices of the plan, and halves are carried over", () => {
	const lager = (base: number, n: number, had = 0) => payFor(base, depot.buyShare, depot.fullPieces, depot.lateShare, had, n);
	const schiff = (base: number, n: number, share = 1) => payFor(base, share, ship.fullPieces, ship.lateShare, 0, n);
	assert.deepEqual([basePrice(w, "muschel"), basePrice(w, "kuchen")], [2, 23]);
	assert.deepEqual([lager(2, 100), schiff(2, 100), schiff(2, 100, ship.wantedFactor)], [100, 150, 225]);
	assert.deepEqual([lager(23, 10), schiff(23, 10), schiff(23, 10, ship.wantedFactor)], [115, 230, 345]);
	let sum = 0;
	for (let had = 0; had < 10; had++) sum += lager(1, 1, had);
	assert.equal(sum, lager(1, 10), "one by one brings what all at once does");
});

test("nobody earns by buying in the winter store and selling to the ship, as it is or made into something", () => {
	const cost = (p: string) => Math.ceil(basePrice(w, p) * depot.sellFactor), best = (p: string) => basePrice(w, p) * (ship.wants.includes(p) ? ship.wantedFactor : 1);
	for (const p of w.prototypes) if (basePrice(w, p.key)) assert.ok(cost(p.key) >= best(p.key), p.key);
	for (const p of ship.wants) assert.ok(basePrice(w, p) > 0, `${p}: it has a price`);
	for (const r of w.recipes) {
		// what the store does not sell (a log of a tree one felled) cannot be bought for a profit
		if (r.needs.some((n) => !basePrice(w, n.proto) && n.proto !== "wasserkanne")) continue;
		assert.ok(r.needs.reduce((s, n) => s + cost(n.proto) * n.count, 0) >= best(r.makes) * (r.count ?? 1), r.key);
	}
	for (const k of w.animals!.kinds) if (k.slaughter) assert.ok(cost(k.proto) >= k.slaughter.reduce((s, x) => s + best(x.proto) * x.count, 0), k.key);
});

const give = async (s: SpaceLike, charId: string, proto: string, n: number) => { const p = (await eventually(() => resolvePrototype(s, proto), 10_000, proto))!; for (let i = 0; i < n; i++) await spawn(s, null, w, p, { location: charId, x: -1, y: -1 }); };
const has = (s: SpaceLike, charId: string, proto: string) => s.count({ type: "Item", fields: { location: charId, proto } });
async function does(p: Player, line: string, text: string | RegExp): Promise<string> {
	const from = p.frames.length;
	p.send(line);
	const f = await p.until((f) => f.t === "msg" && (typeof text === "string" ? f.m.text.includes(text) : text.test(f.m.text)), 30_000, from);
	return (f as Extract<ServerFrame, { t: "msg" }>).m.text;
}

test("a great lot hangs in parts that lose nothing", () => {
	for (const [count, price] of [[1, 1], [1, 1000], [10, 15], [50, 140], [51, 10], [100, 150], [100, 2], [7, 300], [3, 1000]] as const) {
		const parts = lotParts(count, price);
		assert.deepEqual([parts.reduce((n, p) => n + p.count, 0), parts.reduce((n, p) => n + p.price, 0)], [count, price]);
		assert.ok(parts.every((p) => p.count >= 1 && p.price >= 1), `${count} for ${price}`);
	}
	assert.equal(lotParts(50, 140).length, 1, "what was one listing before stays one");
});

test("a player sells a hundred shells and buys a sheep; a listing of a hundred hangs for a week", { timeout: 180_000 }, async () => {
	const srv = await startServer();
	try {
		const s = srv.stack.space, p = new Player(srv.url);
		assert.equal((await p.post("/api/register", { name: "Lieferant", password: "geheim-123" })).status, 200);
		const me = (await p.play()).me.charId;
		await give(s, me, "muschel", 200);
		const t0 = Date.now();
		await does(p, "winterlager verkaufe 100 muscheln", "100× Muschel für 100 Münzen");
		console.log(`100 shells sold in ${Date.now() - t0} ms`);
		assert.deepEqual([await has(s, me, "muschel"), await has(s, me, "muenze")], [100, 100]);
		await does(p, "winterlager kaufe schaf", "Schaf für 20 Münzen");
		assert.deepEqual([await has(s, me, "schaf"), await has(s, me, "muenze")], [1, 80]);
		// a hundred for 150 is more than one purchase can move: it hangs in parts, and each can be bought
		await does(p, "markt biete 100 muscheln für 150", "in 2 Teilen");
		const ls = (await s.readAll({ type: "Listing", fields: { seller: me } })).map((e) => e.fields as { count: number; price: number });
		assert.deepEqual(ls.map((l) => [l.count, l.price]), [[50, 75], [50, 75]]);
		const q = new Player(srv.url);
		assert.equal((await q.post("/api/register", { name: "Abnehmerin", password: "geheim-123" })).status, 200);
		const other = (await q.play()).me.charId;
		await give(s, other, "muenze", 150);
		for (let i = 0; i < 2; i++) await does(q, "markt kaufe muscheln", "50× Muschel vom Marktbrett");
		assert.deepEqual([await has(s, other, "muschel"), await has(s, other, "muenze"), await has(s, me, "muenze")], [100, 0, 230]);
		// the bulkiest ware at the most a sale takes fits one transaction
		await give(s, me, "hund", 100);
		await does(p, "winterlager verkaufe alle hunde", "Hund für");
		await q.leave();
		assert.equal(w.market.listMs, 7 * 86_400_000);
		await does(p, "handelsschiff", "Seine Fahrt");
		await p.leave();
	} finally { await srv.close(); }
});
