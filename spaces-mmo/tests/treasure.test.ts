// The treasures of the islands (server/engine/commands/treasure.ts): each in one place, the same luck for all.
import "./test-env.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { FOREVER } from "phi-spaces";
import type { ServerFrame } from "../server/gateway.ts";
import { loadWorld } from "../server/engine/world.ts";
import { dayOf } from "../shared/tradeship.ts";
import { Player, startServer } from "./stack.ts";

const w = await loadWorld(), d = w.treasures!;
async function does(p: Player, line: string, text: string | RegExp, ms = 30_000): Promise<string> {
	const from = p.frames.length;
	p.send(line);
	return ((await p.until((f) => f.t === "msg" && (typeof text === "string" ? f.m.text.includes(text) : text.test(f.m.text)), ms, from)) as Extract<ServerFrame, { t: "msg" }>).m.text;
}

test("each island outside the fog has a treasure and a rare animal of its own; nobody buys or makes the treasures", () => {
	const islands = new Set(w.rooms.filter((r) => !r.goal).map((r) => r.island)), of = (room: string) => w.rooms.find((r) => r.roomId === room)!;
	assert.deepEqual(new Set(d.places.map((p) => of(p.room).island)), islands);
	const rare = w.nature!.pages.filter((p) => p.chapter === "selten").map((p) => w.meadow!.kinds.find((k) => k.key === p.key)!);
	assert.deepEqual(new Set(rare.map((k) => { assert.equal(k.needs[0]!.of!.length, 1, k.key); return of(k.needs[0]!.of![0]!).island; })), islands);
	const finds = d.places.flatMap((p) => p.finds.map((f) => f.proto));
	assert.equal(new Set(finds).size, finds.length, "each in one place");
	for (const key of finds) {
		const p = w.prototypes.find((x) => x.key === key)!;
		assert.ok(p && existsSync(new URL(`../worlds/leuchtfeuer/assets/${p.icon}`, import.meta.url)) && w.nature!.pages.some((x) => x.chapter === "schaetze" && x.of.includes(key)), key);
		assert.ok(!w.npcs.some((n) => n.prices && key in n.prices) && !(key in (w.shop?.prices ?? {})), `${key} is for sale`);
	}
	for (const p of d.places) assert.ok(w.prototypes.some((x) => x.key === p.small) && p.chance > 0 && p.sure > 1, p.room);
});

test("one looks once a day in a place, in three places a day; after many days without luck it is found for certain", { timeout: 240_000 }, async () => {
	const srv = await startServer();
	try {
		const s = srv.stack.space, p = new Player(srv.url), g = new Player(srv.url), day = dayOf(Date.now()).day;
		assert.equal((await p.post("/api/register", { name: "Sucherin", password: "geheim-123" })).status, 200);
		const hello = await p.play(), me = hello.me.charId, e = (await s.readAll({ type: "Character", fields: { charId: me } }))[0]!, accountId = String(e.fields.accountId);
		assert.ok(hello.world.uses.treasures?.includes("salzwiesen"));
		const move = async (room: string) => { const f = (await s.take({ type: "Character", fields: { charId: me } }, 5_000))!; await s.write({ type: "Character", fields: { ...f.fields, room, x: 12, y: 8 } } as never, null, FOREVER); await p.until((x) => x.t === "hello" && x.room.roomId === room, 15_000); };
		const set = async (fields: object) => { await s.takeIfExists({ type: "TreasureHunt", fields: { accountId } }, 0); await s.write({ type: "TreasureHunt", fields: { accountId, ...fields } } as never, null, FOREVER); };
		await does(p, "suche", "Salzwiesen (Graue Insel)");
		await move("salzwiesen");
		assert.match(await does(p, "suche", "Du suchst zwischen den Prielen"), /nur 1 Salz\.|Inselschatz gefunden/);
		await does(p, "suche", "heute schon gesucht");
		await set({ day: day - 1, rooms: ["salzwiesen"], tries: { salzwiesen: 24 } });
		assert.match(await does(p, "suche", "Inselschatz gefunden"), /1 Salzblume/);
		await p.heard("Neue Seite im Naturbuch: Salzblume");
		assert.deepEqual((await s.readAll({ type: "TreasureHunt", fields: { accountId } }))[0]!.fields.tries, { salzwiesen: 0 });
		await set({ day, rooms: ["a", "b", "c"], tries: {} });
		await does(p, "suche", "an 3 Orten gesucht");
		assert.equal((await g.post("/api/guest", {})).status, 200);
		await g.play();
	} finally { await srv.close(); }
});
