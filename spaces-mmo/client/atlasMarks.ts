// Where the marks of the player's own things stand on the world map (Atlas.tsx).
import type { AtlasState } from "../shared/frames.ts";

export type MineKind = AtlasState["mine"][number]["kind"];

/** What is the player's, near each other and of one kind, as one mark with its number, and each mark moved aside until it
 *  covers no other. In pixels of the canvas; `size` is a mark's side. */
export function marksOf(mine: ReadonlyArray<{ kind: MineKind; x: number; y: number }>, size: number): Array<{ kind: MineKind; x: number; y: number; n: number }> {
	const out: Array<{ kind: MineKind; x: number; y: number; n: number }> = [];
	for (const m of mine) {
		const near = out.find((o) => o.kind === m.kind && Math.hypot(o.x - m.x, o.y - m.y) < size * 1.2);
		if (near) near.n++; else out.push({ kind: m.kind, x: m.x, y: m.y, n: 1 });
	}
	const set: typeof out = [];
	for (const m of out) {
		const free = (x: number, y: number) => set.every((o) => Math.abs(o.x - x) >= size || Math.abs(o.y - y) >= size);
		let at = { x: m.x, y: m.y };
		search: for (let ring = 0; ring < 6; ring++) for (let k = 0; k < (ring ? 8 : 1); k++) {
			const x = m.x + Math.cos((k * Math.PI) / 4) * ring * size * 0.75, y = m.y + Math.sin((k * Math.PI) / 4) * ring * size * 0.75;
			if (free(x, y)) { at = { x, y }; break search; }
		}
		set.push({ ...m, ...at });
	}
	return set;
}
