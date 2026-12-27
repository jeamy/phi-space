// A skin over rings (3D v3, docs/3D-V3/README.md): the round bodies of the 3D view, from a figure's coat to a barrel, as a
// few numbers a ring. The level of detail chooses how many corners a ring has. Visual only.
import { modelLevel } from "./modelDetail3d.ts";

type T = typeof import("three");
type Geo = import("three").BufferGeometry;
type V3 = [number, number, number];
/** A ring of a loft: its height, half its width and depth, and how far its middle stands to the side and to the front. */
export type Ring = [y: number, rx: number, rz: number, cx?: number, cz?: number];

/** The rings joined from top to bottom and closed at both ends; `round` corners a ring in the room's view, fewer far away
 *  (and every second ring), more close up. It carries no parameters, so the level of detail leaves it as it is. */
export function loftGeometry(t: T, round: number, rings: readonly Ring[]): Geo {
	const level = modelLevel(), n = level === "far" ? Math.min(5, round) : level === "near" ? Math.round(round * 1.75) : round;
	const used = level === "far" && rings.length > 4 ? rings.filter((_, i) => i % 2 === 0 || i === rings.length - 1) : rings, pos: number[] = [];
	const at = ([y, rx, rz, cx = 0, cz = 0]: Ring, k: number): V3 => { const a = (k / n) * Math.PI * 2; return [cx + Math.sin(a) * rx, y, cz + Math.cos(a) * rz]; };
	for (let i = 0; i + 1 < used.length; i++) for (let k = 0; k < n; k++) { const a = at(used[i]!, k), b = at(used[i]!, k + 1), c = at(used[i + 1]!, k), d = at(used[i + 1]!, k + 1); pos.push(...a, ...c, ...b, ...b, ...c, ...d); }
	for (const [r, up] of [[used[0]!, true], [used[used.length - 1]!, false]] as const) for (let k = 1; k + 1 < n; k++) pos.push(...at(r, 0), ...at(r, up ? k : k + 1), ...at(r, up ? k + 1 : k));
	const g = new t.BufferGeometry(); g.setAttribute("position", new t.Float32BufferAttribute(pos, 3));
	return g;
}

/** A surface from a grid of points, `at(u, v)` for u and v from 0 to 1; seen from both sides with `both`. */
export function sheet(t: T, nu: number, nv: number, at: (u: number, v: number) => V3, both = false): Geo {
	const pos: number[] = [];
	for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
		const a = at(i / nu, j / nv), b = at((i + 1) / nu, j / nv), c = at(i / nu, (j + 1) / nv), e = at((i + 1) / nu, (j + 1) / nv);
		pos.push(...a, ...c, ...b, ...b, ...c, ...e);
		if (both) pos.push(...a, ...b, ...c, ...b, ...e, ...c);
	}
	const g = new t.BufferGeometry(); g.setAttribute("position", new t.Float32BufferAttribute(pos, 3));
	return g;
}
