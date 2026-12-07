// The large ship's voyage as the page sees it (docs/schiff-plan-2026-12-07.en.md step 1): the world map's chart (every room at
// its place, a cell of the atlas preview a unit), the ship's way over its water leg by leg (shared/liner.ts seaWays), where the
// ship is on it at a world time and which way it heads, and the island beside it. Pure: the world map (Atlas.tsx) and the view
// from the rail (VoyageView3D.tsx) draw from the same numbers, and both follow the world time without a state of the space.
import type { AtlasView } from "../shared/frames.ts";
import { alongWay, seaWays, shipState, type Timetable } from "../shared/liner.ts";

/** A room's cell of the chart: a room is ROOM_W × ROOM_H units on it, wherever its preview is smaller. */
export const ROOM_W = 24, ROOM_H = 16;

export type Chart = { x0: number; y0: number; cols: number; rows: number; /** units of the chart, ROOM_W × ROOM_H a room */ w: number; h: number; ways: Array<Array<{ x: number; y: number }>> };

/** Where a room lies on the chart (its north-west corner, in units). */
export const roomAt = (c: Pick<Chart, "x0" | "y0">, r: { x: number; y: number }) => ({ px: (r.x - c.x0) * ROOM_W, py: (r.y - c.y0) * ROOM_H });

/** The chart of the world map: its extent, and the ship's way over the water (not over the islands). */
export function chartOf(atlas: AtlasView, t: Timetable | null): Chart {
	const xs = atlas.rooms.map((r) => r.x), ys = atlas.rooms.map((r) => r.y);
	const x0 = Math.min(...xs), y0 = Math.min(...ys), cols = Math.max(...xs) - x0 + 1, rows = Math.max(...ys) - y0 + 1, w = cols * ROOM_W, h = rows * ROOM_H;
	if (!t) return { x0, y0, cols, rows, w, h, ways: [] };
	const wet = new Uint8Array(w * h).fill(1);
	for (const r of atlas.rooms) {
		const { px, py } = roomAt({ x0, y0 }, r);
		r.ground.forEach((row, y) => [...row].forEach((k, x) => { if (px + x < w && py + y < h) wet[(py + y) * w + px + x] = k === "~" ? 1 : 0; }));
	}
	const ways = seaWays(t, w, h, (x, y) => wet[y * w + x] === 1, (st) => ({ x: (st.x - x0 + 0.5) * ROOM_W, y: (st.y - y0 + 0.5) * ROOM_H }));
	return { x0, y0, cols, rows, w, h, ways };
}

export type ShipOnChart = { x: number; y: number; /** the heading, atan2 of the way ahead on the chart (x east, y south) */ heading: number; /** the stop it lies at, or null while it sails */ lies: number | null };

/** Where the ship is on its way at world time `now`: lying in a bay it waits at the start of its next leg, sailing it is
 *  that far along the way. Its heading looks along the leg (lying, along the leg it will sail). */
export function shipOn(chart: Chart, t: Timetable, now: number): ShipOnChart | null {
	const st = shipState(t, now), way = chart.ways[st.from];
	if (!way || way.length < 2) return null;
	const on = alongWay(way, st.lies !== null ? 0 : st.f);
	// at the end of a way the point ahead is the point itself: the heading of the way's last piece
	const [ax, ay] = on.ahead.x === on.x && on.ahead.y === on.y ? [way.at(-1)!.x - way.at(-2)!.x, way.at(-1)!.y - way.at(-2)!.y] : [on.ahead.x - on.x, on.ahead.y - on.y];
	return { x: on.x, y: on.y, heading: Math.atan2(ay, ax), lies: st.lies };
}

/** The island nearest the ship (by its nearest land cell on the chart) and on which side it lies: starboard is to the right
 *  of the heading. Null when no land is within `reach` units. */
export function abeam(atlas: AtlasView, chart: Chart, ship: ShipOnChart, reach = 3 * ROOM_W): { island: string; side: "Steuerbord" | "Backbord" | "voraus" | "achteraus"; dist: number } | null {
	let best: { island: string; dx: number; dy: number; d: number } | null = null;
	for (const r of atlas.rooms) {
		// a cell of the preview a unit, as the world map draws it (and the ship's way runs over it)
		const { px, py } = roomAt(chart, r);
		r.ground.forEach((row, y) => [...row].forEach((k, x) => {
			if (k === "~") return;
			const dx = px + x + 0.5 - ship.x, dy = py + y + 0.5 - ship.y, d = Math.hypot(dx, dy);
			if (d <= reach && (!best || d < best.d)) best = { island: r.island, dx, dy, d };
		}));
	}
	if (!best) return null;
	const b = best as { island: string; dx: number; dy: number; d: number };
	// the bearing against the heading: ahead within 30°, astern within 30°, else to a side (y points south, so a positive
	// cross product is to the right)
	const hx = Math.cos(ship.heading), hy = Math.sin(ship.heading), along = (hx * b.dx + hy * b.dy) / b.d, cross = hx * b.dy - hy * b.dx;
	const side = along > Math.cos(Math.PI / 6) ? "voraus" : along < -Math.cos(Math.PI / 6) ? "achteraus" : cross > 0 ? "Steuerbord" : "Backbord";
	return { island: b.island, side, dist: b.d };
}
