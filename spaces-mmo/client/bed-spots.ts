// Where a bed's plant is drawn (MapView.tsx, MapView3D.tsx). A bed holds as many plants as the same bed at scale 1
// (shared/rules.ts bedCapacity), and the engine puts them at the corners of its blocks of gridScale × gridScale cells
// first (engine/commands/garden.ts pflanze). A plant alone in such a block, the whole block inside the bed, is drawn in the
// block's middle, where it stood at scale 1; any other at the middle of its cell. At scale 1 every plant is at its cell.
import { gridScale } from "../shared/rules.ts";

/** The middle a plant is drawn at, in cells from the bed's corner (`p.x + 0.5` for a plant at the middle of its cell). */
export function plantSpot(p: { x: number; y: number }, plants: ReadonlyArray<{ x: number; y: number }>, bed: { w: number; h: number }, g = gridScale()): { x: number; y: number } {
	const bx = Math.floor(p.x / g) * g, by = Math.floor(p.y / g) * g;
	const inside = bx + g <= bed.w && by + g <= bed.h;
	const alone = inside && !plants.some((q) => q !== p && Math.floor(q.x / g) * g === bx && Math.floor(q.y / g) * g === by);
	return g > 1 && alone ? { x: bx + g / 2, y: by + g / 2 } : { x: p.x + 0.5, y: p.y + 0.5 };
}
