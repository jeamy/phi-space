// The common goal (server/engine/commands/goal.ts, docs/vogelinsel-plan-2026-12-31.en.md): given by all from anywhere, freed for good.
import "./test-env.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { FOREVER, type SpaceLike } from "phi-spaces";
import type { ServerFrame } from "../server/gateway.ts";
import { goalTick } from "../server/engine/commands/goal.ts";
import { lakeCells, meadowTick } from "../server/engine/commands/meadow.ts";
import { resolvePrototype, spawn } from "../server/engine/prototypes.ts";
import { loadWorld, walkable } from "../server/engine/world.ts";
import type { GoalView, MeView } from "../shared/frames.ts";
import { baysOf } from "../shared/liner.ts";
import { basePrice, dayOf } from "../shared/tradeship.ts";
import { eventually, Player, startServer } from "./stack.ts";

const all = await loadWorld(), w = { ...all, meadow: { ...all.meadow!, kinds: all.meadow!.kinds.filter((k) => !k.needs.some((n) => n.what === "wild")) } }, d = w.goal!, part = d.parts[0]!;
async function does(p: Player, line: string, text: string | RegExp, ms = 30_000): Promise<string> {
	const from = p.frames.length;
	p.send(line);
	const f = await p.until((f) => f.t === "msg" && (typeof text === "string" ? f.m.text.includes(text) : text.test(f.m.text)), ms, from);
	return (f as Extract<ServerFrame, { t: "msg" }>).m.text;
}
const give = async (s: SpaceLike, at: string, proto: string, n = 1) => { const p = (await eventually(() => resolvePrototype(s, proto), 10_000, proto))!; for (let i = 0; i < n; i++) await spawn(s, null, w, p, { location: at, x: -1, y: -1 }); };

test("the goal's places and things exist, one can give all of it in some days alone, and the large ship does not call there", () => {
	for (const p of d.parts) for (const n of p.needs ?? []) assert.ok(w.prototypes.some((x) => x.key === n.proto) && basePrice(w, n.proto) > 0, n.proto);
	const total = part.needs!.reduce((n, x) => n + x.count, 0);
	assert.ok(total / d.perDay <= 10, `${total} pieces`);
	for (const r of w.rooms.filter((x) => x.goal)) assert.ok([d, ...(d.more ?? [])].some((g) => g.parts.some((p) => p.key === r.goal && p.done)), r.roomId);
	assert.ok(![...baysOf(w.rooms).values()].some((r) => r.goal));
	assert.deepEqual(w.ranks!.map((r) => r.points), [...w.ranks!.map((r) => r.points)].sort((a, b) => a - b));
});

test("many give from anywhere, a day bounded each; full, the fog opens for all and the birds come", { timeout: 300_000 }, async () => {
	const srv = await startServer();
	try {
		const s = srv.stack.space, a = new Player(srv.url), b = new Player(srv.url);
		for (const [p, name] of [[a, "Anna"], [b, "Bert"]] as const) assert.equal((await p.post("/api/register", { name, password: "geheim-123" })).status, 200);
		const me = (await a.play()).me.charId, other = (await b.play()).me.charId, acc = async (id: string) => String((await s.readAll({ type: "Character", fields: { charId: id } }))[0]!.fields.accountId);
		const get = async <T>(p: Player, path: string) => (await (await fetch(`${srv.url}${path}`, { headers: { cookie: p.cookie } })).json()) as T;
		await give(s, me, "treibholz", 40); await give(s, me, "ei", 1); await give(s, other, "tangseil", 5);
		assert.match(await does(a, "ziel", "Kiesstrand"), /Teil 1 von 5: Kiesstrand[\s\S]*Treibholz: 0 von 150/);
		await does(a, "ziel gib ei", "nicht gebraucht");
		await does(a, "ziel gib 99 treibholz", "nur 40");
		assert.match(await does(a, "ziel gib 10 treibholz", "Danke"), /140 Treibholz, 40 Bohle, 30 Tangseil/);
		assert.match(await does(a, "ziel gib alle treibholz", "Danke"), /120 Treibholz.*morgen geht es weiter/);
		assert.equal(await s.count({ type: "Item", fields: { location: me, proto: "treibholz" } }), 10, "what is over the day stays in the pack");
		await does(a, "ziel gib 1 treibholz", "Heute hast du schon 30 Stück");
		await does(b, "ziel gib 5 tangseil", "Danke");
		const goal = await get<GoalView>(a, "/api/ziel"), first = goal.parts[0]!;
		assert.deepEqual([goal.left, first.state, first.needs.map((n) => n.have), first.helpers, goal.parts[1]!.state], [0, "now", [30, 0, 5], [{ name: "Anna", n: 30 }, { name: "Bert", n: 5 }], "later"]);
		const mine = await get<MeView>(a, "/api/ich");
		assert.deepEqual([mine.total, mine.points, mine.rank, mine.next, mine.help.left], [6, [{ label: "Für das gemeinsame Ziel gegeben", n: 6 }], undefined, { name: "Bekannt", missing: 44 }, 20]);
		// closed until it is full
		const move = async (room: string, x: number, y: number) => { const e = (await s.take({ type: "Character", fields: { charId: me } }, 5_000))!; await s.write({ type: "Character", fields: { ...e.fields, room, x, y } } as never, null, FOREVER); await a.until((f) => f.t === "hello" && f.room.roomId === room, 15_000); };
		await move("moewennest", 2, 8);
		await does(a, "go vogelinsel", "noch im Nebel");
		assert.equal(await goalTick(s, w, [], 60_000), 0);
		assert.equal((await meadowTick(s, w, 60_000, () => 0)).came, 0);
		await s.write({ type: "GoalGift", fields: { part: part.key, accountId: "x", name: "Viele", gave: Object.fromEntries(part.needs!.map((n) => [n.proto, n.count])), worth: 1, day: dayOf(Date.now()).day, today: 0 } }, null, FOREVER);
		assert.equal(await goalTick(s, w, [], 60_000), 1);
		assert.equal(await goalTick(s, w, [], 60_000), 0, "once");
		await b.until((f) => f.t === "msg" && f.m.text.includes("Der Nebel im Westen reißt auf"), 10_000);
		await a.until((f) => f.t === "atlas" && !f.atlas.rooms.find((r) => r.roomId === "kiesstrand")!.veiled, 10_000);
		assert.equal((await get<GoalView>(b, "/api/ziel")).parts[0]!.state, "done");
		await does(a, "ziel gib 1 treibholz", "nicht gebraucht");
		a.send("go vogelinsel");
		await a.until((f) => f.t === "hello" && f.room.roomId === "kiesstrand", 15_000);
		let i = 0;
		assert.equal((await meadowTick(s, w, 60_000, () => [0, 0.3 + (i % 7) * 0.05, 0.5][i++ % 3]!)).came, 5, "herons, plover, sandpiper and cormorant");
		assert.match(await does(a, "wiese", "Arten"), /Kiesstrand: 5 von 58 Arten[\s\S]*Hier leben: Flussregenpfeifer/);
		// the second part: closed until it is full, then one walks there from the first, and its birds come, the swimmers onto the lake
		const lake = d.parts[1]!;
		assert.deepEqual((await get<GoalView>(b, "/api/ziel")).parts[1]!.needs.map((n) => [n.name, n.count]), [["Stein", 120], ["Tang", 80], ["Weidensteckling", 30]]);
		await does(a, "go west", "noch im Nebel");
		await s.write({ type: "GoalGift", fields: { part: lake.key, accountId: "x", name: "Viele", gave: Object.fromEntries(lake.needs!.map((n) => [n.proto, n.count])), worth: 1, day: dayOf(Date.now()).day, today: 0 } }, null, FOREVER);
		assert.equal(await goalTick(s, w, [], 60_000), 1);
		await a.until((f) => f.t === "atlas" && !f.atlas.rooms.find((r) => r.roomId === "schilfsee")!.veiled, 10_000);
		a.send("go west");
		await a.until((f) => f.t === "hello" && f.room.roomId === "schilfsee", 15_000);
		for (let k = 0; k < 300 && (await s.count({ type: "Meadow", fields: { room: "schilfsee" } })) < 14; k++) await meadowTick(s, w, 60_000);
		const ground = w.rooms.find((r) => r.roomId === "schilfsee")!.ground, birds = (await s.readAll({ type: "Meadow", fields: { room: "schilfsee" } })).map((e) => e.fields);
		assert.equal(birds.length, 14);
		for (const k of birds) assert.equal(ground[Number(k.y)]![Number(k.x)] === "~", !!w.meadow!.kinds.find((x) => x.key === k.kind)!.swims, String(k.kind));
		assert.equal(new Set(birds.map((k) => `${k.x},${k.y}`)).size, 14, "each in its own place");
		const swan = birds.find((k) => k.kind === "hoeckerschwan")!, stand = lakeCells(w, ground, 3);
		assert.ok(stand.some((c) => c.x === swan.x && c.y === swan.y));
		const shore = (() => { for (let r = 0; r < 4; r++) for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) { const c = { x: Number(swan.x) + x, y: Number(swan.y) + y }; if (walkable(w, ground, c.x, c.y)) return c; } throw new Error("no shore"); })();
		await move("schilfsee", shore.x, shore.y);
		await does(a, "beobachte schwan", "Höckerschwan (Cygnus olor)");
		assert.equal(await acc(other).then((x) => s.count({ type: "Deed", fields: { accountId: x, kind: "ziel" } })), 1);
		await Promise.all([a.leave(), b.leave()]);
	} finally { await srv.close(); }
});
