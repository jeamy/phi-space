// What a finger means on the map (client/cellActions.ts) and the way a tap walks (client/walk.ts nextStep).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { toEnglish } from "../client/i18n/index.ts";
import { gridScale, useGridScale } from "../shared/rules.ts";
import type { WorldDef } from "../shared/world-def.ts";
import { answersIn, cellAbout, cellEntries, commonsLabel, fieldLabel, hereEntries, itemEntries, tapTarget } from "../client/cellActions.ts";
import { nextStep } from "../client/walk.ts";
import { sentences } from "../client/sentences.ts";
import type { CharView, ObjView } from "../server/gateway.ts";

const char = (charId: string, name: string, x: number, y: number) => ({ charId, name, x, y }) as CharView;
const obj = (o: Partial<ObjView> & { id: string; kind: ObjView["kind"]; x: number; y: number }) => ({ name: o.id, location: "r", ...o }) as ObjView;
const me = char("me", "Mira", 5, 5);
const chars = new Map([["me", me], ["o", char("o", "Ines", 8, 5)]]);
const objs = new Map([
	["hut", obj({ id: "hut", kind: "building", name: "Hütte", owner: "Mira", ownerId: "me", plan: "huette", x: 10, y: 10, w: 3, h: 2 })],
	["wood", obj({ id: "wood", kind: "item", name: "Treibholz", x: 2, y: 2 })],
	["door", obj({ id: "door", kind: "exit", name: "ost", x: 23, y: 8 })],
]);
const input = { chars, objs, self: me, room: "r", me: "me", plans: [], guest: false, fuel: undefined, onPlans: () => {} };

test("a tap opens what stands on that cell; the cell beside it stays free ground to walk to", () => {
	assert.deepEqual(tapTarget({ x: 11, y: 11 }, chars, objs, "r", "me"), { x: 11, y: 11 });
	assert.deepEqual(tapTarget({ x: 8, y: 5 }, chars, objs, "r", "me"), { x: 8, y: 5 });
	assert.equal(tapTarget({ x: 7, y: 5 }, chars, objs, "r", "me"), null);
	assert.equal(tapTarget({ x: 16, y: 3 }, chars, objs, "r", "me"), null);
	assert.deepEqual(tapTarget({ x: 5, y: 5 }, chars, objs, "r", "me"), { x: 5, y: 5 });
});

test("a figure that offers a trade has accept and decline first (a tap on its speech bubble opens this menu)", () => {
	const offersIn = [{ fromName: "Ines", giveNames: ["Münze"], want: [{ name: "Muschel", count: 1 }] }];
	const lines = cellEntries({ ...input, offersIn, at: { x: 8, y: 5 } });
	assert.deepEqual(lines.slice(0, 2).map((e) => e.line), ["accept Ines", "decline Ines"]);
	assert.equal(lines[0]!.label, "accept Ines – 1 Münze für 1 Muschel");
	assert.ok(!cellEntries({ ...input, at: { x: 8, y: 5 } }).some((e) => e.line.startsWith("accept")), "no offer, no accept");
	assert.ok(!cellEntries({ ...input, offersIn: [{ ...offersIn[0]!, fromName: "Bente" }], at: { x: 8, y: 5 } }).some((e) => e.line.startsWith("accept")), "only the one who offered");
});

test("an exit under the finger is walked to, not taken for what stands beside it", () => {
	const near = new Map([...chars, ["b", char("b", "Bo", 22, 8)]]);
	assert.equal(tapTarget({ x: 23, y: 8 }, near, objs, "r", "me"), null);
});

test("the entries of a building cover its whole area", () => {
	const labels = cellEntries({ ...input, at: { x: 12, y: 11 } }).map((e) => e.label);
	assert.ok(labels.includes("Hütte von Mira ansehen"));
	assert.ok(!labels.includes("Bauen …"));
});

test("a free cell offers the walk and building", () => {
	const plan = [{ key: "huette", name: "Hütte", w: 3, h: 2, needs: "", work: 1 }] as never;
	let asked = false;
	const es = cellEntries({ ...input, plans: plan, at: { x: 16, y: 3 }, onPlans: () => { asked = true; } });
	assert.ok(es.some((e) => e.line === "move 16 3"));
	es.find((e) => e.label === "Bauen …")!.run!();
	assert.ok(asked);
});

test("the sheet's head names the thing and finds its help", () => {
	assert.deepEqual(cellAbout({ x: 10, y: 10 }, chars, objs, "r"), { title: "Hütte von Mira", article: "help.game.build" });
	assert.equal(cellAbout({ x: 8, y: 5 }, chars, objs, "r").title, "Ines");
	assert.deepEqual(cellAbout({ x: 1, y: 1 }, new Map(), new Map([["a", obj({ id: "a", kind: "animal", animal: "amsel", friend: true, name: "Amsel", x: 1, y: 1 })]]), "r", { amsel: "Turdus merula" }), { title: "Amsel", article: "help.game.nature#meadow", latin: "Turdus merula", lives: "Lebt hier in Freiheit: nur beobachten, nicht fangen." });
	assert.deepEqual(cellAbout({ x: 1, y: 1 }, new Map(), new Map([["c", obj({ id: "c", kind: "building", name: "Hühnerstall", owner: "Mira", plan: "huehnerstall", herd: "huhn", x: 1, y: 1, w: 2, h: 1 })]]), "r"), { lives: "Hier leben Hühner.", title: "Hühnerstall von Mira", article: "help.game.animals#house" }, "who sees hens learns that they are");
	const stone = new Map([["s", obj({ id: "s", kind: "scenery", name: "Hoher Stein", desc: "Ein aufrechter Stein.", x: 3, y: 3 })]]);
	assert.deepEqual(cellAbout({ x: 3, y: 3 }, chars, stone, "r"), { title: "Hoher Stein", desc: "Ein aufrechter Stein." }, "scenery tells what it is, no general article");
});

test("the way goes around what stands in it, and none is none", () => {
	const wall = (x: number, y: number) => x >= 0 && y >= 0 && x < 5 && y < 5 && !(x === 2 && y < 4);
	assert.deepEqual(nextStep(wall, { x: 0, y: 0 }, { x: 4, y: 0 }), [0, 1]);
	assert.equal(nextStep(wall, { x: 1, y: 1 }, { x: 1, y: 1 }), null);
	const closed = (x: number, y: number) => x >= 0 && y >= 0 && x < 5 && y < 5 && x !== 2;
	assert.equal(nextStep(closed, { x: 0, y: 0 }, { x: 4, y: 0 }), null);
});

test("a carried thing shows what it can do here and now, nothing it cannot", () => {
	const uses = { recipes: [{ key: "tangseil", name: "Tangseil", needs: [{ name: "Tang", count: 3 }] }, { key: "tuch", name: "Tuch", needs: [{ name: "Wolle", count: 3 }], tool: "Spindel", at: "webstuhl" }], feed: { huhn: ["Hafer"] }, offerings: ["Perle"], flowers: [], chests: ["huette"], stores: [], steps: [] };
	const pack = (n: string, k: number) => Array.from({ length: k }, (_, i): [string, ObjView] => [`${n}${i}`, obj({ id: `${n}${i}`, kind: "item", name: n, location: "me", x: 0, y: 0 })]);
	// alone in the room: whom to give or offer to is the business of the cases with people below
	const at = (...more: Array<[string, ObjView]>) => ({ ...input, chars: new Map([["me", me]]), objs: new Map<string, ObjView>(more) });
	const lines = (n: string, i: ReturnType<typeof at>) => itemEntries(n, i, uses, { fuels: ["Treibholz"] }).map((e) => e.line);
	assert.deepEqual(lines("Hafer", at(...pack("Hafer", 1))), [], "far from everything: only laying down and looking");
	assert.deepEqual(lines("Tang", at(...pack("Tang", 2))), [], "two of three");
	assert.deepEqual(lines("Tang", at(...pack("Tang", 3))), ["craft tangseil"]);
	// something to eat says so, first, with how long it keeps one sated
	const eat = itemEntries("Brot", at(...pack("Brot", 1)), { ...uses, foods: { Brot: 12 } }, { fuels: [] });
	assert.deepEqual(eat.map((e) => e.line), ["iss Brot"]);
	assert.match(eat[0]!.label, /Essen \(satt 12 Std\./);
	assert.deepEqual(lines("Brot", at(...pack("Brot", 1))), [], "a world without foods offers no eating");
	const coop: [string, ObjView] = ["c", obj({ id: "c", kind: "building", name: "Hühnerstall", plan: "huehnerstall", herd: "huhn", x: 6, y: 5, w: 2, h: 1 })];
	assert.ok(lines("Hafer", at(coop, ...pack("Hafer", 1))).includes("füttere Hafer @6,5"), "a day's feed at this coop");
	assert.ok(itemEntries("Hafer", at(coop, ...pack("Hafer", 1)), uses, { fuels: [] }).some((e) => e.label === "Hafer verfüttern (Hühner)"), "it says who eats");
	assert.ok(!lines("Stein", at(coop, ...pack("Stein", 1))).includes("füttere Stein"));
	const site: [string, ObjView] = ["s", obj({ id: "s", kind: "site", name: "Hütte", ownerId: "me", missing: "2 Treibholz, 5 Arbeit", x: 6, y: 5, w: 2, h: 2 })];
	assert.ok(lines("Treibholz", at(site, ...pack("Treibholz", 1))).includes("liefere Treibholz @6,5"));
	assert.ok(!lines("Tang", at(site, ...pack("Tangseil", 1), ...pack("Tang", 1))).includes("liefere Tangseil"), "Tang is not the Tangseil");
	const fire: [string, ObjView] = ["b", obj({ id: "b", kind: "beacon", name: "Leuchtfeuer", x: 6, y: 5 })];
	assert.ok(lines("Treibholz", at(fire, ...pack("Treibholz", 1))).includes("put Treibholz in Leuchtfeuer"));
	// a log is driftwood to the fire and to a recipe; a tree's seed and an axe say what they are for
	assert.ok(lines("Scheit", at(fire, ...pack("Scheit", 1))).includes("put Scheit in Leuchtfeuer"));
	const planks = { ...uses, recipes: [{ key: "bohle", name: "Bohle", needs: [{ name: "Treibholz", count: 2 }] }] };
	assert.deepEqual(itemEntries("Scheit", at(...pack("Scheit", 2)), planks, { fuels: [] }).map((e) => e.line), ["craft bohle"]);
	assert.deepEqual(lines("Birkensamen", at(...pack("Birkensamen", 1))), ["pflanze birkensamen"]);
	assert.deepEqual(lines("Axt", at(...pack("Axt", 1))), ["fälle"]);
	const ines = new Map([["me", me], ["o", char("o", "Ines", 6, 5)]]);
	assert.deepEqual(itemEntries("Hafer", { ...at(...pack("Hafer", 1)), chars: ines, offer: () => {} }, uses, { fuels: [], market: () => {} }).map((e) => e.line), ["give Hafer an Ines", "#offer Ines", "#sell"]);
	assert.deepEqual(itemEntries("Hafer", { ...at(...pack("Hafer", 1)), chars: ines, guest: true }, uses, { fuels: [] }), [], "a guest gives nothing");
	// anyone in the room, not only beside one: the nearest first
	const far = new Map([["me", me], ["f", char("f", "Fern", 18, 12)], ["o", char("o", "Ines", 6, 5)]]);
	assert.deepEqual(itemEntries("Hafer", { ...at(...pack("Hafer", 1)), chars: far, offer: () => {} }, uses, { fuels: [] }).map((e) => e.line), ["give Hafer an Ines", "#offer Ines", "give Hafer an Fern", "#offer Fern"]);
	// registered players only: no guest, no NPC, no settler
	const crowd = new Map<string, CharView>([["me", me], ["o", char("o", "Ines", 6, 5)], ["g", { ...char("g", "Gast-12", 6, 6), guest: true }], ["n", char("npc-marta", "Marta", 7, 5)], ["a", { ...char("x", "Hark", 7, 6), ai: true }], ["s", { ...char("npc-siedler-1", "Ole", 7, 7), settler: true }]]);
	assert.deepEqual(itemEntries("Hafer", { ...at(...pack("Hafer", 1)), chars: crowd, offer: () => {} }, uses, { fuels: [] }).map((e) => e.line), ["give Hafer an Ines", "#offer Ines"]);
});

test("a bed offers only the seeds that grow in it: flowers anywhere, vegetables not in the flower bed, a field's seed never", () => {
	const beds = { flowers: ["Strandnelkensamen"], plants: ["Strandkohlsamen"], field: ["Rübensamen", "Leinsamen", "Weizen"] };
	const carried = ["Strandnelkensamen", "Strandkohlsamen", "Rübensamen", "Leinsamen", "Abendrot-Samen", "Weizen", "Muschel"].map((n): [string, ObjView] => [n, obj({ id: n, kind: "item", name: n, location: "me", x: 0, y: 0 })]);
	const lines = (bedKind: ObjView["bedKind"], b?: typeof beds) => cellEntries({ ...input, beds: b, at: { x: 6, y: 5 }, objs: new Map<string, ObjView>([["b", obj({ id: "b", kind: "bed", name: "Beet", ownerId: "me", owner: "Mira", bedKind, plants: [], x: 6, y: 5, w: 2, h: 2 })], ...carried]) }).map((e) => e.line).filter((l) => l.startsWith("pflanze"));
	assert.deepEqual(lines(undefined, beds), ["pflanze Strandnelkensamen @6,5", "pflanze Strandkohlsamen @6,5", "pflanze Abendrot-Samen @6,5"]);
	assert.deepEqual(lines("zier", beds), ["pflanze Strandnelkensamen @6,5", "pflanze Abendrot-Samen @6,5"], "the flower bed takes flowers and their crossings");
	assert.deepEqual(lines("gemein", beds), ["pflanze Strandnelkensamen @6,5", "pflanze Strandkohlsamen @6,5", "pflanze Abendrot-Samen @6,5"]);
	assert.ok(lines("zier").includes("pflanze Rübensamen @6,5"), "without the world's list every seed is offered");
});

test("an own fallow field offers what one carries to sow", () => {
	const field = (more: Array<[string, ObjView]>) => new Map<string, ObjView>([["f", obj({ id: "f", kind: "field", ownerId: "me", owner: "Mira", fieldStage: "brach", x: 6, y: 5, w: 4, h: 4 })], ...more]);
	const lines = (o: Map<string, ObjView>) => cellEntries({ ...input, at: { x: 6, y: 5 }, objs: o }).map((e) => e.line);
	assert.ok(lines(field([])).includes("bestelle @6,5"));
	const carried = lines(field([["h", obj({ id: "h", kind: "item", name: "Hafer", location: "me", x: 0, y: 0 })], ["l", obj({ id: "l", kind: "item", name: "Leinsamen", location: "me", x: 0, y: 0 })]]));
	assert.ok(carried.includes("bestelle hafer @6,5") && carried.includes("bestelle flachs @6,5") && !carried.includes("bestelle @6,5"));
});

test("the bar offers a field once, for the cell one stands on, not for every cell around", () => {
	const spade = new Map([...objs, ["spade", obj({ id: "spade", kind: "item", name: "Spaten", location: "me", x: -1, y: -1 })]]);
	const lines = hereEntries({ chars, objs: spade, self: me, room: "r", me: "me", plans: [], guest: false, fuel: undefined }).map((e) => e.line).filter((l) => l.startsWith("flur anlegen"));
	assert.deepEqual(lines, ["flur anlegen"], "on one's own cell, which may be a way, the field lies beside the figure");
});

test("the bar offers a tree's seed once, not for every free cell around", () => {
	const both = new Map([...objs, ["spade", obj({ id: "spade", kind: "item", name: "Spaten", location: "me", x: -1, y: -1 })], ["weide", obj({ id: "weide", kind: "item", name: "Weidensteckling", location: "me", x: -1, y: -1 })]]);
	const trees = hereEntries({ chars, objs: both, self: me, room: "r", me: "me", plans: [], guest: false, fuel: undefined }).filter((e) => e.line.startsWith("pflanze"));
	assert.deepEqual(trees.map((e) => [e.label, e.line]), [["Weidensteckling pflanzen (ein Baum, neben dir)", "pflanze weidensteckling"]]);
	// the menu of one cell keeps its cell
	assert.ok(cellEntries({ ...input, objs: both, at: { x: 6, y: 6 } }).some((e) => e.line === "pflanze weidensteckling 6 6"));
});

test("a long text falls into sentences, an abbreviation does not end one", () => {
	assert.deepEqual(sentences("Eins, z. B. dies. Zwei „look“. Drei."), ["Eins, z. B. dies.", "Zwei „look“.", "Drei."]);
});

test("feeding is offered at a coop only while animals live in it", () => {
	const coop = (herd?: string) => new Map<string, ObjView>([["c", obj({ id: "c", kind: "building", name: "Hühnerstall", plan: "huehnerstall", ownerId: "thees", ...(herd ? { herd } : {}), x: 6, y: 5, w: 2, h: 1 })]]);
	const lines = (o: Map<string, ObjView>) => cellEntries({ ...input, at: { x: 6, y: 5 }, objs: o }).map((e) => e.line);
	const labels = (o: Map<string, ObjView>) => cellEntries({ ...input, at: { x: 6, y: 5 }, objs: o }).map((e) => e.label);
	assert.equal(labels(coop("huhn")).filter((l) => /ansehen/.test(l)).length, 1, "one way to look at a coop, not two with different answers");
	assert.ok(lines(coop("huhn")).includes("stall @6,5") && lines(coop()).includes("stall @6,5"));
	assert.ok(lines(coop("huhn")).includes("füttere @6,5"));
	assert.ok(!lines(coop()).includes("füttere @6,5") && lines(coop()).includes("stall @6,5"), "an empty coop can only be looked at");
});

test("feeding offers a day of each kind carried, for a herd and for a dog; without the lists one entry, the server asks", () => {
	const item = (n: string, i: number): [string, ObjView] => [`${n}${i}`, obj({ id: `${n}${i}`, kind: "item", name: n, location: "me", x: 0, y: 0 })];
	const objs = new Map<string, ObjView>([
		["c", obj({ id: "c", kind: "building", name: "Hühnerstall", plan: "huehnerstall", ownerId: "thees", herd: "huhn", keeper: "hund", x: 6, y: 5, w: 2, h: 1 })],
		item("Tang", 0), item("Tang", 1), item("Kohl", 0), item("Ei", 0), item("Stein", 0),
	]);
	const feeding = (feed?: Record<string, string[]>) => cellEntries({ ...input, at: { x: 6, y: 5 }, objs, feed }).filter((e) => e.line.startsWith("füttere")).map((e) => [e.label, e.line]);
	assert.deepEqual(feeding({ huhn: ["Tang", "Kohl", "Weizen"], hund: ["Ei", "Brot"] }), [
		["Hühner einen Tag mit Tang füttern", "füttere Tang @6,5"], ["Hühner einen Tag mit Kohl füttern", "füttere Kohl @6,5"], ["Hund einen Tag mit Ei füttern", "füttere hund Ei @6,5"],
	]);
	assert.deepEqual(feeding(), [["Hühner füttern", "füttere @6,5"], ["Hund füttern", "füttere hund @6,5"]]);
});

test("beside two hives and a coop, the same entry names its building by its cell; the bar tells them apart", () => {
	const house = (id: string, name: string, plan: string, herd: string, x: number) => [id, obj({ id, kind: "building", name, plan, herd, ownerId: "me", owner: "Ich", x, y: 4, w: 1, h: 1 })] as [string, ObjView];
	const objs = new Map<string, ObjView>([house("h1", "Bienenstock", "bienenstock", "biene", 5), house("h2", "Bienenstock", "bienenstock", "biene", 6), house("c", "Hühnerstall", "huehnerstall", "huhn", 4)]);
	const self = char("me", "Ich", 5, 5);
	const lines = (x: number) => cellEntries({ ...input, self, objs, at: { x, y: 4 } }).map((e) => e.line);
	assert.ok(lines(6).includes("füttere @6,4") && lines(6).includes("repariere @6,4") && lines(6).includes("ausstallen @6,4"), lines(6).join(" | "));
	assert.ok(lines(4).includes("füttere @4,4") && !lines(4).some((l) => l.endsWith("@6,4")), "the coop's menu is for the coop");
	const bar = hereEntries({ chars: input.chars, objs, self, room: "r", me: "me", plans: [], guest: false, fuel: undefined }).filter((e) => e.line.startsWith("füttere"));
	assert.deepEqual(bar.map((e) => e.label).sort(), ["Bienenstock 5,4: Bienen füttern", "Bienenstock 6,4: Bienen füttern", "Hühner füttern"]);
});

test("the large ship offers its timetable and a ride to every other island", () => {
	const ship = new Map<string, ObjView>([["liner", obj({ id: "liner", kind: "liner", name: "Großes Schiff", fare: 3, routes: [{ island: "Nord", room: "n" }, { island: "Ost", room: "o" }], x: 6, y: 5, w: 5, h: 1 })]]);
	const es = cellEntries({ ...input, at: { x: 8, y: 5 }, objs: ship });
	assert.ok(es.some((e) => e.line === "fahrplan") && es.some((e) => e.line === "einschiffen Nord" && /3 Münzen/.test(e.label)) && es.some((e) => e.line === "einschiffen Ost"));
	assert.deepEqual(cellAbout({ x: 8, y: 5 }, new Map(), ship, "r"), { title: "Großes Schiff", article: "help.game.village#travel" });
	assert.equal(tapTarget({ x: 8, y: 5 }, new Map(), ship, "r", "me")?.x, 8, "a tap on the ship opens its menu");
});

test("a jetty, a station and an own cart offer what they are for", () => {
	const item = (n: string): [string, ObjView] => [n, obj({ id: n, kind: "item", name: n, location: "me", x: 0, y: 0 })];
	const at = (o: ObjView, ...more: Array<[string, ObjView]>) => cellEntries({ ...input, at: { x: o.x, y: o.y }, objs: new Map<string, ObjView>([[o.id, o], ...more]), sail: ["Nord"] }).map((e) => e.line);
	const jetty = obj({ id: "j", kind: "building", name: "Steg", plan: "steg", x: 6, y: 5, w: 2, h: 1 });
	assert.ok(!at(jetty).includes("rudere"), "no boat, no rowing");
	assert.deepEqual(at(jetty, item("Ruderboot"), item("Segelboot")).filter((l) => /^(rudere|segle|luke)/.test(l)), ["rudere", "segle Nord", "luke", "luke entlade alle"]);
	// the page that knows how to sail offers each island at leisure and at work, and sets off in that mode
	const went: string[] = [];
	const modes = cellEntries({ ...input, at: { x: jetty.x, y: jetty.y }, objs: new Map<string, ObjView>([[jetty.id, jetty], item("Segelboot")]), sail: ["Nord"], sailWith: (i, m) => went.push(`${i}:${m}`) }).filter((e) => e.label.startsWith("Nach Nord"));
	assert.deepEqual(modes.map((e) => e.label), ["Nach Nord segeln (Freizeit)", "Nach Nord segeln (Arbeit)"]);
	for (const e of modes) e.run!();
	assert.deepEqual(went, ["Nord:freizeit", "Nord:arbeit"]);
	assert.ok(at(obj({ id: "b", kind: "building", name: "Bahnhof", plan: "bahnhof", x: 6, y: 5, w: 3, h: 2 })).includes("zug"));
	const cart = obj({ id: "k", kind: "cart", name: "Karren von Mira", ownerId: "me", x: 6, y: 5 });
	assert.deepEqual(at(cart, item("Tang")).filter((l) => l.startsWith("karren")), ["karren", "karren lade Tang", "karren entlade", "karren nimm"]);
	assert.ok(!at({ ...cart, ownerId: "other" }).includes("karren"), "only the owner's cart");
});

test("with the world's places, boats, trains and carts get one entry per place", () => {
	const rooms = [{ roomId: "a", name: "Anlegestelle", island: "I" }, { roomId: "b", name: "Bucht", island: "I" }, { roomId: "c", name: "Cairn", island: "I" }, { roomId: "r", name: "Rand", island: "J" }];
	const travel = { rooms, stops: { jetties: ["r", "b", "c"], stations: ["b", "r"], trainFare: 1, roads: [["r", "b"], ["b", "c"]] as Array<[string, string]> } };
	const item = (n: string): [string, ObjView] => [n, obj({ id: n, kind: "item", name: n, location: "me", x: 0, y: 0 })];
	const lines = (o: ObjView, room: string, ...more: Array<[string, ObjView]>) => cellEntries({ ...input, room, at: { x: o.x, y: o.y }, objs: new Map<string, ObjView>([[o.id, { ...o, location: room }], ...more]), travel, sail: [] }).map((e) => e.line);
	assert.deepEqual(lines(obj({ id: "j", kind: "building", name: "Steg", plan: "steg", x: 6, y: 5, w: 2, h: 1 }), "a", item("Ruderboot")).filter((l) => l.startsWith("rudere")), ["rudere Bucht", "rudere Cairn"], "this island's jetties, not this room, not another island");
	assert.deepEqual(lines(obj({ id: "b", kind: "building", name: "Bahnhof", plan: "bahnhof", x: 6, y: 5, w: 3, h: 2 }), "a").filter((l) => l.startsWith("zug")), ["zug Bucht"]);
	assert.deepEqual(lines(obj({ id: "k", kind: "cart", name: "Karren", ownerId: "me", x: 6, y: 5 }), "r").filter((l) => l.startsWith("karren fahre")), ["karren fahre Bucht", "karren fahre Cairn"], "the rooms the roads reach, nearest first");
});

test("beside a coop that is still a site, \"what is missing?\" asks the site, not the animals", () => {
	const site = obj({ id: "s", kind: "site", name: "Hühnerstall", owner: "Keno", ownerId: "k", plan: "huehnerstall", x: 6, y: 5, w: 2, h: 1 });
	const lines = cellEntries({ ...input, objs: new Map([["s", site]]), at: { x: 6, y: 5 } }).map((e) => e.line);
	assert.ok(lines.includes("baustelle 6 5"), lines.join(" | "));
	assert.ok(!lines.some((l) => l.startsWith("stall")));
	const coop = obj({ id: "c", kind: "building", name: "Hühnerstall", owner: "Keno", ownerId: "k", plan: "huehnerstall", x: 6, y: 5, w: 2, h: 1 });
	assert.ok(cellEntries({ ...input, objs: new Map([["c", coop]]), at: { x: 6, y: 5 } }).some((e) => e.line === "stall @6,5"), "a finished coop shows its animals");
});

test("\"Truhe ansehen\" only at an own building whose plan has a chest: a hut yes, a scarecrow or a coop no", () => {
	const plans = [{ key: "huette", name: "Hütte", w: 2, h: 2, needs: "", work: 1, chest: true as const }, { key: "vogelscheuche", name: "Vogelscheuche", w: 1, h: 1, needs: "", work: 1 }, { key: "huehnerstall", name: "Hühnerstall", w: 2, h: 1, needs: "", work: 1 }];
	const self = char("me", "Ich", 5, 5);
	const at = (plan: string) => {
		const b = obj({ id: "b", kind: "building", name: plan, x: 6, y: 5, w: 1, h: 1, plan, ownerId: "me", owner: "Ich" });
		return cellEntries({ at: { x: 6, y: 5 }, chars: new Map([["me", self]]), objs: new Map([["b", b]]), self, room: "r", me: "me", plans, guest: false, fuel: undefined, onPlans: () => {} }).map((e) => e.line);
	};
	assert.ok(at("huette").includes("truhe"));
	assert.ok(!at("vogelscheuche").includes("truhe"));
	assert.ok(!at("huehnerstall").includes("truhe"));
});

test("a building with recipes offers what one carries enough for, and the list of what is made there", () => {
	const recipes = [
		{ key: "bohle", name: "Bohle", needs: [{ name: "Treibholz", count: 2 }], tool: "Muschelmesser", at: "werkstatt" },
		{ key: "tauwerk", name: "Tauwerk", needs: [{ name: "Tangseil", count: 3 }], at: "werkstatt" },
		{ key: "brot", name: "Brot", needs: [{ name: "Mehl", count: 2 }], at: "backhaus" },
	];
	const shop = obj({ id: "w", kind: "building", name: "Werkstatt", owner: "Ines", ownerId: "o", plan: "werkstatt", x: 6, y: 5, w: 3, h: 2 });
	const carried = (name: string, n: number) => Array.from({ length: n }, (_, i): [string, ObjView] => [`${name}${i}`, obj({ id: `${name}${i}`, kind: "item", name, location: "me", x: -1, y: -1 })]);
	const at = (...items: Array<[string, ObjView]>) => cellEntries({ ...input, recipes, objs: new Map([["w", shop], ...items]), at: { x: 6, y: 5 } }).map((e) => e.line);
	assert.ok(at().includes("craft hier"), "anyone's workshop: what is made there");
	assert.ok(!at().some((l) => l.startsWith("craft bohle")), "nothing carried");
	assert.ok(!at(...carried("Treibholz", 2)).includes("craft bohle"), "the knife is missing");
	assert.ok(at(...carried("Treibholz", 2), ...carried("Muschelmesser", 1)).includes("craft bohle"));
	assert.ok(!at(...carried("Mehl", 2)).includes("craft brot"), "the bakery's recipe is not the workshop's");
	const hut = cellEntries({ ...input, at: { x: 10, y: 10 } }).map((e) => e.line);
	assert.ok(!hut.includes("craft hier"), "without the world's recipes nothing is offered");
});

test("the butcher's shop offers to slaughter each animal one carries, with a knife; else the command that says what is missing", () => {
	const shop = obj({ id: "m", kind: "building", name: "Metzgerei", owner: "Ines", ownerId: "o", plan: "metzgerei", x: 6, y: 5, w: 2, h: 2 });
	const carried = (name: string): [string, ObjView] => [name, obj({ id: name, kind: "item", name, location: "me", x: -1, y: -1 })];
	const at = (...items: Array<[string, ObjView]>) => cellEntries({ ...input, objs: new Map([["m", shop], ...items]), at: { x: 6, y: 5 } }).map((e) => e.line);
	assert.ok(at().includes("schlachte"), "nothing carried: the command explains");
	assert.ok(at(carried("Huhn")).includes("schlachte"), "no knife: the command explains");
	const both = at(carried("Huhn"), carried("Schwein"), carried("Ferkel"), carried("Schlachtmesser"));
	assert.ok(both.includes("schlachte huhn") && both.includes("schlachte schwein"));
	assert.ok(!both.includes("schlachte ferkel"), "the young grow up first");
});

test("beside a windmill: each thing it grinds that one carries, bones too", () => {
	const mill = obj({ id: "m", kind: "building", name: "Windmühle", owner: "Ines", ownerId: "o", plan: "windmuehle", x: 6, y: 5, w: 2, h: 2 });
	const carried = (name: string): [string, ObjView] => [name, obj({ id: name, kind: "item", name, location: "me", x: -1, y: -1 })];
	const lines = cellEntries({ ...input, grinds: ["Weizen", "Knochen"], objs: new Map([["m", mill], carried("Knochen"), carried("Weizen"), carried("Tang")]), at: { x: 6, y: 5 } }).map((e) => e.line);
	assert.ok(lines.includes("mahle alle Knochen") && lines.includes("mahle alle Weizen"));
	assert.ok(!lines.includes("mahle alle Tang"));
});

test("one's own field or bed can be given up from the map, after a question; someone else's cannot", () => {
	const at = (o: ObjView) => cellEntries({ ...input, objs: new Map([["x", o]]), at: { x: 6, y: 5 } });
	const field = (ownerId: string) => obj({ id: "x", kind: "field", ownerId, owner: "Mira", fieldStage: "brach", x: 6, y: 5, w: 4, h: 4 });
	const bed = (ownerId: string) => obj({ id: "x", kind: "bed", name: "Beet", ownerId, owner: "Mira", plants: [], x: 6, y: 5, w: 2, h: 2 });
	const give = at(field("me")).find((e) => e.line === "flur aufgeben ja @6,5");
	assert.ok(give?.confirm, "asked first: the crop is lost");
	assert.ok(!at(field("other")).some((e) => e.line === "flur aufgeben ja @6,5"));
	assert.ok(at(bed("me")).find((e) => e.line.startsWith("beet aufgeben ja "))?.confirm);
	assert.ok(!at(bed("other")).some((e) => e.line.startsWith("beet aufgeben ja")));
});

test("sand: with a spade, a right click on the beach shovels where the figure stands", () => {
	const spade = new Map([...objs, ["spade", obj({ id: "spade", kind: "item", name: "Spaten", location: "me", x: -1, y: -1 })]]);
	const beachAt = (x: number) => x <= 6; // the beach: the left of the room
	const lines = (at: { x: number; y: number }, o = spade) => cellEntries({ ...input, objs: o, beachAt, at }).map((e) => e.line);
	assert.ok(lines({ x: 5, y: 5 }).includes("schaufle"), "on the figure, on the beach");
	assert.ok(lines({ x: 3, y: 4 }).includes("schaufle"), "another beach cell: where it stands");
	assert.ok(!lines({ x: 3, y: 4 }, objs).includes("schaufle"), "no spade, no sand");
	assert.ok(!cellEntries({ ...input, objs: spade, beachAt, self: char("me", "Mira", 9, 5), at: { x: 3, y: 4 } }).some((e) => e.line === "schaufle"), "standing off the beach: walk there first");
	assert.ok(!cellEntries({ ...input, objs: spade, at: { x: 5, y: 5 } }).some((e) => e.line === "schaufle"), "a world without sand");
});

test("someone else's bed beside one: only the operator may remove it", () => {
	const beds = new Map([...objs, ["bed", obj({ id: "bed", kind: "bed", name: "Beet", owner: "Mad", ownerId: "mad", x: 6, y: 5, w: 2, h: 2 })]]);
	const lines = (admin: boolean) => cellEntries({ ...input, objs: beds, admin, at: { x: 6, y: 5 } }).filter((e) => e.line.startsWith("beet aufgeben ja"));
	assert.equal(lines(false).length, 0);
	assert.deepEqual(lines(true).map((e) => [e.label, e.line, !!e.confirm]), [["Beet auflösen (als Betreiber)", "beet aufgeben ja 6 5", true]]);
});

test("a dog or cat one carries is let guard one's hut, never put into its chest", () => {
	const uses = { recipes: [], feed: {}, offerings: [], flowers: [], chests: ["huette"], stores: ["lagerhaus"] };
	const hut = obj({ id: "hut", kind: "building", name: "Hütte", owner: "Mira", ownerId: "me", plan: "huette", x: 6, y: 5, w: 2, h: 2 });
	const carried = (n: string) => obj({ id: n, kind: "item", name: n, location: "me", x: 0, y: 0 });
	const lines = (n: string) => itemEntries(n, { ...input, chars: new Map([["me", me]]), objs: new Map([["hut", hut], [n, carried(n)]]) }, uses as never, { fuels: [] }).map((e) => e.line);
	assert.ok(lines("Muschel").includes("verstaue Muschel"), "a thing goes into the chest");
	for (const n of ["Katze", "Hund"]) assert.ok(!lines(n).some((l) => l.startsWith("verstaue")), n);
});

test("a hut one may enter offers „Hineingehen“; inside, the hearth cooks, the chest opens for its owner, the bed sleeps", () => {
	const self = char("me", "Mira", 9, 10);
	const house = (o: Partial<ObjView>) => new Map([["hut", obj({ id: "hut", kind: "building", name: "Hütte", owner: "Ines", ownerId: "o", plan: "huette", interior: true, x: 10, y: 10, w: 2, h: 2, ...o })]]);
	const lines = (objs: Map<string, ObjView>) => cellEntries({ ...input, self, objs, at: { x: 10, y: 10 } }).map((e) => e.line);
	assert.ok(!lines(house({})).includes("betrete 10 10"), "a stranger's hut stays shut");
	assert.ok(lines(house({ guestIds: ["me"] })).includes("betrete 10 10"), "invited");
	assert.ok(lines(house({ ownerId: "me" })).includes("betrete 10 10") && lines(house({ ownerId: "me" })).includes("einladen @10,10"), "one's own");
	const inside = "in-hut", at = char("me", "Mira", 2, 2);
	const furniture = new Map<string, ObjView>([
		["herd", obj({ id: "herd", kind: "scenery", name: "Herd", model: "herd", use: "cook", plan: "huette", ownerId: "me", fixed: true, location: inside, x: 1, y: 1 })],
		["truhe", obj({ id: "truhe", kind: "scenery", name: "Truhe", model: "truhe", use: "chest", plan: "huette", ownerId: "me", fixed: true, location: inside, x: 3, y: 3 })],
		["bett", obj({ id: "bett", kind: "scenery", name: "Bett", model: "bett", use: "sleep", plan: "huette", ownerId: "me", fixed: true, location: inside, x: 5, y: 1 })],
		["muschel", obj({ id: "muschel", kind: "item", name: "Muschel", location: "hut", x: -1, y: -1 })],
	]);
	const recipes = [{ key: "ruehrei", name: "Rührei", needs: [{ name: "Ei", count: 2 }], at: "huette" }];
	const there = (x: number, y: number) => cellEntries({ ...input, self: at, objs: furniture, room: inside, recipes, at: { x, y } } as never).map((e) => e.line);
	assert.ok(there(1, 1).includes("craft hier"), "the hearth");
	assert.ok(there(3, 3).includes("truhe") && there(3, 3).includes("entnimm Muschel"), "the chest and what lies in it");
	assert.equal(cellEntries({ ...input, self: at, objs: furniture, room: inside, at: { x: 3, y: 3 } } as never).filter((e) => e.label === "Truhe ansehen").length, 1, "one „Truhe ansehen“, not its description beside it");
	// more than one of a kind: "… entnehmen …" asks how many (the menu's next step), one alone is taken at once
	const three = new Map(furniture);
	for (const i of [1, 2, 3]) three.set(`holz-${i}`, obj({ id: `holz-${i}`, kind: "item", name: "Treibholz", location: "hut", x: -1, y: -1 }));
	const asked: Array<[string, number]> = [];
	const chest = cellEntries({ ...input, self: at, objs: three, room: inside, at: { x: 3, y: 3 }, onTake: (n: string, k: number) => asked.push([n, k]) } as never);
	const take = chest.find((e) => e.label === "Treibholz entnehmen … (3 da)")!;
	assert.equal(take.line, "#entnimm Treibholz");
	take.run!();
	assert.deepEqual(asked, [["Treibholz", 3]]);
	assert.ok(chest.some((e) => e.line === "entnimm Muschel" && !e.run), "one alone: at once");
	assert.ok(cellEntries({ ...input, self: at, objs: three, room: inside, at: { x: 3, y: 3 } } as never).some((e) => e.line === "entnimm alle Treibholz"), "without the dialog: all of them, as before");
	// a cat on guard lies in the building but is no thing of its chest: „ausstallen“ takes it along, not „entnimm“
	const guarded = new Map(furniture).set("katze", obj({ id: "katze", kind: "item", name: "Katze", location: "hut", x: -1, y: -1 }));
	const atChest = cellEntries({ ...input, self: at, objs: guarded, room: inside, at: { x: 3, y: 3 } } as never).map((e) => e.line);
	assert.ok(atChest.includes("entnimm Muschel") && !atChest.some((l) => /entnimm .*Katze/.test(l)), "no „Katze entnehmen“");
	assert.ok(!there(5, 1).includes("schlafe"), "the bed is two cells away");
	assert.ok(cellEntries({ ...input, self: char("me", "Mira", 4, 1), objs: furniture, room: inside, at: { x: 5, y: 1 } }).some((e) => e.line === "schlafe"), "beside the bed");
});

test("inside the butcher's shop the block makes its recipes and slaughters what one carries", () => {
	const at = char("me", "Mira", 3, 3), inside = "in-metz";
	const objs = new Map<string, ObjView>([
		["block", obj({ id: "block", kind: "scenery", name: "Hackklotz", model: "hackklotz", use: "cook", plan: "metzgerei", ownerId: "me", fixed: true, location: inside, x: 2, y: 2 })],
		["huhn", obj({ id: "huhn", kind: "item", name: "Huhn", location: "me", x: -1, y: -1 })],
		["messer", obj({ id: "messer", kind: "item", name: "Schlachtmesser", location: "me", x: -1, y: -1 })],
	]);
	const recipes = [{ key: "poekelfleisch", name: "Pökelfleisch", needs: [{ name: "Schweinefleisch", count: 2 }], at: "metzgerei" }];
	const lines = cellEntries({ ...input, self: at, objs, room: inside, recipes, at: { x: 2, y: 2 } } as never).map((e) => e.line);
	assert.ok(lines.includes("schlachte huhn"), "slaughter the carried hen");
	assert.ok(lines.includes("craft hier"), "what is made here");
});

test("a mill offers „Mehl abholen“ only with one's flour ready there, a fallen one „Korn abholen“ with one's grain in it", () => {
	const mill = (kind: "building" | "ruin") => new Map<string, ObjView>([["m", obj({ id: "m", kind, name: "Windmühle", owner: "Ines", ownerId: "o", plan: "windmuehle", x: 6, y: 5, w: 2, h: 2 })]]);
	const todo = (what: string, x = 6) => ({ id: `load:${what}`, text: "", room: "r", x, y: 5, rank: 0 as const });
	const labels = (kind: "building" | "ruin", todos?: ReturnType<typeof todo>[]) => cellEntries({ ...input, objs: mill(kind), todos, at: { x: 6, y: 5 } }).map((e) => e.label);
	assert.ok(!labels("building", []).includes("Mehl abholen"), "nothing at the mill");
	assert.ok(!labels("building", [todo("mahlt")]).includes("Mehl abholen"), "still grinding");
	assert.ok(!labels("building", [todo("mehl", 20)]).includes("Mehl abholen"), "flour at another mill");
	assert.ok(labels("building", [todo("mehl")]).includes("Mehl abholen"), "flour ready here");
	assert.ok(labels("ruin", [todo("mahlt")]).includes("Korn abholen"), "the grain of a fallen mill");
	assert.ok(!labels("ruin", []).includes("Korn abholen"));
	assert.ok(labels("building").includes("Mehl abholen"), "without the tasks it is offered as before");
});

test("feeding, collecting, taking out and mending are offered only when they work", () => {
	const carried = (...names: string[]) => names.map((n, i) => [`c${i}`, obj({ id: `c${i}`, kind: "item", name: n, location: "me", x: -1, y: -1 })] as [string, ObjView]);
	const coop = obj({ id: "coop", kind: "building", name: "Hühnerstall", owner: "Mira", ownerId: "me", plan: "huehnerstall", herd: "huhn", keeper: "katze", x: 6, y: 5, w: 2, h: 2 });
	const empty = obj({ id: "coop", kind: "building", name: "Hühnerstall", owner: "Mira", ownerId: "me", plan: "huehnerstall", x: 6, y: 5, w: 2, h: 2 });
	const feed = { huhn: ["Weizen"], katze: ["Fisch"] };
	const plans = [{ key: "huehnerstall", name: "Hühnerstall", w: 2, h: 2, needs: "", work: 1, repair: [{ name: "Treibholz", count: 2 }] }];
	const labels = (o: ObjView, items: Array<[string, ObjView]>, todos: Array<{ id: string; text: string; room: string; x: number; y: number; rank: 0 }> = []) =>
		cellEntries({ ...input, plans, feed, todos, objs: new Map<string, ObjView>([["coop", o], ...items]), at: { x: 6, y: 5 } }).map((e) => e.label);
	const none = labels(coop, []);
	for (const l of ["Hühner einen Tag mit Weizen füttern", "Katze einen Tag mit Fisch füttern", "Eier einsammeln"]) assert.ok(!none.includes(l), l);
	assert.ok(!none.some((l) => l.startsWith("Ausbessern")), "no wood, no mending");
	assert.ok(none.includes("Wer wacht hier?") && none.includes("Ein Tier herausnehmen"));
	const all = labels(coop, carried("Weizen", "Fisch", "Treibholz", "Treibholz"), [{ id: "coop:ertrag", text: "", room: "r", x: 6, y: 5, rank: 0 }]);
	for (const l of ["Hühner einen Tag mit Weizen füttern", "Katze einen Tag mit Fisch füttern", "Eier einsammeln", "Ausbessern (2 Treibholz)"]) assert.ok(all.includes(l), l);
	assert.ok(!labels(empty, carried("Weizen")).some((l) => l === "Ein Tier herausnehmen" || l === "Hühner einen Tag mit Weizen füttern"), "an empty coop");
});

test("feeding is offered only while the animal eats: a sated herd or cat has no entry, a hungry one has", () => {
	const DAY = 24 * 3600_000, now = 10 * DAY;
	const fed = { feedWorldMs: DAY, fedMaxWorldMs: 3 * DAY, houses: { huehnerstall: 6 }, now, patience: 1 };
	const coop = (fedUntil: number, keeperFedUntil: number) => obj({ id: "coop", kind: "building", name: "Hühnerstall", owner: "Mira", ownerId: "me", plan: "huehnerstall", herd: "huhn", fedUntil, keeper: "katze", keeperFedUntil, x: 6, y: 5, w: 2, h: 2 });
	const bag = new Map<string, ObjView>([["w", obj({ id: "w", kind: "item", name: "Weizen", location: "me", x: -1, y: -1 })], ["f", obj({ id: "f", kind: "item", name: "Fisch", location: "me", x: -1, y: -1 })]]);
	const labels = (o: ObjView, f: typeof fed = fed) => cellEntries({ ...input, feed: { huhn: ["Weizen"], katze: ["Fisch"] }, fed: f, objs: new Map([["coop", o], ...bag]), at: { x: 6, y: 5 } }).map((e) => e.label);
	const full = labels(coop(now + 3 * DAY, now + 3 * DAY));
	assert.ok(!full.includes("Hühner einen Tag mit Weizen füttern") && !full.includes("Katze einen Tag mit Fisch füttern"), "both fed as far ahead as they eat");
	const hungry = labels(coop(now - DAY, now));
	assert.ok(hungry.includes("Hühner einen Tag mit Weizen füttern") && hungry.includes("Katze einen Tag mit Fisch füttern"));
	// a cat fed two days ahead takes no more (a food is a day, the most three); a coop takes another share
	const half = labels(coop(now + 2 * DAY + 1, now + 2 * DAY + 1));
	assert.ok(half.includes("Hühner einen Tag mit Weizen füttern") && !half.includes("Katze einen Tag mit Fisch füttern"));
	// with patience 24, three days are 72: the cat fed two days ahead still eats
	assert.ok(labels(coop(now + 3 * DAY, now + 2 * DAY), { ...fed, patience: 24 }).includes("Katze einen Tag mit Fisch füttern"));
	// with the rates of big (life 24, decay 1) a herd's day and a cat's are a real one (told once)
	const big = labels(coop(now - DAY, now), { ...fed, patience: 24, rate: 24 } as typeof fed);
	assert.ok(big.includes("Hühner einen Tag mit Weizen füttern") && big.includes("Katze einen Tag mit Fisch füttern"), big.join(" | "));
});

test("a fire and an exit of two by two cells (scale 2) answer on each of their cells, and a fire is fed from beside its area", () => {
	const fire = obj({ id: "fire", kind: "beacon", name: "Leuchtfeuer", x: 20, y: 20, w: 2, h: 2 }), door = obj({ id: "door2", kind: "exit", name: "west", x: 0, y: 8, w: 2, h: 2 });
	const things = new Map([["fire", fire], ["door2", door]]);
	for (const c of [{ x: 20, y: 20 }, { x: 21, y: 21 }]) {
		assert.deepEqual(tapTarget(c, chars, things, "r", "me"), c, "a tap on the fire opens it");
		assert.equal(cellAbout(c, chars, things, "r").title, "Leuchtfeuer");
		assert.ok(cellEntries({ ...input, objs: things, at: c }).some((e) => e.line === "look Leuchtfeuer"));
	}
	assert.equal(tapTarget({ x: 22, y: 21 }, chars, things, "r", "me"), null, "beside it is ground");
	for (const c of [{ x: 0, y: 8 }, { x: 1, y: 9 }]) {
		assert.equal(tapTarget(c, chars, things, "r", "me"), null, "an exit is walked to");
		assert.ok(cellEntries({ ...input, objs: things, at: c }).some((e) => e.line === "go west"));
	}
	// feeding: from the cell beside the area, not from two cells off
	const wood = obj({ id: "w", kind: "item", name: "Treibholz", location: "me", x: 0, y: 0 });
	const feeds = (x: number, y: number) => cellEntries({ ...input, self: char("me", "Mira", x, y), objs: new Map([...things, ["w", wood]]), fuel: wood, at: { x: 21, y: 20 } }).some((e) => e.line === "put Treibholz in Leuchtfeuer");
	assert.equal(feeds(22, 21), true);
	assert.equal(feeds(23, 21), false);
});

test("crop rotation: a seed that would tire the fallow field is grey with the reason, another is not; rested, all are open; the bar leaves it out", () => {
	const field = (until: number) => new Map([["f", { id: "f", kind: "field", name: "Acker", location: "r", x: 5, y: 5, w: 4, h: 4, ownerId: "me", owner: "Ich", fieldStage: "brach", resting: { group: "Getreide", until, seeds: ["Weizen", "Gerste", "Hafer"], suits: ["Kartoffel", "Flachs"] } } as unknown as ObjView],
		...["Weizen", "Kartoffel"].map((name, i) => [`i${i}`, { id: `i${i}`, kind: "item", name, location: "me", x: -1, y: -1 } as unknown as ObjView] as const)]);
	const input = (until: number) => ({ chars: new Map(), objs: field(until), self: { charId: "me", x: 4, y: 5 } as unknown as CharView, room: "r", me: "me", plans: [], guest: false, fuel: undefined, fed: { feedWorldMs: 1, fedMaxWorldMs: 1, houses: {}, now: 1000, patience: 1, rate: 1 } });
	const at = (until: number) => cellEntries({ ...input(until), at: { x: 6, y: 6 }, onPlans: () => {} });
	const sow = (until: number, n: string) => at(until).find((e) => e.label === `${n} säen`)!;
	assert.match(sow(1000 + 48 * 3600_000, "Weizen").off ?? "", /Zuletzt wuchs hier Getreide.*noch 2 Tage Ruhe.*Kartoffel, Flachs/);
	assert.equal(sow(1000 + 48 * 3600_000, "Kartoffel").off, undefined);
	assert.equal(sow(900, "Weizen").off, undefined);
	assert.deepEqual(hereEntries(input(9e9)).filter((e) => / säen$/.test(e.label)).map((e) => e.label), ["Kartoffel säen"]);
});

test("the menus name a field and a community bed with the size they get, at both scales, in both languages", () => {
	const before = gridScale();
	try {
		for (const [scale, file] of [[1, "world.json"], [2, "world-scale2.json"]] as const) {
			const world = JSON.parse(readFileSync(new URL(`../worlds/leuchtfeuer/${file}`, import.meta.url), "utf8")) as WorldDef, f = world.fields!, c = world.garden!.commons!;
			useGridScale(scale);
			assert.equal(fieldLabel(), `Acker anlegen (${f.w}×${f.h})`);
			assert.equal(commonsLabel(), `Gemeinschaftsbeet anlegen (${c.w}×${c.h}, eins je Feuer)`);
			assert.equal(toEnglish(fieldLabel()), `Break a field (${f.w}×${f.h})`);
			assert.equal(toEnglish(commonsLabel()), `Lay out a community bed (${c.w}×${c.h}, one per fire)`);
		}
	} finally { useGridScale(before); }
});

test("where one can row or sail to are buttons: under the answer, and at the boat in the pack beside a jetty", () => {
	assert.deepEqual(answersIn("Stege gibt es in: Tangstrand, Riffdorf.\nZum anderen Steg in diesem Ort: „rudere hier“.").map((e) => e.line), ["rudere Tangstrand", "rudere Riffdorf", "rudere hier"]);
	assert.deepEqual(answersIn("Du kannst segeln nach: Schären, Nebelholm.").map((e) => e.label), ["Nach Schären segeln", "Nach Nebelholm segeln"]);
	assert.deepEqual(answersIn("Der Steg ist nass."), []);
	const travel = { rooms: [{ roomId: "r", name: "Wrackbucht", island: "T" }, { roomId: "a", name: "Tangstrand", island: "T" }, { roomId: "b", name: "Riffdorf", island: "T" }], stops: { jetties: ["r", "a", "b"], stations: [], trainFare: 1, roads: [] } };
	const boat = obj({ id: "boat", kind: "item", name: "Ruderboot", location: "me", x: -1, y: -1 }), jetty = obj({ id: "j", kind: "building", name: "Steg", plan: "steg", x: 6, y: 5, w: 2, h: 1 });
	const uses = { npcs: [], grinds: [], foods: {}, recipes: [], feed: {}, offerings: [], flowers: [], seeds: {}, beds: { flowers: [], plants: [], field: [] }, chests: [], stores: [], steps: [] };
	const lines = itemEntries("Ruderboot", { ...input, travel, objs: new Map([["boat", boat], ["j", jetty]]) }, uses as never, { fuels: [] }).map((e) => e.line);
	assert.deepEqual(lines.filter((l) => l.startsWith("rudere")), ["rudere Tangstrand", "rudere Riffdorf"]);
});

test("of two trees or beds in reach an entry means the one its menu was opened on, and the bar tells them apart", () => {
	// Lux, 31 December 2026: "Ruten schneiden" at the willow picked the apple tree beside it
	const tree = (id: string, name: string, y: number, cut: boolean) => obj({ id, kind: "tree", name, ownerId: "me", owner: "Mira", treeStage: 2, ripe: true, ...(cut ? { cut: true as const } : {}), x: 6, y, w: 2, h: 2 });
	const bed = (id: string, x: number) => obj({ id, kind: "bed", name: "Beet", ownerId: "me", owner: "Mira", weedy: true, plants: [{ stage: 2 }] as never, x, y: 7, w: 2, h: 2 });
	const all = { ...input, objs: new Map<string, ObjView>([["w", tree("w", "Kopfweide", 3, true)], ["a", tree("a", "Apfelbaum", 5, false)], ["b1", bed("b1", 3)], ["b2", bed("b2", 5)], ["axe", obj({ id: "axe", kind: "item", name: "Axt", location: "me", x: 0, y: 0 })]]) };
	const at = (x: number, y: number) => cellEntries({ ...all, at: { x, y } });
	assert.equal(at(6, 3).find((e) => e.label === "Ruten schneiden")?.line, "ernte baum @6,3");
	assert.equal(at(6, 5).find((e) => e.label === "Ernten")?.line, "ernte baum @6,5");
	assert.equal(at(4, 7).find((e) => e.label === "Jäten")?.line, "jäte @3,7");
	assert.equal(at(5, 7).find((e) => e.label === "Jäten")?.line, "jäte @5,7");
	const bar = hereEntries(all);
	assert.deepEqual(bar.filter((e) => e.line.startsWith("jäte")).map((e) => e.label).sort(), ["Beet 3,7: Jäten", "Beet 5,7: Jäten"]);
	assert.ok(bar.some((e) => e.label === "Apfelbaum: Ernten" && e.line === "ernte baum @6,5"));
	const axe = itemEntries("Axt", all, { recipes: [], feed: {}, offerings: [], stores: [], chests: [], flowers: [] } as never, { fuels: [] });
	assert.ok(!axe.some((e) => e.line === "fälle") && axe.filter((e) => e.line.startsWith("fälle ")).every((e) => e.confirm), "the axe names the tree and asks first");
});
