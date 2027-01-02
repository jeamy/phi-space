// The rest of the 3D models (props3d.ts has the first ones): the buildings of the later epochs and the things the world
// leaves lying about (a boat, barrels, crates, a stall, a salt basin, a ship's hull on the stocks, rocks, a wall, a tower
// stump, a charcoal kiln). Same style as there: primitives merged into one coloured geometry per kind, shared. A thing
// without a model here keeps the one it had (a hut, the scaffold), so a new plan or scenery piece is drawn from the start.
// Everything here is visual only (docs/architektur.en.md, "3D-Ansicht").
import { BARK, cached, fixed, GLOW, hut, LAMP, merge, rand, STONE, STONE_DARK, THATCH, WOOD, WOOD_DARK, type Geo, type Part, type T, type V3 } from "./props3d.ts";
import { loftGeometry, sheet, type Ring } from "./loft3d.ts";
import { modelLevel } from "./modelDetail3d.ts";

const SLATE = 0x5a5f70, BRICK = 0xa5503a, COPPER = 0xb87333, PLASTER = 0xd9cfb5, IRON = 0x3a3d44, SACK = 0xd8c9a0;

const b = (t: T, w: number, h: number, d: number, c: number, x: number, y: number, z: number, r?: V3): Part => ({ g: new t.BoxGeometry(w, h, d), c, p: [x, y, z], ...(r ? { r } : {}) });
/** A cylinder (or a cone frustum) standing on `y`: `r0` at its foot, `r1` at its top. */
const cy = (t: T, r0: number, r1: number, h: number, c: number, x: number, y: number, z: number, seg = 8, r?: V3): Part => ({ g: new t.CylinderGeometry(r1, r0, h, seg), c, p: [x, y + h / 2, z], ...(r ? { r } : {}) });
const ball = (t: T, r: number, c: number, x: number, y: number, z: number, s?: V3): Part => ({ g: new t.IcosahedronGeometry(r, 0), c, p: [x, y, z], ...(s ? { s } : {}) });
/** The upper half of a sphere, `rx`×`ry`×`rz`, standing on `y`. */
const dome = (t: T, rx: number, ry: number, rz: number, c: number, x: number, y: number, z: number, seg = 9): Part => ({ g: new t.SphereGeometry(1, seg, Math.ceil(seg / 2), 0, Math.PI * 2, 0, Math.PI / 2), c, p: [x, y, z], s: [rx, ry, rz] });

/** A gable roof over walls `ww`×`dd` whose top is at `y`: the two gables, the two slabs, the ridge along x. */
function gable(t: T, parts: Part[], ww: number, dd: number, y: number, rise: number, wall: number, roof: number, over = 0.08, x = 0): void {
	const tri = new t.Shape(); tri.moveTo(-dd / 2, 0); tri.lineTo(dd / 2, 0); tri.lineTo(0, rise); tri.closePath();
	parts.push({ g: new t.ExtrudeGeometry(tri, { depth: ww, bevelEnabled: false }), c: wall, p: [x - ww / 2, y, 0], r: [0, Math.PI / 2, 0] });
	const slope = Math.atan2(rise, dd / 2), len = Math.hypot(rise, dd / 2) + 0.14;
	for (const side of [-1, 1]) {
		parts.push(b(t, ww + 2 * over, 0.06, len, roof, x, y + rise / 2 + 0.04, side * (dd / 4 + 0.04), [side * slope, 0, 0]));
		if (modelLevel() === "near") for (let row = 0; row < 5; row++) {
			const offset = (row / 4 - 0.5) * len * 0.88;
			parts.push(b(t, ww + 2 * over, 0.012, 0.014, WOOD_DARK, x, y + rise / 2 + 0.04 - Math.sin(side * slope) * offset + Math.cos(slope) * 0.036, side * (dd / 4 + 0.04) + Math.cos(slope) * offset + Math.sin(side * slope) * 0.036, [side * slope, 0, 0]));
		}
		// v2: a fascia board along the eave, so the roof shows an edge and a thickness from below
		parts.push(b(t, ww + 2 * over + 0.02, 0.08, 0.05, WOOD_DARK, x, y + rise / 2 + 0.03 - (len / 2) * Math.sin(slope), side * (dd / 4 + 0.04 + (len / 2) * Math.cos(slope)), [side * slope, 0, 0]));
	}
	parts.push(b(t, ww + 2 * over, 0.07, 0.1, WOOD_DARK, x, y + rise + 0.05, 0));
}
/** A plain house: a plinth, walls with corner posts, a gable roof. The door and the rest are the caller's. */
function house(t: T, parts: Part[], w: number, d: number, o: { wall: number; roof: number; wh: number; rise: number; wide?: number }): { ww: number; dd: number; top: number } {
	const ww = w * (o.wide ?? 0.86), dd = d * 0.78, top = 0.1 + o.wh;
	parts.push(b(t, w * 0.94, 0.1, d * 0.9, STONE, 0, 0.05, 0), b(t, ww, o.wh, dd, o.wall, 0, 0.1 + o.wh / 2, 0));
	for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) parts.push(b(t, 0.1, o.wh + 0.04, 0.1, WOOD_DARK, (sx * ww) / 2, 0.1 + o.wh / 2 + 0.02, (sz * dd) / 2));
	gable(t, parts, ww, dd, top, o.rise, o.wall, o.roof);
	return { ww, dd, top };
}
const door = (t: T, parts: Part[], x: number, z: number, wide = 0.3, high = 0.48): void => {
	parts.push(b(t, wide, high, 0.04, 0x3a2a18, x, 0.1 + high / 2, z + 0.015));
	if (modelLevel() === "near") {
		for (let i = 1; i < 4; i++) parts.push(b(t, 0.007, high * 0.95, 0.006, WOOD_DARK, x - wide / 2 + i * wide / 4, 0.1 + high / 2, z + 0.039));
		parts.push(ball(t, 0.015, COPPER, x + wide * 0.3, 0.1 + high * 0.48, z + 0.05));
	}
};
const lit = (t: T, parts: Part[], x: number, y: number, z: number): void => {
	parts.push(b(t, 0.26, 0.22, 0.04, WOOD_DARK, x, y, z + 0.015), b(t, 0.18, 0.14, 0.05, LAMP, x, y, z + 0.02));
	if (modelLevel() === "near") parts.push(b(t, 0.014, 0.15, 0.012, WOOD_DARK, x, y, z + 0.05), b(t, 0.19, 0.014, 0.012, WOOD_DARK, x, y, z + 0.05), b(t, 0.3, 0.025, 0.08, STONE, x, y - 0.12, z + 0.025));
};
const chimney = (t: T, parts: Part[], x: number, y: number, z: number, h: number, c = STONE_DARK): void => {
	parts.push(b(t, 0.16, h, 0.16, c, x, y + h / 2, z), b(t, 0.21, 0.04, 0.21, STONE, x, y + h + 0.02, z));
	if (modelLevel() === "near") for (let row = 1; row * 0.12 < h; row++) parts.push(b(t, 0.163, 0.009, 0.163, STONE, x, y + row * 0.12, z));
};
/** A round body over rings (loft3d.ts), standing at `x, y, z`. */
const lo = (t: T, round: number, rings: Ring[], c: number, x = 0, y = 0, z = 0, r?: V3, m?: Part["m"]): Part => ({ g: loftGeometry(t, round, rings), c, p: [x, y, z], ...(r ? { r } : {}), ...(m ? { m } : {}) });
/** A board or a slat: a box that keeps its twelve faces at every level of detail. */
const slat = (t: T, w: number, h: number, d: number, c: number, x: number, y: number, z: number, r?: V3): Part => ({ g: fixed(t, new t.BoxGeometry(w, h, d)), c, p: [x, y, z], ...(r ? { r } : {}) });
/** A barrel's half width at height `y` of its 0.42: it bulges in the middle. */
const barrelWide = (y: number) => 0.158 + 0.042 * Math.sin(Math.PI * Math.max(0, Math.min(1, y / 0.42)));
/** A barrel: bulging staves, iron hoops that follow them, a lid set in below the rim. Upright at `x, y, z`, or turned by `r`
 *  round its middle. */
const barrelAt = (t: T, parts: Part[], x: number, y: number, z: number, r?: V3): void => {
	const mid = 0.21, put = (rings: Ring[], c: number, m?: Part["m"]) => parts.push(lo(t, 9, rings.map(([h, ...rest]) => [h - mid, ...rest] as Ring), c, x, y + mid, z, r, m));
	put([0.42, 0.33, 0.21, 0.09, 0].map((h) => [h, barrelWide(h), barrelWide(h)]), WOOD);
	for (const [h, tall] of modelLevel() === "far" ? [[0.21, 0.1]] as const : [[0.385, 0.03], [0.29, 0.024], [0.13, 0.024], [0.035, 0.03]] as const) put([[h + tall / 2, barrelWide(h + tall / 2) + 0.005, barrelWide(h + tall / 2) + 0.005], [h - tall / 2, barrelWide(h - tall / 2) + 0.005, barrelWide(h - tall / 2) + 0.005]], IRON);
	put([[0.424, 0.139, 0.139], [0.41, 0.139, 0.139]], 0x3a2a1a); // the shade inside the rim
	put([[0.427, 0.122, 0.122], [0.41, 0.122, 0.122]], 0xa88a5c, "wood");
	if (modelLevel() === "near") put([[0.445, 0.018, 0.018], [0.42, 0.022, 0.022]], WOOD_DARK); // the bung
};
/** A crate of slats on four posts, dark between them, a lid of boards. */
const crateAt = (t: T, parts: Part[], x: number, y: number, z: number, s: number, turn = 0): void => {
	const cos = Math.cos(turn), sin = Math.sin(turn);
	const put = (w: number, h: number, d: number, c: number, px: number, py: number, pz: number) => parts.push(slat(t, w * s, h * s, d * s, c, x + (px * cos + pz * sin) * s, y + py * s, z + (pz * cos - px * sin) * s, [0, turn, 0]));
	put(0.9, 0.9, 0.9, 0x2e2116, 0, 0.47, 0);
	const rows = modelLevel() === "far" ? 1 : 3, light = 0xa88a5c;
	for (let i = 0; i < rows; i++) {
		const h = rows === 1 ? 0.8 : 0.26, up = (i + 0.5) * (0.96 / rows) + 0.02, c = i % 2 ? WOOD : light;
		for (const side of [-1, 1]) { put(0.98, h, 0.05, c, 0, up, side * 0.47); put(0.05, h, 0.98, c, side * 0.47, up, 0); put(0.98, 0.05, h, i % 2 ? light : WOOD, 0, side > 0 ? 0.97 : 0.02, (i - (rows - 1) / 2) * 0.32); }
	}
	for (const sx of [-1, 1]) for (const sz of [-1, 1]) put(0.1, 1, 0.1, WOOD_DARK, sx * 0.47, 0.5, sz * 0.47);
	if (modelLevel() === "near") for (const sx of [-1, 1]) for (const up of [0.18, 0.5, 0.82]) for (const sz of [-1, 1]) put(0.022, 0.022, 0.012, IRON, sx * 0.47, up, sz * 0.525);
};
/** A filled sack: sagging on the ground, tied at its neck. */
const sackAt = (t: T, parts: Part[], x: number, y: number, z: number): void => {
	parts.push(lo(t, 8, [[0.285, 0.045, 0.03], [0.255, 0.05, 0.035], [0.235, 0.026, 0.024], [0.2, 0.068, 0.06], [0.12, 0.103, 0.09], [0.04, 0.108, 0.097], [0, 0.085, 0.076]], SACK, x, y, z, [0, x * 7, 0]), lo(t, 6, [[0.243, 0.032, 0.03], [0.228, 0.032, 0.03]], 0x7a5c3a, x, y, z));
};
/** The bare hull of a ship on a keel along x: stem and stern posts, ribs leaning out, a few planks at the stern. */
function hullFrame(t: T, parts: Part[], len: number, wide: number, y: number, high: number): void {
	parts.push(b(t, len, 0.08, 0.09, WOOD_DARK, 0, y + 0.05, 0), b(t, 0.08, high * 0.95, 0.08, WOOD_DARK, len / 2, y + high * 0.5, 0, [0, 0, -0.35]), b(t, 0.08, high * 0.8, 0.08, WOOD_DARK, -len / 2, y + high * 0.42, 0, [0, 0, 0.18]));
	const n = Math.max(3, Math.round(len * 2.4));
	for (let i = 0; i < n; i++) {
		const f = (i + 0.5) / n - 0.5, spread = 1 - Math.pow(f * 2, 2) * 0.8, bottom = wide * spread * 0.1, top = wide * spread * 0.5;
		for (const side of [-1, 1]) parts.push(b(t, 0.05, Math.hypot(high, top - bottom), 0.05, WOOD, f * len, y + 0.05 + high / 2, (side * (bottom + top)) / 2, [side * Math.atan2(top - bottom, high), 0, 0]));
		parts.push(b(t, 0.05, 0.05, top * 2, WOOD, f * len, y + 0.07 + high * 0.55, 0));
	}
	for (let k = 0; k < 3; k++) for (const side of [-1, 1]) parts.push(b(t, len * 0.4, 0.045, 0.03, 0xb08a58, -len * 0.26, y + 0.12 + k * 0.1, (side * wide * (0.2 + k * 0.07)) / 1, [side * 0.3, 0, 0]));
}

// ---- buildings ----

/** The storehouse: a broad barn with a double door, sacks and a crate by it. */
function storehouse(t: T, w: number, d: number, variant: number): Geo {
	return cached(`lagerhaus:${w}x${d}:${variant}`, () => {
		const parts: Part[] = [], { ww, dd } = house(t, parts, w, d, { wall: 0x9a7a4a, roof: THATCH[variant % 3]!, wh: 0.62, rise: 0.38 }), front = dd / 2 + 0.02;
		parts.push(b(t, 0.7, 0.52, 0.04, WOOD_DARK, 0, 0.36, front));
		for (const a of [0.85, -0.85]) parts.push(b(t, 0.56, 0.04, 0.045, WOOD, 0, 0.36, front + 0.02, [0, 0, a]));
		for (let i = 0; i < 3; i++) sackAt(t, parts, ww / 2 + 0.16 + (i % 2) * 0.05, i > 1 ? 0.2 : 0, dd * 0.25 + (i % 2) * 0.2);
		crateAt(t, parts, -ww / 2 - 0.2, 0, dd * 0.3, 0.3); crateAt(t, parts, -ww / 2 - 0.2, 0.3, dd * 0.3, 0.22, 0.4);
		return merge(t, parts, "lagerhaus");
	});
}
/** The quarry: a worked floor, three terraces of the face, cut blocks, a crane, a pickaxe in a block. */
function quarry(t: T, w: number, d: number): Geo {
	return cached(`steinbruch:${w}x${d}`, () => {
		const r = rand("quarry"), parts: Part[] = [cy(t, w * 0.48, w * 0.46, 0.06, 0x9a9384, 0, 0, 0, 10)];
		for (let i = 0; i < 3; i++) { const hh = 0.2 + i * 0.2; parts.push(b(t, w * 0.8 - i * 0.16, hh, d * 0.17, i % 2 ? STONE : STONE_DARK, 0, 0.06 + hh / 2, -d * 0.14 - i * d * 0.13)); }
		for (let i = 0; i < 4; i++) parts.push(b(t, 0.2 + r() * 0.12, 0.16 + r() * 0.1, 0.2 + r() * 0.1, i % 2 ? 0xa39e90 : STONE, -w * 0.3 + i * w * 0.2, 0.14 + (i % 2) * 0.05, d * 0.22 + r() * 0.1, [0, r() * 0.6, 0]));
		parts.push(b(t, 0.06, 0.95, 0.06, WOOD_DARK, w * 0.3, 0.5, d * 0.05, [0, 0, -0.08]), b(t, 0.6, 0.06, 0.06, WOOD_DARK, w * 0.3 - 0.28, 0.95, d * 0.05), b(t, 0.015, 0.4, 0.015, 0xcdb98d, w * 0.3 - 0.5, 0.75, d * 0.05), b(t, 0.14, 0.12, 0.14, STONE, w * 0.3 - 0.5, 0.5, d * 0.05));
		parts.push(b(t, 0.04, 0.4, 0.04, WOOD, -w * 0.05, 0.4, d * 0.1, [0, 0, 0.5]), b(t, 0.22, 0.05, 0.05, IRON, -w * 0.05 - 0.07, 0.6, d * 0.1, [0, 0, 0.5]));
		return merge(t, parts, "steinbruch");
	});
}
/** The clay pit: a ring of clay mounds round a darker hollow, a spade, a bucket. */
function clayPit(t: T, w: number, d: number): Geo {
	return cached(`lehmgrube:${w}x${d}`, () => {
		const r = rand("clay"), parts: Part[] = [cy(t, w * 0.47, w * 0.45, 0.05, 0xb98350, 0, 0, 0, 12), cy(t, w * 0.3, w * 0.3, 0.03, 0x8b5a34, 0, 0.05, 0, 12)];
		for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; parts.push(ball(t, 0.15 + r() * 0.05, i % 2 ? 0xb98350 : 0xa8723f, Math.cos(a) * w * 0.37, 0.07, Math.sin(a) * d * 0.37, [1.2, 0.6, 1.2])); }
		for (let i = 0; i < 3; i++) parts.push(ball(t, 0.07, 0x9c6a3e, (i - 1) * 0.2, 0.1, (r() - 0.5) * 0.3));
		parts.push(b(t, 0.04, 0.55, 0.04, WOOD, w * 0.18, 0.32, d * 0.3, [0, 0, 0.25]), b(t, 0.13, 0.15, 0.02, 0x9aa0a6, w * 0.18 + 0.15, 0.1, d * 0.3, [0, 0, 0.25]), cy(t, 0.11, 0.13, 0.17, WOOD, -w * 0.25, 0.04, d * 0.32), cy(t, 0.1, 0.1, 0.02, 0x8b5a34, -w * 0.25, 0.2, d * 0.32));
		return merge(t, parts, "lehmgrube");
	});
}
/** The salt garden: a low stone rim round four shallow basins, two of sea water, two white with salt, a rake. */
function saltGarden(t: T, w: number, d: number): Geo {
	return cached(`salzgarten:${w}x${d}`, () => {
		const parts: Part[] = [b(t, w * 0.94, 0.08, d * 0.94, STONE, 0, 0.04, 0)];
		for (let i = 0; i < 4; i++) parts.push(b(t, w * 0.42, 0.02, d * 0.42, i === 1 || i === 2 ? 0xf2f2ea : 0x7fa8b8, (i % 2 ? 1 : -1) * w * 0.23, 0.09, (i < 2 ? -1 : 1) * d * 0.23));
		parts.push(b(t, 0.04, 0.04, 0.8, WOOD, w * 0.3, 0.14, 0, [0, 0.6, 0]), b(t, 0.3, 0.04, 0.04, WOOD, w * 0.3 + 0.22, 0.14, -0.3, [0, 0.6, 0]));
		return merge(t, parts, "salzgarten");
	});
}
/** The brickworks: a brick kiln with a fire in its mouth and a tall chimney, bricks stacked beside it. */
function brickworks(t: T, w: number, d: number): Geo {
	return cached(`ziegelei:${w}x${d}`, () => {
		const parts: Part[] = [b(t, w * 0.9, 0.06, d * 0.9, 0x9a8160, 0, 0.03, 0), b(t, w * 0.5, 0.7, d * 0.5, BRICK, -w * 0.12, 0.41, -d * 0.1), b(t, w * 0.56, 0.08, d * 0.56, 0x7a3a2a, -w * 0.12, 0.8, -d * 0.1)];
		parts.push(cy(t, 0.14, 0.1, 0.8, STONE_DARK, -w * 0.12, 0.84, -d * 0.1), b(t, 0.3, 0.3, 0.04, 0x1a1210, -w * 0.12, 0.2, d * 0.15 + 0.02), b(t, 0.2, 0.14, 0.05, GLOW, -w * 0.12, 0.17, d * 0.15 + 0.03));
		for (let k = 0; k < 3; k++) for (let i = 0; i < 3 - k; i++) for (const z of [0, 0.11]) parts.push(b(t, 0.2, 0.07, 0.1, k % 2 ? 0xb85a3e : BRICK, w * 0.3 + i * 0.21 + k * 0.1, 0.1 + k * 0.075, d * 0.15 + z));
		return merge(t, parts, "ziegelei");
	});
}
/** The chapel: a plastered nave under slate, a bell tower with a spire and a cross, an arched door, blue windows. */
function chapel(t: T, w: number, d: number): Geo {
	return cached(`kapelle:${w}x${d}`, () => {
		const dd = d * 0.78, nw = w * 0.6, cx = -w * 0.12, tw = Math.min(0.62, w * 0.2), tx = cx + nw / 2 + tw / 2 - 0.04, parts: Part[] = [b(t, w * 0.94, 0.1, d * 0.9, STONE, 0, 0.05, 0), b(t, nw, 0.62, dd, PLASTER, cx, 0.41, 0)];
		gable(t, parts, nw, dd, 0.72, 0.42, PLASTER, SLATE, 0.08, cx); // over the nave, which stands left of the middle
		parts.push(b(t, tw, 1.5, tw, PLASTER, tx, 0.85, 0), b(t, tw + 0.08, 0.06, tw + 0.08, STONE, tx, 1.62, 0), b(t, 0.2, 0.3, tw + 0.02, IRON, tx, 1.3, 0));
		parts.push({ g: new t.ConeGeometry(tw * 0.78, 0.8, 4), c: SLATE, p: [tx, 2.05, 0], r: [0, Math.PI / 4, 0] }, b(t, 0.04, 0.26, 0.04, 0xd8b84a, tx, 2.58, 0), b(t, 0.16, 0.04, 0.04, 0xd8b84a, tx, 2.62, 0));
		const front = dd / 2 + 0.02;
		parts.push(b(t, 0.32, 0.46, 0.04, WOOD_DARK, cx, 0.33, front), cy(t, 0.16, 0.16, 0.04, WOOD_DARK, cx, 0.56, front, 8, [Math.PI / 2, 0, 0]));
		for (const s of [-1, 1]) parts.push(b(t, 0.13, 0.28, 0.04, 0x6a8fb8, cx + s * nw * 0.32, 0.5, front));
		return merge(t, parts, "kapelle");
	});
}
/** The park: a lawn with two crossing paths, a fountain, benches, hedges at the corners, a tree at each. */
function park(t: T, w: number, d: number): Geo {
	return cached(`park:${w}x${d}`, () => {
		const r = rand("park"), parts: Part[] = [b(t, w * 0.94, 0.04, d * 0.94, 0x6fa04a, 0, 0.02, 0), b(t, w * 0.94, 0.05, 0.4, 0xd8caa0, 0, 0.03, 0), b(t, 0.4, 0.05, d * 0.94, 0xd8caa0, 0, 0.03, 0)];
		parts.push(cy(t, 0.42, 0.4, 0.16, STONE, 0, 0.05, 0, 10), cy(t, 0.34, 0.34, 0.03, 0x6aa7c8, 0, 0.19, 0, 10), cy(t, 0.07, 0.05, 0.4, STONE_DARK, 0, 0.19, 0, 6), cy(t, 0.16, 0.12, 0.05, STONE, 0, 0.55, 0, 8));
		for (const [sx, sz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
			const x = sx * w * 0.24, z = sz * d * 0.24, turn = sx ? Math.PI / 2 : 0;
			parts.push({ g: new t.BoxGeometry(0.4, 0.05, 0.14), c: WOOD, p: [x + sz * 0.3, 0.2, z + sx * 0.3], r: [0, turn, 0] }, { g: new t.BoxGeometry(0.4, 0.14, 0.03), c: WOOD, p: [x + sz * 0.3 + sx * 0.07, 0.3, z + sx * 0.3 + sz * 0.07], r: [0, turn, 0] });
		}
		for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
			const x = sx * w * 0.36, z = sz * d * 0.36;
			parts.push(cy(t, 0.05, 0.05, 0.3, BARK, x, 0.04, z, 6), cy(t, 0.3, 0.02, 0.45, 0x4f8f3a, x, 0.28, z, 7), cy(t, 0.24, 0.02, 0.4, 0x5c9c42, x, 0.55, z, 7));
		}
		for (let i = 0; i < 10; i++) parts.push(ball(t, 0.04, [0xd9534f, 0xf0c040, 0xe8e0f0, 0xe58bb0][i % 4]!, (r() - 0.5) * w * 0.8, 0.07, (r() - 0.5) * d * 0.8));
		return merge(t, parts, "park");
	});
}
/** The town hall: a stone hall under a red roof, a porch with columns and steps, a clock tower. */
function townHall(t: T, w: number, d: number): Geo {
	return cached(`rathaus:${w}x${d}`, () => {
		const parts: Part[] = [], { ww, dd, top } = house(t, parts, w, d * 0.9, { wall: 0xcfc6b0, roof: 0x8a3a2c, wh: 0.78, rise: 0.46, wide: 0.9 }), front = dd / 2;
		parts.push(b(t, 0.6, 1.5, 0.6, 0xcfc6b0, 0, 0.85, -dd * 0.1), b(t, 0.68, 0.06, 0.68, STONE, 0, 1.63, -dd * 0.1), { g: new t.ConeGeometry(0.5, 0.65, 4), c: SLATE, p: [0, 2.0, -dd * 0.1], r: [0, Math.PI / 4, 0] });
		parts.push(cy(t, 0.17, 0.17, 0.04, 0xf0ead8, 0, 1.4, -dd * 0.1 + 0.31, 12, [Math.PI / 2, 0, 0]), b(t, 0.02, 0.12, 0.02, IRON, 0, 1.44, -dd * 0.1 + 0.34), b(t, 0.08, 0.02, 0.02, IRON, 0.035, 1.4, -dd * 0.1 + 0.34), b(t, 0.04, 0.24, 0.04, 0xd8b84a, 0, 2.45, -dd * 0.1));
		for (let i = 0; i < 4; i++) parts.push(cy(t, 0.045, 0.045, 0.6, PLASTER, -0.45 + i * 0.3, 0.12, front + 0.2, 8));
		parts.push(b(t, 1.3, 0.06, 0.44, 0x8a3a2c, 0, 0.74, front + 0.2), b(t, 1.2, 0.05, 0.3, STONE, 0, 0.13, front + 0.22), b(t, 1.0, 0.05, 0.4, STONE, 0, 0.1, front + 0.4), b(t, 0.36, 0.5, 0.04, WOOD_DARK, 0, 0.35, front + 0.015));
		for (const s of [-1, 1]) for (const x of [0.62, 0.95]) lit(t, parts, s * Math.min(x, ww / 2 - 0.15), 0.5, front);
		void top;
		return merge(t, parts, "rathaus");
	});
}
/** The workshop: a plank house with a chimney, an anvil on a stump, a grindstone and a stack of boards outside. */
function workshop(t: T, w: number, d: number): Geo {
	return cached(`werkstatt:${w}x${d}`, () => {
		const parts: Part[] = [], { ww, dd, top } = house(t, parts, w, d, { wall: 0x8a6a44, roof: 0x6b4a2e, wh: 0.55, rise: 0.3, wide: 0.66 }), front = dd / 2;
		door(t, parts, -0.2, front); lit(t, parts, 0.25, 0.46, front); chimney(t, parts, ww * 0.28, top, -dd * 0.18, 0.5);
		const ax = ww / 2 + 0.35;
		parts.push(cy(t, 0.13, 0.12, 0.22, BARK, ax, 0.04, 0.2, 7), b(t, 0.28, 0.1, 0.14, IRON, ax, 0.31, 0.2), { g: new t.ConeGeometry(0.05, 0.14, 5), c: IRON, p: [ax + 0.2, 0.31, 0.2], r: [0, 0, -Math.PI / 2] });
		parts.push(cy(t, 0.14, 0.14, 0.06, 0x8f8676, ax, 0.04, -0.3, 10, [0, 0, 0]), b(t, 0.04, 0.32, 0.04, WOOD_DARK, ax - 0.16, 0.2, -0.3), b(t, 0.04, 0.32, 0.04, WOOD_DARK, ax + 0.16, 0.2, -0.3));
		for (let i = 0; i < 4; i++) parts.push(b(t, 0.42, 0.04, 0.12, i % 2 ? WOOD : 0xa88a5c, -ww / 2 - 0.3, 0.04 + i * 0.045, 0.1 + (i % 2) * 0.02));
		return merge(t, parts, "werkstatt");
	});
}
/** The smokehouse: a dark plank house with slits and a tall chimney, a rack with fish drying beside it. */
function smokehouse(t: T, w: number, d: number): Geo {
	return cached(`raeucherei:${w}x${d}`, () => {
		const parts: Part[] = [], { ww, dd, top } = house(t, parts, w, d, { wall: 0x5f4630, roof: 0x3d3128, wh: 0.85, rise: 0.3, wide: 0.6 }), front = dd / 2;
		door(t, parts, 0, front, 0.28, 0.5); chimney(t, parts, ww * 0.25, top, -dd * 0.1, 0.55, 0x4a4540);
		for (let i = 0; i < 3; i++) parts.push(b(t, 0.34, 0.035, 0.03, IRON, 0, 0.72 + i * 0.07, front + 0.01));
		const rx = ww / 2 + 0.3;
		parts.push(b(t, 0.05, 0.62, 0.05, WOOD_DARK, rx, 0.31, 0.25), b(t, 0.05, 0.62, 0.05, WOOD_DARK, rx, 0.31, -0.25), b(t, 0.05, 0.05, 0.6, WOOD, rx, 0.58, 0));
		for (let i = 0; i < 5; i++) parts.push(b(t, 0.03, 0.2, 0.07, 0xb8c4c8, rx, 0.45, -0.2 + i * 0.1), b(t, 0.03, 0.05, 0.1, 0x8a98a0, rx, 0.33, -0.2 + i * 0.1));
		return merge(t, parts, "raeucherei");
	});
}
/** The butcher's shop: white half-timbering under a red tile roof (a hut is plank and thatch), a red and white awning
 *  over a counter, hams and sausages hanging from a rail beside it, a chopping block with a cleaver, a sign with a pig. */
function butcher(t: T, w: number, d: number): Geo {
	return cached(`metzgerei:${w}x${d}`, () => {
		const parts: Part[] = [], { ww, dd, top } = house(t, parts, w, d, { wall: 0xece4d2, roof: 0xb4442e, wh: 0.66, rise: 0.36, wide: 0.7 }), front = dd / 2;
		// the timbers on the front: a sill beam, a middle beam and two braces
		parts.push(b(t, ww, 0.05, 0.02, WOOD_DARK, 0, 0.42, front + 0.012), b(t, ww, 0.05, 0.02, WOOD_DARK, 0, 0.1 + 0.66 - 0.02, front + 0.012));
		for (const s of [-1, 1]) parts.push(b(t, 0.04, 0.38, 0.02, WOOD_DARK, s * ww * 0.36, 0.6, front + 0.012, [0, 0, s * 0.6]));
		door(t, parts, -ww * 0.28, front, 0.28, 0.5);
		// the counter under an awning of red and white stripes
		const cx = ww * 0.16;
		parts.push(b(t, 0.56, 0.3, 0.16, WOOD, cx, 0.25, front + 0.1), b(t, 0.6, 0.03, 0.2, 0xd8d2c4, cx, 0.41, front + 0.1));
		for (let i = 0; i < 6; i++) parts.push(b(t, 0.11, 0.025, 0.34, i % 2 ? 0xf2ede0 : 0xc0392b, cx - 0.275 + i * 0.11, 0.66, front + 0.16, [0.45, 0, 0]));
		for (let i = 0; i < 3; i++) parts.push(ball(t, 0.06, [0xb5564a, 0xc96a5a, 0x9c3f36][i]!, cx - 0.17 + i * 0.17, 0.47, front + 0.1, [1.1, 0.7, 0.9]));
		// hams and sausages on a rail at the side
		const rx = ww / 2 + 0.28;
		parts.push(b(t, 0.05, 0.75, 0.05, WOOD_DARK, rx, 0.375, 0.32), b(t, 0.05, 0.75, 0.05, WOOD_DARK, rx, 0.375, -0.32), b(t, 0.04, 0.04, 0.7, WOOD_DARK, rx, 0.73, 0));
		for (let i = 0; i < 3; i++) parts.push(b(t, 0.01, 0.08, 0.01, 0xcdb98d, rx, 0.67, -0.22 + i * 0.22), ball(t, 0.08, 0x9c4a32, rx, 0.55, -0.22 + i * 0.22, [0.8, 1.4, 0.8]));
		for (let i = 0; i < 4; i++) parts.push(cy(t, 0.025, 0.025, 0.24, 0xa0523a, rx, 0.42, -0.33 + i * 0.22 + 0.11, 6));
		// a chopping block with a cleaver in it, on the other side
		const bx = -ww / 2 - 0.25;
		parts.push(cy(t, 0.16, 0.15, 0.3, BARK, bx, 0.04, 0.15, 8), cy(t, 0.15, 0.15, 0.02, 0xc8a878, bx, 0.34, 0.15, 8), b(t, 0.16, 0.1, 0.015, 0xb8c0c8, bx, 0.41, 0.15), b(t, 0.03, 0.03, 0.14, WOOD_DARK, bx, 0.43, 0.25));
		// the sign: a board with a pink pig on it, out from the wall on an iron arm
		parts.push(b(t, 0.03, 0.03, 0.26, IRON, ww * 0.42, top - 0.08, front + 0.13), b(t, 0.24, 0.18, 0.03, WOOD, ww * 0.42, top - 0.2, front + 0.24), ball(t, 0.06, 0xe8a0a0, ww * 0.42, top - 0.2, front + 0.26, [1.3, 0.8, 0.4]));
		chimney(t, parts, -ww * 0.25, top, -dd * 0.15, 0.4);
		return merge(t, parts, "metzgerei");
	});
}
/** The tannery: a long open shed of dark timber on posts, round vats of brown and grey liquor sunk before it, hides
 *  stretched on frames beside it. No walls on the front: it reads as a workplace, not a house. */
function tannery(t: T, w: number, d: number): Geo {
	return cached(`gerberei:${w}x${d}`, () => {
		const ww = w * 0.86, dd = d * 0.42, back = -d * 0.2, wh = 0.62, parts: Part[] = [b(t, w * 0.94, 0.08, d * 0.9, 0x8a7a62, 0, 0.04, 0)];
		// the shed in the back half: a back wall, posts at the front, a roof of boards sloping to the back
		parts.push(b(t, ww, wh, 0.06, 0x4e3a28, 0, 0.08 + wh / 2, back - dd / 2));
		for (const sx of [-1, 1]) parts.push(b(t, 0.06, wh, dd, 0x4e3a28, (sx * ww) / 2, 0.08 + wh / 2, back));
		for (let i = 0; i <= 3; i++) parts.push(b(t, 0.07, wh + 0.12, 0.07, WOOD_DARK, -ww / 2 + (i * ww) / 3, 0.08 + (wh + 0.12) / 2, back + dd / 2));
		parts.push(b(t, ww + 0.16, 0.05, dd + 0.24, 0x5a4a3c, 0, 0.08 + wh + 0.1, back, [-0.22, 0, 0]));
		// hides hung up inside the shed
		for (let i = 0; i < 3; i++) parts.push(b(t, 0.24, 0.3, 0.02, [0xb08058, 0x9a6a44, 0xc49a70][i]!, -ww * 0.3 + i * ww * 0.3, 0.42, back - dd / 2 + 0.06));
		// the vats before it, sunk in a stone rim
		const vat = [0x6a4a2a, 0x7a5a34, 0x9a9488, 0x5a3e22];
		for (let i = 0; i < 4; i++) {
			const x = -ww * 0.36 + (i % 2) * 0.42 + (i >= 2 ? ww * 0.4 : 0), z = d * 0.22 + (i % 2 ? 0.06 : -0.06);
			parts.push(cy(t, 0.19, 0.18, 0.12, STONE_DARK, x, 0.06, z, 10), cy(t, 0.15, 0.15, 0.02, vat[i]!, x, 0.17, z, 10));
		}
		parts.push(b(t, 0.03, 0.03, 0.5, WOOD, -ww * 0.36 + 0.1, 0.22, d * 0.22, [0.5, 0, 0.3]));
		// a hide stretched in a frame at the side
		const fx = ww / 2 + 0.22;
		parts.push(b(t, 0.04, 0.62, 0.04, WOOD_DARK, fx, 0.35, -0.24), b(t, 0.04, 0.62, 0.04, WOOD_DARK, fx, 0.35, 0.24), b(t, 0.04, 0.04, 0.52, WOOD_DARK, fx, 0.64, 0), b(t, 0.04, 0.04, 0.52, WOOD_DARK, fx, 0.12, 0));
		parts.push(b(t, 0.015, 0.44, 0.4, 0xc49a70, fx, 0.38, 0));
		return merge(t, parts, "gerberei");
	});
}
/** The road: a flat bed of cobbles with a kerb of darker stone, a signpost at one corner with two arms (it joins two
 *  rooms for the cart). Low, so it reads as ground one drives over, not as a house. */
function road(t: T, w: number, d: number): Geo {
	return cached(`strasse:${w}x${d}`, () => {
		const r = rand("road"), ww = w * 0.96, dd = d * 0.96, parts: Part[] = [b(t, ww, 0.05, dd, 0x8a7f6a, 0, 0.025, 0)];
		for (const s of [-1, 1]) parts.push(b(t, ww, 0.07, 0.06, STONE_DARK, 0, 0.035, (s * dd) / 2 - s * 0.03), b(t, 0.06, 0.07, dd, STONE_DARK, (s * ww) / 2 - s * 0.03, 0.035, 0));
		const n = 4;
		for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) parts.push(b(t, ww / n - 0.04, 0.03 + r() * 0.015, dd / n - 0.04, [0xb3a88f, 0xa59a82, 0x9c9178][(i + j) % 3]!, -ww / 2 + ww / n / 2 + (i * ww) / n, 0.06, -dd / 2 + dd / n / 2 + (j * dd) / n));
		const px = ww / 2 - 0.12, pz = -dd / 2 + 0.12;
		parts.push(b(t, 0.05, 0.62, 0.05, WOOD_DARK, px, 0.36, pz), b(t, 0.3, 0.08, 0.025, WOOD, px - 0.13, 0.58, pz, [0, 0.4, 0]), b(t, 0.26, 0.08, 0.025, WOOD, px - 0.1, 0.46, pz + 0.04, [0, -0.6, 0]));
		return merge(t, parts, "strasse");
	});
}
/** The department store: two floors, a striped awning over big shop windows, a sign on the roof. */
function department(t: T, w: number, d: number): Geo {
	return cached(`kaufhaus:${w}x${d}`, () => {
		const ww = w * 0.9, dd = d * 0.72, parts: Part[] = [b(t, w * 0.96, 0.1, d * 0.9, STONE, 0, 0.05, 0), b(t, ww, 0.62, dd, 0xcdb98d, 0, 0.41, 0), b(t, ww * 0.96, 0.5, dd * 0.96, 0xb89a68, 0, 1.0, 0)];
		gable(t, parts, ww * 0.96, dd * 0.96, 1.25, 0.34, 0xb89a68, 0x7a4a30);
		const front = dd / 2 + 0.02;
		for (let i = 0; i < 8; i++) parts.push(b(t, ww / 8, 0.04, 0.34, i % 2 ? 0xf2e8d0 : 0xc0392b, -ww / 2 + ww / 16 + (i * ww) / 8, 0.62, dd / 2 + 0.17, [0.35, 0, 0]));
		for (const x of [-ww * 0.3, ww * 0.3]) parts.push(b(t, ww * 0.22, 0.3, 0.04, WOOD_DARK, x, 0.36, front), b(t, ww * 0.19, 0.25, 0.05, 0xf2d98a, x, 0.36, front + 0.01));
		parts.push(b(t, 0.34, 0.46, 0.04, 0x3a2a18, 0, 0.33, front));
		for (let i = 0; i < 4; i++) lit(t, parts, -ww * 0.34 + i * ww * 0.226, 1.0, dd * 0.48 + 0.01);
		parts.push(b(t, ww * 0.3, 0.16, 0.05, WOOD_DARK, 0, 1.0 + 0.32, dd * 0.49 + 0.06, [0.0, 0, 0]));
		return merge(t, parts, "kaufhaus");
	});
}
/** The counting house: two storeys of brick under slate, a hoist beam over a loading door, crates and sacks below it. */
function counting(t: T, w: number, d: number): Geo {
	return cached(`kontor:${w}x${d}`, () => {
		const ww = w * 0.8, dd = d * 0.78, parts: Part[] = [b(t, w * 0.94, 0.1, d * 0.9, STONE, 0, 0.05, 0), b(t, ww, 0.6, dd, BRICK, 0, 0.4, 0), b(t, ww, 0.5, dd, 0xb35a42, 0, 0.95, 0)];
		gable(t, parts, ww, dd, 1.2, 0.4, 0xb35a42, SLATE);
		const front = dd / 2;
		door(t, parts, -ww * 0.25, front, 0.3, 0.46); lit(t, parts, ww * 0.25, 0.42, front); lit(t, parts, -ww * 0.25, 0.95, front);
		parts.push(b(t, 0.3, 0.34, 0.04, WOOD_DARK, ww * 0.25, 0.95, front + 0.015), b(t, 0.07, 0.07, 0.55, WOOD_DARK, ww * 0.25, 1.25, front + 0.25), b(t, 0.015, 0.4, 0.015, 0xcdb98d, ww * 0.25, 1.05, front + 0.5), b(t, 0.16, 0.14, 0.16, WOOD, ww * 0.25, 0.8, front + 0.5));
		crateAt(t, parts, ww * 0.1, 0, front + 0.28, 0.26); crateAt(t, parts, ww * 0.1 + 0.3, 0, front + 0.28, 0.3, 0.3); sackAt(t, parts, -ww / 2 - 0.2, 0, 0.1); sackAt(t, parts, -ww / 2 - 0.2, 0, 0.32);
		return merge(t, parts, "kontor");
	});
}
/** The brewery: a stone house with a tall chimney, a copper kettle on a stand and barrels stacked beside it. */
function brewery(t: T, w: number, d: number): Geo {
	return cached(`brauerei:${w}x${d}`, () => {
		const parts: Part[] = [], { ww, dd, top } = house(t, parts, w, d, { wall: 0xb5a88a, roof: 0x7a4a30, wh: 0.6, rise: 0.34, wide: 0.66 }), front = dd / 2;
		door(t, parts, -0.15, front); lit(t, parts, 0.25, 0.45, front); chimney(t, parts, ww * 0.3, top, -dd * 0.15, 0.6);
		const kx = ww / 2 + 0.34;
		parts.push(cy(t, 0.2, 0.2, 0.14, STONE_DARK, kx, 0.04, 0.1, 8), cy(t, 0.22, 0.24, 0.3, COPPER, kx, 0.18, 0.1, 10), dome(t, 0.24, 0.2, 0.24, COPPER, kx, 0.48, 0.1, 10), b(t, 0.04, 0.3, 0.04, COPPER, kx - 0.1, 0.76, 0.1), b(t, 0.04, 0.04, 0.22, COPPER, kx - 0.1, 0.9, 0.0));
		barrelAt(t, parts, -ww / 2 - 0.25, 0.04, 0.2); barrelAt(t, parts, -ww / 2 - 0.25, 0.04, -0.2); barrelAt(t, parts, -ww / 2 - 0.25, 0.46, 0);
		return merge(t, parts, "brauerei");
	});
}
/** A wall of loose stones w long: courses of uneven stones, flat ones on top, moss and a few flowers in the cracks. */
function stoneWall(t: T, w: number, d: number): Geo {
	return cached(`mauer:${w}x${d}`, () => {
		const r = rand("stonewall"), parts: Part[] = [], deep = Math.min(0.42, d * 0.42), tones = [0x8f8a7c, 0x7d786b, 0x9c9788, 0x6f6b60];
		for (let row = 0; row < 4; row++) for (let x = -w / 2 + 0.04 + (row % 2) * 0.09; x < w / 2 - 0.08;) {
			const wide = Math.min(0.17 + r() * 0.15, w / 2 - x), deeper = deep * (1 - row * 0.08) * (0.9 + r() * 0.16);
			parts.push(b(t, wide - 0.012, 0.115, deeper, tones[Math.floor(r() * 4)]!, x + wide / 2, 0.06 + row * 0.12, (r() - 0.5) * 0.03, [(r() - 0.5) * 0.06, (r() - 0.5) * 0.1, (r() - 0.5) * 0.05]));
			x += wide;
		}
		for (let x = -w / 2 + 0.05; x < w / 2 - 0.1;) { const wide = Math.min(0.24 + r() * 0.16, w / 2 - x); parts.push(b(t, wide - 0.015, 0.05, deep * 1.02, tones[Math.floor(r() * 3)]!, x + wide / 2, 0.52, 0, [0, (r() - 0.5) * 0.12, (r() - 0.5) * 0.04])); x += wide; }
		for (let i = 0; i < Math.round(w * 4); i++) { const s = i % 2 ? 1 : -1, x = (r() - 0.5) * w * 0.9, y = 0.1 + r() * 0.4; parts.push(ball(t, 0.035 + r() * 0.02, 0x6f9a48, x, y, s * deep * 0.47)); if (i % 3 === 0) parts.push(ball(t, 0.018, [0xf4d84a, 0xe88ac0, 0xfafaf4][i % 3 + (i % 2)]!, x + 0.02, y + 0.04, s * (deep * 0.47 + 0.03))); }
		return merge(t, parts, "mauer");
	});
}
/** A piece of brook w long: clear water winding between pebbles and grassy banks, stepping stones in it; its ends are open, so pieces join. */
function brook(t: T, w: number, d: number): Geo {
	return cached(`bach:${w}x${d}`, () => {
		const r = rand("brook"), parts: Part[] = [], n = Math.round(w * 7), at = (x: number) => Math.sin(((x + w / 2) / w) * Math.PI * 2) * d * 0.09;
		for (let i = 0; i < n; i++) {
			const x = -w / 2 + ((i + 0.5) / n) * w, z = at(x), long = w / n + 0.02;
			parts.push(b(t, long, 0.05, d * 0.66, 0x6a5a40, x, 0.015, z), { ...b(t, long, 0.02, d * 0.46, i % 3 ? 0x4a9ac4 : 0x5aa8d0, x, 0.045, z), m: "none" });
			if (i % 2) parts.push({ ...b(t, long * 0.8, 0.004, 0.02, 0xdff2fa, x, 0.058, z + (r() - 0.5) * d * 0.3), m: "none" });
			for (const s of [-1, 1]) parts.push(ball(t, 0.05 + r() * 0.05, [STONE, STONE_DARK, 0xa8a292][(i + (s > 0 ? 1 : 0)) % 3]!, x + (r() - 0.5) * 0.06, 0.035, z + s * d * (0.27 + r() * 0.05)));
			if (i % 2 === 0) for (const s of [-1, 1]) parts.push(ball(t, 0.06 + r() * 0.03, [0x5c9c42, 0x4f8f3a, 0x6aaa4a][i % 3]!, x, 0.03, z + s * d * 0.4));
		}
		for (const [fx, fz] of [[-0.28, 0.06], [0.05, -0.08], [0.32, 0.05]] as const) parts.push(ball(t, 0.085, STONE, fx * w, 0.05, at(fx * w) + fz * d));
		return merge(t, parts, "bach");
	});
}
/** The tavern: a low, wide house with lit windows, a sign with a mug over the door, a lantern, a table with benches and mugs before it, barrels beside. */
function tavern(t: T, w: number, d: number): Geo {
	return cached(`schenke:${w}x${d}`, () => {
		const parts: Part[] = [], { ww, dd, top } = house(t, parts, w, d * 0.86, { wall: PLASTER, roof: 0x8a4a34, wh: 0.58, rise: 0.4, wide: 0.78 }), front = dd / 2;
		for (const x of [-0.25, 0.25]) parts.push(b(t, 0.05, 0.58, 0.04, WOOD_DARK, x * ww, 0.39, front + 0.01));
		door(t, parts, 0, front, 0.32, 0.5); lit(t, parts, -ww * 0.37, 0.42, front); lit(t, parts, ww * 0.37, 0.42, front); chimney(t, parts, -ww * 0.3, top, -dd * 0.12, 0.62);
		// the sign on its arm, a mug with foam painted on it
		parts.push(b(t, 0.03, 0.03, 0.34, IRON, 0.3, 0.74, front + 0.16), b(t, 0.03, 0.2, 0.22, WOOD, 0.3, 0.6, front + 0.2), b(t, 0.036, 0.1, 0.09, LAMP, 0.3, 0.585, front + 0.2), b(t, 0.038, 0.035, 0.1, 0xf6f0e0, 0.3, 0.65, front + 0.2));
		parts.push(b(t, 0.07, 0.1, 0.07, LAMP, -0.27, 0.62, front + 0.09), b(t, 0.09, 0.02, 0.09, IRON, -0.27, 0.68, front + 0.09));
		// outside: a long table, two benches, mugs and a loaf
		const z = d / 2 - 0.16, x = -ww * 0.27;
		parts.push(b(t, 0.72, 0.035, 0.2, WOOD, x, 0.3, z), b(t, 0.04, 0.28, 0.16, WOOD_DARK, x - 0.3, 0.14, z), b(t, 0.04, 0.28, 0.16, WOOD_DARK, x + 0.3, 0.14, z), b(t, 0.72, 0.03, 0.08, WOOD_DARK, x, 0.17, z + 0.17), b(t, 0.72, 0.03, 0.08, WOOD_DARK, x, 0.17, z - 0.17));
		for (const [dx, dz] of [[-0.22, 0.03], [0.02, -0.04], [0.24, 0.04]] as const) parts.push(cy(t, 0.028, 0.026, 0.065, LAMP, x + dx, 0.318, z + dz, 8), cy(t, 0.03, 0.03, 0.018, 0xf6f0e0, x + dx, 0.383, z + dz, 8));
		parts.push(ball(t, 0.045, 0xb8742e, x - 0.1, 0.34, z + 0.02));
		barrelAt(t, parts, ww / 2 + 0.2, 0.04, front - 0.12); barrelAt(t, parts, ww / 2 + 0.2, 0.04, front - 0.46);
		return merge(t, parts, "schenke");
	});
}
/** The glassworks: a stone house with a domed kiln behind it and a tall chimney, bottles on a bench. */
function glassworks(t: T, w: number, d: number): Geo {
	return cached(`glashuette:${w}x${d}`, () => {
		const parts: Part[] = [], { ww, dd, top } = house(t, parts, w, d, { wall: 0x8d949c, roof: 0x4f5560, wh: 0.55, rise: 0.3, wide: 0.66 }), front = dd / 2;
		door(t, parts, -0.2, front); lit(t, parts, 0.22, 0.44, front);
		const kx = ww * 0.15;
		parts.push(dome(t, 0.45, 0.5, 0.4, STONE_DARK, kx, 0.1, -dd / 2 - 0.1, 10), b(t, 0.2, 0.2, 0.04, 0x1a1210, kx, 0.28, -dd / 2 + 0.3), b(t, 0.14, 0.11, 0.05, GLOW, kx, 0.26, -dd / 2 + 0.31));
		chimney(t, parts, kx, 0.6, -dd / 2 - 0.1, 0.5);
		const bx = ww / 2 + 0.3;
		parts.push(b(t, 0.34, 0.04, 0.2, WOOD, bx, 0.3, 0.15), b(t, 0.05, 0.3, 0.05, WOOD_DARK, bx - 0.14, 0.15, 0.15), b(t, 0.05, 0.3, 0.05, WOOD_DARK, bx + 0.14, 0.15, 0.15));
		for (let i = 0; i < 3; i++) parts.push(cy(t, 0.05, 0.03, 0.14, 0x9fd8c8, bx - 0.1 + i * 0.1, 0.32, 0.15, 6));
		parts.push(ball(t, 0.09, 0xbfe6dc, bx, 0.5, 0.15));
		return merge(t, parts, "glashuette");
	});
}
/** The shipyard: a platform with a ship's hull on blocks, a crane at one end, planks stacked at the back. */
function shipyard(t: T, w: number, d: number): Geo {
	return cached(`werft:${w}x${d}`, () => {
		const parts: Part[] = [b(t, w * 0.92, 0.08, d * 0.86, 0x9a8160, 0, 0.04, 0)];
		for (const x of [-0.5, 0, 0.5]) parts.push(b(t, 0.12, 0.16, d * 0.3, WOOD_DARK, x * w * 0.5, 0.16, 0));
		hullFrame(t, parts, w * 0.72, d * 0.5, 0.2, 0.55);
		const cx = w * 0.4;
		for (const s of [-1, 1]) parts.push(b(t, 0.06, 1.05, 0.06, WOOD_DARK, cx, 0.6, s * 0.28, [-s * 0.25, 0, 0]));
		parts.push(b(t, 0.08, 0.06, 0.5, WOOD, cx, 1.1, 0), b(t, 0.015, 0.4, 0.015, 0xcdb98d, cx, 0.9, 0.05), b(t, 0.14, 0.12, 0.14, IRON, cx, 0.65, 0.05));
		for (let i = 0; i < 5; i++) parts.push(b(t, w * 0.3, 0.05, 0.14, i % 2 ? WOOD : 0xa88a5c, -w * 0.3, 0.1 + i * 0.05, -d * 0.36));
		return merge(t, parts, "werft");
	});
}
/** The greenhouse's measures for a site of w×d: the frame's width and depth, the walls' height, the roof's rise. */
const greenhouseSize = (w: number, d: number) => ({ ww: w * 0.88, dd: d * 0.78, wh: 0.5, rise: 0.32, door: 0.34 });
/** The greenhouse: a frame of dark timber on a low stone footing, plants and pots inside, a wooden door; its panes are
 *  a model of their own (greenhouseGlass), drawn clear and glossy over it, so one sees in. */
function greenhouse(t: T, w: number, d: number): Geo {
	return cached(`gewaechshaus:${w}x${d}`, () => {
		const r = rand("greenhouse"), { ww, dd, wh, rise, door } = greenhouseSize(w, d), parts: Part[] = [b(t, w * 0.94, 0.08, d * 0.9, STONE, 0, 0.04, 0)];
		for (const sz of [-1, 1]) {
			parts.push(b(t, ww, 0.05, 0.05, WOOD_DARK, 0, 0.1, (sz * dd) / 2), b(t, ww, 0.05, 0.05, WOOD_DARK, 0, 0.1 + wh, (sz * dd) / 2));
			for (let i = 0; i <= 4; i++) parts.push(b(t, 0.05, wh, 0.05, WOOD_DARK, -ww / 2 + (i * ww) / 4, 0.1 + wh / 2, (sz * dd) / 2));
		}
		for (const sx of [-1, 1]) {
			parts.push(b(t, 0.05, 0.05, dd, WOOD_DARK, (sx * ww) / 2, 0.1, 0), b(t, 0.05, 0.05, dd, WOOD_DARK, (sx * ww) / 2, 0.1 + wh, 0), b(t, 0.05, wh, 0.05, WOOD_DARK, (sx * ww) / 2, 0.1 + wh / 2, 0));
			// the gable's two rafters
			const slope = Math.atan2(rise, dd / 2), len = Math.hypot(rise, dd / 2);
			for (const side of [-1, 1]) parts.push(b(t, 0.04, 0.04, len, WOOD_DARK, (sx * ww) / 2, 0.1 + wh + rise / 2, side * (dd / 4), [side * slope, 0, 0]));
		}
		const slope = Math.atan2(rise, dd / 2), len = Math.hypot(rise, dd / 2);
		parts.push(b(t, ww + 0.1, 0.05, 0.05, WOOD_DARK, 0, 0.1 + wh + rise + 0.02, 0)); // the ridge, once
		for (const side of [-1, 1]) for (let i = 1; i < 4; i++) parts.push(b(t, 0.035, 0.035, len, WOOD_DARK, -ww / 2 + (i * ww) / 4, 0.1 + wh + rise / 2 + 0.02, side * (dd / 4), [side * slope, 0, 0]));
		for (let i = 0; i < 7; i++) { const x = -ww * 0.4 + (i % 4) * ww * 0.27, z = i < 4 ? -dd * 0.22 : dd * 0.22; parts.push(cy(t, 0.07, 0.06, 0.1, 0xb4673a, x, 0.08, z, 6), ball(t, 0.09 + r() * 0.04, [0x5c9c42, 0x4f8f3a, 0x6aaa4a][i % 3]!, x, 0.28, z), ball(t, 0.035, [0xd9534f, 0xf0c040][i % 2]!, x + 0.05, 0.36, z)); }
		// the door, framed, in the front's middle bay
		parts.push(b(t, door, wh - 0.02, 0.03, WOOD_DARK, 0, 0.1 + wh / 2, dd / 2 + 0.01), b(t, door * 0.7, wh * 0.45, 0.035, 0x2a3a3c, 0, 0.1 + wh * 0.68, dd / 2 + 0.012));
		return merge(t, parts, "gewaechshaus");
	});
}
/** The panes of a greenhouse: the four walls (none in the door) and the two slopes of its roof, each one sheet. */
export function greenhouseGlass(t: T, w: number, d: number): Geo {
	return cached(`gewaechshaus-glas:${w}x${d}`, () => {
		const { ww, dd, wh, rise, door } = greenhouseSize(w, d), y = 0.1 + wh / 2, c = 0xffffff, side = (ww - door) / 2;
		const slope = Math.atan2(rise, dd / 2), len = Math.hypot(rise, dd / 2);
		const parts: Part[] = [
			b(t, ww, wh, 0.01, c, 0, y, -dd / 2),
			b(t, side, wh, 0.01, c, -(door + side) / 2, y, dd / 2), b(t, side, wh, 0.01, c, (door + side) / 2, y, dd / 2),
			b(t, 0.01, wh, dd, c, -ww / 2, y, 0), b(t, 0.01, wh, dd, c, ww / 2, y, 0),
		];
		// the gables: a triangle over each end wall
		for (const sx of [-1, 1]) {
			const g = new t.BufferGeometry(); g.setAttribute("position", new t.Float32BufferAttribute([0, 0, -dd / 2, 0, 0, dd / 2, 0, rise, 0, 0, 0, dd / 2, 0, 0, -dd / 2, 0, rise, 0], 3));
			parts.push({ g, c, p: [(sx * ww) / 2, 0.1 + wh, 0] });
		}
		for (const s of [-1, 1]) parts.push(b(t, ww, 0.01, len, c, 0, 0.1 + wh + rise / 2 + 0.005, s * (dd / 4), [s * slope, 0, 0]));
		return merge(t, parts, "gewaechshaus-glas");
	});
}
/** The lighthouse: a tapering tower in red and white bands, a gallery with a rail, a lit lantern under a cap. */
function lighthouse(t: T, w: number): Geo {
	return cached(`leuchtturm:${w}`, () => {
		const parts: Part[] = [cy(t, w * 0.42, w * 0.38, 0.1, STONE, 0, 0, 0, 10)];
		for (let i = 0; i < 5; i++) parts.push(cy(t, 0.34 - i * 0.03, 0.31 - i * 0.03, 0.3, i % 2 ? 0xf0ead8 : 0xc0392b, 0, 0.1 + i * 0.3, 0, 10));
		parts.push(cy(t, 0.28, 0.28, 0.05, IRON, 0, 1.6, 0, 10), cy(t, 0.14, 0.14, 0.26, LAMP, 0, 1.65, 0, 8), cy(t, 0.2, 0.01, 0.2, SLATE, 0, 1.91, 0, 8));
		for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; parts.push(b(t, 0.02, 0.1, 0.02, IRON, Math.cos(a) * 0.26, 1.7, Math.sin(a) * 0.26)); }
		parts.push(b(t, 0.2, 0.34, 0.04, WOOD_DARK, 0, 0.27, 0.3));
		return merge(t, parts, "leuchtturm");
	});
}

/** The signal fire: a round stone plinth, an iron basket on three legs and the fire burning in it. */
function signalFire(t: T): Geo {
	return cached("signalfeuer", () => {
		const parts: Part[] = [cy(t, 0.36, 0.4, 0.22, STONE, 0, 0, 0, 10), cy(t, 0.3, 0.34, 0.06, STONE_DARK, 0, 0.22, 0, 10)];
		for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI * 2; parts.push(b(t, 0.04, 0.5, 0.04, IRON, Math.cos(a) * 0.16, 0.53, Math.sin(a) * 0.16)); }
		parts.push(cy(t, 0.24, 0.14, 0.16, IRON, 0, 0.74, 0, 8), cy(t, 0.18, 0.02, 0.26, GLOW, 0, 0.86, 0, 7), cy(t, 0.1, 0.01, 0.18, LAMP, 0, 0.94, 0, 6));
		return merge(t, parts, "signalfeuer");
	});
}

/** The model of a building by its plan, null for one without its own (it stays a hut). */
export function buildingModel(t: T, plan: string | undefined, w: number, d: number, variant: number): Geo | null {
	switch (plan) {
		case "lagerhaus": return storehouse(t, w, d, variant % 3);
		case "steinbruch": return quarry(t, w, d);
		case "lehmgrube": return clayPit(t, w, d);
		case "salzgarten": return saltGarden(t, w, d);
		case "ziegelei": return brickworks(t, w, d);
		case "kapelle": return chapel(t, w, d);
		case "park": return park(t, w, d);
		case "rathaus": return townHall(t, w, d);
		case "werkstatt": return workshop(t, w, d);
		case "raeucherei": return smokehouse(t, w, d);
		case "metzgerei": return butcher(t, w, d);
		case "gerberei": return tannery(t, w, d);
		case "strasse": return road(t, w, d);
		case "kaufhaus": return department(t, w, d);
		case "kontor": return counting(t, w, d);
		case "brauerei": return brewery(t, w, d);
		case "schenke": return tavern(t, w, d);
		case "mauer": return stoneWall(t, w, d);
		case "bach": return brook(t, w, d);
		case "glashuette": return glassworks(t, w, d);
		case "werft": return shipyard(t, w, d);
		case "gewaechshaus": return greenhouse(t, w, d);
		case "leuchtturm": return lighthouse(t, w);
		case "bahnhof": return station(t, w, d);
		case "signalfeuer": return signalFire(t);
		default: return null;
	}
}

/** The railway station w×d: a brick house in the back half with a pitched slate roof, a stone platform before it under
 *  a canopy on posts, a clock over the door, and a short track of two rails on sleepers along the front (+z). */
function station(t: T, w: number, d: number): Geo {
	return cached(`station:${w}x${d}`, () => {
		const RAIL = 0x9aa0a8, hw = w * 0.8, hd = d * 0.38, hz = -d * 0.22, wh = 0.8, top = 0.12 + wh;
		const parts: Part[] = [
			{ g: new t.BoxGeometry(w * 0.94, 0.12, d * 0.9), c: STONE, p: [0, 0.06, 0] },
			{ g: new t.BoxGeometry(hw, wh, hd), c: BRICK, p: [0, 0.12 + wh / 2, hz] },
			{ g: new t.BoxGeometry(hw + 0.04, 0.05, hd + 0.04), c: STONE_DARK, p: [0, 0.12 + wh * 0.62, hz] },
			{ g: new t.BoxGeometry(0.34, 0.52, 0.04), c: 0x3a2a18, p: [0, 0.12 + 0.26, hz + hd / 2 + 0.015] },
			...[-1, 1].map((sx) => ({ g: new t.BoxGeometry(0.26, 0.24, 0.04), c: LAMP, p: [sx * hw * 0.3, 0.12 + 0.46, hz + hd / 2 + 0.015] as V3 })),
			// the clock over the door
			{ g: new t.CylinderGeometry(0.11, 0.11, 0.04, 12), c: 0xf4f0e2, p: [0, top - 0.12, hz + hd / 2 + 0.03], r: [Math.PI / 2, 0, 0] },
			{ g: new t.BoxGeometry(0.015, 0.08, 0.01), c: 0x222222, p: [0, top - 0.09, hz + hd / 2 + 0.055] },
			// the platform and its canopy
			{ g: new t.BoxGeometry(w * 0.92, 0.1, d * 0.22), c: STONE_DARK, p: [0, 0.17, d * 0.08] },
			{ g: new t.BoxGeometry(w * 0.9, 0.05, d * 0.3), c: SLATE, p: [0, top - 0.05, d * 0.04], r: [-0.12, 0, 0] },
			...[-1, 0, 1].map((i) => ({ g: new t.BoxGeometry(0.06, top - 0.2, 0.06), c: WOOD_DARK, p: [i * w * 0.38, 0.22 + (top - 0.2) / 2 - 0.05, d * 0.16] as V3 })),
			// the track: two rails on sleepers
			...[-1, 1].map((sz) => ({ g: new t.BoxGeometry(w * 0.96, 0.04, 0.04), c: RAIL, p: [0, 0.18, d / 2 - 0.5 + sz * 0.12] as V3 })),
		];
		// the roof: two slate planes over the house, the ridge along x
		const rise = 0.42, slope = Math.atan2(rise, hd / 2), len = Math.hypot(rise, hd / 2) + 0.12;
		const tri = new t.Shape(); tri.moveTo(-hd / 2, 0); tri.lineTo(hd / 2, 0); tri.lineTo(0, rise); tri.closePath();
		parts.push({ g: new t.ExtrudeGeometry(tri, { depth: hw, bevelEnabled: false }), c: BRICK, p: [-hw / 2, top, hz], r: [0, Math.PI / 2, 0] });
		for (const side of [-1, 1]) parts.push({ g: new t.BoxGeometry(hw + 0.14, 0.06, len), c: SLATE, p: [0, top + rise / 2 + 0.03, hz + side * (hd / 4 + 0.03)], r: [side * slope, 0, 0] });
		for (let i = 0; i < Math.round(w * 4); i++) parts.push({ g: new t.BoxGeometry(0.08, 0.03, 0.34), c: WOOD_DARK, p: [-w * 0.45 + (i + 0.5) * (w * 0.9) / Math.round(w * 4), 0.135, d / 2 - 0.5] });
		return merge(t, parts, "station");
	});
}

/** The large ship of the timetable, `len` cells long along x (engine/liner.ts): a coastal steamer that still carries sail.
 *  The hull is lofted from one plan (shipHull): a sharp bow (+x) that rises a little, a round cruiser stern, red below the
 *  waterline, dark above, a white sheer strake; the deck lies inside the bulwark. On it a white deckhouse with lit windows
 *  and the bridge, a raked black funnel with a red band, two masts with furled sails, lifeboats, a flag astern. Its
 *  waterline at 0. */
export function linerGeometry(t: T, len: number): Geo {
	return cached(`liner:${len}`, () => {
		const RED = 0x8e2a22, HULL = 0x23272e, WHITE = 0xece6d6, DECK = 0xa88456, LINEN = 0xe8e0cc, BEAM = 0.5, L = len * 0.96;
		const hull = shipHull(L, BEAM, 0.42), mid = hull.deck(0.45), parts: Part[] = [
			...hull.bands(t, [[-0.26, -0.01, RED], [-0.01, 0.3, HULL], [0.3, 0.42, WHITE]], DECK),
			// the deckhouse with two rows of windows, the bridge with its wings on top
			b(t, L * 0.3, 0.28, BEAM * 1.2, WHITE, -L * 0.04, mid + 0.14, 0),
			b(t, L * 0.31, 0.03, BEAM * 1.28, DECK, -L * 0.04, mid + 0.295, 0),
			b(t, L * 0.11, 0.2, BEAM * 1.0, WHITE, L * 0.06, mid + 0.41, 0),
			b(t, L * 0.03, 0.03, BEAM * 1.7, WHITE, L * 0.1, mid + 0.42, 0),
			b(t, L * 0.012, 0.08, BEAM * 0.9, 0x3a4a5a, L * 0.115, mid + 0.45, 0),
			...[-3, -2, -1, 0, 1, 2, 3].flatMap((i) => [-1, 1].map((sz) => b(t, 0.07, 0.07, 0.02, LAMP, -L * 0.04 + i * L * 0.038, mid + 0.15, sz * BEAM * 0.6))),
			// the funnel, raked aft, with its red band and black top
			cy(t, 0.11, 0.1, 0.62, 0x1c1d21, -L * 0.07, mid + 0.25, 0, 12, [0, 0, 0.12]),
			// the band sits on the leaning funnel: its middle 0.17 above the funnel's, so sin(0.12) × 0.17 further aft
			cy(t, 0.125, 0.12, 0.1, RED, -L * 0.07 - Math.sin(0.12) * 0.17, mid + 0.68, 0, 12, [0, 0, 0.12]),
			// ventilators beside the funnel
			...[-1, 1].map((sz) => cy(t, 0.03, 0.04, 0.16, WHITE, -L * 0.16, mid + 0.29, sz * BEAM * 0.35, 6)),
			// the masts, their yards and the furled sails; a boom over the hatch forward
			...[L * 0.3, -L * 0.33].flatMap((x, i) => {
				const y = hull.deck(0.5 + x / L), top = i ? 1.35 : 1.55;
				return [
					cy(t, 0.032, 0.02, top, WOOD_DARK, x, y, 0, 6),
					b(t, 0.035, 0.035, BEAM * 1.5, WOOD_DARK, x, y + top * 0.78, 0),
					{ g: new t.CylinderGeometry(0.045, 0.045, BEAM * 1.35, 6), c: LINEN, p: [x + 0.03, y + top * 0.78 - 0.05, 0] as V3, r: [Math.PI / 2, 0, 0] as V3 },
					{ g: new t.CylinderGeometry(0.02, 0.02, L * 0.16, 5), c: WOOD_DARK, p: [x - L * 0.08, y + 0.25, 0] as V3, r: [0, 0, Math.PI / 2 - 0.08] as V3 },
				];
			}),
			// a cargo hatch forward and aft
			b(t, L * 0.08, 0.06, BEAM * 0.8, WOOD_DARK, L * 0.22, hull.deck(0.72) + 0.03, 0),
			b(t, L * 0.07, 0.06, BEAM * 0.8, WOOD_DARK, -L * 0.25, hull.deck(0.25) + 0.03, 0),
			// two lifeboats on the deckhouse roof, the flag astern on its staff
			...[-1, 1].map((sz): Part => ({ g: new t.SphereGeometry(1, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2), c: WHITE, p: [-L * 0.13, mid + 0.4, sz * BEAM * 0.5], r: [Math.PI, 0, 0], s: [L * 0.06, 0.06, 0.07] })),
			cy(t, 0.012, 0.012, 0.45, WOOD_DARK, -L * 0.47, hull.deck(0.03), 0, 5),
			b(t, 0.2, 0.12, 0.01, RED, -L * 0.47 - 0.1, hull.deck(0.03) + 0.38, 0),
		];
		return merge(t, parts, "liner");
	});
}

/** A ship's hull lofted from its plan, `L` long along x (bow +x), `beam` half wide, the deck amidships at `deckY`. `deck(u)`
 *  is the deck's height at u (0 stern, 1 bow); `bands` gives one part per [from, to, colour] height band of the sides (the
 *  last one reaches up to the rail: its height is measured amidships and follows the sheer) and the deck in its colour, set
 *  below the rail with the bulwark's inner side. Closed at both ends, so nothing shows through. */
function shipHull(L: number, beam: number, deckY: number) {
	const N = modelLevel() === "far" ? 12 : modelLevel() === "near" ? 40 : 28;
	// half the width in plan: a round stern, the straight middle, the bow narrowing to a point
	const plan = (u: number) => u < 0.16 ? Math.sqrt(1 - ((0.16 - u) / 0.16) ** 2) : u < 0.58 ? 1 : Math.max(0, Math.cos(((u - 0.58) / 0.42) * Math.PI / 2)) ** 0.75;
	// the sheer: the bow rises, the stern a little
	const sheer = (u: number) => 0.14 * Math.max(0, (u - 0.55) / 0.45) ** 2 + 0.04 * Math.max(0, (0.25 - u) / 0.25) ** 2;
	// the sides draw in below the waterline (the bilge)
	const draw = (y: number) => y >= 0 ? 1 : 1 - 0.38 * (y / -0.26) ** 1.6;
	const deck = (u: number) => deckY + sheer(u);
	const xOf = (u: number) => (u - 0.5) * L;
	// a band's height at u: the top band follows the sheer, the lower ones stay level
	const yAt = (y: number, u: number) => y > deckY - 0.13 ? y + sheer(u) : y;
	const half = (u: number, y: number) => beam * plan(u) * draw(y);
	const quad = (out: number[], a: V3, b2: V3, c: V3, d: V3) => out.push(...a, ...b2, ...c, ...a, ...c, ...d);
	const geo = (t: T, pos: number[]) => { const g = new t.BufferGeometry(); g.setAttribute("position", new t.Float32BufferAttribute(pos, 3)); return g; };
	function bands(t: T, list: Array<[number, number, number]>, deckColor: number): Part[] {
		const parts: Part[] = [];
		const bottom = list[0]![0];
		list.forEach(([y0, y1, c], k) => {
			const pos: number[] = [], rows = y0 < 0 ? 3 : 1;
			for (let i = 0; i < N; i++) {
				const u0 = i / N, u1 = (i + 1) / N;
				for (let r = 0; r < rows; r++) {
					const ya = y0 + ((y1 - y0) * r) / rows, yb = y0 + ((y1 - y0) * (r + 1)) / rows;
					const p = (u: number, y: number, s: number): V3 => [xOf(u), yAt(y, u), s * half(u, y)];
					// starboard (+z) faces out along +z, port mirrored with the winding turned
					quad(pos, p(u0, ya, 1), p(u1, ya, 1), p(u1, yb, 1), p(u0, yb, 1));
					quad(pos, p(u1, ya, -1), p(u0, ya, -1), p(u0, yb, -1), p(u1, yb, -1));
				}
			}
			if (k === 0) for (let i = 0; i < N; i++) {
				// the flat of the bottom
				const u0 = i / N, u1 = (i + 1) / N, p = (u: number, s: number): V3 => [xOf(u), bottom, s * half(u, bottom)];
				quad(pos, p(u0, -1), p(u1, -1), p(u1, 1), p(u0, 1));
			}
			parts.push({ g: geo(t, pos), c });
		});
		// the deck, 0.07 below the rail, and the bulwark's inner side from it up to the rail
		const top = list.at(-1)![1], pos: number[] = [], wall: number[] = [];
		for (let i = 0; i < N; i++) {
			const u0 = i / N, u1 = (i + 1) / N, inset = 0.035;
			const d = (u: number, s: number): V3 => [xOf(u), deck(u) - 0.07, s * Math.max(0, half(u, 0) - inset)];
			const r = (u: number, s: number): V3 => [xOf(u), yAt(top, u), s * Math.max(0, half(u, 0) - inset)];
			quad(pos, d(u0, 1), d(u1, 1), d(u1, -1), d(u0, -1));
			quad(wall, d(u1, 1), d(u0, 1), r(u0, 1), r(u1, 1));
			quad(wall, d(u0, -1), d(u1, -1), r(u1, -1), r(u0, -1));
			// the rail's cap between the outer and the inner side
			const o = (u: number, s: number): V3 => [xOf(u), yAt(top, u), s * half(u, 0)];
			quad(wall, o(u0, 1), o(u1, 1), r(u1, 1), r(u0, 1));
			quad(wall, r(u0, -1), r(u1, -1), o(u1, -1), o(u0, -1));
		}
		parts.push({ g: geo(t, pos), c: deckColor }, { g: geo(t, wall), c: 0x4a3a2a });
		return parts;
	}
	return { deck: (u: number) => deck(u) - 0.07, bands };
}

// ---- what lies about ----

/** An old boat turned over on the beach: strakes of faded paint over each other, a white band along the gunwale, the keel,
 *  a mended place, two oars and a coil of rope beside it. The bow points to +x. */
function boat(t: T, w: number, d: number): Geo {
	return cached(`boot:${w}x${d}`, () => {
		const len = w * 0.86, wide = Math.max(0.5, d * 0.62), parts: Part[] = [], level = modelLevel(), nu = level === "far" ? 5 : level === "near" ? 16 : 10, strakes = level === "far" ? 2 : 5;
		// the outline from the stern (u 0, cut off) to the bow (u 1, a point), and how high the turned hull stands there
		const half = (u: number) => (wide / 2) * (u < 0.45 ? 0.74 + 0.26 * Math.sin((u / 0.45) * Math.PI / 2) : Math.sqrt(Math.max(0, 1 - Math.pow((u - 0.45) / 0.55, 2.4))));
		const high = (u: number) => 0.36 - 0.07 * Math.pow(Math.abs(u - 0.4) / 0.6, 2), foot = (u: number) => 0.012 + 0.05 * Math.pow(Math.max(0, u - 0.5) * 2, 2);
		const skin = (u: number, v: number, out: number): V3 => { const a = v * Math.PI / 2, up = high(u); return [(u - 0.5) * len, foot(u) + (up - foot(u)) * Math.pow(Math.sin(a), 0.85) + out * Math.sin(a), half(u) * Math.pow(Math.cos(a), 0.7) + (u < 1 ? out * Math.cos(a) : 0)]; };
		const paint = [0xd9d4c4, 0x54788c, 0x5f8396, 0x4d7185, 0x5b7f92];
		// each strake laps over the one above it (the hull lies on its head): its upper edge lies in, its lower out
		for (let k = 0; k < strakes; k++) for (const side of [-1, 1]) {
			const g = sheet(t, nu, 1, (u, v) => { const q = side > 0 ? 1 - v : v, p = skin(u, (k + q) / strakes, 0.014 * q); return [p[0], p[1], p[2] * side]; });
			parts.push({ g, c: paint[k % paint.length]!, m: "none" });
		}
		// the stern board
		const rim: V3[] = Array.from({ length: 9 }, (_, i) => { const v = i / 8, side = v < 0.5 ? 1 : -1, p = skin(0, 1 - Math.abs(v - 0.5) * 2, 0); return [p[0], p[1], p[2] * side]; });
		const fan: number[] = []; for (let i = 1; i + 1 < rim.length; i++) fan.push(...rim[0]!, ...rim[i]!, ...rim[i + 1]!);
		const stern = new t.BufferGeometry(); stern.setAttribute("position", new t.Float32BufferAttribute(fan, 3)); parts.push({ g: stern, c: 0x3f5f70, m: "none" });
		// the keel along the ridge, the stem down the bow
		parts.push({ g: sheet(t, nu, 3, (u, v) => { const y = high(u * 0.985) + 0.012, z = 0.022; return [(u * 0.985 - 0.5) * len, v === 0 || v === 1 ? y - 0.03 : y + 0.028, v < 0.5 ? z : -z]; }), c: WOOD_DARK });
		parts.push(slat(t, 0.045, high(1) + 0.01, 0.045, WOOD_DARK, len / 2 - 0.004, (high(1) + 0.03) / 2, 0));
		if (level !== "far") parts.push(slat(t, 0.3, 0.012, 0.13, 0x9a7a52, -len * 0.12, 0.262, wide * 0.36, [0.92, 0, 0.03])); // the mended place
		for (const s of [-1, 1]) {
			const z = s * (wide / 2 + 0.12);
			parts.push({ g: loftGeometry(t, 6, [[len * 0.4, 0.016, 0.016], [-len * 0.4, 0.019, 0.019]]), c: 0xa58a5e, p: [-len * 0.05, 0.028, z], r: [0, s * 0.03, -Math.PI / 2], m: "wood" });
			parts.push({ g: loftGeometry(t, 6, [[0.15, 0.008, 0.045], [0.09, 0.011, 0.052], [-0.08, 0.013, 0.036], [-0.15, 0.017, 0.017]]), c: 0xa58a5e, p: [len * 0.35 + 0.1, 0.028, z - s * 0.013], r: [0, s * 0.03, -Math.PI / 2], m: "wood" });
		}
		for (const [r, y] of [[0.085, 0.022], [0.07, 0.05]] as const) parts.push({ g: fixed(t, new t.TorusGeometry(r, 0.021, level === "far" ? 3 : 5, level === "near" ? 18 : 10)), c: 0xb9a577, p: [-len * 0.38, y, wide / 2 + 0.27], r: [Math.PI / 2, 0, 0], m: "thatch" });
		return merge(t, parts, "boot");
	});
}
/** Barrels: two standing, one lying on its side, a tar stain on one lid. */
function barrels(t: T, w: number, d: number): Geo {
	return cached(`faesser:${w}x${d}`, () => {
		const parts: Part[] = [];
		barrelAt(t, parts, -w * 0.22, 0, -d * 0.12); barrelAt(t, parts, w * 0.1, 0, d * 0.1); barrelAt(t, parts, w * 0.3, -0.01, -d * 0.2, [0, 0.3, Math.PI / 2]);
		parts.push(lo(t, 7, [[0.431, 0.07, 0.05, 0.02], [0.42, 0.08, 0.06, 0.02]], 0x2a2018, -w * 0.22, 0, -d * 0.12));
		return merge(t, parts, "faesser");
	});
}
// The furnishings of a hut's inside (docs/innenraeume.en.md), each on one cell, the front towards +z (the door).
const BLANKET = 0x5f7f5a, LINEN = 0xe8e0cc, EMBER = 0xff7a1e, SOOT = 0x2b2622;
/** A hearth of field stones: a firebox with embers and a log, an iron plate with a pan on it, a hood and a flue. */
function hearth(t: T): Geo {
	return cached("herd", () => {
		const parts: Part[] = [b(t, 0.86, 0.46, 0.7, STONE, 0, 0.23, -0.04)];
		for (let i = 0; i < 7; i++) parts.push(b(t, 0.2, 0.1, 0.03, i % 2 ? STONE_DARK : 0x8d8a84, -0.33 + i * 0.11, 0.08 + (i % 3) * 0.14, 0.315));
		parts.push(b(t, 0.42, 0.24, 0.05, SOOT, 0, 0.17, 0.3), b(t, 0.3, 0.05, 0.08, EMBER, 0, 0.08, 0.28), { g: new t.CylinderGeometry(0.035, 0.035, 0.3, 6), c: BARK, p: [0, 0.12, 0.27], r: [0, 0, Math.PI / 2] });
		parts.push(b(t, 0.9, 0.04, 0.74, IRON, 0, 0.48, -0.04), cy(t, 0.14, 0.15, 0.05, IRON, -0.18, 0.5, 0.04, 10), b(t, 0.22, 0.02, 0.03, IRON, 0.04, 0.53, 0.04), ball(t, 0.06, 0xf4d27a, -0.18, 0.55, 0.04, [1, 0.3, 1]));
		parts.push(b(t, 0.6, 0.16, 0.36, STONE_DARK, 0.12, 0.58, -0.2), cy(t, 0.12, 0.1, 0.62, STONE_DARK, 0.2, 0.64, -0.24, 8));
		return merge(t, parts, "herd");
	});
}
/** A bed of driftwood boards: four posts, a raised head, a straw mattress, a pillow and a blanket folded back. */
function bed(t: T): Geo {
	return cached("bett", () => {
		const parts: Part[] = [];
		for (const [sx, sz, h] of [[-1, -1, 0.5], [1, -1, 0.5], [-1, 1, 0.3], [1, 1, 0.3]] as const) parts.push(b(t, 0.07, h, 0.07, WOOD_DARK, sx * 0.34, h / 2, sz * 0.42));
		parts.push(b(t, 0.68, 0.08, 0.86, WOOD, 0, 0.18, 0), b(t, 0.66, 0.22, 0.04, WOOD, 0, 0.34, -0.42), b(t, 0.66, 0.08, 0.04, WOOD, 0, 0.24, 0.42));
		parts.push(b(t, 0.6, 0.08, 0.8, 0xc9b27a, 0, 0.26, 0), b(t, 0.42, 0.07, 0.18, LINEN, 0, 0.33, -0.3));
		parts.push(b(t, 0.62, 0.05, 0.5, BLANKET, 0, 0.32, 0.14), b(t, 0.62, 0.06, 0.08, 0x4c6a48, 0, 0.36, -0.1));
		return merge(t, parts, "bett");
	});
}
/** A rough table on four legs with a bench in front, a jug and a bowl on it. */
function table(t: T): Geo {
	return cached("tisch", () => {
		const parts: Part[] = [b(t, 0.8, 0.05, 0.5, WOOD, 0, 0.46, -0.08)];
		for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) parts.push(b(t, 0.06, 0.44, 0.06, WOOD_DARK, sx * 0.34, 0.22, -0.08 + sz * 0.19));
		parts.push(b(t, 0.72, 0.04, 0.16, WOOD, 0, 0.26, 0.32), b(t, 0.05, 0.24, 0.12, WOOD_DARK, -0.3, 0.12, 0.32), b(t, 0.05, 0.24, 0.12, WOOD_DARK, 0.3, 0.12, 0.32));
		parts.push(cy(t, 0.06, 0.05, 0.16, 0xb5653c, 0.2, 0.485, -0.12, 8), cy(t, 0.1, 0.12, 0.05, 0x9a7a52, -0.15, 0.485, -0.05, 10));
		return merge(t, parts, "tisch");
	});
}
/** The food cupboard: a tall case of boards on feet, a cornice, two doors of pale gauze in frames, behind them shelves with a loaf, a roast and jars. */
function cupboard(t: T): Geo {
	return cached("speiseschrank", () => {
		const parts: Part[] = [b(t, 0.84, 1.16, 0.04, WOOD_DARK, 0, 0.68, -0.24), b(t, 0.9, 0.06, 0.56, WOOD_DARK, 0, 1.29, 0), b(t, 0.84, 0.05, 0.5, WOOD, 0, 0.12, 0), b(t, 0.84, 0.05, 0.5, WOOD, 0, 1.24, 0)];
		for (const s of [-1, 1]) {
			parts.push(b(t, 0.05, 1.16, 0.5, WOOD, s * 0.4, 0.68, 0));
			for (const z of [-0.2, 0.2]) parts.push(b(t, 0.07, 0.12, 0.07, WOOD_DARK, s * 0.37, 0.06, z));
			// a door: its frame, the gauze in two fields, a knob at the middle
			for (const e of [-1, 1]) parts.push(b(t, 0.045, 1.06, 0.03, WOOD, s * 0.19 + e * 0.165, 0.68, 0.255));
			for (const y of [0.17, 0.62, 1.19]) parts.push(b(t, 0.33, 0.055, 0.03, WOOD, s * 0.19, y, 0.255));
			for (const x of [-0.08, 0, 0.08]) parts.push(b(t, 0.008, 1, 0.01, LINEN, s * 0.19 + x, 0.68, 0.245));
			for (let y = 0.25; y < 1.15; y += 0.1) parts.push(b(t, 0.29, 0.008, 0.01, LINEN, s * 0.19, y, 0.245));
			parts.push(ball(t, 0.022, 0xc9a640, s * 0.045, 0.68, 0.285));
		}
		for (const y of [0.48, 0.84]) parts.push(b(t, 0.76, 0.03, 0.42, WOOD_DARK, 0, y, -0.02));
		parts.push(ball(t, 0.12, 0xb8742e, -0.19, 0.57, 0.06, [1.25, 0.75, 0.9]), ball(t, 0.11, 0x8a4a2a, 0.2, 0.57, 0.06, [1.3, 0.8, 1]), cy(t, 0.13, 0.13, 0.08, 0xe8c98a, 0.18, 0.86, 0.06, 12));
		for (const [x, c] of [[-0.28, 0xb5653c], [-0.14, 0xd9a441]] as const) parts.push(cy(t, 0.055, 0.06, 0.16, c, x, 0.86, 0.06, 8), cy(t, 0.045, 0.045, 0.03, LINEN, x, 1.02, 0.06, 8));
		parts.push(cy(t, 0.13, 0.1, 0.16, 0x9a7a52, -0.18, 0.15, 0.06, 10), cy(t, 0.09, 0.09, 0.14, 0x6f7f8a, 0.18, 0.15, 0.06, 10));
		return merge(t, parts, "speiseschrank");
	});
}
/** A wooden chest with a rounded lid, iron bands and a lock. */
function chest(t: T): Geo {
	return cached("truhe", () => {
		const parts: Part[] = [b(t, 0.72, 0.34, 0.46, WOOD, 0, 0.19, 0), b(t, 0.76, 0.04, 0.5, WOOD_DARK, 0, 0.02, 0)];
		parts.push({ g: new t.CylinderGeometry(0.23, 0.23, 0.72, 10, 1, false, 0, Math.PI), c: WOOD, p: [0, 0.36, 0], r: [0, 0, Math.PI / 2], s: [1, 0.6, 1] });
		for (const x of [-0.24, 0.24]) parts.push(b(t, 0.05, 0.36, 0.48, IRON, x, 0.19, 0), { g: new t.CylinderGeometry(0.24, 0.24, 0.05, 10, 1, false, 0, Math.PI), c: IRON, p: [x, 0.36, 0], r: [0, 0, Math.PI / 2], s: [1, 0.6, 1] });
		parts.push(b(t, 0.09, 0.11, 0.03, 0xc9a640, 0, 0.32, 0.24));
		return merge(t, parts, "truhe");
	});
}
// The bakehouse's inside: an oven and a kneading trough; the butcher's shop's: a block, a rack of hooks, a pickling barrel.
const CLAY = 0xb8805a, CLAY_DARK = 0x8f5e40, DOUGH = 0xf0dcb0, FLOUR = 0xf4efe2, CRUST = 0xb8742e, MEAT = 0xa8483c, FAT = 0xe8d2b8, BRINE = 0x9fb7b0;
/** A domed clay oven on a stone plinth: an arched mouth with embers in it, a chimney at the back, a peel leaning on it and two loaves. */
function oven(t: T): Geo {
	return cached("ofen", () => {
		const parts: Part[] = [b(t, 0.88, 0.3, 0.78, STONE, 0, 0.15, -0.02)];
		for (let i = 0; i < 6; i++) parts.push(b(t, 0.18, 0.08, 0.03, i % 2 ? STONE_DARK : 0x8d8a84, -0.33 + i * 0.13, 0.08 + (i % 2) * 0.13, 0.375));
		parts.push(dome(t, 0.4, 0.42, 0.36, CLAY, 0, 0.3, -0.04, 12), dome(t, 0.42, 0.06, 0.38, CLAY_DARK, 0, 0.3, -0.04, 12));
		parts.push(b(t, 0.26, 0.2, 0.08, SOOT, 0, 0.42, 0.3), { g: new t.CylinderGeometry(0.13, 0.13, 0.08, 10, 1, false, 0, Math.PI), c: SOOT, p: [0, 0.52, 0.3], r: [Math.PI / 2, 0, Math.PI / 2] });
		parts.push(b(t, 0.2, 0.04, 0.06, EMBER, 0, 0.35, 0.29), b(t, 0.32, 0.04, 0.12, STONE_DARK, 0, 0.31, 0.38));
		parts.push(cy(t, 0.08, 0.07, 0.36, CLAY_DARK, 0.12, 0.62, -0.26, 8));
		parts.push(b(t, 0.05, 0.8, 0.03, WOOD, 0.4, 0.42, 0.3, [0, 0, -0.18]), b(t, 0.16, 0.02, 0.2, WOOD, 0.47, 0.06, 0.32, [0, 0, -0.18]));
		parts.push(ball(t, 0.07, CRUST, -0.3, 0.35, 0.3, [1.3, 0.7, 1]), ball(t, 0.07, CRUST, -0.16, 0.35, 0.33, [1.3, 0.7, 1]));
		return merge(t, parts, "ofen");
	});
}
/** A kneading trough: a long wooden tub on splayed legs with dough in it, a scraper, and a flour sack leaning on its end. */
function trough(t: T): Geo {
	return cached("backtrog", () => {
		const parts: Part[] = [];
		for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) parts.push(b(t, 0.05, 0.42, 0.05, WOOD_DARK, sx * 0.3, 0.2, sz * 0.14, [sz * 0.12, 0, -sx * 0.1]));
		parts.push(b(t, 0.74, 0.04, 0.3, WOOD, 0, 0.4, 0), b(t, 0.8, 0.16, 0.03, WOOD, 0, 0.5, 0.17, [0.25, 0, 0]), b(t, 0.8, 0.16, 0.03, WOOD, 0, 0.5, -0.17, [-0.25, 0, 0]));
		parts.push(b(t, 0.03, 0.17, 0.36, WOOD_DARK, -0.4, 0.5, 0), b(t, 0.03, 0.17, 0.36, WOOD_DARK, 0.4, 0.5, 0));
		parts.push(dome(t, 0.22, 0.08, 0.12, DOUGH, -0.12, 0.42, 0, 10), dome(t, 0.12, 0.06, 0.1, DOUGH, 0.18, 0.42, 0.01, 8), b(t, 0.12, 0.01, 0.07, FLOUR, 0.05, 0.43, 0.02));
		parts.push(b(t, 0.1, 0.06, 0.012, IRON, 0.3, 0.6, 0.12, [0, 0.4, 0]));
		parts.push(dome(t, 0.13, 0.36, 0.11, SACK, 0.46, 0, 0.18, 8), cy(t, 0.05, 0.08, 0.06, 0xb9aa82, 0.46, 0.34, 0.18, 7));
		return merge(t, parts, "backtrog");
	});
}
/** A chopping block: a thick log on the floor with its rings on top, a cleaver struck into it, a stain and a bucket beside it. */
function block(t: T): Geo {
	return cached("hackklotz", () => {
		const parts: Part[] = [cy(t, 0.3, 0.27, 0.46, BARK, -0.04, 0, 0, 12), cy(t, 0.26, 0.26, 0.02, 0xc8a676, -0.04, 0.46, 0, 12), cy(t, 0.16, 0.16, 0.005, 0xa8865a, -0.04, 0.48, 0, 10)];
		parts.push(cy(t, 0.08, 0.09, 0.006, MEAT, 0.06, 0.482, 0.08, 8));
		parts.push(b(t, 0.03, 0.16, 0.2, IRON, 0.02, 0.56, -0.04, [0, 0, 0.15]), b(t, 0.04, 0.04, 0.2, WOOD_DARK, 0.05, 0.66, 0.15, [0.3, 0, 0.15]));
		parts.push(cy(t, 0.12, 0.13, 0.26, WOOD, 0.36, 0, 0.26, 9), cy(t, 0.125, 0.125, 0.02, IRON, 0.36, 0.2, 0.26, 9), cy(t, 0.11, 0.11, 0.01, MEAT, 0.36, 0.24, 0.26, 9));
		return merge(t, parts, "hackklotz");
	});
}
/** A rack of meat hooks: two posts and a beam, iron hooks on it with a ham, a side of bacon and a string of sausages. */
function hooks(t: T): Geo {
	return cached("haken", () => {
		const parts: Part[] = [b(t, 0.07, 1.1, 0.07, WOOD_DARK, -0.4, 0.55, -0.3), b(t, 0.07, 1.1, 0.07, WOOD_DARK, 0.4, 0.55, -0.3), b(t, 0.9, 0.08, 0.08, WOOD, 0, 1.06, -0.3)];
		for (const x of [-0.26, 0, 0.26]) parts.push(b(t, 0.015, 0.14, 0.015, IRON, x, 0.96, -0.3));
		parts.push(ball(t, 0.13, CRUST, -0.26, 0.76, -0.3, [0.9, 1.4, 0.8]), cy(t, 0.03, 0.03, 0.08, FAT, -0.26, 0.92, -0.3, 6));
		parts.push(b(t, 0.18, 0.32, 0.06, MEAT, 0, 0.74, -0.3), b(t, 0.18, 0.06, 0.065, FAT, 0, 0.84, -0.3));
		for (let i = 0; i < 4; i++) parts.push(ball(t, 0.045, 0x8a3a2e, 0.26 + (i % 2 ? 0.03 : -0.03), 0.86 - i * 0.08, -0.3, [1, 1.5, 1]));
		parts.push(b(t, 0.86, 0.03, 0.28, WOOD, 0, 0.12, -0.2), b(t, 0.04, 0.12, 0.04, WOOD_DARK, -0.38, 0.06, -0.1), b(t, 0.04, 0.12, 0.04, WOOD_DARK, 0.38, 0.06, -0.1));
		return merge(t, parts, "haken");
	});
}
/** The greenhouse's water butt: a tall open barrel with three hoops, water to near its rim, a gutter's spout above it. */
function waterButt(t: T): Geo {
	return cached("wasserfass", () => {
		const parts: Part[] = [cy(t, 0.24, 0.27, 0.5, WOOD, 0, 0, 0, 12)];
		for (const y of [0.05, 0.24, 0.44]) parts.push(cy(t, 0.275, 0.275, 0.03, IRON, 0, y, 0, 12));
		parts.push(cy(t, 0.22, 0.22, 0.02, 0x5f8fa8, 0, 0.45, 0, 12));
		parts.push(b(t, 0.06, 0.04, 0.34, IRON, 0, 0.72, -0.12), b(t, 0.05, 0.2, 0.05, IRON, 0, 0.6, 0.04));
		return merge(t, parts, "wasserfass");
	});
}
/** A pickling barrel: squat, with three hoops, salt crusted at its rim, a board lid with a stone weight, a scoop hung on it. */
function picklingBarrel(t: T): Geo {
	return cached("poekelfass", () => {
		const parts: Part[] = [cy(t, 0.26, 0.3, 0.26, WOOD, 0, 0, 0, 12), cy(t, 0.3, 0.27, 0.24, WOOD, 0, 0.26, 0, 12)];
		for (const y of [0.04, 0.25, 0.46]) parts.push(cy(t, 0.305, 0.305, 0.03, IRON, 0, y, 0, 12));
		parts.push(cy(t, 0.27, 0.27, 0.02, BRINE, 0, 0.48, 0, 12), cy(t, 0.285, 0.285, 0.015, FLOUR, 0, 0.495, 0, 12));
		parts.push(b(t, 0.42, 0.03, 0.1, WOOD_DARK, 0, 0.52, -0.06), b(t, 0.42, 0.03, 0.1, WOOD_DARK, 0, 0.52, 0.06), ball(t, 0.08, STONE_DARK, 0.02, 0.6, 0, [1.2, 0.7, 1]));
		parts.push(b(t, 0.03, 0.22, 0.03, WOOD, 0.31, 0.38, 0.06, [0, 0, -0.3]), cy(t, 0.05, 0.04, 0.05, WOOD, 0.35, 0.24, 0.06, 7));
		return merge(t, parts, "poekelfass");
	});
}
/** Crates, two below and one on top turned a little, and a crab basket (a cage of rods) beside them. */
function crates(t: T, w: number, d: number): Geo {
	return cached(`kisten:${w}x${d}`, () => {
		const parts: Part[] = [];
		crateAt(t, parts, -w * 0.25, 0, 0, 0.34); crateAt(t, parts, w * 0.08, 0, 0.06, 0.32, 0.2); crateAt(t, parts, -w * 0.08, 0.34, 0.02, 0.26, 0.5);
		parts.push(cy(t, 0.11, 0.09, 0.26, 0xa88a5c, w * 0.32, 0, -0.05, 7));
		for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; parts.push(b(t, 0.015, 0.26, 0.015, WOOD_DARK, w * 0.32 + Math.cos(a) * 0.1, 0.13, -0.05 + Math.sin(a) * 0.1)); }
		return merge(t, parts, "kisten");
	});
}
/** A market stall: round posts, an awning of striped cloth that sags between them with a scalloped edge, a counter of boards
 *  with fruit in trays, sacks and a crate behind it. */
function stall(t: T, w: number, d: number): Geo {
	return cached(`stand:${w}x${d}`, () => {
		const ww = w * 0.84, dd = d * 0.7, parts: Part[] = [], level = modelLevel(), front = dd / 2 + 0.17, back = -dd / 2 - 0.12;
		for (const sx of [-1, 1]) {
			parts.push(lo(t, 6, [[0.83, 0.026, 0.026], [0, 0.034, 0.034]], WOOD_DARK, (sx * ww) / 2, 0, dd / 2), lo(t, 6, [[0.98, 0.026, 0.026], [0, 0.034, 0.034]], WOOD_DARK, (sx * ww) / 2, 0, -dd / 2));
			parts.push(slat(t, 0.035, 0.035, dd, WOOD, (sx * ww) / 2, 0.875, 0, [Math.atan(0.15 / dd), 0, 0]));
		}
		parts.push(slat(t, ww + 0.1, 0.04, 0.04, WOOD, 0, 0.82, dd / 2), slat(t, ww + 0.1, 0.04, 0.04, WOOD, 0, 0.98, -dd / 2));
		// the cloth: high at the back, low in front, sagging between the posts and over its length; the front edge hangs
		const stripes = Math.max(4, Math.round(ww / 0.21)), over = ww + 0.16, steps = level === "far" ? 2 : level === "near" ? 8 : 4;
		const cloth = (x: number, v: number): V3 => {
			const across = 1 - Math.pow((2 * x) / over, 2);
			return [x, 1.08 - 0.17 * v - 0.055 * Math.sin(Math.PI * v) * (0.4 + 0.6 * across) - 0.03 * across * v, back + (front - back) * v];
		};
		for (let i = 0; i < stripes; i++) {
			const x0 = -over / 2 + (i * over) / stripes, wide = over / stripes, c = i % 2 ? 0xe8dfca : 0xb23a2e;
			parts.push({ g: sheet(t, 1, steps, (u, v) => cloth(x0 + u * wide, v), true), c, m: "none" });
			// the scallop: a flap that hangs lower in its middle
			parts.push({ g: sheet(t, level === "far" ? 2 : level === "near" ? 6 : 4, 1, (u, v) => { const p = cloth(x0 + u * wide, 1); return [p[0], p[1] - v * (0.05 + 0.055 * Math.sin(Math.PI * u)), p[2] + 0.012 * v]; }, true), c, m: "none" });
		}
		// the counter: a top of three boards, upright boards in front
		for (let i = 0; i < 3; i++) parts.push(slat(t, ww * 0.97, 0.03, 0.105, i % 2 ? WOOD : 0x9a7a50, 0, 0.45, dd * 0.3 + (i - 1) * 0.11));
		const boards = level === "far" ? 1 : Math.max(5, Math.round(ww / 0.17));
		for (let i = 0; i < boards; i++) parts.push(slat(t, (ww * 0.94) / boards - (boards > 1 ? 0.012 : 0), 0.4 - (i % 3) * 0.012, 0.03, [WOOD, WOOD_DARK, 0x7a5c3a][i % 3]!, -ww * 0.47 + ((i + 0.5) * ww * 0.94) / boards, 0.215, dd * 0.42));
		parts.push(slat(t, ww * 0.94, 0.045, 0.02, WOOD_DARK, 0, 0.36, dd * 0.42 + 0.022), slat(t, ww * 0.9, 0.03, 0.2, 0xa88a5c, 0, 0.3, -dd * 0.3));
		// trays of fruit, tilted to the front
		const goods = [0xc8362a, 0xe8a030, 0x7fa03e, 0xd87a2a], per = level === "near" ? 4 : 3, trays = Math.max(2, Math.min(4, Math.round(ww / 0.42)));
		for (let i = 0; i < trays; i++) {
			const x = -ww * 0.42 + ((i + 0.5) * ww * 0.84) / trays, z = dd * 0.3;
			parts.push(slat(t, 0.27, 0.02, 0.2, 0x6b4a2e, x, 0.48, z, [0.14, 0, 0]));
			if (level !== "far") for (const s of [-1, 1]) parts.push(slat(t, 0.27, 0.05, 0.014, 0xa88a5c, x, 0.5 - s * 0.014, z + s * 0.1, [0.14, 0, 0]), slat(t, 0.014, 0.05, 0.2, 0xa88a5c, x + s * 0.13, 0.5, z, [0.14, 0, 0]));
			for (let k = 0; k < (level === "far" ? 2 : level === "near" ? 8 : 6); k++) parts.push({ g: fixed(t, new t.IcosahedronGeometry(0.036, level === "near" ? 1 : 0)), c: goods[i]!, m: "leaf", p: [x + ((k % per) - (per - 1) / 2) * (0.24 / per), 0.528 - Math.floor(k / per) * 0.012, z + (Math.floor(k / per) - 0.5) * 0.085], r: [k, k * 2, 0] });
		}
		sackAt(t, parts, -ww * 0.32, 0, -dd * 0.3); sackAt(t, parts, -ww * 0.14, 0, -dd * 0.34); crateAt(t, parts, ww * 0.28, 0, -dd * 0.3, 0.26, 0.15);
		return merge(t, parts, "stand");
	});
}
/** A salt basin: a stone rim round a shallow white bed, a channel, a heap of salt and a wooden rake. */
function saltBasin(t: T, w: number, d: number): Geo {
	return cached(`becken:${w}x${d}`, () => {
		const bw = w * 0.82, bd = d * 0.78, parts: Part[] = [b(t, bw, 0.12, bd, STONE_DARK, 0, 0.06, 0)];
		for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) parts.push(b(t, (bw - 0.2) / 6 - 0.02, 0.03, (bd - 0.2) / 4 - 0.02, (i + j) % 2 ? 0xf1ede2 : 0xe4dfd0, -bw / 2 + 0.1 + ((i + 0.5) * (bw - 0.2)) / 6, 0.13, -bd / 2 + 0.1 + ((j + 0.5) * (bd - 0.2)) / 4));
		parts.push(b(t, bw + 0.1, 0.04, 0.12, 0x6aa7c8, 0, 0.05, bd / 2 + 0.1), { g: new t.ConeGeometry(0.2, 0.26, 6), c: 0xf6f3ea, p: [bw / 2 + 0.26, 0.13, -0.1] });
		parts.push(b(t, 0.04, 0.7, 0.04, WOOD, -bw * 0.2, 0.4, bd / 2 + 0.32, [0, 0, 0.5]), b(t, 0.22, 0.03, 0.05, WOOD, -bw * 0.2 - 0.23, 0.06, bd / 2 + 0.32));
		return merge(t, parts, "becken");
	});
}
/** A half-built hull on its stocks: keel, ribs and a few planks. */
function hull(t: T, w: number, d: number): Geo {
	return cached(`rumpf:${w}x${d}`, () => {
		const parts: Part[] = [];
		for (const x of [-0.35, 0, 0.35]) parts.push(b(t, 0.12, 0.2, d * 0.4, WOOD_DARK, x * w, 0.1, 0));
		hullFrame(t, parts, w * 0.86, d * 0.6, 0.2, 0.62);
		return merge(t, parts, "rumpf");
	});
}
/** Rocks: a few grey boulders, one big, with a patch of moss. */
function rocks(t: T, w: number, d: number): Geo {
	return cached(`felsen:${w}x${d}`, () => {
		const r = rand(`felsen:${w}x${d}`), parts: Part[] = [{ g: new t.DodecahedronGeometry(0.5, 0), c: STONE, p: [0, 0.3, 0], s: [w * 0.55, 0.9, d * 0.5], r: [0.3, r() * 3, 0.2] }];
		for (let i = 0; i < 4; i++) parts.push({ g: new t.DodecahedronGeometry(0.2 + r() * 0.1, 0), c: i % 2 ? STONE_DARK : 0x9a9588, p: [(r() - 0.5) * w * 0.95, 0.12, (r() - 0.5) * d * 1.3], r: [r() * 3, r() * 3, 0] });
		parts.push({ g: new t.DodecahedronGeometry(0.2, 0), c: 0x6f7a4a, p: [0.1, 0.6, 0], s: [1, 0.3, 1] });
		return merge(t, parts, "felsen");
	});
}
/** A dry-stone wall in courses, its top broken, a few stones fallen at its foot. */
function wall(t: T, w: number, d: number): Geo {
	return cached(`mauer:${w}x${d}`, () => {
		const r = rand(`mauer:${w}`), parts: Part[] = [], len = w * 0.96;
		for (let row = 0; row < 3; row++) {
			let x = -len / 2 + (row % 2) * 0.1;
			while (x < len / 2 - 0.1) {
				const bl = Math.min(0.2 + r() * 0.14, len / 2 - x), top = row === 2 && r() < 0.35;
				if (!top) parts.push(b(t, bl - 0.02, 0.15, d * 0.4 + r() * 0.04, r() < 0.12 ? 0x6f7a4a : r() < 0.5 ? STONE : 0x9a9588, x + bl / 2, 0.08 + row * 0.16, 0, [0, (r() - 0.5) * 0.08, 0]));
				x += bl;
			}
		}
		for (let i = 0; i < 4; i++) parts.push({ g: new t.DodecahedronGeometry(0.06 + r() * 0.05, 0), c: STONE, p: [(r() - 0.5) * len, 0.06, d * 0.36], r: [r() * 3, r() * 3, 0] });
		return merge(t, parts, "mauer");
	});
}
/** A tower stump: a round wall with a door arch, broken battlements, rubble. */
function towerStump(t: T, w: number, d: number): Geo {
	return cached(`turm:${w}x${d}`, () => {
		const r = rand("turm"), rad = Math.min(w, d) * 0.3, parts: Part[] = [cy(t, rad * 1.18, rad * 1.1, 0.12, STONE_DARK, 0, 0, 0, 10), cy(t, rad, rad * 0.92, 1.0, STONE, 0, 0.12, 0, 10)];
		for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; if (r() < 0.35) continue; parts.push({ g: new t.BoxGeometry(0.2, 0.2 + r() * 0.1, 0.1), c: i % 2 ? STONE : 0x9a9588, p: [Math.cos(a) * rad * 0.94, 1.22, Math.sin(a) * rad * 0.94], r: [0, -a + Math.PI / 2, 0] }); }
		parts.push(b(t, 0.26, 0.4, 0.06, 0x2a2018, 0, 0.32, rad * 0.95), b(t, 0.06, 0.2, 0.02, 0x2a2018, rad * 0.3, 0.8, rad * 0.9));
		for (let i = 0; i < 5; i++) parts.push({ g: new t.DodecahedronGeometry(0.07 + r() * 0.06, 0), c: STONE, p: [(r() - 0.5) * w * 1.1, 0.07, rad * 1.1 + r() * 0.2], r: [r() * 3, r() * 3, 0] });
		return merge(t, parts, "turm");
	});
}
/** A charcoal kiln: a mound of earth with a smoke hole, logs stacked at its foot. */
function kiln(t: T, w: number, d: number): Geo {
	return cached(`meiler:${w}x${d}`, () => {
		const rad = Math.min(w, d) * 0.36, parts: Part[] = [dome(t, rad, rad * 0.78, rad, 0x4d3b2a, 0, 0, 0, 10), cy(t, rad * 1.02, rad * 1.02, 0.1, 0x1f1a16, 0, 0, 0, 10), cy(t, 0.1, 0.07, 0.16, 0x1f1a16, 0, rad * 0.74, 0, 6), ball(t, 0.1, 0x8a8a88, 0.02, rad * 0.74 + 0.28, 0, [1.3, 0.8, 1.1])];
		for (let i = 0; i < 4; i++) for (let k = 0; k < 3 - (i % 2); k++) parts.push({ g: new t.CylinderGeometry(0.055, 0.055, 0.5, 6), c: k % 2 ? WOOD : BARK, p: [rad * 1.05 + k * 0.09 + 0.1, 0.06 + (i % 2) * 0.1, -0.2 + i * 0.13], r: [Math.PI / 2, 0, 0] });
		return merge(t, parts, "meiler");
	});
}

/** The observatory: a round house of brick on a stone plinth, a dome with an open slit, the telescope looking out of it, steps to a door. */
function observatory(t: T, w: number, d: number): Geo {
	return cached(`sternwarte:${w}x${d}`, () => {
		const r = Math.min(w, d) * 0.4, parts: Part[] = [cy(t, r * 1.16, r * 1.1, 0.16, STONE, 0, 0, 0, 20), cy(t, r, r * 0.97, 1, 0xa8553c, 0, 0.16, 0, 20), cy(t, r * 1.05, r * 1.05, 0.09, 0xe8dcc0, 0, 1.16, 0, 20)];
		for (let i = 0; i < 3; i++) parts.push(cy(t, r * 1.005, r * 1.005, 0.035, 0x8c4430, 0, 0.4 + i * 0.25, 0, 20));
		// the dome with its slit open towards the front, dark inside
		parts.push({ g: new t.SphereGeometry(r, 24, 9, Math.PI / 2 + 0.24, Math.PI * 2 - 0.48, 0, Math.PI / 2), c: 0x7d9db4, p: [0, 1.25, 0] }, { g: new t.SphereGeometry(r * 0.95, 16, 6, 0, Math.PI * 2, 0, Math.PI / 2), c: 0x18214a, p: [0, 1.25, 0] });
		for (const s of [-1, 1]) parts.push({ g: new t.BoxGeometry(0.06, r * 1.02, 0.06), c: IRON, p: [s * r * 0.23, 1.25 + r * 0.42, r * 0.72], r: [-0.72, 0, 0] });
		// the telescope
		parts.push({ g: new t.CylinderGeometry(0.13, 0.11, r * 1.3, 12), c: 0xc8a048, p: [0, 1.55, r * 0.55], r: [0.95, 0, 0] }, { g: new t.CylinderGeometry(0.16, 0.16, 0.1, 12), c: 0x8a6a2c, p: [0, 1.55 + Math.cos(0.95) * r * 0.65, r * 0.55 + Math.sin(0.95) * r * 0.65], r: [0.95, 0, 0] });
		// door, windows, steps
		parts.push(b(t, 0.46, 0.74, 0.08, WOOD_DARK, 0, 0.16, r * 0.98), b(t, 0.58, 0.07, 0.12, 0xe8dcc0, 0, 0.9, r * 0.98), b(t, 0.8, 0.1, 0.3, STONE, 0, 0, r * 1.2), b(t, 0.6, 0.05, 0.16, STONE_DARK, 0, 0.1, r * 1.14));
		for (const a of [0.9, -0.9, 2.2, -2.2]) parts.push({ g: new t.BoxGeometry(0.28, 0.4, 0.06), c: LAMP, p: [Math.sin(a) * r * 0.985, 0.72, Math.cos(a) * r * 0.985], r: [0, a, 0] });
		return merge(t, parts, "sternwarte");
	});
}

/** The model of a piece of scenery by its model name, null for one without its own (the map draws a ruin or a scaffold). */
export function sceneryModel(t: T, model: string | undefined, w: number, d: number, variant: number): Geo | null {
	switch (model) {
		case "sternwarte": return observatory(t, w, d);
		case "boot": return boat(t, w, d);
		case "faesser": return barrels(t, w, d);
		case "kisten": return crates(t, w, d);
		case "stand": return stall(t, w, d);
		case "becken": return saltBasin(t, w, d);
		case "rumpf": return hull(t, w, d);
		case "felsen": return rocks(t, w, d);
		case "mauer": return wall(t, w, d);
		case "turm": return towerStump(t, w, d);
		case "meiler": return kiln(t, w, d);
		case "huette": return hut(t, w, d, 0x8c8576, variant % 3);
		case "herd": return hearth(t);
		case "bett": return bed(t);
		case "tisch": return table(t);
		case "truhe": return chest(t);
		case "speiseschrank": return cupboard(t);
		case "ofen": return oven(t);
		case "backtrog": return trough(t);
		case "hackklotz": return block(t);
		case "haken": return hooks(t);
		case "poekelfass": return picklingBarrel(t);
		case "wasserfass": return waterButt(t);
		case "pflanztisch": return table(t);
		default: return null;
	}
}
