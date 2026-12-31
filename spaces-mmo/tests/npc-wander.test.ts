// An idle NPC wanders within its room's inner edge, taken from the room's ground (shared/grid.ts wanderBounds, used by server/npc/economy.ts;
// npc/economy.rs wander_bounds): the same bounds as before at scale 1, the whole room at scale 2.
import "./test-env.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { wanderBounds } from "../shared/grid.ts";
import { asideCells } from "../server/npc/aside.ts";
import { inDoorway } from "../server/engine/occupancy.ts";
import { loadWorld } from "../server/engine/world.ts";
import { eventually, startStack } from "./stack.ts";

const rooms = (file: string) => (JSON.parse(readFileSync(new URL(`../worlds/leuchtfeuer/${file}`, import.meta.url), "utf8")) as { rooms: Array<{ roomId: string; ground: string[] }> }).rooms;

test("an idle NPC's bounds are its room's inner edge, at both scales", () => {
	for (const r of rooms("world.json")) assert.deepEqual(wanderBounds(r.ground), { maxX: 22, maxY: 14 }, `${r.roomId} at scale 1: as the clamp was`);
	for (const r of rooms("world-scale2.json")) assert.deepEqual(wanderBounds(r.ground), { maxX: 46, maxY: 30 }, `${r.roomId} at scale 2`);
	assert.deepEqual(wanderBounds([]), { maxX: 22, maxY: 14 }, "a room without ground as before");
});

test("from every exit's landing there is a place to step aside to, clear of every doorway of the room", async () => {
	const w = await loadWorld();
	for (const e of w.exits) {
		const room = w.rooms.find((r) => r.roomId === e.destination)!, exits = w.exits.filter((x) => x.room === e.destination), cells = asideCells(room.ground, exits, e.arrive);
		assert.ok(cells.length >= 6, `${e.room} → ${e.destination}: ${cells.length}`);
		for (const c of cells) assert.ok(!inDoorway(exits, c) && ",.".includes(room.ground[c.y]![c.x]!));
	}
});

test("a figure that came to a door takes a few steps into the room before it rests", { timeout: 120_000 }, async () => {
	const stack = await startStack({ worldEnv: { SPACES_MMO_TIME_SCALE: "0.02", SPACES_MMO_NPCS: "lotte" } });
	try {
		const w = await loadWorld(), s = stack.space;
		await stack.npcProcess();
		const door = w.exits.find((x) => x.room === "hafenviertel")!;
		const at = async () => (await s.readAll({ type: "Character", fields: { charId: "npc-lotte" } }))[0]?.fields as { room: string; x: number; y: number } | undefined;
		await eventually(async () => (await s.count({ type: "Session", fields: { charId: "npc-lotte" } })) === 1 && !!(await at()), 30_000, "she is there");
		await s.write({ type: "Intent", fields: { intentId: "to-the-door", charId: "npc-lotte", line: `go ${door.name}`, at: Date.now() } } as never, null, 30_000);
		// wherever she is from now on: soon in no doorway
		let clear = 0;
		await eventually(async () => { const c = await at(); clear = c && !inDoorway(w.exits.filter((x) => x.room === c.room), c) ? clear + 1 : 0; return clear >= 3; }, 60_000, "stands clear of the doors");
	} finally { await stack.close(); }
});
