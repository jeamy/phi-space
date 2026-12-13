// What a road covers on the ground (engine/commands/road.ts; MapView.tsx, MapView3D.tsx): a road is a line of cells, one
// cell wide, which at gridScale 2 is half a cell of scale 1. The cobble path it follows was resampled two by two with the
// grid (scripts/migrate-grid.ts), and a road traced at scale 2 is a strip of one cell too, so drawn by its cells alone it
// paves half the path. It is drawn on whole cells of scale 1 instead: every gridScale × gridScale block a cell of the road
// lies in, its walkable cells only (no slab on water or rock), paved once a road cell in it is paved. The road's cells and
// what the engine reads of them stay as they are; at scale 1 the beds are the road's cells.
import { gridScale } from "../shared/rules.ts";

export type Bed = { x: number; y: number; paved: boolean };

/** The cells a road's slabs cover, in the order of its cells; `open(x, y)`: the cell is walkable ground. */
export function roadBeds(cells: ReadonlyArray<{ x: number; y: number }>, paved: number, open: (x: number, y: number) => boolean, g = gridScale()): Bed[] {
	if (g === 1) return cells.map((c, i) => ({ x: c.x, y: c.y, paved: i < paved }));
	const out: Bed[] = [], at = new Map<string, Bed>(), mine = new Set(cells.map((c) => `${c.x},${c.y}`));
	cells.forEach((c, i) => {
		const bx = Math.floor(c.x / g) * g, by = Math.floor(c.y / g) * g;
		for (let dy = 0; dy < g; dy++) for (let dx = 0; dx < g; dx++) {
			const x = bx + dx, y = by + dy, k = `${x},${y}`;
			if (!mine.has(k) && !open(x, y)) continue;
			const b = at.get(k);
			if (b) { if (i < paved) b.paved = true; continue; }
			const nb = { x, y, paved: i < paved };
			at.set(k, nb); out.push(nb);
		}
	});
	return out;
}
