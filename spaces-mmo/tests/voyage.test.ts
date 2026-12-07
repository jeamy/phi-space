// The large ship's voyage as the page sees it (client/voyage.ts, docs/schiff-plan-2026-12-07.en.md step 1): the chart of the
// world map with the ship's way over its water, where the ship is at a world time, and the island beside it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadWorld } from "../server/engine/world.ts";
import { linerOf, shipState } from "../shared/liner.ts";
import { previewGround } from "../shared/grid.ts";
import type { AtlasView } from "../shared/frames.ts";
import { abeam, chartOf, ROOM_H, ROOM_W, roomAt, shipOn } from "../client/voyage.ts";

const w = await loadWorld();
const t = linerOf(w)!;
const atlas: AtlasView = { rooms: w.rooms.filter((r) => r.map).map((r) => ({ roomId: r.roomId, name: r.name, island: r.island ?? "", x: r.map!.x, y: r.map!.y, ground: previewGround(r.ground, 1), fires: [] })), links: [] };
const startOf = (i: number) => { let m = 0; for (let k = 0; k < i; k++) m += t.stayMs + t.legMs[k]!; return m; };

test("the chart has a way over the water for every leg, inside the map", () => {
	const c = chartOf(atlas, t);
	assert.equal(c.ways.length, t.stops.length);
	for (const way of c.ways) for (const p of way) assert.ok(p.x >= 0 && p.y >= 0 && p.x <= c.w && p.y <= c.h, `${p.x},${p.y} inside ${c.w}×${c.h}`);
	assert.equal(chartOf(atlas, null).ways.length, 0, "no timetable, no way");
});

test("the ship lies at the start of its next leg, sails along it, and the island of the bay it lies in is beside it", () => {
	const c = chartOf(atlas, t), base = t.cycleMs * 10;
	for (let i = 0; i < t.stops.length; i++) {
		const lying = shipOn(c, t, base + startOf(i) + 1000)!;
		assert.equal(lying.lies, i);
		assert.deepEqual({ x: lying.x, y: lying.y }, c.ways[i]![0]);
		const near = abeam(atlas, c, lying);
		assert.ok(near, `land beside the bay of ${t.stops[i]!.island}`);
		assert.equal(near!.island, t.stops[i]!.island, `lying in the bay of ${t.stops[i]!.island}, its island is the nearest`);
		// halfway along the leg it has moved, and it heads on along the way
		const mid = base + startOf(i) + t.stayMs + t.legMs[i]! / 2;
		assert.equal(shipState(t, mid).lies, null);
		const sailing = shipOn(c, t, mid)!;
		assert.ok(Math.hypot(sailing.x - lying.x, sailing.y - lying.y) > 1, `leg ${i}: it moved`);
		assert.ok(Number.isFinite(sailing.heading));
	}
});

test("the ship keeps off the land: its whole hull is on the water, lying in every bay and all along every leg", () => {
	const c = chartOf(atlas, t), base = t.cycleMs * 10, land: Array<[number, number]> = [];
	for (const r of atlas.rooms) { const { px, py } = roomAt(c, r); r.ground.forEach((row, y) => [...row].forEach((k, x) => { if (k !== "~") land.push([px + x + 0.5, py + y + 0.5]); })); }
	// the gap between the hull's middle line (SHIP_LENGTH cells along its heading) and the nearest cell of land, in cells
	const gap = (s: { x: number; y: number; heading: number }) => { let min = Infinity; for (let u = -2; u <= 2; u += 0.25) { const x = s.x + 0.5 + Math.cos(s.heading) * u, y = s.y + 0.5 + Math.sin(s.heading) * u; for (const [lx, ly] of land) min = Math.min(min, Math.max(Math.abs(lx - x), Math.abs(ly - y)) - 0.5); } return min; };
	for (let i = 0; i < t.stops.length; i++) {
		assert.ok(gap(shipOn(c, t, base + startOf(i) + 1000)!) >= 0.5, `lying in the bay of ${t.stops[i]!.island}`);
		for (let f = 0.02; f < 1; f += 0.04) assert.ok(gap(shipOn(c, t, base + startOf(i) + t.stayMs + t.legMs[i]! * f)!) >= 0.5, `${t.stops[i]!.island}, ${Math.round(f * 100)} % of its leg`);
	}
});

test("the side of the island: right of the heading is starboard, left is port, in front ahead, behind astern", () => {
	// one room of open water with a single cell of land in its middle
	const ground = Array.from({ length: ROOM_H }, (_, y) => (y === 8 ? `${"~".repeat(12)}.${"~".repeat(ROOM_W - 13)}` : "~".repeat(ROOM_W)));
	const one: AtlasView = { rooms: [{ roomId: "r", name: "R", island: "Insel", x: 0, y: 0, ground, fires: [] }], links: [] };
	const c = chartOf(one, null), land = { x: roomAt(c, { x: 0, y: 0 }).px + 12, y: 8 };
	const at = (dx: number, dy: number, heading: number) => abeam(one, c, { x: land.x - dx, y: land.y - dy, heading, lies: null })!.side;
	// heading east (y points south): the land south of the ship is to its right
	assert.equal(at(0, 3, 0), "Steuerbord");
	assert.equal(at(0, -3, 0), "Backbord");
	assert.equal(at(-3, 0, 0), "achteraus");
	assert.equal(at(3, 0, 0), "voraus");
	// heading north: the land east of the ship is to its right
	assert.equal(at(3, 0, -Math.PI / 2), "Steuerbord");
	assert.equal(abeam(one, c, { x: land.x + 200, y: land.y, heading: 0, lies: null }), null, "too far: nothing beside");
});
