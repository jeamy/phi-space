// Beds take a real day, everybody may help at anyone's, and a community bed is replanted and harvested by who helped (engine/commands/garden.ts).
import "./test-env.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { FOREVER, type SpaceLike } from "phi-spaces";
import { commonsTick, stageMs } from "../server/engine/commands/garden.ts";
import { inDoorway } from "../server/engine/occupancy.ts";
import { resolvePrototype, spawn } from "../server/engine/prototypes.ts";
import { loadWorld } from "../server/engine/world.ts";
import type { ServerFrame } from "../server/gateway.ts";
import type { BedFields } from "../server/model.ts";
import { arrived, eventually, Player, startServer, startStack } from "./stack.ts";

const w = await loadWorld(), g = w.garden!, HOUR = 3600_000, DAY = 24 * HOUR;
async function does(p: Player, line: string, text: string | RegExp, ms = 30_000): Promise<string> {
	const from = p.frames.length;
	p.send(line);
	const f = await p.until((f) => f.t === "msg" && (typeof text === "string" ? f.m.text.includes(text) : text.test(f.m.text)), ms, from);
	return (f as Extract<ServerFrame, { t: "msg" }>).m.text;
}
const give = async (s: SpaceLike, at: string, proto: string, n = 1) => { const p = (await eventually(() => resolvePrototype(s, proto), 10_000, proto))!; for (let i = 0; i < n; i++) await spawn(s, null, w, p, { location: at, x: -1, y: -1 }); };

test("from the seed to ripe every sort takes a day of the second clock at least, on compost too", () => {
	for (const s of g.sorts) for (const factor of [1, 0.75]) assert.ok(stageMs(g, s, 0, factor, 24) + stageMs(g, s, 1, factor, 24) >= 24 * DAY - 1, `${s.key} ${factor}`);
	const kohl = g.sorts.find((s) => s.key === "strandkohl")!;
	assert.equal(stageMs(g, kohl, 1, 1.5, 24), kohl.grow[1] * 1.5 * 24, "slower in weeds and fog as before");
});

test("every island without a community bed gets one, once, on grass with a free row round it and something growing", { timeout: 120_000 }, async () => {
	const stack = await startStack();
	process.env.SPACES_MMO_COMMONS = "";
	try {
		const s = stack.space, islands = [...new Set(w.rooms.filter((r) => !r.goal).map((r) => r.island))];
		assert.equal(await commonsTick(s, w), islands.length);
		assert.equal(await commonsTick(s, w), 0, "then there is nothing to do");
		const beds = (await s.readAll({ type: "Bed", fields: { kind: "gemein" } })).map((e) => e.fields as unknown as BedFields);
		assert.deepEqual(beds.map((b) => w.rooms.find((r) => r.roomId === b.room)!.island).sort(), [...islands].sort());
		for (const b of beds) {
			const ground = w.rooms.find((r) => r.roomId === b.room)!.ground, exits = w.exits.filter((x) => x.room === b.room);
			for (let y = b.y; y < b.y + b.h; y++) for (let x = b.x; x < b.x + b.w; x++) assert.ok(ground[y]![x] === "," && !inDoorway(exits, { x, y }), `${b.room} ${x},${y}`);
			assert.equal(b.plants.length, g.commons.start!.length);
			assert.equal(await s.count({ type: "Footprint", fields: { of: b.bedId } }), 1);
		}
	} finally { process.env.SPACES_MMO_COMMONS = "0"; await stack.close(); }
});

test("anyone waters another's bed but does not harvest it; from the community bed who helped today takes a part, and it is replanted", { timeout: 180_000 }, async () => {
	const srv = await startServer();
	try {
		const s = srv.stack.space, a = new Player(srv.url), b = new Player(srv.url);
		for (const [p, name] of [[a, "Anna"], [b, "Bert"]] as const) assert.equal((await p.post("/api/register", { name, password: "geheim-123" })).status, 200);
		await a.play(); const bert = (await b.play()).me.charId, at = (await arrived(s, bert))!.fields as unknown as { room: string; x: number; y: number };
		const ripe = (x: number) => ({ x, y: at.y - 1, sort: "moehre", stage: 2 as const, dueWorldMs: FOREVER });
		const bed = (o: Partial<BedFields>) => ({ bedId: "b", room: at.room, x: at.x - 1, y: at.y - 1, w: 3, h: 1, owner: "x", ownerName: "Mira", accountId: "x", beaconId: "feuer-bucht", points: 1, sponsors: [], plants: [ripe(at.x - 1), ripe(at.x)], wateredWorldMs: -1e12, weedy: false, dueWorldMs: FOREVER, untilWorldMs: FOREVER, at: 0, ...o });
		await s.write({ type: "Bed", fields: bed({}) as never }, null, FOREVER);
		await give(s, bert, "wasserkanne", 2);
		await does(b, "gieße", "gießt das Beet von Mira");
		await does(b, "ernte", "ernten dürfen der Besitzer");
		assert.equal((await s.readAll({ type: "Deed", fields: { kind: "garten" } })).length, 1, "a point for a dry bed");
		await s.take({ type: "Bed", fields: { bedId: "b" } }, 5_000);
		await s.write({ type: "Bed", fields: bed({ bedId: "c", kind: "gemein", owner: "npc-dorf", ownerName: "allen", accountId: "npc-dorf" }) as never }, null, FOREVER);
		await does(b, "ernte", "wer heute dort geholfen hat");
		await does(b, "gieße", "gießt das Gemeinschaftsbeet");
		assert.match(await does(b, "ernte", "erntet das Gemeinschaftsbeet"), /6 Möhre/);
		const now = (await s.readAll({ type: "Bed", fields: { bedId: "c" } }))[0]!.fields as unknown as BedFields;
		assert.deepEqual(now.plants.map((p) => p.stage).sort(), [0, 2], "what was taken grows anew, the rest is left");
		assert.match(await does(b, "beet", "Gemeinschaftsbeet"), /^Gemeinschaftsbeet \(/);
		await Promise.all([a.leave(), b.leave()]);
	} finally { await srv.close(); }
});
