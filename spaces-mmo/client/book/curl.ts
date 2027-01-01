// The leaf that turns, bent over strips (after the strip curl of w1-system-flipbook, src/engine/computeStripTransforms.ts, MIT): the leaf
// is cut into upright strips, each hinged on the one before it and turned a little less, so it bows while it goes over.
export type Strip = { css: string; /** degrees of the strip's face from lying on the right (0) to lying on the left (180) */ angle: number };
type M = number[];
const IDENTITY: M = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
function times(a: M, b: M): M {
	const out = new Array<number>(16).fill(0);
	for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) out[c * 4 + r]! += a[k * 4 + r]! * b[c * 4 + k]!;
	return out;
}
const moveX = (x: number): M => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, 0, 0, 1];
const turnY = (deg: number): M => { const c = Math.cos(deg * Math.PI / 180), s = Math.sin(deg * Math.PI / 180); return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]; };
const clean = (v: number) => (Math.abs(v) < 1e-9 ? 0 : +v.toFixed(6));
/** Most a leaf bows, in degrees over its whole width. */
export const BEND = 38;
/** The strips of a leaf `width` wide at `progress` (0: on the right, 1: on the left), from the spine outwards. */
export function strips(progress: number, width: number, count: number, bend = BEND): Strip[] {
	const p = Math.max(0, Math.min(1, progress)), step = count > 1 ? (Math.sin(p * Math.PI) * bend) / count : 0;
	const next = times(moveX(width / count), turnY(step));
	// the spine goes ahead of the outer edge by as much as the leaf bows
	let m = p === 0 ? IDENTITY : turnY(-p * 180);
	const out: Strip[] = [];
	for (let i = 0; i < count; i++) { out.push({ css: `matrix3d(${m.map(clean).join(",")})`, angle: p * 180 - step * i }); m = times(m, next); }
	return out;
}
/** How dark a face lies at `angle`: bright flat on either side, darkest upright. */
export const shade = (angle: number): number => +(Math.sin(Math.max(0, Math.min(180, angle)) * Math.PI / 180) * .34).toFixed(3);
/** Slow at both ends. */
export const eased = (t: number): number => (t < .5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
