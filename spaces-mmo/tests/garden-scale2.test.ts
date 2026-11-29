// A bed at scale 2 (engine/commands/garden.ts pflanze, docs/3d-welt-und-raster-plan-2026-11-21.en.md section 2.1, "Beds
// and fields"): it holds as many plants as the same bed at scale 1, and they go to the corners of its blocks of two by two
// cells first, one a cell of scale 1, as they stood at scale 1, not lined up in the bed's first row. The stack runs
// worlds/leuchtfeuer/world-scale2.json; the bed of tests/garden.test.ts at 16,12 is here at 32,24. A tree planted there
// covers two by two cells, and the page is told its area (gateway.ts), which its way finding keeps free.
import "./scale2-env.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import type { SpaceLike } from "phi-spaces";
import { resolvePrototype, spawn } from "../server/engine/prototypes.ts";
import { loadWorld } from "../server/engine/world.ts";
import type { BedFields } from "../server/model.ts";
import type { ServerFrame } from "../server/gateway.ts";
import { eventually, lightFire, Player, startServer } from "./stack.ts";

const w = await loadWorld();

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

test("at scale 2 the plants of a bed go to the corners of its blocks first, one a cell of scale 1; a tree is shown two by two", { timeout: 180_000 }, async () => {
	const srv = await startServer({ worldEnv: { SPACES_MMO_CLOCK_DECAY: "1" } });
	try {
		const s = srv.stack.space;
		const p = new Player(srv.url);
		assert.equal((await p.post("/api/register", { name: "Gärtnerin", password: "geheim-123" })).status, 200);
		const me = (await p.play()).me.charId;
		p.send("move 32 22");
		await eventually(async () => { const c = (await s.readAll({ type: "Character", fields: { charId: me } }))[0]?.fields; return c?.x === 32 && c?.y === 22; }, 40_000, "at 32,22");
		await give(s, me, "spaten", 1);
		await lightFire(s, 600_000, "feuer-bucht");
		let dug = "";
		for (let i = 0; i < 5 && !dug.includes("gräbt"); i++) {
			for (const e of await s.readAll({ type: "Item", fields: { location: "graue-bucht" } })) if ((e.fields.x as number) >= 32 && (e.fields.x as number) < 36 && (e.fields.y as number) >= 24 && (e.fields.y as number) < 28) await s.takeIfExists({ id: e.id }, 0);
			dug = await does(p, "umgraben 32 24", /gräbt ein Beet|passt kein Beet/);
		}
		assert.match(dug, /gräbt ein Beet/);
		const bed = await eventually(async () => (await s.readAll({ type: "Bed" })).map((e) => e.fields as unknown as BedFields).find((b) => b.owner === me), 15_000, "the bed");
		assert.deepEqual([bed.w, bed.h], [4, 4]);
		await give(s, me, "samen-strandnelke", 4);
		assert.match(await does(p, "pflanze 4 strandnelken", "setzt"), /setzt 4 Strandnelken ins Beet/);
		const planted = await eventually(async () => { const b = (await s.readAll({ type: "Bed" })).map((e) => e.fields as unknown as BedFields).find((b) => b.owner === me); return b?.plants.length === 4 ? b : undefined; }, 15_000, "four plants");
		assert.deepEqual(planted.plants.map((q) => `${q.x - planted.x},${q.y - planted.y}`), ["0,0", "2,0", "0,2", "2,2"]);
		await give(s, me, "samen-strandnelke", 1);
		assert.match(await does(p, "pflanze strandnelke", "voll"), /Beet ist voll/);

		// a tree at scale 2 takes two by two cells, and the page is told so (gateway.ts): before, it said one cell, and a
		// walk ran against the other three at every tick
		await give(s, me, "samen-birke", 1);
		for (const e of await s.readAll({ type: "Item", fields: { location: "graue-bucht" } })) if ((e.fields.x as number) >= 32 && (e.fields.x as number) < 34 && (e.fields.y as number) >= 20 && (e.fields.y as number) < 22) await s.takeIfExists({ id: e.id }, 0);
		assert.match(await does(p, "pflanze birkensamen 32 20", "pflanzt"), /Hier wächst bald eine Birke/);
		const tree = (await p.until((f) => f.t === "obj" && f.o.kind === "tree", 10_000)) as Extract<ServerFrame, { t: "obj" }>;
		assert.deepEqual([tree.o.x, tree.o.y, tree.o.w, tree.o.h], [32, 20, 2, 2]);
	} finally { await srv.close(); }
});
