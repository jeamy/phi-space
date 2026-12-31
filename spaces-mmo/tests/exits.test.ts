// Leaving a place on purpose only (client/exits.ts), and nobody walled in by another's building (engine/commands/build.ts refusal).
import "./test-env.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { closedExits, headsOut, isFerry, strayExit } from "../client/exits.ts";
import { refusal } from "../server/engine/commands/build.ts";
import { fieldsOf } from "../server/model.ts";
import { loadWorld } from "../server/engine/world.ts";
import type { RoomFields } from "../server/model.ts";
import { arrived, eventually, placeFootprint, Player, startServer } from "./stack.ts";

const w = await loadWorld(), east = { x: 46, y: 16, w: 2, h: 2 }, south = { x: 24, y: 30, w: 2, h: 2 };

test("an exit is gone through by heading out over its rim or by tapping it, not by walking along the rim", () => {
	assert.equal(strayExit([east, south], { x: 46, y: 16 }, 1, 0, 48, 32), null, "out over the rim");
	assert.equal(strayExit([east, south], { x: 46, y: 16 }, 0, 1, 48, 32), east, "along the rim");
	assert.equal(strayExit([east, south], { x: 46, y: 16 }, 0, 1, 48, 32, { x: 47, y: 17 }), null, "tapped");
	assert.equal(strayExit([east, south], { x: 24, y: 30 }, 0, 1, 48, 32), null);
	assert.equal(strayExit([east, south], { x: 24, y: 30 }, 1, 0, 48, 32), south);
	assert.equal(strayExit([east, south], { x: 10, y: 10 }, 1, 0, 48, 32), null, "no exit there");
	assert.deepEqual(closedExits([east, south], { x: 25, y: 31 }), [east]);
	assert.ok(headsOut({ x: 10, y: 10 }, 0, -1, 48, 32), "a door inside a place: any way");
	assert.deepEqual([...new Set(w.exits.filter((e) => isFerry(e.name) !== (w.rooms.find((r) => r.roomId === e.room)!.island !== w.rooms.find((r) => r.roomId === e.destination)!.island)).map((e) => e.name))], []);
});

test("a building that would wall in someone who stands there is refused, with the name", { timeout: 120_000 }, async () => {
	const srv = await startServer();
	try {
		const s = srv.stack.space, p = new Player(srv.url);
		assert.equal((await p.post("/api/register", { name: "Mina", password: "geheim-123" })).status, 200);
		const me = (await p.play()).me.charId, at = (await arrived(s, me))!.fields as unknown as { room: string; x: number; y: number };
		await eventually(async () => (await s.count({ type: "Spot", fields: { charId: me } })) === 1, 10_000, "she holds her cell");
		// three sides closed, the fourth is the builder's
		const sides = [[1, 0], [-1, 0], [0, -1]] as const;
		for (const [i, [dx, dy]] of sides.entries()) await placeFootprint(s, at.room, `wall-${i}`, { x: at.x + dx, y: at.y + dy });
		const room = fieldsOf<RoomFields>((await s.readAll({ type: "Room", fields: { roomId: at.room } }))[0]!), spawn = { ...room, spawn: undefined } as unknown as RoomFields;
		const c = { space: s, world: w, txn: null, actor: { charId: "builder", room: at.room, x: at.x + 4, y: at.y + 1 }, account: null } as never;
		assert.equal(await refusal(c, spawn, { x: at.x, y: at.y + 1, w: 1, h: 1 }), "Damit wäre Mina eingeschlossen.");
		assert.notEqual(await refusal(c, spawn, { x: at.x + 2, y: at.y + 2, w: 1, h: 1 }), "Damit wäre Mina eingeschlossen.");
		await p.leave();
	} finally { await srv.close(); }
});
