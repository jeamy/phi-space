// Gardens, step 2 (docs/siedeln.en.md "Gärten", engine/commands/garden.ts): a bed is dug only with a spade and in the
// light; seeds grow in stages when watered and wilt when dry; fog and weeds slow them; a rain barrel gives cans; a
// sponsor tends a bed without owning it; one harvest takes what is ripe exactly once; and a thousand plants growing
// for a world day write the space only at their stage changes and waterings. Part 2: a flower bed takes flowers only and
// there they cross; a crossing is named once by its breeder, a name unique and none the world means; a community bed,
// one per fire, is planted by everyone with an account and tended by all.
import "./test-env.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { FOREVER, type SpaceLike } from "phi-spaces";
import { dayOf } from "../shared/tradeship.ts";
import { advance, barrelWater, crossings, gardenTick, growFactor, mixColor } from "../server/engine/commands/garden.ts";
import { resolvePrototype, spawn } from "../server/engine/prototypes.ts";
import { loadWorld } from "../server/engine/world.ts";
import { patienceOf, readClock } from "../server/engine/clock.ts";
import { initialClock, worldNow } from "../server/engine/worldtime.ts";
import type { BedFields, BedPlant, BuildingFields, ItemFields } from "../server/model.ts";
import type { ServerFrame } from "../server/gateway.ts";
import { eventually, heldCells, lightFire, placeFootprint, Player, startServer, startStack } from "./stack.ts";

const w = await loadWorld();
const g = w.garden!;
const H = 3600_000;

test("garden rules: stages in their times, slower in fog and weeds, wilting when dry or past ripe; the barrel gains a can every few hours", () => {
	const bed = (over: Partial<BedFields> = {}): BedFields => ({ bedId: "b", room: "r", x: 0, y: 0, w: 2, h: 2, owner: "o", ownerName: "O", accountId: "a", beaconId: "f", points: 1, sponsors: [], plants: [], wateredWorldMs: 0, weedy: false, dueWorldMs: 0, untilWorldMs: FOREVER, at: 0, ...over });
	const nelke = g.sorts.find((s) => s.key === "strandnelke")!;
	// watered: seed → sprout, its next date the sprout time (no weeds with this roll)
	const b = bed({ plants: [{ x: 0, y: 0, sort: "strandnelke", stage: 0, dueWorldMs: 6 * H }] });
	assert.equal(advance(g, b, 6 * H, 0, () => 0.9), true);
	assert.deepEqual([b.plants[0]!.stage, b.plants[0]!.dueWorldMs, b.dueWorldMs, b.weedy], [1, 6 * H + nelke.grow[1], 6 * H + nelke.grow[1], false]);
	// before its date nothing changes
	assert.equal(advance(g, b, 7 * H, 0), false);
	// in thick fog (3) and with weeds it grows 2.5 × 1.5 times slower
	assert.equal(growFactor(3, true), 3.75);
	const foggy = bed({ weedy: true, plants: [{ x: 0, y: 0, sort: "strandnelke", stage: 0, dueWorldMs: 0 }] });
	advance(g, foggy, 0, 3, () => 0.9);
	assert.equal(foggy.plants[0]!.dueWorldMs, nelke.grow[1] * 3.75);
	// dry for longer than the thirst: the next stage finds it wilted
	const dry = bed({ wateredWorldMs: 0, plants: [{ x: 0, y: 0, sort: "strandnelke", stage: 1, dueWorldMs: 40 * H }] });
	advance(g, dry, 40 * H, 0);
	assert.equal(dry.plants[0]!.stage, 3);
	assert.equal(dry.dueWorldMs, FOREVER, "a wilted plant has no date");
	// ripe: wilts after its time
	const ripe = bed({ wateredWorldMs: 50 * H, plants: [{ x: 0, y: 0, sort: "strandnelke", stage: 2, dueWorldMs: 50 * H }] });
	advance(g, ripe, 50 * H, 0);
	assert.equal(ripe.plants[0]!.stage, 3);
	// the barrel: one can at first, one more every fill time, never more than it holds
	const barrel = { builtAt: 0 } as BuildingFields;
	assert.deepEqual(barrelWater(g, barrel, 0), { cans: 1, at: 0 });
	assert.deepEqual(barrelWater(g, barrel, g.barrelFillWorldMs * 2 + 5), { cans: 3, at: g.barrelFillWorldMs * 2 });
	assert.equal(barrelWater(g, barrel, g.barrelFillWorldMs * 100).cans, g.barrelCap);
	assert.equal(barrelWater(g, { ...barrel, water: 0, waterAtWorldMs: g.barrelFillWorldMs * 3 } as BuildingFields, g.barrelFillWorldMs * 3 + 1).cans, 0);
});

test("crossing: a ripe flower crosses with another strain beside it, not across a corner, not with its own, never a vegetable", () => {
	const plant = (x: number, y: number, sort: string, stage: BedPlant["stage"] = 2, variety?: string): BedPlant => ({ x, y, sort, stage, dueWorldMs: FOREVER, ...(variety ? { variety: { id: variety, name: "", color: "#ffffff", breeder: "c", breederName: "C" } } : {}) });
	const bed = (plants: BedPlant[]): BedFields => ({ kind: "zier", bedId: "b", room: "r", x: 0, y: 0, w: 2, h: 2, owner: "o", ownerName: "O", accountId: "a", beaconId: "f", points: 1, sponsors: [], plants, wateredWorldMs: 0, weedy: false, dueWorldMs: FOREVER, untilWorldMs: FOREVER, at: 0 });
	const always = () => 0, never = () => 0.99;
	const nelke = plant(0, 0, "strandnelke"), rose = plant(1, 0, "duenenrose");
	let b = bed([nelke, rose]);
	assert.equal(crossings(g, b, [nelke, rose], always).get(nelke), rose);
	assert.equal(crossings(g, b, [nelke, rose], never).size, 0, "at its chance only");
	// across a corner, the same sort, a wilted neighbour, a vegetable: nothing
	const corner = plant(1, 1, "duenenrose"), same = plant(0, 1, "strandnelke"), wilted = plant(1, 0, "duenenrose", 3);
	b = bed([nelke, corner, same]);
	assert.equal(crossings(g, b, [nelke], always).size, 0);
	b = bed([nelke, wilted]);
	assert.equal(crossings(g, b, [nelke], always).size, 0);
	const kohl = plant(1, 0, "strandkohl"), moehre = plant(0, 0, "moehre");
	assert.equal(crossings(g, bed([moehre, kohl]), [moehre, kohl], always).size, 0);
	// a variety of the same sort is another strain
	const bred = plant(1, 0, "strandnelke", 1, "var-1");
	assert.equal(crossings(g, bed([nelke, bred]), [nelke], always).get(nelke), bred);
	// the colour lies between its parents
	const c = mixColor("#000000", "#ffffff", () => 0.5);
	assert.equal(c, "#808080");
});

type P = { p: Player; me: string; name: string };
async function player(url: string, name: string, setupToken?: string): Promise<P> {
	const p = new Player(url);
	assert.equal((await p.post("/api/register", { name, password: "geheim-123", ...(setupToken ? { setupToken } : {}) })).status, 200);
	return { p, me: (await p.play()).me.charId, name };
}
async function does(p: Player, line: string, text: string | RegExp, ms = 30_000): Promise<string> {
	const from = p.frames.length;
	p.send(line);
	const f = await p.until((f) => f.t === "msg" && (typeof text === "string" ? f.m.text.includes(text) : text.test(f.m.text)), ms, from);
	return (f as Extract<ServerFrame, { t: "msg" }>).m.text;
}
async function give(space: SpaceLike, charId: string, proto: string, count: number): Promise<void> {
	const p = (await eventually(() => resolvePrototype(space, proto), 10_000, `prototype ${proto}`))!;
	for (let i = 0; i < count; i++) await spawn(space, null, w, p, { location: charId, x: -1, y: -1 });
}
async function walk(a: P, space: SpaceLike, x: number, y: number): Promise<void> {
	a.p.send(`move ${x} ${y}`);
	await eventually(async () => { const c = (await space.readAll({ type: "Character", fields: { charId: a.me } }))[0]?.fields; return c?.x === x && c?.y === y; }, 40_000, `${a.name} at ${x},${y}`);
}
const pack = async (space: SpaceLike, charId: string, proto: string) => (await space.readAll({ type: "Item", fields: { location: charId, proto } })).length;
/** The owner's bed; one the garden tick is writing right now is not read for that moment, so it is waited for. */
const bedOf = (space: SpaceLike, owner: string) => eventually(async () => (await space.readAll({ type: "Bed" })).map((e) => e.fields as unknown as BedFields).find((b) => b.owner === owner), 15_000, "the bed");
async function clear(space: SpaceLike, cells: Array<[number, number]>): Promise<void> {
	for (const e of await space.readAll({ type: "Item", fields: { location: "graue-bucht" } })) if (cells.some(([x, y]) => e.fields.x === x && e.fields.y === y)) await space.takeIfExists({ id: e.id }, 0);
}

test("a bed with a spade in the light; seeds grow when watered; a sponsor waters without owning; the barrel fills cans; one harvest takes the ripe once", { timeout: 300_000 }, async () => {
	// 0.0001: a world hour is 1.44 s, the thirst (16 h) 23 s, a strandnelke ripe after 24 h, 35 s; faster, one stall of the
	// machine longer than the thirst wilts the whole bed, and nothing ever ripens
	// it lives fast and does not lapse: at 10 000 alone a stall of the machine wilts a bed in seconds and ends it in two minutes
	const srv = await startServer({ worldEnv: { SPACES_MMO_TIME_SCALE: "0.0001", SPACES_MMO_CLOCK_DECAY: "1" }, accountOptions: { setupToken: "t" } });
	try {
		const s = srv.stack.space;
		const boss = await player(srv.url, "Betreiberin", "t"), anna = await player(srv.url, "Gärtnerin"), bert = await player(srv.url, "Bert");
		await walk(anna, s, 16, 11);
		assert.match(await does(anna.p, "umgraben 16 12", "Spaten"), /brauchst du einen Spaten/);
		await give(s, anna.me, "spaten", 1);
		assert.match(await does(anna.p, "umgraben 16 12", /Licht|Feuer/), /gegärtnert wird nur im Licht|kein Feuer|ist aus/);
		await lightFire(s, 600_000, "feuer-bucht");
		// a guest tends as a sponsor, but digs no bed of their own
		const guest = new Player(srv.url);
		assert.equal((await guest.post("/api/guest")).status, 200);
		await guest.play();
		assert.match(await does(guest, "umgraben", "Gäste"), /kein eigenes Beet/);
		let dug = "";
		for (let i = 0; i < 5 && !dug.includes("gräbt"); i++) { await clear(s, [[16, 12], [17, 12], [16, 13], [17, 13]]); dug = await does(anna.p, "umgraben 16 12", /gräbt ein Beet|passt kein Beet/); }
		assert.match(dug, /Gärtnerin gräbt ein Beet um \(2×2\)/);
		// fenced: a hare from the fog would eat a seedling, and the counts below know only harvests (tests/wild.test.ts tests hares)
		const fresh = (await s.take({ type: "Bed" }, 5_000))!;
		await s.write({ type: "Bed", fields: { ...fresh.fields, fenced: true } as never }, null, FOREVER);
		assert.equal((await heldCells(s, "graue-bucht", (of) => of.startsWith("bed-"))).size, 4);
		// the page sees it
		await anna.p.until((f) => f.t === "obj" && f.o.kind === "bed" && f.o.w === 2, 10_000);

		// planting: seeds from the pack, one plant a cell, a full bed takes no more
		assert.match(await does(anna.p, "pflanze strandnelke", "Samen"), /keine Samen/);
		await give(s, anna.me, "samen-strandnelke", 3);
		await give(s, anna.me, "samen-strandkohl", 2);
		// a count: that many of one kind at once, not more than one carries, not more than the bed has cells free
		assert.match(await does(anna.p, "pflanze 4 strandnelken", "trägst nur"), /Du trägst nur 3× Strandnelkensamen/);
		assert.match(await does(anna.p, "pflanze 3 strandnelken", "setzt"), /Gärtnerin setzt 3 Strandnelken ins Beet/);
		assert.equal(await pack(s, anna.me, "samen-strandnelke"), 0);
		assert.match(await does(anna.p, "pflanze 2 kohl", "frei"), /Im Beet ist nur eine Zelle frei, nicht genug für 2 Strandkohlsamen/);
		await does(anna.p, "pflanze kohl", "setzt");
		assert.match(await does(anna.p, "pflanze kohl", "voll"), /Beet ist voll/);
		assert.equal((await bedOf(s, anna.me)).plants.length, 4);
		assert.equal(await pack(s, anna.me, "samen-strandkohl"), 1);

		// the rain barrel beside the bed: one can at first, then empty
		const barrel: BuildingFields = { buildId: "tonne-1", plan: "regentonne", name: "Regentonne", room: "graue-bucht", x: 15, y: 11, w: 1, h: 1, owner: anna.me, ownerName: anna.name, accountId: "x", beaconId: "feuer-bucht", points: 1, by: {}, untilWorldMs: FOREVER, builtAt: worldNow(await readClock(s)) };
		await placeFootprint(s, "graue-bucht", "tonne-1", { x: 15, y: 11 });
		await s.write({ type: "Building", fields: barrel as never }, null, FOREVER);
		assert.match(await does(anna.p, "schöpfe", "Kanne"), /Du füllst eine Kanne Wasser \(noch 0 in der Tonne\)/);
		assert.match(await does(anna.p, "schöpfe", "leer"), /Regentonne ist leer/);

		// someone else may water it (tests/commons.test.ts), but only a sponsor harvests, and owns nothing
		await walk(bert, s, 18, 12);
		await give(s, bert.me, "wasserkanne", 2);
		assert.match(await does(bert.p, "ernte", "Beet von"), /ernten dürfen der Besitzer und seine Paten/);
		assert.match(await does(anna.p, "pate Bert", "Paten"), /macht Bert zum Paten/);
		assert.match(await does(bert.p, "gieße", "gießt"), /Bert gießt das Beet von Gärtnerin/);
		const tended = (await bedOf(s, anna.me))!;
		assert.equal(tended.owner, anna.me, "the bed is still Anna's");
		assert.equal(await pack(s, bert.me, "wasserkanne"), 1);
		// help with another's bed counts for the reputation, but not a can on a bed that is still wet
		const helped = async () => (await s.readAll({ type: "Deed", fields: { kind: "garten" } })).reduce((n, e) => n + Number(e.fields.points), 0);
		assert.equal(await helped(), 0);
		const e = (await s.take({ type: "Bed", fields: { bedId: tended.bedId } }, 5_000))!;
		await s.write({ type: "Bed", fields: { ...e.fields, wateredWorldMs: tended.wateredWorldMs - g.thirstWorldMs * (await patienceOf(s)) * 0.5 } as never }, null, FOREVER);
		await does(bert.p, "gieße", "gießt");
		assert.equal(await helped(), 1);
		await give(s, bert.me, "wasserkanne", 1);

		// it grows: sprouts, then ripe (water it once more on the way, before the thirst runs out)
		// the stages take a day of the second clock (tests/commons.test.ts), here a real one: their dates are brought forward
		const hasten = async () => { const e = (await s.take({ type: "Bed", fields: { bedId: tended.bedId } }, 5_000))!; await s.write({ type: "Bed", fields: { ...e.fields, dueWorldMs: 0, plants: (e.fields.plants as unknown as BedFields["plants"]).map((p) => (p.stage < 2 ? { ...p, dueWorldMs: 0 } : p)) } as never }, null, FOREVER); };
		await hasten();
		await eventually(async () => (await bedOf(s, anna.me)).plants.every((p) => p.stage >= 1), 30_000, "the seeds sprout");
		assert.match(await does(anna.p, "gieße", "gießt"), /Gärtnerin gießt das Beet/);
		await hasten();
		await eventually(async () => (await bedOf(s, anna.me)).plants.some((p) => p.stage === 2), 60_000, `something ripe (stages ${(await bedOf(s, anna.me)).plants.map((p) => p.stage)})`);
		// two harvest at once: what is ripe goes once (whoever comes second finds nothing ripe, or what ripened since)
		const [a, b] = await Promise.all([does(anna.p, "ernte", /erntet|nichts reif/), does(bert.p, "ernte", /erntet|nichts reif/)]);
		assert.ok([a, b].some((t) => /erntet/.test(t)), `${a}\n${b}`);
		const left = (await bedOf(s, anna.me)).plants.length;
		const flowers = (await pack(s, anna.me, "strandnelke")) + (await pack(s, bert.me, "strandnelke")), cabbages = (await pack(s, anna.me, "kohl")) + (await pack(s, bert.me, "kohl"));
		assert.equal((flowers + cabbages / 2) / g.perPlant!, 4 - left, "every harvested plant gave its yield once");
		const seeds = async (proto: string) => (await pack(s, anna.me, proto)) + (await pack(s, bert.me, proto));
		// whichever sort was ripe first: its seeds come with it
		assert.ok((await seeds("samen-strandnelke")) + (await seeds("samen-strandkohl")) >= 1, "and seeds with it");

		// the sponsor's end; afterwards they may not tend it
		assert.match(await does(anna.p, "pate weg Bert", "beendet"), /beendet die Patenschaft von Bert/);
		assert.match(await does(bert.p, "ernte", /Beet von|nichts reif/), /ernten dürfen der Besitzer|nichts reif/);

		// left dry, what still grows wilts; weeding pulls it (long dry by now, and due: thirst waits for people, here a real time)
		const dried = await eventually(async () => (await s.readAll({ type: "Bed" })).find((e) => e.fields.owner === anna.me), 15_000, "the bed");
		await s.takeIfExists({ id: dried!.id }, 0);
		await s.write({ type: "Bed", fields: { ...dried!.fields, wateredWorldMs: -1e15, dueWorldMs: 0, plants: [{ x: Number(dried!.fields.x), y: Number(dried!.fields.y), sort: "strandnelke", stage: 1, dueWorldMs: 0 }] } as never }, null, FOREVER);
		await eventually(async () => (await bedOf(s, anna.me)).plants.some((p) => p.stage === 3), 90_000, "something wilts");
		assert.match(await does(anna.p, "jäte", "jätet"), /welke Pflanze/);
		assert.ok((await bedOf(s, anna.me)).plants.every((p) => p.stage !== 3));
		// giving it up frees the land
		assert.match(await does(anna.p, "beet aufgeben", "wirklich"), /„beet aufgeben ja“/, "asked first: nothing is given up");
		assert.equal(await s.count({ type: "Bed", fields: { accountId: String((await s.readAll({ type: "Character", fields: { charId: anna.me } }))[0]!.fields.accountId) } }) > 0, true);
		const mineBed = await bedOf(s, anna.me);
		assert.match(await does(anna.p, `beet aufgeben ja ${mineBed.x + mineBed.w + 5} ${mineBed.y}`, "näher"), /Geh näher an dein Beet heran|kein Beet/, "a cell where none of hers lies: nothing given up");
		// someone else's bed: a player may not, the operator may, and the owner is told
		await walk(bert, s, mineBed.x - 1, mineBed.y);
		assert.match(await does(bert.p, `beet aufgeben ja ${mineBed.x} ${mineBed.y}`, "Beet"), /Geh näher an dein Beet heran|kein Beet/);
		await walk(boss, s, mineBed.x - 1, mineBed.y + 1);
		const told = anna.p.frames.length;
		assert.match(await does(boss.p, `beet aufgeben ja ${mineBed.x} ${mineBed.y}`, "gibt das"), /Betreiberin gibt das Beet auf/);
		await anna.p.until((f) => f.t === "msg" && f.m.text.includes("Betreiberin hat dein Beet in") && f.m.text.includes("aufgelöst"), 10_000, told);
		assert.equal((await heldCells(s, "graue-bucht", (of) => of.startsWith("bed-"))).size, 0);
	} finally { await srv.close(); }
});

test("a thousand plants grow a world day and are watered twice: the space writes the beds only at their stage changes and waterings", { timeout: 240_000 }, async () => {
	// the space alone and the garden tick here, so its writes are counted where they happen; a clock of its own at 0.0002
	// (a world day is 17 s)
	const stack = await startStack({ worlds: 0 });
	try {
		const s = stack.space;
		await s.write({ type: "WorldClock", fields: initialClock(w.id, 8, Date.now(), 0.0002) as never }, null, FOREVER);
		const clock = await readClock(s), start = worldNow(clock);
		const sorts = ["strandnelke", "strandkohl", "moehre", "duenenrose"];
		// 250 beds of four plants, planted at once (written directly: the light of a fire carries 20, and digging is tested above)
		for (let i = 0; i < 250; i++) {
			const sort = g.sorts.find((x) => x.key === sorts[i % 4])!;
			const plants = [0, 1, 2, 3].map((k) => ({ x: k % 2, y: Math.floor(k / 2), sort: sort.key, stage: 0 as const, dueWorldMs: start + sort.grow[0] }));
			const b: BedFields = { bedId: `bed-scale-${i}`, room: "salzwiesen", x: 0, y: 0, w: 2, h: 2, owner: "o", ownerName: "O", accountId: "a", beaconId: "f", points: 1, sponsors: [], plants, wateredWorldMs: start, weedy: false, dueWorldMs: start + sort.grow[0], untilWorldMs: FOREVER, at: start };
			await s.write({ type: "Bed", fields: b as never }, null, FOREVER);
		}
		// the tick as the world runs it: every 60 world seconds, at least every 100 ms
		let ticks = 0, tickWrites = 0, running = true;
		const ticking = (async () => { while (running) { tickWrites += await gardenTick(s, w); ticks++; await new Promise((ok) => setTimeout(ok, 100)); } })();
		let waterings = 0;
		const water = async () => {
			for (let i = 0; i < 250; i++) {
				const txn = (await s.createTransaction(10_000)).id;
				// by its bedId: every write of a bed is a new entry, and the tick may be writing it right now
				const t = await s.takeIfExists({ type: "Bed", fields: { bedId: `bed-scale-${i}` } }, 5_000, { txn });
				if (!t) { await s.abort(txn); continue; }
				await s.write({ type: "Bed", fields: { ...t.fields, wateredWorldMs: worldNow(clock) } as never }, txn, FOREVER);
				await s.commit(txn);
				waterings++;
			}
		};
		// water at world hour 7 and 15, then let the day run out
		const at = (h: number) => new Promise((ok) => setTimeout(ok, Math.max(0, start + h * H - worldNow(clock)) / clock.rate));
		await at(7); await water();
		await at(15); await water();
		await at(24);
		running = false; await ticking;
		const beds = (await s.readAll({ type: "Bed" })).map((e) => e.fields as unknown as BedFields);
		let stageChanges = 0;
		for (const b of beds) for (const p of b.plants) stageChanges += p.stage;
		// a bed's plants were planted together, so they change together: one write per bed and stage change
		const bedChanges = beds.reduce((n, b) => n + Math.max(...b.plants.map((p) => p.stage)), 0);
		console.log(`[garden] 1000 plants, a world day, ${ticks} ticks: ${tickWrites + waterings} writes of beds (${waterings} waterings, ${tickWrites} by the tick for ${stageChanges} stage changes of plants, ${bedChanges} of beds)`);
		assert.equal(waterings, 500);
		assert.ok(stageChanges >= 1000, "every plant moved on at least once");
		assert.ok(tickWrites <= bedChanges && tickWrites >= beds.length, `the tick wrote each bed once per stage change at most (a late one takes two at once), and at no other time: ${tickWrites} of ${bedChanges}`);
		// and nothing when no date has come: with the clock stopped (dates keep coming while it runs: the next ripe plants
		// wilt), a round writes what was due and the next nothing
		const c = await s.takeIfExists({ type: "WorldClock" }, 5_000);
		await s.write({ type: "WorldClock", fields: { ...c!.fields, paused: true, worldAnchorMs: worldNow(clock) } as never }, null, FOREVER);
		await gardenTick(s, w);
		const quiet = await gardenTick(s, w);
		assert.equal(quiet, 0);
	} finally { await stack.close(); }
});

test("a flower bed takes flowers and they cross; the breeder names the crossing once, the name is unique; a community bed is planted by everyone and tended by all", { timeout: 240_000 }, async () => {
	const srv = await startServer();
	try {
		const s = srv.stack.space;
		const anna = await player(srv.url, "Anna"), bert = await player(srv.url, "Bert");
		await lightFire(s, 600_000, "feuer-bucht");
		await give(s, anna.me, "spaten", 1);
		await give(s, bert.me, "spaten", 1);
		await walk(anna, s, 16, 11);
		let dug = "";
		for (let i = 0; i < 5 && !dug.includes("Zierbeet"); i++) { await clear(s, [[16, 12], [17, 12], [16, 13], [17, 13]]); dug = await does(anna.p, "umgraben zier 16 12", /Zierbeet|passt kein Beet/); }
		assert.match(dug, /Anna gräbt ein Zierbeet um \(2×2\)/);
		const zier = await bedOf(s, anna.me);
		assert.equal(zier.kind, "zier");
		await anna.p.until((f) => f.t === "obj" && f.o.kind === "bed" && f.o.bedKind === "zier" && f.o.name === "Zierbeet", 10_000);
		// flowers only
		await give(s, anna.me, "samen-strandkohl", 1);
		await give(s, anna.me, "samen-strandnelke", 1);
		assert.match(await does(anna.p, "pflanze kohl", "Zierbeet"), /nur Blumen; Strandkohl gehört in ein Gartenbeet/);
		assert.match(await does(anna.p, "pflanze strandnelke", "setzt"), /setzt Strandnelke ins Zierbeet/);

		// four ripe flowers of two sorts side by side (written directly: growing is tested above); each harvest crosses at
		// its chance, so harvest until one did
		const ripen = async () => {
			const e = await eventually(() => s.takeIfExists({ type: "Bed", fields: { bedId: zier.bedId } }, 1_000), 10_000, "the flower bed");
			const b = e!.fields as unknown as BedFields, far = FOREVER - 1;
			b.plants = [[16, 12, "strandnelke"], [17, 12, "duenenrose"], [16, 13, "duenenrose"], [17, 13, "strandnelke"]].map(([x, y, sort]) => ({ x: x as number, y: y as number, sort: sort as string, stage: 2 as const, dueWorldMs: far }));
			b.dueWorldMs = far;
			await s.write({ type: "Bed", fields: b as never }, null, FOREVER);
		};
		const crossed = async () => (await s.readAll({ type: "Item", fields: { location: anna.me } })).map((e) => e.fields as unknown as ItemFields).filter((i) => i.variety);
		for (let i = 0; i < 20 && !(await crossed()).length; i++) { await ripen(); await does(anna.p, "ernte", "erntet das Zierbeet"); }
		const seed = (await crossed())[0]!;
		assert.ok(seed, "a harvest crossed");
		// one harvest may cross more than one flower: keep the first crossing only
		for (const e of await s.readAll({ type: "Item", fields: { location: anna.me } })) if ((e.fields as unknown as ItemFields).variety && (e.fields as unknown as ItemFields).variety!.id !== seed.variety!.id) await s.takeIfExists({ id: e.id }, 0);
		assert.equal(seed.name, "Kreuzungssamen");
		assert.equal(seed.variety!.breeder, anna.me);
		assert.notEqual(seed.variety!.color, g.sorts.find((x) => x.seed === seed.proto)!.color, "a colour of its own");

		// naming: nothing the world means, no command, then once
		assert.match(await does(anna.p, "benenne Kohl", "Namen"), /heißt schon etwas/);
		assert.match(await does(anna.p, "benenne ernte", "Befehl"), /ist ein Befehl/);
		assert.match(await does(anna.p, "benenne abendrot", "nennt"), /Anna nennt die neue Sorte aus (Strandnelke|Dünenrose) „Abendrot“/);
		await eventually(async () => (await crossed()).every((i) => i.variety!.name === "Abendrot" && (i.name === "Abendrot-Samen" || i.name === "Abendrot")), 10_000, "what Anna carries takes the name");
		assert.match(await does(anna.p, "benenne Morgenrot", "unbenannte"), /keine unbenannte Kreuzung/);
		// someone else's crossing may not take a name that is taken
		const p = (await resolvePrototype(s, "samen-duenenrose"))!;
		await spawn(s, null, w, p, { location: bert.me, x: -1, y: -1 }, { name: "Kreuzungssamen", aliases: ["kreuzung"], variety: { id: "var-bert", name: "", color: "#aa3355", breeder: bert.me, breederName: "Bert" } });
		assert.match(await does(bert.p, "benenne Abendrot", "gibt es schon"), /Eine Sorte namens „Abendrot“ gibt es schon/);
		// two crosses carried: a bare name asks which, the pack picks one by its id
		await spawn(s, null, w, p, { location: bert.me, x: -1, y: -1 }, { name: "Kreuzungssamen", aliases: ["kreuzung"], variety: { id: "var-bert2", name: "", color: "#3355aa", breeder: bert.me, breederName: "Bert" } });
		assert.match(await does(bert.p, "benenne Blaustern", "mehrere"), /Du trägst mehrere Kreuzungen; welche\? 1: aus Dünenrose/);
		assert.match(await does(bert.p, "benenne #var-nobody Blaustern", "nicht deine"), /Diese Kreuzung trägst du nicht/);
		assert.match(await does(bert.p, "benenne #var-bert2 Blaustern", "nennt"), /Bert nennt die neue Sorte aus Dünenrose „Blaustern“/);
		await eventually(async () => (await s.readAll({ type: "Item", fields: { location: bert.me } })).map((e) => e.fields as unknown as ItemFields).some((i) => i.variety?.id === "var-bert2" && i.variety.name === "Blaustern") , 10_000, "the second cross named");
		assert.ok((await s.readAll({ type: "Item", fields: { location: bert.me } })).some((e) => (e.fields as unknown as ItemFields).variety?.id === "var-bert" && !(e.fields as unknown as ItemFields).variety!.name), "the first one still unnamed");
		// it grows as itself and keeps its name in the flower it gives
		const e0 = await eventually(() => s.takeIfExists({ type: "Bed", fields: { bedId: zier.bedId } }, 1_000), 10_000, "the flower bed");
		const b0 = e0!.fields as unknown as BedFields;
		b0.plants = [];
		await s.write({ type: "Bed", fields: b0 as never }, null, FOREVER);
		assert.match(await does(anna.p, "pflanze abendrot", "setzt"), /setzt Abendrot ins Zierbeet/);
		const planted = (await bedOf(s, anna.me)).plants[0]!;
		assert.equal(planted.variety?.name, "Abendrot");
		await anna.p.until((f) => f.t === "obj" && f.o.kind === "bed" && f.o.plants?.[0]?.color === planted.variety!.color, 10_000);
		const e1 = await eventually(() => s.takeIfExists({ type: "Bed", fields: { bedId: zier.bedId } }, 1_000), 10_000, "the flower bed");
		const b1 = e1!.fields as unknown as BedFields;
		b1.plants = b1.plants.map((x) => ({ ...x, stage: 2 as const, dueWorldMs: FOREVER - 1 }));
		await s.write({ type: "Bed", fields: b1 as never }, null, FOREVER);
		await does(anna.p, "ernte", "erntet");
		const flower = g.sorts.find((x) => x.key === planted.sort)!.yields.proto;
		assert.ok((await crossed()).some((i) => i.name === "Abendrot" && i.proto === flower), "the flower is an Abendrot");

		// a community bed: one per fire, no one's
		await walk(bert, s, 22, 11);
		let commons = "";
		for (let i = 0; i < 5 && !commons.includes("Gemeinschaftsbeet an"); i++) {
			await clear(s, [19, 20, 21].flatMap((x) => [12, 13, 14].map((y) => [x, y] as [number, number])));
			commons = await does(bert.p, "umgraben gemeinschaft 19 12", /Gemeinschaftsbeet an|passt kein Beet/);
		}
		assert.match(commons, /Bert legt ein Gemeinschaftsbeet an \(3×3\)/);
		assert.match(await does(anna.p, "umgraben gemeinschaft", "Gemeinschaftsbeet"), /liegt schon ein Gemeinschaftsbeet/);
		const commonBed = (await s.readAll({ type: "Bed", fields: { kind: "gemein" } }))[0]!.fields as unknown as BedFields;
		const shown = await does(anna.p, `beet ansehen ${commonBed.x} ${commonBed.y}`, "Gemeinschaftsbeet");
		assert.equal(shown.split("\n").length, 1, "the map's menu shows the one bed, not the room's");
		// Anna plants there (her flower bed is out of reach), a guest may not plant but waters
		await walk(anna, s, 22, 14);
		assert.match(await does(anna.p, "pflanze kohl", "setzt"), /Anna setzt Strandkohl ins Gemeinschaftsbeet/);
		const guest = new Player(srv.url);
		assert.equal((await guest.post("/api/guest")).status, 200);
		const gme = (await guest.play()).me.charId;
		await walk({ p: guest, me: gme, name: "guest" }, s, 22, 12);
		await give(s, gme, "samen-strandnelke", 1);
		await give(s, gme, "wasserkanne", 1);
		assert.match(await does(guest, "pflanze strandnelke", "Gäste"), /pflanzen darf, wer sich registriert hat/);
		assert.match(await does(guest, "gieße", "gießt"), /gießt das Gemeinschaftsbeet/);
		assert.match(await does(guest, "beet", "Gemeinschaftsbeet"), /Gemeinschaftsbeet, angelegt von Bert \(3×3\)/);
		// work at the community bed is a service to the community: it counts for the reputation (engine/deeds.ts)
		assert.match(await does(anna.p, "ruf", /Leuchtfeuer nachgelegt|Dein Ruf/), /Für die Gemeinschaft: 1× am Gemeinschaftsbeet\./);
		assert.match(await does(guest, "ruf", /Leuchtfeuer nachgelegt|Dein Ruf/), /./);
		// a harvest at the community bed takes a part: anyone else at most half and two plants, its digger two thirds
		const ripenCommons = async (n: number) => {
			const e = (await s.readAll({ type: "Bed", fields: { kind: "gemein" } }))[0]!, bed = e.fields as unknown as BedFields, sort = bed.plants[0]!.sort;
			const plants = Array.from({ length: n }, (_, i) => ({ x: bed.x + (i % 3), y: bed.y + Math.floor(i / 3), sort, stage: 2 as const, dueWorldMs: Date.now() + 1e12 }));
			await s.takeIfExists({ id: e.id }, 0);
			// all three have helped today, so all may harvest
			await s.write({ type: "Bed", fields: { ...bed, plants, dueWorldMs: Date.now() + 1e12, helped: { day: dayOf(Date.now()).day, by: [anna.me, bert.me, gme] } } as never }, null, FOREVER);
		};
		const ripeLeft = async () => ((await s.readAll({ type: "Bed", fields: { kind: "gemein" } }))[0]!.fields as unknown as BedFields).plants.filter((p) => p.stage === 2).length;
		await ripenCommons(6);
		await does(anna.p, "ernte", "erntet");
		assert.equal(await ripeLeft(), 4, "anyone else: two of six");
		await anna.p.heard("4 reife Pflanzen bleiben für die anderen");
		await does(guest, "ernte", "erntet");
		assert.equal(await ripeLeft(), 2, "a guest: two of four");
		await walk(bert, s, 22, 13);
		await does(bert.p, "ernte", "erntet");
		assert.equal(await ripeLeft(), 1, "its digger: two thirds of two, at least one");
		await does(anna.p, "ernte", "erntet");
		assert.equal(await ripeLeft(), 0, "a single ripe plant may be taken");
		// it does not count to Bert's beds, and only Bert gives it up
		assert.match(await does(bert.p, "beet aufgeben ja", "gibt das"), /gibt das Gemeinschaftsbeet auf/);
		assert.equal(await s.count({ type: "BedCommons" }), 0, "the fire has room for one again");
	} finally { await srv.close(); }
});

test("a bed is dug under people's feet, and they walk off over it", { timeout: 120_000 }, async () => {
	const srv = await startServer();
	try {
		const s = srv.stack.space;
		const anna = await player(srv.url, "Graeberin"), bert = await player(srv.url, "Steher");
		await lightFire(s, 600_000, "feuer-bucht");
		await give(s, anna.me, "spaten", 1);
		await walk(anna, s, 18, 12);
		await walk(bert, s, 18, 13);
		let dug = "";
		for (let i = 0; i < 5 && !dug.includes("gräbt"); i++) { await clear(s, [[18, 12], [19, 12], [18, 13], [19, 13]]); dug = await does(anna.p, "umgraben 18 12", /gräbt ein Beet|passt kein Beet/); }
		assert.match(dug, /gräbt ein Beet/);
		// over the bed and off it, a cell at a time
		await walk(anna, s, 21, 12);
		await walk(bert, s, 18, 15);
		const c = (await s.readAll({ type: "Character", fields: { charId: anna.me } }))[0]!.fields;
		assert.equal(c.x, 21);
		// from outside the bed stays solid
		assert.match(await does(anna.p, "move 19 12", /geht|steht|kein Weg|Weg/), /./);
		const again = (await s.readAll({ type: "Character", fields: { charId: anna.me } }))[0]!.fields;
		assert.notDeepEqual([again.x, again.y], [19, 12]);
	} finally { await srv.close(); }
});

test("a bed finds the room there is: the cell tapped need not be its corner, and something beside it does not stop it", { timeout: 120_000 }, async () => {
	// Lux, 1 January 2027, at the shipyard: free ground all round, and "Hier passt kein Beet hin: Dort steht schon etwas"
	const srv = await startServer();
	try {
		const s = srv.stack.space, anna = await player(srv.url, "Graeberin");
		await lightFire(s, 600_000, "feuer-bucht");
		await give(s, anna.me, "spaten", 1);
		await walk(anna, s, 18, 14);
		const all: Array<[number, number]> = []; for (let x = 12; x < 23; x++) for (let y = 9; y < 17; y++) all.push([x, y]);
		const gone = async (type: string, fields: Record<string, unknown>) => { for (const e of await s.readAll({ type, fields: fields as never })) await s.takeIfExists({ id: e.id }, 1_000); };
		/** Digs at the cell with `rock` standing there; where the bed lies then, or what was said. */
		const dig = async (x: number, y: number, rock?: { x: number; y: number; w: number; h: number }) => {
			await clear(s, all);
			if (rock) await placeFootprint(s, "graue-bucht", "rock", rock);
			const said = await does(anna.p, `umgraben ${x} ${y}`, /gräbt ein Beet|passt kein Beet/), bed = (await s.readAll({ type: "Bed", fields: { owner: anna.me } }))[0]?.fields as unknown as BedFields | undefined;
			if (bed) { await gone("Bed", { bedId: bed.bedId }); await gone("Footprint", { of: bed.bedId }); }
			await gone("Footprint", { of: "rock" });
			return bed ? { x: bed.x, y: bed.y } : said;
		};
		const covers = (b: unknown, x: number, y: number) => { const r = b as { x: number; y: number }; return typeof b === "object" && x >= r.x && x < r.x + 2 && y >= r.y && y < r.y + 2; };
		assert.deepEqual(await dig(18, 11), { x: 18, y: 11 }, "its corner where one taps, as long as it fits there");
		const moved = await dig(18, 11, { x: 19, y: 11, w: 1, h: 2 });
		assert.ok(covers(moved, 18, 11), `over the cell tapped, away from the rock: ${JSON.stringify(moved)}`);
		const beside = await dig(18, 11, { x: 18, y: 11, w: 1, h: 1 });
		assert.ok(typeof beside === "object" && !covers(beside, 18, 11) && Math.abs(beside.x - 18) <= 3 && Math.abs(beside.y - 11) <= 3, `the cell tapped is taken: right beside it: ${JSON.stringify(beside)}`);
		assert.match(String(await dig(17, 11, { x: 11, y: 5, w: 14, h: 8 })), /Hier passt kein Beet hin: Dort steht schon etwas/, "no room far and wide: it says why");
	} finally { await srv.close(); }
});

test("one's own bed is watered though a stranger's lies within reach too, and the stranger's stays dry", { timeout: 120_000 }, async () => {
	const srv = await startServer();
	try {
		const s = srv.stack.space;
		const anna = await player(srv.url, "Nachbarin"), bert = await player(srv.url, "Giesser");
		const account = async (who: P) => String((await s.readAll({ type: "Character", fields: { charId: who.me } }))[0]!.fields.accountId);
		const bed = async (id: string, owner: P, y: number): Promise<BedFields> => ({ bedId: id, room: "graue-bucht", x: 16, y, w: 2, h: 2, owner: owner.me, ownerName: owner.name, accountId: await account(owner), beaconId: "feuer-bucht", points: 1, sponsors: [], plants: [], wateredWorldMs: 0, weedy: false, dueWorldMs: Number.MAX_SAFE_INTEGER, untilWorldMs: Number.MAX_SAFE_INTEGER, at: Date.now() });
		// the stranger's first: the space hands it out first, and it is two steps behind the figure
		await s.write({ type: "Bed", fields: (await bed("bed-anna", anna, 10)) as never }, null, FOREVER);
		await s.write({ type: "Bed", fields: (await bed("bed-bert", bert, 14)) as never }, null, FOREVER);
		await walk(bert, s, 16, 13);
		await give(s, bert.me, "wasserkanne", 1);
		assert.match(await does(bert.p, "gieße", /gießt|dürfen/), /Giesser gießt das Beet\./);
		const beds = (await s.readAll({ type: "Bed" })).map((e) => e.fields as unknown as BedFields);
		assert.ok(beds.find((b) => b.bedId === "bed-bert")!.wateredWorldMs > 0, "his own bed is watered");
		assert.equal(beds.find((b) => b.bedId === "bed-anna")!.wateredWorldMs, 0, "the stranger's is not");
		// with no bed of his own near, the stranger's names its owner
		await walk(bert, s, 16, 9);
		await give(s, bert.me, "wasserkanne", 1);
		assert.match(await does(bert.p, "gieße", /gießt|dürfen/), /Giesser gießt das Beet von Nachbarin/);
	} finally { await srv.close(); }
});

test("early bloomers rest in the soil, without water, and grow only in spring; under glass always", () => {
	const early = g.sorts.filter((s) => s.spring).map((s) => s.key);
	assert.deepEqual(early, ["tulpe", "narzisse", "krokus", "baerlauch"]);
	const plant = (sort: string, stage: 0 | 1 = 0): BedPlant => ({ x: 0, y: 0, sort, stage, dueWorldMs: 6 * H });
	const bed = (...plants: BedPlant[]): BedFields => ({ bedId: "b", room: "r", x: 0, y: 0, w: 2, h: 2, owner: "o", ownerName: "O", accountId: "a", beaconId: "f", points: 1, sponsors: [], plants, wateredWorldMs: 0, weedy: false, dueWorldMs: 6 * H, untilWorldMs: 1e15, at: 0 }) as unknown as BedFields;
	const a = bed(plant("tulpe"), plant("strandnelke"));
	advance(g, a, 6 * H, 0, () => 0.9, 1, null, 0.2, 500 * H);
	assert.deepEqual(a.plants.map((p) => [p.stage, p.stage ? 0 : p.dueWorldMs]), [[0, 500 * H], [1, 0]], "the tulip waits, the thrift grows");
	advance(g, a, 500 * H, 0, () => 0.9, 1, null, 0.2, null);
	assert.deepEqual(a.plants.map((p) => p.stage), [1, 3], "in spring it sprouts, dry as it is");
	const glass = bed(plant("baerlauch"));
	advance(g, glass, 6 * H, 0, () => 0.9, 1, null, 0.2, null);
	assert.equal(glass.plants[0]!.stage, 1);
});

test("a vegetable garden and a cottage garden besides the beds, one of each: good neighbours and many sorts give more", { timeout: 240_000 }, async () => {
	for (const [a, b] of g.plots!.gemuese.friends) for (const k of [a, b]) assert.equal(g.sorts.find((x) => x.key === k)?.kind, "nutz", k);
	const srv = await startServer();
	try {
		const s = srv.stack.space, p = new Player(srv.url), says = async (line: string, text: string) => { const from = p.frames.length; p.send(line); return ((await p.until((f) => f.t === "msg" && f.m.text.includes(text), 30_000, from)) as Extract<ServerFrame, { t: "msg" }>).m.text; };
		assert.equal((await p.post("/api/register", { name: "Bäuerin", password: "geheim-123" })).status, 200);
		const me = (await p.play()).me.charId;
		await lightFire(s, 3_600_000, "feuer-bucht");
		const give = async (proto: string, n: number) => { const x = (await resolvePrototype(s, proto))!; for (let i = 0; i < n; i++) await spawn(s, null, w, x, { location: me, x: -1, y: -1 }); };
		await give("spaten", 1);
		await says("umgraben bauerngarten", "brauchst du 8 Treibholz");
		// laid by hand, as the command lays it: what one harvest of each gives
		const at = (await eventually(async () => (await s.readAll({ type: "Character", fields: { charId: me } }))[0], 10_000, "the figure"))!.fields as { room: string; x: number; y: number; accountId: string };
		const lay = (kind: "gemuese" | "bauern", plants: string[], ripe: number): BedFields => ({ kind, ...(kind === "bauern" ? { fenced: true } : {}), bedId: `bed-${kind}`, room: at.room, x: at.x + 1, y: at.y, w: 4, h: kind === "bauern" ? 4 : 3, owner: me, ownerName: "Bäuerin", accountId: at.accountId, beaconId: "x", points: 2, sponsors: [], wateredWorldMs: 0, weedy: false, dueWorldMs: FOREVER, untilWorldMs: FOREVER, at: 0,
			plants: plants.map((sort, i) => ({ x: at.x + 1 + (i % 4), y: at.y + Math.floor(i / 4), sort, stage: i < ripe ? 2 : 1, dueWorldMs: FOREVER })) }) as unknown as BedFields;
		await s.write({ type: "Bed", fields: lay("gemuese", ["moehre", "moehre", "strandkohl", "zwiebel"], 3) as never }, null, FOREVER);
		assert.match(await says("ernte", "erntet den Gemüsegarten"), /14 Möhre/, "6 each and one more with the onion beside them");
		await p.heard("Gute Nachbarn (Möhre und Zwiebel): 2 mehr.");
		await give("samen-margerite", 1);
		await says("pflanze margerite", "In den Gemüsegarten kommen Gemüse und Kräuter");
		await says("umgraben gemüsegarten", "Einen Gemüsegarten hast du auf diesen Inseln schon");
		await s.takeIfExists({ type: "Bed", fields: { bedId: "bed-gemuese" } }, 5_000);
		await s.write({ type: "Bed", fields: lay("bauern", ["lavendel", "moehre", "tomate", "pfingstrose", "margerite"], 1) as never }, null, FOREVER);
		await says("ernte", "erntet den Bauerngarten");
		await p.heard("So bunt gefällt es allen (5 Sorten im Bauerngarten): 1 mehr.");
		assert.equal(await s.count({ type: "Item", fields: { location: me, proto: "lavendel" } }), 4);
		await says("pflanze margerite", "setzt Margerite in den Bauerngarten");
	} finally { await srv.close(); }
});
