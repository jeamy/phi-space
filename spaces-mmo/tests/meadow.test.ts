// The meadow's animals (server/engine/commands/meadow.ts, docs/handel-plan-2026-12-29.en.md).
import "./test-env.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { FOREVER, type SpaceLike } from "phi-spaces";
import type { ServerFrame } from "../server/gateway.ts";
import { homeOf, meadowTick, pollinated, weedsLeft } from "../server/engine/commands/meadow.ts";
import { wildTick } from "../server/engine/commands/wild.ts";
import { worldNowOf } from "../server/engine/clock.ts";
import { resolvePrototype, spawn } from "../server/engine/prototypes.ts";
import { loadWorld } from "../server/engine/world.ts";
import type { AnimalFields, BedFields, BuildingFields, DeedFields, FieldFields, MeadowFields, TreeFields } from "../server/model.ts";
import { arrived, eventually, Player, startServer } from "./stack.ts";

const all = await loadWorld();
/** The world without what comes by itself in the wild (tested below), so that each test meets only whom it made a home. */
const w = { ...all, meadow: { ...all.meadow!, kinds: all.meadow!.kinds.filter((k) => !k.needs.some((n) => n.what === "wild")) } }, d = w.meadow!, room = "graue-bucht";
const own = { room, w: 1, h: 1, owner: "c", ownerName: "Uta", accountId: "a", beaconId: "feuer-bucht", points: 1, at: 0 };
const tree = (treeId: string, sort: string, x: number, stage: 0 | 1 | 2 = 2) => ({ ...own, treeId, sort, x, y: 11, stage, dueWorldMs: FOREVER }) as TreeFields;
const bed = (sorts: string[], stage: 0 | 1 | 2 | 3 = 2) => ({ ...own, bedId: "bed", x: 5, y: 14, w: 2, h: 2, sponsors: [], plants: sorts.map((sort, i) => ({ x: 5 + (i % 2), y: 14 + (i >> 1), sort, stage, dueWorldMs: FOREVER })), wateredWorldMs: 0, weedy: false, dueWorldMs: FOREVER, untilWorldMs: FOREVER }) as BedFields;
const building = (plan: string) => ({ ...own, buildId: plan, plan, name: plan, x: 10, y: 14, by: {}, untilWorldMs: FOREVER, builtAt: 0 }) as unknown as BuildingFields;
const none = { beds: [] as BedFields[], trees: [] as TreeFields[], fields: [] as FieldFields[], buildings: [] as BuildingFields[], open: new Set<string>() as ReadonlySet<string> };
const homes = (s: Partial<typeof none>) => d.kinds.filter((k) => homeOf(w, k, room, { ...none, ...s })).map((k) => k.key);

test("each kind settles where it finds what it lives by, and nowhere else", () => {
	assert.deepEqual(homes({}), []);
	const three = ["birke", "birke", "apfelbaum"].map((s, i) => tree(`t${i}`, s, i));
	assert.deepEqual(homes({ trees: three }), ["amsel", "kohlmeise", "buchfink", "admiral", "trauermantel"]);
	assert.deepEqual(homes({ trees: three.map((t) => ({ ...t, stage: 1 as const })) }), [], "young trees are no home yet");
	assert.deepEqual(homes({ trees: three.map((t) => ({ ...t, room: "duenen" })) }), [], "in their own place only");
	const shrubs = [tree("s1", "sanddorn", 1), tree("s2", "kornelkirsche", 2)];
	assert.deepEqual(homes({ trees: shrubs }), ["rotkehlchen"]);
	assert.deepEqual(homes({ trees: shrubs.slice(1), buildings: [building("komposthaufen")] }), ["igel"]);
	assert.deepEqual(homes({ trees: [tree("k", "kopfweide", 1)] }), ["steinkauz"]);
	assert.deepEqual(homes({ beds: [bed(["strandnelke", "strandnelke", "duenenrose", "strandnelke"])] }), ["schmetterling"]);
	assert.deepEqual(homes({ beds: [bed(["strandnelke", "strandnelke"])], buildings: [building("teich")] }), ["frosch", "libelle"]);
	assert.deepEqual(homes({ beds: [bed(["kamille", "minze", "tomate"], 1)] }), ["hummel"]);
	assert.deepEqual(homes({ beds: [bed(["kamille", "minze", "tomate"], 3)] }), [], "wilted plants are none");
	assert.deepEqual(homes({ fields: [{ ...own, fieldId: "f", stage: "brach" } as unknown as FieldFields] }), ["lerche"]);
	for (const k of d.kinds) {
		assert.ok(existsSync(new URL(`../worlds/leuchtfeuer/assets/${k.icon}`, import.meta.url)), k.icon);
		assert.ok(w.nature!.pages.some((p) => ["wiese", "gartenvoegel", "falter", "teichtiere", "mauertiere", "bachtiere", "vogelinsel", "schilfsee", "pilze", "blumen", "wild", "selten"].includes(p.chapter) && p.key === k.key), k.key);
	}
});

test("they only ever help, and their help has a bound", () => {
	assert.deepEqual([pollinated(d, 0), pollinated(d, 9)], [0, d.harvestMost]);
	assert.deepEqual([weedsLeft(d, 0), weedsLeft(d, 9)], [1, 1 - d.weedsMost]);
	for (let n = 0; n < 9; n++) assert.ok(weedsLeft(d, n) > 0 && weedsLeft(d, n) <= 1 && pollinated(d, n) >= 0 && pollinated(d, n) < 1);
});

async function does(p: Player, line: string, text: string | RegExp, ms = 30_000): Promise<string> {
	const from = p.frames.length;
	p.send(line);
	const f = await p.until((f) => f.t === "msg" && (typeof text === "string" ? f.m.text.includes(text) : text.test(f.m.text)), ms, from);
	return (f as Extract<ServerFrame, { t: "msg" }>).m.text;
}
const live = async (s: SpaceLike) => (await s.readAll({ type: "Meadow" })).map((e) => e.fields as unknown as MeadowFields);

test("one comes, is watched and stays; its home gone it leaves only after its time; its makers get a point", { timeout: 240_000 }, async () => {
	const srv = await startServer();
	try {
		const s = srv.stack.space, p = new Player(srv.url), always = () => 0, never = () => 0.999;
		assert.equal((await p.post("/api/register", { name: "Uta", password: "geheim-123" })).status, 200);
		const me = (await p.play()).me.charId, c = (await arrived(s, me))!.fields as unknown as { accountId: string; x: number; y: number };
		const put = (type: string, f: object) => s.write({ type, fields: { ...f, accountId: c.accountId } as never }, null, FOREVER);
		assert.match(await does(p, "wiese", "Arten der Wiese"), /0 von 66 .*\n[\s\S]*Amsel sucht: drei ausgewachsene Bäume\./);
		assert.match(await does(p, "beobachte amsel", "Hier lebt"), /keine Amsel\. Das Tier sucht: drei ausgewachsene Bäume/);
		for (const [i, k] of ["quittenbaum", "nashibaum", "kopfweide"].entries()) await put("Tree", { ...tree(`t${i}`, k, c.x + i, 2), y: c.y + 1 });
		assert.deepEqual(await meadowTick(s, w, 60_000, never), { came: 0, left: 0 });
		assert.equal((await meadowTick(s, w, 60_000, always)).came, 3, "the blackbird, the great tit and, in the willow, the little owl");
		assert.equal((await meadowTick(s, w, 60_000, always)).came, 0, "one of a kind a place");
		assert.equal(new Set((await live(s)).map((m) => `${m.x},${m.y}`)).size, 3, "each on a cell of its own");
		const icons = (p.frames.find((f) => f.t === "hello") as Extract<ServerFrame, { t: "hello" }>).world.icons;
		for (const k of [...d.kinds, ...w.wild!.prey!]) assert.ok(icons.includes(`/assets/${w.id}/${k.icon}`), `the page loads the picture of ${k.key}`);
		const [amsel] = (await live(s)).filter((m) => m.kind === "amsel");
		await p.until((f) => f.t === "obj" && f.o.id === amsel!.meadowId && f.o.friend === true && f.o.animal === "amsel", 10_000);
		assert.equal(((await s.readAll({ type: "Deed", fields: { accountId: c.accountId, kind: "wiese" } }))[0]!.fields as unknown as DeedFields).points, 3);
		assert.match(await does(p, "beobachte die amsel", "zieht einen Wurm"), /^Amsel \(Turdus merula\)\n/);
		await p.until((f) => f.t === "msg" && f.m.text.includes("Neue Seite im Naturbuch: Amsel"), 10_000);
		await does(p, "scheuche amsel", "Verscheuchen lässt sich Wild");
		assert.match(await does(p, "wiese", "Hier leben"), /Hier leben: Amsel, Steinkauz, Kohlmeise\./);
		// the trees gone: it stays for its time, and comes back into its own when there is a home again
		const gone = async (id: string) => { const e = (await s.takeIfExists({ type: "Tree", fields: { treeId: id } }, 5_000))!; return e.fields; };
		const birch = await gone("t0");
		assert.equal((await meadowTick(s, w, 60_000, always)).left, 0);
		assert.ok((await live(s)).find((m) => m.kind === "amsel")!.untilWorldMs);
		await s.write({ type: "Tree", fields: birch as never }, null, FOREVER);
		await meadowTick(s, w, 60_000, always);
		assert.equal((await live(s)).find((m) => m.kind === "amsel")!.untilWorldMs, undefined);
		await gone("t0");
		await meadowTick(s, w, 60_000, always);
		const e = (await s.takeIfExists({ type: "Meadow", fields: { kind: "amsel" } }, 5_000))!;
		await s.write({ type: "Meadow", fields: { ...e.fields, untilWorldMs: 1 } as never }, null, FOREVER);
		assert.equal((await meadowTick(s, w, 60_000, always)).left, 1);
		assert.deepEqual((await live(s)).map((m) => m.kind).sort(), ["kohlmeise", "steinkauz"]);
		await p.leave();
	} finally { await srv.close(); }
});

test("pollinators give now and then one more at the harvest; the little owl keeps the mice away", { timeout: 240_000 }, async () => {
	const srv = await startServer();
	try {
		const s = srv.stack.space, p = new Player(srv.url);
		assert.equal((await p.post("/api/register", { name: "Uta", password: "geheim-123" })).status, 200);
		const me = (await p.play()).me.charId, c = (await arrived(s, me))!.fields as unknown as { accountId: string; x: number; y: number };
		const lives = (kind: string) => s.write({ type: "Meadow", fields: { meadowId: kind, kind, name: kind, room, x: 1, y: 1, at: 0 } }, null, FOREVER);
		await lives("hummel"); await lives("schmetterling"); await lives("steinkauz");
		// forty ripe carrots: two each times perPlant without help, and with a chance of 0.24 each surely some more
		const plants = Array.from({ length: 40 }, (_, i) => ({ x: c.x, y: c.y + 1, sort: "moehre", stage: 2, dueWorldMs: FOREVER, i }));
		await s.write({ type: "Bed", fields: { ...bed([]), x: c.x, y: c.y + 1, owner: me, accountId: c.accountId, plants } as never }, null, FOREVER);
		await does(p, "ernte", "Gut bestäubt (Tagpfauenauge, Hummel)");
		const n = await s.count({ type: "Item", fields: { location: me, proto: "moehre" } });
		const plain = 80 * w.garden!.perPlant!;
		assert.ok(n > plain && n < plain + 30, String(n));
		// a mouse at a full chest in a place with the owl flees
		await s.write({ type: "Building", fields: { ...building("huette"), x: 14, y: 14, w: 2, h: 2 } as never }, null, FOREVER);
		const corn = (await resolvePrototype(s, "weizen"))!;
		for (let i = 0; i < 6; i++) await spawn(s, null, w, corn, { location: "huette", x: -1, y: -1 });
		await s.write({ type: "Animal", fields: { animalId: "maus-1", kind: "maus", name: "Maus", room, x: 13, y: 14, target: "huette", eatsAtWorldMs: 0, at: await worldNowOf(s) } satisfies AnimalFields as never }, null, FOREVER);
		assert.equal((await wildTick(s, w, 60_000, () => 0.999)).ate, 0);
		await p.until((f) => f.t === "msg" && f.m.text.startsWith("Der Steinkauz ruft; die Maus flieht"), 10_000);
		assert.equal(await s.count({ type: "Item", fields: { location: "huette" } }), 6);
		await p.leave();
	} finally { await srv.close(); }
});

test("in the wild: mushrooms are picked, the poisonous ones left, a stag goes again, glow-worms shine only at night; nobody has to make them a home", { timeout: 240_000 }, async () => {
	const srv = await startServer();
	try {
		const s = srv.stack.space, p = new Player(srv.url), m = all.meadow!;
		for (const k of m.kinds) for (const n of k.needs) if (n.what === "wild") for (const r of n.of!) assert.ok(all.rooms.some((x) => x.roomId === r), `${k.key}: ${r}`);
		for (const k of m.kinds.filter((x) => x.pick)) assert.ok(all.prototypes.some((x) => x.key === k.pick!.proto) && /^Essbar/.test(k.hint!), k.key);
		for (const key of ["fliegenpilz", "knollenblaetterpilz", "aronstab", "kuhschelle"]) { const k = m.kinds.find((x) => x.key === key)!; assert.ok(!k.pick && /giftig/i.test(k.hint!), key); }
		// the clock to noon, then to night
		const clockAt = async (hour: number) => { const e = (await s.take({ type: "WorldClock" }, 5_000))!; await s.write({ type: "WorldClock", fields: { ...e.fields, worldAnchorMs: 9 * 24 * 3600_000 + hour * 3600_000, realAnchorMs: Date.now() } } as never, null, FOREVER); };
		// every kind comes that can, each to a cell of its own
		let i = 0;
		const luck = () => [0, (0.07 + Math.floor(i / 3) * 0.13) % 1, 0.5][i++ % 3]!;
		await clockAt(12);
		await meadowTick(s, all, 60_000, luck);
		const there = async () => (await live(s)).map((x) => x.kind);
		assert.ok((await there()).includes("hirsch") && (await there()).includes("fliegenpilz") && !(await there()).includes("gluehwuermchen"), "no glow-worm at noon");
		await clockAt(23);
		await meadowTick(s, all, 60_000, luck);
		const night = (await live(s)).filter((x) => x.kind === "gluehwuermchen");
		assert.equal(night.length, m.kinds.find((k) => k.key === "gluehwuermchen")!.needs[0]!.of!.length);
		await clockAt(12);
		await meadowTick(s, all, 60_000, () => 0.999);
		assert.ok(!(await there()).includes("gluehwuermchen"), "gone with the dark");
		const stag = { kind: "hirsch", name: "Hirsch", room: "koehlerwald", x: 3, y: 9, at: 0 };
		for (const e of await s.readAll({ type: "Meadow", fields: { kind: "hirsch" } })) await s.takeIfExists({ id: e.id }, 0);
		await s.write({ type: "Meadow", fields: { ...stag, meadowId: "stays", untilWorldMs: FOREVER } } as never, null, FOREVER);
		await s.write({ type: "Meadow", fields: { ...stag, meadowId: "goes", room: "klippenpfad", untilWorldMs: 0 } } as never, null, FOREVER);
		await meadowTick(s, all, 60_000, () => 0.999);
		assert.deepEqual((await live(s)).filter((x) => x.kind === "hirsch").map((x) => x.meadowId), ["stays"]);
		i = 0; await meadowTick(s, all, 60_000, luck);
		// one goes mushrooming
		assert.equal((await p.post("/api/register", { name: "Pia", password: "geheim-123" })).status, 200);
		const me = (await p.play()).me.charId, e = (await s.take({ type: "Character", fields: { charId: me } }, 5_000))!;
		const cep = (await live(s)).find((x) => x.kind === "steinpilz")!, agaric = (await live(s)).find((x) => x.kind === "fliegenpilz" && x.room === cep.room) ?? { ...cep, kind: "fliegenpilz", name: "Fliegenpilz", meadowId: "f" };
		if (agaric.meadowId === "f") await s.write({ type: "Meadow", fields: agaric } as never, null, FOREVER);
		await s.write({ type: "Character", fields: { ...e.fields, room: cep.room, x: cep.x, y: cep.y } } as never, null, FOREVER);
		await p.until((f) => f.t === "hello" && f.room.roomId === cep.room, 15_000);
		await does(p, "pilz fliegenpilz", "Giftig! Nur ansehen");
		assert.match(await does(p, "pilz steinpilz", "aus dem Boden"), /2 Steinpilz|2× Steinpilz/);
		await p.heard("Neue Seite im Naturbuch: Steinpilz");
		assert.equal((await live(s)).filter((x) => x.kind === "steinpilz" && x.room === cep.room).length, 0);
		await does(p, "pilz steinpilz", "gerade kein Pilz");
		await p.leave();
	} finally { await srv.close(); }
});
