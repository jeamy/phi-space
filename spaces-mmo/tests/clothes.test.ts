// Clothes (server/engine/commands/clothes.ts, docs/handel-plan-2026-12-29.en.md): worn, taken off and dyed, and nothing of it lost.
import "./test-env.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import type { SpaceLike } from "phi-spaces";
import { paintClothes } from "../client/clothes2d.ts";
import { compare, survey } from "../scripts/belongings.ts";
import type { ServerFrame } from "../server/gateway.ts";
import { dyedOwn } from "../server/engine/commands/clothes.ts";
import { resolvePrototype, spawn } from "../server/engine/prototypes.ts";
import { loadWorld } from "../server/engine/world.ts";
import type { CharacterFields, ItemFields } from "../server/model.ts";
import { eventually, Player, startServer } from "./stack.ts";

const w = await loadWorld(), d = w.clothes!;
async function does(p: Player, line: string, text: string | RegExp, ms = 30_000): Promise<string> {
	const from = p.frames.length;
	p.send(line);
	const f = await p.until((f) => f.t === "msg" && (typeof text === "string" ? f.m.text.includes(text) : text.test(f.m.text)), ms, from);
	return (f as Extract<ServerFrame, { t: "msg" }>).m.text;
}

test("every garment has its picture and name in every colour, and every dye a plant one can grow", () => {
	for (const g of d.garments) for (const k of d.colours) {
		const own = dyedOwn(w, g.proto, k.key);
		assert.ok(existsSync(new URL(`../worlds/leuchtfeuer/assets/${own.icon}`, import.meta.url)), g.proto);
		assert.match(own.name!, /^\S+(?:es|er|e) (?:Leinen|Lama|Poncho)\S*$/);
	}
	for (const k of d.colours) for (const n of k.needs) { const r = w.recipes.find((x) => x.makes === n)!; assert.ok(w.garden!.sorts.some((s) => s.yields.proto === r.needs[0]!.proto), n); }
});

test("the flat map paints cloth only: the outline, skin and white hands stay", () => {
	// one frame of 32×48: a row of the chest with outline, skin, white and cloth
	const px = new Uint8ClampedArray(32 * 48 * 4), at = (x: number, y: number) => (y * 32 + x) * 4, set = (x: number, y: number, c: number) => px.set([c >> 16, (c >> 8) & 255, c & 255, 255], at(x, y));
	set(1, 28, 0x2e2737); set(2, 28, 0xffd2a0); set(3, 28, 0xffffff); set(4, 28, 0x7b23a7); set(4, 10, 0x7b23a7);
	const was = px.slice();
	paintClothes(px, 32, 32, 48, { top: { name: "", color: "#0000ff" } });
	const same = (x: number, y: number) => assert.deepEqual([...px.slice(at(x, y), at(x, y) + 4)], [...was.slice(at(x, y), at(x, y) + 4)], `${x},${y}`);
	for (const [x, y] of [[1, 28], [2, 28], [3, 28], [4, 10]] as const) same(x, y);
	assert.deepEqual([px[at(4, 28)], px[at(4, 28) + 1]], [0, 0]);
	assert.ok(px[at(4, 28) + 2]! > 100);
});

test("clothes are worn, swapped, dyed and taken off; the same things come back, others see them, a trade keeps the colour", { timeout: 240_000 }, async () => {
	const srv = await startServer();
	try {
		const s = srv.stack.space, a = new Player(srv.url), b = new Player(srv.url);
		for (const [p, name] of [[a, "Näherin"], [b, "Nachbar"]] as const) assert.equal((await p.post("/api/register", { name, password: "geheim-123" })).status, 200);
		const me = (await a.play()).me.charId, other = (await b.play()).me.charId;
		const give = async (proto: string, n = 1) => { const p = (await eventually(() => resolvePrototype(s, proto), 10_000, proto))!; for (let i = 0; i < n; i++) await spawn(s, null, w, p, { location: me, x: -1, y: -1 }); };
		const pack = async (at = me) => (await s.readAll({ type: "Item", fields: { location: at } })).map((e) => e.fields as unknown as ItemFields).filter((i) => i.proto.startsWith("leinen"));
		const worn = async () => ((await s.readAll({ type: "Character", fields: { charId: me } }))[0]!.fields as unknown as CharacterFields).worn;
		await give("leinenkleid"); await give("leinenhemd"); await give("leinenhose"); await give("farbe-blau", 2); await give("farbe-gelb");
		const ids = (await pack()).map((i) => i.itemId).sort(), idOf = async (proto: string) => (await pack()).find((i) => i.proto === proto)!.itemId;
		const dressId = await idOf("leinenkleid");
		assert.match(await does(a, "färbe leinenkleid rot", "brauchst"), /Für Rot brauchst du 1 Rote Farbe/);
		assert.match(await does(a, "färbe kleid blau", "färbt"), /Blaues Leinenkleid/);
		await does(a, "färbe kleid blau", "hat diese Farbe schon");
		await does(a, "färbe die hose in grün", "Grüne Leinenhose");
		assert.equal(await s.count({ type: "Item", fields: { location: me, proto: "farbe-gelb" } }), 0);
		await does(a, "trage blaues leinenkleid", "zieht sich um");
		await does(a, "zieh die hose an", "zieht sich um");
		assert.deepEqual([(await worn())!.top, (await worn())!.legs?.dye], [{ itemId: dressId, proto: "leinenkleid", dye: "blau" }, "gruen"]);
		assert.equal((await pack()).length, 1, "what one wears is not in the pack");
		const seen = await b.until((f) => f.t === "char" && f.c.charId === me && f.c.worn?.legs?.name === "Grüne Leinenhose", 10_000) as Extract<ServerFrame, { t: "char" }>;
		assert.deepEqual(seen.c.worn!.top, { name: "Blaues Leinenkleid", color: "#3f6fb0", dress: true });
		assert.match(await does(a, "trage", "Du trägst"), /Blaues Leinenkleid und Grüne Leinenhose/);
		// nothing worn counts as lost (scripts/belongings.ts), and a shirt swaps with the dress
		const side = async () => survey([{ file: "w", at: 0, entries: (await Promise.all(["Character", "Account", "Item", "Room"].map((type) => s.readAll({ type })))).flat().map((e) => ({ type: e.type, types: e.types, fields: e.fields as never })) } as never]);
		const before = await side();
		await does(a, "trage leinenhemd", "Wieder im Gepäck: Blaues Leinenkleid");
		assert.equal((await pack())[0]!.itemId, dressId);
		assert.deepEqual(compare(before, await side()).filter((f) => (f as { lost?: unknown[] }).lost?.length), []);
		// the neighbour gets the dress in its colour
		await does(a, "give blaues leinenkleid an Nachbar", "Leinenkleid");
		await eventually(async () => (await pack(other)).length === 1, 10_000, "given");
		assert.deepEqual([(await pack(other))[0]!.dye, (await pack(other))[0]!.icon], ["blau", "items/leinenkleid-blau.png"]);
		await does(a, "ausziehen kleid", "Das hast du nicht an");
		await does(a, "ausziehen", "Ausgezogen: Leinenhemd und Grüne Leinenhose");
		assert.equal(await worn(), undefined);
		assert.deepEqual([...(await pack()), ...(await pack(other))].map((i) => i.itemId).sort(), ids);
		await does(a, "ausziehen", "keine Kleidung");
		await Promise.all([a.leave(), b.leave()]);
	} finally { await srv.close(); }
});
