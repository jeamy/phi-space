// What a finger means on the map, and names that do not cover one another (docs/3d-welt-und-raster-plan-2026-11-21.en.md
// section 3, "2D", and section 2.3, decision 1). At scale 2 a cell is 16 pixels at nominal zoom, less than a finger: a
// tap on free ground names the cell under it, but a tap within TOUCH_PX of a figure, a thing or an exit names that
// instead. The radius is in screen pixels, the same in 2D and 3D; a mouse points exactly and keeps the cell. Four
// figures side by side carry four names: each is lifted, in screen pixels, until it covers no other. Pure: the views
// give the screen positions.
import type { CharView, ObjView } from "../shared/frames.ts";
import { gridScale } from "../shared/rules.ts";

/** How far from a figure, a thing or an exit a finger still names it (CSS pixels on the screen). */
export const TOUCH_PX = 24;

type Cell = { x: number; y: number };
/** Something a finger may mean: the cells it covers, and whether it is a figure (its body stands above its cell). */
export type TouchTarget = { cells: Cell[]; figure: boolean };

/** What draws nothing a finger could mean, or lies under everything (a track, a road, a zone's tint). */
const UNDER = new Set(["road", "track", "zone", "train", "liner"]);

/** The figures (not the own one: a tap beside it is a step) and the things of the room a finger may mean. */
export function touchTargets(chars: Map<string, CharView>, objs: Map<string, ObjView>, room: string, me: string): TouchTarget[] {
	const out: TouchTarget[] = [];
	for (const c of chars.values()) if (c.charId !== me) out.push({ cells: [{ x: c.x, y: c.y }], figure: true });
	for (const o of objs.values()) {
		if (o.location !== room || UNDER.has(o.kind) || (o.through && o.kind !== "exit")) continue;
		const cells: Cell[] = [];
		for (let y = o.y; y < o.y + (o.h ?? 1); y++) for (let x = o.x; x < o.x + (o.w ?? 1); x++) cells.push({ x, y });
		out.push({ cells, figure: false });
	}
	return out;
}

/** The cell a finger names: `cell` (under the finger) when a figure stands on it; else a figure drawn under the finger;
 *  else `cell` when a thing or an exit lies on it or nothing is near; else the cell of the target nearest to the finger
 *  on the screen within `radius` (the nearest cell of an area). A figure is drawn a cell of scale 1 wide, so at scale 2
 *  it covers half a cell of its neighbours, a thing's as well: in the square of that width around its feet or its body's
 *  middle the finger names the figure, the nearest of them (at scale 1 in 2D that square is its own cell).
 *  `screenOf(x, y, body)` is where a cell's middle lies on the screen, or with `body` the middle of a figure on it. */
export function touchPick(cell: Cell | null, tap: Cell, targets: TouchTarget[], screenOf: (x: number, y: number, body: boolean) => Cell | null, radius = TOUCH_PX, scale = gridScale()): Cell | null {
	const under = cell && targets.find((t) => t.cells.some((c) => c.x === cell.x && c.y === cell.y));
	if (under && under.figure) return cell;
	let drawn: Cell | null = null, nearestDrawn = Infinity;
	for (const t of targets) if (t.figure) for (const c of t.cells) {
		// a cell's width on the screen: the longer of its two sides (the 3D view shortens the one that points away)
		const feet = screenOf(c.x, c.y, false), right = screenOf(c.x + 1, c.y, false), below = screenOf(c.x, c.y + 1, false);
		if (!feet || !right || !below) continue;
		const half = (Math.max(Math.hypot(right.x - feet.x, right.y - feet.y), Math.hypot(below.x - feet.x, below.y - feet.y)) * scale) / 2;
		for (const p of [feet, screenOf(c.x, c.y, true)]) {
			if (!p || Math.max(Math.abs(p.x - tap.x), Math.abs(p.y - tap.y)) >= half) continue;
			const d = Math.hypot(p.x - tap.x, p.y - tap.y);
			if (d < nearestDrawn) { nearestDrawn = d; drawn = c; }
		}
	}
	if (drawn) return drawn;
	if (under) return cell;
	let best: Cell | null = null, nearest = radius;
	for (const t of targets) for (const c of t.cells) for (const body of t.figure ? [false, true] : [false]) {
		const p = screenOf(c.x, c.y, body);
		if (!p) continue;
		const d = Math.hypot(p.x - tap.x, p.y - tap.y);
		if (d <= nearest) { nearest = d; best = c; }
	}
	return best ?? cell;
}

/** How far from the drawn picture of a small animal a finger and a mouse still name it (CSS pixels on the screen). */
export const CREATURE_PX = { touch: 26, mouse: 16 } as const;
/** The one of `seen` (places on the screen) nearest to `tap` within `radius`, or none; `size`: how far it reaches around its place
 *  (the shine of a glow-worm), the radius counts from there. */
export function nearestSeen<T extends Cell & { size?: number }>(tap: Cell, seen: Iterable<T>, radius: number): T | null {
	let best: T | null = null, near = radius;
	for (const p of seen) { const d = Math.hypot(p.x - tap.x, p.y - tap.y) - (p.size ?? 0); if (d <= near) { near = d; best = p; } }
	return best;
}

/** A name's box on the screen (left, top, width, height in pixels); `first` puts it before the others (the own name). */
export type LabelBox = { id: string; x: number; y: number; w: number; h: number; first?: boolean };

/** How far (pixels, up) each name is lifted so that none covers another: the own name first, then from the front (the
 *  lowest on the screen) backwards, each at the lowest of its places that is free: its own, or one, two, … names'
 *  heights higher. At most `levels` lifts; a name that finds no free place stays where it is. */
export function liftLabels(boxes: LabelBox[], levels = 6): Map<string, number> {
	const order = [...boxes].sort((a, b) => Number(!!b.first) - Number(!!a.first) || b.y - a.y || a.x - b.x);
	const placed: Array<{ x: number; y: number; w: number; h: number }> = [], out = new Map<string, number>();
	const meets = (a: { x: number; y: number; w: number; h: number }) => placed.some((b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h);
	for (const box of order) {
		let lift = 0;
		for (let k = 0; k <= levels; k++) if (!meets({ ...box, y: box.y - k * box.h })) { lift = k * box.h; break; }
		placed.push({ ...box, y: box.y - lift });
		out.set(box.id, lift);
	}
	return out;
}
