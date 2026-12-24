// The large ship's voyage as the page sees it (docs/schiff-plan-2026-12-07.en.md step 1): the world map's chart (every room at
// its place, a cell of the atlas preview a unit), the ship's way over its water leg by leg (shared/liner.ts seaWays), where the
// ship is on it at a world time and which way it heads, and the island beside it. Pure: the world map (Atlas.tsx) and the view
// from the rail (VoyageView3D.tsx) draw from the same numbers, and both follow the world time without a state of the space.
import type { AtlasView } from "../shared/frames.ts";
import { alongWay, seaWays, shipState, type Timetable } from "../shared/liner.ts";

/** A room's cell of the chart: a room is ROOM_W × ROOM_H units on it, wherever its preview is smaller. */
export const ROOM_W = 24, ROOM_H = 16;

/** How many cells the ship's way keeps off the land where it can (it is SHIP_LENGTH long and turns at the ends of its legs). */
export const CLEARANCE = 3;

export type Chart = { x0: number; y0: number; cols: number; rows: number; /** units of the chart, ROOM_W × ROOM_H a room */ w: number; h: number; ways: Array<Array<{ x: number; y: number }>> };

/** Where a room lies on the chart (its north-west corner, in units). */
export const roomAt = (c: Pick<Chart, "x0" | "y0">, r: { x: number; y: number }) => ({ px: (r.x - c.x0) * ROOM_W, py: (r.y - c.y0) * ROOM_H });

/** The chart of the world map: its extent, and the ship's way over the water (not over the islands). */
const CHARTS = new WeakMap<AtlasView["rooms"], Map<string, Chart>>();
/** The chart of an atlas and a timetable. The ways over the water are a search over every cell of the world, tried at
 *  several distances from land, and the page asks at every redraw: worked out once per atlas and stops. */
export function chartOf(atlas: AtlasView, t: Timetable | null): Chart {
	const key = t ? JSON.stringify(t.stops) : "";
	let known = CHARTS.get(atlas.rooms);
	if (!known) CHARTS.set(atlas.rooms, known = new Map());
	let chart = known.get(key);
	if (!chart) known.set(key, chart = drawChart(atlas, t));
	return chart;
}
function drawChart(atlas: AtlasView, t: Timetable | null): Chart {
	const xs = atlas.rooms.map((r) => r.x), ys = atlas.rooms.map((r) => r.y);
	const x0 = Math.min(...xs), y0 = Math.min(...ys), cols = Math.max(...xs) - x0 + 1, rows = Math.max(...ys) - y0 + 1, w = cols * ROOM_W, h = rows * ROOM_H;
	if (!t) return { x0, y0, cols, rows, w, h, ways: [] };
	const wet = new Uint8Array(w * h).fill(1);
	for (const r of atlas.rooms) {
		const { px, py } = roomAt({ x0, y0 }, r);
		r.ground.forEach((row, y) => [...row].forEach((k, x) => { if (px + x < w && py + y < h) wet[(py + y) * w + px + x] = k === "~" ? 1 : 0; }));
	}
	// the ship is SHIP_LENGTH cells long and turns at the ends of its legs: its way keeps CLEARANCE cells off the land where
	// the water allows, else two, else one, and only a leg that has no other goes along the shore (seaWays draws the straight
	// line for a leg without any way)
	const at = (st: { x: number; y: number }) => ({ x: (st.x - x0 + 0.5) * ROOM_W, y: (st.y - y0 + 0.5) * ROOM_H });
	const off = (r: number) => {
		if (!r) return wet;
		const out = new Uint8Array(w * h);
		for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
			let ok = wet[y * w + x] === 1;
			for (let dy = -r; ok && dy <= r; dy++) for (let dx = -r; ok && dx <= r; dx++) {
				const nx = x + dx, ny = y + dy;
				if (dx * dx + dy * dy <= r * r && nx >= 0 && ny >= 0 && nx < w && ny < h && wet[ny * w + nx] !== 1) ok = false;
			}
			out[y * w + x] = ok ? 1 : 0;
		}
		return out;
	};
	const tries = [CLEARANCE, 2, 1, 0].map((r) => { const m = off(r); return seaWays(t, w, h, (x, y) => m[y * w + x] === 1, at); });
	const straight = (way: Array<{ x: number; y: number }>, i: number) => { const a = at(t.stops[i]!), b = at(t.stops[(i + 1) % t.stops.length]!); return way.length === 2 && way[0]!.x === a.x && way[0]!.y === a.y && way[1]!.x === b.x && way[1]!.y === b.y; };
	const ways = t.stops.map((_, i) => tries.map((ws) => ws[i]!).find((way) => !straight(way, i)) ?? tries.at(-1)![i]!);
	return { x0, y0, cols, rows, w, h, ways };
}

/** Where the ship is on the chart, in cells (a way's points are cells: the middle of cell x is x + 0.5). */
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
			const dx = px + x - ship.x, dy = py + y - ship.y, d = Math.hypot(dx, dy);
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
