// Things lying about in the 3D view (3D v3, docs/3D-V3/README.md): what the tide brings, what is dug, picked and carried as
// small models on the ground instead of upright pictures. The picture's name chooses the model; a thing without one here
// keeps its picture. Each is one geometry, made once and shared with its levels of detail (props3d.ts `cached`), with one plain
// material (the models' photographed surfaces cost a phone a frame a second and hardly show at this size): one draw
// call, where the picture and its shadow were two. Larger than life, as the pictures
// were, so a thing on the ground is still found. Visual only.
import { cached, fixed, leaf, limb, merge, rand, stem, type Geo, type Part, type T, type V3 } from "./props3d.ts";
import { sheet } from "./loft3d.ts";
import { modelLevel } from "./modelDetail3d.ts";

/** How much larger than built the things are drawn, so they are found from the room's view. */
export const ITEM_SIZE = 1.35;
const TURN = Math.PI * 2, LOG = 0x7a5638, CUT = 0xc9a273, ROPE = 0x8f8a4c;
/** Segments by the level of detail. */
const by = (far: number, room: number, near: number) => (modelLevel() === "far" ? far : modelLevel() === "near" ? near : room);
const ball = (t: T, r: number, detail = by(0, 1, 2)) => fixed(t, new t.IcosahedronGeometry(r, detail));

/** A stone or a lump: a ball pushed in and out by its direction and flattened. */
function lump(t: T, r: number, seed: number, flat: number): Geo {
	const g = ball(t, r, by(0, 1, 2)), a = g.getAttribute("position");
	for (let i = 0; i < a.count; i++) {
		const x = a.getX(i) / r, y = a.getY(i) / r, z = a.getZ(i) / r, k = 1 + 0.16 * Math.sin(2.7 * x + seed) * Math.cos(2.3 * z - seed) + 0.1 * Math.sin(4.1 * y + 2 * x + seed * 1.7);
		a.setXYZ(i, a.getX(i) * k, a.getY(i) * k * flat, a.getZ(i) * k);
	}
	return g;
}
/** A round log lying along x from `a` to `b`, its cut ends lighter. */
function log(t: T, parts: Part[], y: number, z: number, len: number, r: number, turn: number, c = LOG): void {
	const g = fixed(t, new t.CylinderGeometry(r, r * 1.06, len, by(5, 8, 12), 1, true)), dx = Math.cos(turn), dz = -Math.sin(turn);
	parts.push({ g, c, m: "bark", p: [0, y, z], r: [0, turn, Math.PI / 2] });
	for (const side of [-1, 1]) parts.push({ g: fixed(t, new t.CylinderGeometry(r * 0.98, r * 0.98, 0.006, by(5, 8, 12))), c: CUT, m: "none", p: [dx * side * len / 2, y, z + dz * side * len / 2], r: [0, turn, Math.PI / 2] });
}
/** A coil of rope on the ground. */
function coil(t: T, parts: Part[], r: number, thick: number, turns: number, c: number): void {
	for (let i = 0; i < turns; i++) parts.push({ g: fixed(t, new t.TorusGeometry(r - (i % 2) * thick * 0.7, thick, by(3, 4, 7), by(8, 11, 22))), c: i % 2 ? c : c + 0x0c0c08, m: "thatch", p: [0, thick + i * thick * 1.5, 0], r: [Math.PI / 2, 0, i] });
	limb(t, parts, [r, thick, 0], [r + 0.16, thick * 0.9, 0.12], thick, thick * 0.8, c, "thatch");
}
/** A fruit on its side with a stalk. */
function fruit(t: T, parts: Part[], r: number, c: number, long: number): void {
	const g = ball(t, r); parts.push({ g, c, m: "leaf", p: [0, r * 0.95, 0], s: [1, 0.95, 1] });
	if (long > 1) parts.push({ g: ball(t, r * 0.62), c, m: "leaf", p: [r * 0.95, r * 0.8, 0], s: [1.2, 0.95, 0.95] });
	const tip = long > 1 ? r * 1.6 : 0; limb(t, parts, [tip, long > 1 ? r * 0.85 : r * 1.75, 0], [tip + r * 0.3, long > 1 ? r * 1.2 : r * 2.3, 0.01], 0.008, 0.006, 0x4a3522, "none");
	if (modelLevel() !== "far") leaf(t, parts, [tip, long > 1 ? r : r * 1.85, 0], 0.8, r * 0.9, 0x5c9c42, 0.3);
}

type Make = (t: T, parts: Part[], r: () => number) => void;
const MODELS: Record<string, Make> = {
	// a trunk the sea has worn: bent, thinner to one end, a broken branch
	treibholz(t, parts, r) {
		const n = by(2, 5, 7), bend = 0.05 + r() * 0.05, at = (k: number): V3 => [(k - 0.5) * 0.66, 0.062 + 0.03 * Math.sin(k * 5), bend * Math.sin(k * Math.PI) * 1.6 - 0.05];
		const round = by(5, 8, 11), grey = 0x7e6549;
		parts.push({ g: sheet(t, n * 2, round, (u, v) => { const c = at(u), a = v * TURN, thick = (0.066 - 0.03 * u) * (1 + 0.13 * Math.sin(a * 3 + u * 9)) * (u === 0 || u === 1 ? 0.8 : 1); return [c[0], c[1] + Math.cos(a) * thick, c[2] + Math.sin(a) * thick]; }), c: grey, m: "wood" });
		for (const [k, s] of [[0, 0.05], [1, 0.028]] as const) { const e = at(k); parts.push({ g: fixed(t, new t.CylinderGeometry(s, s, 0.02, round)), c: 0x9c7c58, m: "none", p: e, r: [0, 0, Math.PI / 2] }); }
		const from = at(0.45), other = at(0.7);
		limb(t, parts, from, [from[0] + 0.13, from[1] + 0.13, from[2] + 0.1], 0.026, 0.013, grey, "wood");
		if (modelLevel() !== "far") limb(t, parts, other, [other[0] + 0.07, other[1] + 0.05, other[2] - 0.09], 0.017, 0.008, grey, "wood");
	},
	scheit(t, parts) {
		// a split log: the round side of bark down, the split faces up
		const len = 0.46, shape = new t.Shape(); shape.moveTo(-0.1, 0.03); shape.quadraticCurveTo(-0.02, -0.03, 0.09, 0.02); shape.lineTo(0.005, 0.13); shape.closePath();
		parts.push({ g: fixed(t, new t.ExtrudeGeometry(shape, { depth: len, bevelEnabled: false, curveSegments: by(1, 3, 6) }).translate(0, 0, -len / 2)), c: 0x9c6e42, m: "none", r: [0, Math.PI / 2, 0] });
		parts.push({ g: fixed(t, new t.CylinderGeometry(0.1, 0.1, len * 0.98, by(3, 6, 10), 1, true, Math.PI * 0.75, Math.PI * 0.5)), c: LOG, m: "bark", p: [0, 0.108, 0], r: [0, 0, Math.PI / 2] });
	},
	holzbuendel(t, parts) {
		for (const [y, z, turn] of [[0.06, -0.066, 0.05], [0.06, 0.066, -0.06], [0.168, 0, 0.02]] as const) log(t, parts, y, z, 0.5, 0.06, turn);
		for (const x of [-0.13, 0.13]) parts.push({ g: fixed(t, new t.TorusGeometry(0.128, 0.013, by(3, 3, 6), by(6, 8, 18))), c: ROPE, m: "none", p: [x, 0.105, 0], r: [0, Math.PI / 2, 0], s: [1, 0.95, 1] });
	},
	bohle(t, parts) {
		parts.push({ g: new t.BoxGeometry(0.62, 0.045, 0.17), c: 0x96693c, m: "wood", p: [0, 0.03, 0], r: [0, 0, 0.012] });
		if (modelLevel() !== "far") for (const x of [-0.26, 0.26]) for (const z of [-0.05, 0.05]) parts.push({ g: fixed(t, new t.CylinderGeometry(0.009, 0.009, 0.006, 5)), c: 0x3a3028, p: [x, 0.057 + x * 0.012, z] });
	},
	// a scallop lying on its rim: ribs running out from the hinge
	muschel(t, parts) {
		const ribs = 7, rib = (u: number) => Math.abs(Math.sin(u * Math.PI * ribs)), R = 0.19;
		const at = (lift: number) => (u: number, v: number): V3 => { const a = (u - 0.5) * 2.5, out = R * v * (0.93 + 0.07 * rib(u)); return [Math.sin(a) * out, lift + 0.105 * Math.sin(Math.min(1, v * 1.02) * Math.PI * 0.86) * (0.8 + 0.2 * rib(u)) * Math.cos(a * 0.75), Math.cos(a) * out - 0.08]; };
		parts.push({ g: sheet(t, by(7, 14, 28), by(2, 3, 8), at(0.008), true), c: 0xeda79c, m: "leaf" });
		for (const x of [-1, 1]) parts.push({ g: fixed(t, new t.ConeGeometry(0.035, 0.07, 4)), c: 0xf2c8b8, m: "leaf", p: [x * 0.028, 0.02, -0.085], r: [0.3, 0, -x * 1.2], s: [1, 1, 0.5] });
	},
	stein(t, parts, r) {
		const c = [0x8f8b82, 0x7d7a74, 0x9a9184][Math.floor(r() * 3)]!;
		parts.push({ g: lump(t, 0.16, r() * 6, 0.72), c, m: "rock", p: [0, 0.085, 0] });
		if (modelLevel() !== "far") parts.push({ g: lump(t, 0.055, r() * 6, 0.8), c, m: "rock", p: [0.18, 0.03, 0.06] });
	},
	// ribbons of kelp, washed up in a heap
	tang(t, parts, r) {
		const strips = by(3, 6, 8), colours = [0x5e6b2a, 0x4a5a26, 0x74702c];
		for (let i = 0; i < strips; i++) {
			const a = (i / strips) * TURN + r(), len = 0.22 + r() * 0.12, wide = 0.032 + r() * 0.016, curl = (r() - 0.5) * 2.4, lift = 0.05 + r() * 0.05, wave = r() * 6;
			parts.push({ g: sheet(t, by(3, 7, 12), 1, (u, v) => { const h = a + curl * u, out = len * u, w = (v - 0.5) * 2 * wide * (1 - 0.75 * u * u); return [Math.cos(h) * out - Math.sin(h) * w, 0.012 + lift * (1 - u) * (1 - u) + 0.022 * (1 + Math.sin(u * 9 + wave)) * (1 - u * 0.4) + (v - 0.5) * 0.02, Math.sin(h) * out + Math.cos(h) * w]; }, true), c: colours[i % 3]!, m: "leaf" });
		}
		if (modelLevel() !== "far") for (let i = 0; i < 5; i++) { const a = r() * TURN, o = 0.05 + r() * 0.12; parts.push({ g: ball(t, 0.016, 0), c: 0x8a7a34, m: "leaf", p: [Math.cos(a) * o, 0.05, Math.sin(a) * o] }); }
	},
	tangseil(t, parts) { coil(t, parts, 0.15, 0.022, 3, 0x7d8040); },
	tauwerk(t, parts) { coil(t, parts, 0.17, 0.036, 3, 0xb09660); },
	bernstein(t, parts, r) {
		parts.push({ g: lump(t, 0.105, r() * 6, 0.8), c: 0xe8941c, m: "leaf", p: [0, 0.075, 0] }, { g: lump(t, 0.045, r() * 6, 0.8), c: 0xf2b040, m: "leaf", p: [0.12, 0.03, 0.05] });
	},
	// the treasures of the islands (treasure.ts)
	salzblume(t, parts) { for (let i = 0; i < 7; i++) { const a = (i / 6) * TURN, o = i === 6 ? 0 : 0.08; parts.push({ g: fixed(t, new t.ConeGeometry(0.035, 0.15, by(4, 5, 8))), c: [0xffffff, 0xf4c0d4, 0xc8e4f4][i % 3]!, m: "leaf", p: [Math.cos(a) * o, 0.07, Math.sin(a) * o], r: [Math.sin(a) * 0.6, 0, -Math.cos(a) * 0.6] }); } },
	ammonit(t, parts) { for (const [r, k] of [[0.115, 0.045], [0.06, 0.03], [0.022, 0.018]] as const) parts.push({ g: fixed(t, new t.TorusGeometry(r, k, by(4, 6, 8), by(8, 14, 22))), c: k > 0.04 ? 0xa8875a : 0xc4a878, m: "rock", p: [0, 0.06, 0], r: [-1.25, 0, 0] }); },
	malachit(t, parts) { parts.push({ g: lump(t, 0.13, 2, 0.8), c: 0x1f7a50, m: "rock", p: [0, 0.085, 0] }, { g: lump(t, 0.08, 5, 0.8), c: 0x58c08a, m: "rock", p: [0.07, 0.13, 0.05] }, { g: lump(t, 0.06, 1, 0.8), c: 0x2f9a68, m: "rock", p: [-0.13, 0.04, 0.05] }); },
	"schwarze-perle"(t, parts) { parts.push({ g: ball(t, 0.085), c: 0x2a2838, m: "leaf", p: [0, 0.095, 0] }, { g: ball(t, 0.02, 0), c: 0x9ad0c0, m: "leaf", p: [0.035, 0.155, 0.045] }, { g: fixed(t, new t.CylinderGeometry(0.13, 0.08, 0.03, by(6, 10, 16))), c: 0xe8dcd0, m: "leaf", p: [0, 0.018, 0] }); },
	silbertaler(t, parts) { const n = by(8, 14, 24); parts.push({ g: fixed(t, new t.CylinderGeometry(0.11, 0.11, 0.02, n)), c: 0xb8c0c6, m: "leaf", p: [0, 0.012, 0] }, { g: fixed(t, new t.CylinderGeometry(0.085, 0.085, 0.024, n)), c: 0x8a9298, m: "leaf", p: [0, 0.013, 0] }); },
	goldtaler(t, parts) { const n = by(8, 14, 24); parts.push({ g: fixed(t, new t.CylinderGeometry(0.11, 0.11, 0.022, n)), c: 0xf4c430, m: "leaf", p: [0, 0.05, 0], r: [0.35, 0, 0.1] }, { g: fixed(t, new t.CylinderGeometry(0.085, 0.085, 0.027, n)), c: 0xd89a1c, m: "leaf", p: [0, 0.05, 0], r: [0.35, 0, 0.1] }); },
	mooreiche(t, parts) { log(t, parts, 0.07, 0, 0.46, 0.065, 0.1); parts.push({ g: lump(t, 0.09, 3, 0.6), c: 0x1e1814, m: "bark", p: [0.12, 0.06, 0.08] }, { g: fixed(t, new t.CylinderGeometry(0.068, 0.072, 0.44, by(5, 8, 12))), c: 0x241c17, m: "bark", p: [0, 0.07, 0], r: [0, 0.1, Math.PI / 2] }); },
	granat(t, parts) { parts.push({ g: fixed(t, new t.DodecahedronGeometry(0.085, by(0, 0, 1))), c: 0xa01c30, m: "leaf", p: [0, 0.085, 0], r: [0.3, 0.4, 0] }, { g: fixed(t, new t.DodecahedronGeometry(0.045)), c: 0xc03048, m: "leaf", p: [0.12, 0.045, 0.04] }); },
	amethyst(t, parts) { for (const [x, z, h, a, b] of [[0, 0, 0.24, 0, 0], [0.07, 0.03, 0.17, 0.2, -0.45], [-0.07, 0.02, 0.18, 0.1, 0.45], [0.01, -0.07, 0.15, -0.5, 0], [0.02, 0.08, 0.13, 0.55, 0.1]] as const) parts.push({ g: fixed(t, new t.CylinderGeometry(0.03, 0.036, h * 0.7, 6, by(1, 1, 3))), c: 0x8a48c4, m: "leaf", p: [x, h * 0.35, z], r: [a, 0, b] }, { g: fixed(t, new t.ConeGeometry(0.03, h * 0.35, 6)), c: 0xc08af0, m: "leaf", p: [x - Math.sin(b) * h * 0.52, h * 0.35 + Math.cos(b) * Math.cos(a) * h * 0.52, z + Math.sin(a) * h * 0.52], r: [a, 0, b] }); parts.push({ g: lump(t, 0.12, 4, 0.4), c: 0x6a6470, m: "rock", p: [0, 0.03, 0] }); },
	himmelsmuschel(t, parts) { for (const s of [-1, 1]) parts.push({ g: ball(t, 0.1), c: s > 0 ? 0x4aa0e8 : 0x8acaf8, m: "leaf", p: [s * 0.02, 0.07, 0], s: [0.3, 0.62, 1.45], r: [0, 0.5, s * -0.45] }); parts.push({ g: ball(t, 0.028), c: 0xf4f8ff, m: "leaf", p: [0.01, 0.1, 0.03] }); },
	muenze(t, parts) {
		const n = by(8, 14, 24), coin = (p: V3, r: V3) => { parts.push({ g: fixed(t, new t.CylinderGeometry(0.1, 0.1, 0.018, n)), c: 0xd9a432, m: "leaf", p, r }, { g: fixed(t, new t.CylinderGeometry(0.078, 0.078, 0.023, n)), c: 0xf0c860, m: "leaf", p, r }); };
		coin([0, 0.012, 0], [0, 0, 0]); coin([0.07, 0.035, 0.03], [0.1, 0, -0.28]);
	},
	ziegel(t, parts) { parts.push({ g: new t.BoxGeometry(0.34, 0.11, 0.17), c: 0xb0573c, m: "plaster", p: [0, 0.056, 0] }); },
	lehm(t, parts, r) { parts.push({ g: lump(t, 0.15, r() * 6, 0.62), c: 0xa8683e, m: "plaster", p: [0, 0.075, 0] }, { g: lump(t, 0.07, r() * 6, 0.7), c: 0xa8683e, m: "plaster", p: [0.15, 0.035, 0.05] }); },
	sand(t, parts) { parts.push({ g: sheet(t, by(8, 14, 22), by(2, 5, 8), (u, v) => { const a = -u * TURN, o = 0.2 * v * (1 + 0.08 * Math.sin(a * 3)); return [Math.cos(a) * o, 0.13 * (1 + Math.cos(v * Math.PI)) / 2 + 0.002, Math.sin(a) * o]; }), c: 0xe2c078, m: "none" }); },
	kohl(t, parts, r) {
		parts.push({ g: lump(t, 0.13, 1, 0.92), c: 0x9cc47e, m: "leaf", p: [0, 0.125, 0] });
		const n = by(4, 7, 9); for (let i = 0; i < n; i++) { const a = (i / n) * TURN + r() * 0.3; parts.push({ g: sheet(t, by(2, 3, 5), by(2, 3, 4), (u, v) => { const h = a + (v - 0.5) * 1.5 * Math.sin((0.2 + 0.8 * u) * Math.PI * 0.62), o = 0.06 + 0.13 * u; return [Math.cos(h) * o, 0.02 + 0.17 * u * u + 0.012 * Math.sin(v * 14), Math.sin(h) * o]; }, true), c: i % 2 ? 0x6fa05a : 0x82b268, m: "leaf" }); }
	},
	moehre(t, parts, r) {
		parts.push({ g: fixed(t, new t.ConeGeometry(0.062, 0.36, by(5, 9, 13))), c: 0xe8822a, m: "leaf", p: [0.05, 0.058, 0], r: [0, 0, -Math.PI / 2 - 0.17] });
		if (modelLevel() !== "far") for (let i = 0; i < 4; i++) parts.push({ g: fixed(t, new t.TorusGeometry(0.052 - i * 0.011, 0.0035, 3, 8)), c: 0xc4661c, m: "none", p: [-0.07 + i * 0.062, 0.056 - i * 0.01, 0], r: [0, Math.PI / 2, 0] });
		for (let i = 0; i < 5; i++) limb(t, parts, [-0.12, 0.08, 0], [-0.24 - r() * 0.06, 0.05 + r() * 0.07, (i - 2) * 0.03], 0.01, 0.005, 0x5c9c42, "leaf");
	},
	ruebe(t, parts, r) {
		parts.push({ g: ball(t, 0.11), c: 0xb8486a, m: "leaf", p: [0, 0.1, 0] }); limb(t, parts, [0.08, 0.07, 0], [0.22, 0.02, 0.03], 0.03, 0.004, 0xc87a8c, "none");
		for (let i = 0; i < 5; i++) leaf(t, parts, [-0.07, 0.13, 0], Math.PI + (r() - 0.5) * 1.6, 0.18, i % 2 ? 0x5c9c42 : 0x7a5a3a, 0.5);
	},
	kartoffel(t, parts) { for (const [i, p] of ([[-0.09, 0.055, 0], [0.07, 0.06, 0.05], [0.02, 0.05, -0.1]] as V3[]).entries()) parts.push({ g: lump(t, 0.078, i * 2 + 1, 0.8), c: 0xb8925a, m: "leaf", p, r: [0, i * 1.9, 0], s: [1.25, 1, 1] }); },
	apfel(t, parts) { fruit(t, parts, 0.1, 0xc8362a, 1); },
	birne(t, parts) { fruit(t, parts, 0.095, 0xd8c040, 1.5); },
	eichel(t, parts) {
		for (const [x, z, a] of [[-0.05, 0, 0.4], [0.08, 0.05, 2.2]] as const) parts.push({ g: ball(t, 0.045), c: 0xa9742e, m: "leaf", p: [x, 0.045, z], r: [0, a, 0], s: [1.5, 1, 1] }, { g: ball(t, 0.048), c: 0x6b4f2e, m: "none", p: [x - Math.cos(a) * 0.04, 0.048, z + Math.sin(a) * 0.04], r: [0, a, 0], s: [0.8, 1, 1] });
	},
	fass(t, parts) {
		const n = by(8, 12, 18), R = (y: number) => 0.135 + 0.032 * Math.sin((y / 0.36) * Math.PI);
		parts.push({ g: sheet(t, n, by(2, 4, 6), (u, v) => { const a = u * TURN, y = v * 0.36; return [Math.cos(-a) * R(y), y, Math.sin(-a) * R(y)]; }), c: 0x9a7044, m: "wood" }, { g: fixed(t, new t.CylinderGeometry(0.128, 0.128, 0.01, n)), c: 0xb48a58, m: "wood", p: [0, 0.345, 0] });
		for (const y of [0.05, 0.13, 0.23, 0.31]) parts.push({ g: fixed(t, new t.CylinderGeometry(R(y) + 0.006, R(y) + 0.006, 0.022, n, 1, true)), c: ROPE, m: "none", p: [0, y, 0] });
	},
	obstkiste(t, parts) {
		const c = 0x96693c, w = 0.4, d = 0.28;
		parts.push({ g: fixed(t, new t.BoxGeometry(w, 0.02, d)), c, m: "wood", p: [0, 0.015, 0] });
		for (const y of modelLevel() === "far" ? [0.14] : [0.06, 0.14]) for (const s of [-1, 1]) parts.push({ g: fixed(t, new t.BoxGeometry(w, 0.055, 0.016)), c, m: "wood", p: [0, y, s * d / 2] }, { g: fixed(t, new t.BoxGeometry(0.016, 0.055, d)), c, m: "wood", p: [s * w / 2, y, 0] });
		for (const x of [-1, 1]) for (const z of [-1, 1]) parts.push({ g: fixed(t, new t.BoxGeometry(0.03, 0.19, 0.03)), c: 0x8a6a44, m: "wood", p: [x * (w / 2 - 0.02), 0.095, z * (d / 2 - 0.02)] });
		if (modelLevel() === "near") for (const x of [-1, 1]) for (const z of [-1, 1]) for (const y of [0.06, 0.14]) parts.push({ g: fixed(t, new t.CylinderGeometry(0.006, 0.006, 0.02, 5)), c: 0x3a3028, m: "none", p: [x * (w / 2 - 0.02), y, z * (d / 2)], r: [Math.PI / 2, 0, 0] });
	},
	flachs(t, parts, r) { for (let i = 0; i < by(5, 14, 22); i++) { const z = (r() - 0.5) * 0.1, y = 0.02 + r() * 0.07; limb(t, parts, [-0.24, y, z * 1.6], [0.22 + r() * 0.05, y + 0.01, z * 2], 0.008, 0.006, i % 3 ? 0xb8a860 : 0x9aa052, "none"); } parts.push({ g: fixed(t, new t.TorusGeometry(0.07, 0.012, 4, by(6, 10, 14))), c: ROPE, m: "none", p: [0, 0.055, 0], r: [0, Math.PI / 2, 0] }); },
	strandnelke(t, parts, r) { posy(t, parts, r, 0xe88fb0); },
	duenenrose(t, parts, r) { posy(t, parts, r, 0xd9476b); },
	nebelblume(t, parts, r) { posy(t, parts, r, 0x9fb6e8); },
};
/** A picked bunch lying on its side. */
function posy(t: T, parts: Part[], r: () => number, c: number): void {
	const bunch: Part[] = [];
	for (let i = 0; i < 5; i++) { const tip = stem(t, bunch, (i - 2) * 0.012, 0, 0.26 + r() * 0.08, (i / 5) * TURN, 0.07, 0x4f8a3a); bunch.push({ g: ball(t, 0.042, by(0, 0, 1)), c, m: "leaf", p: tip, s: [1, 0.7, 1] }); }
	// each part turned with the bunch: its geometry first by its own place, then laid down
	const lay = new t.Matrix4().makeRotationZ(-1.35).setPosition(-0.14, 0.05, 0), own = new t.Matrix4(), e = new t.Euler();
	for (const b of bunch) { own.compose(new t.Vector3(...(b.p ?? [0, 0, 0])), new t.Quaternion().setFromEuler(e.set(...(b.r ?? [0, 0, 0]))), new t.Vector3(...(b.s ?? [1, 1, 1]))); b.g.applyMatrix4(own).applyMatrix4(lay); parts.push({ g: b.g, c: b.c, ...(b.m ? { m: b.m } : {}) }); }
}

/** The names of the pictures that have a model. */
export const ITEM_MODELS: readonly string[] = Object.keys(MODELS);
/** The model of the thing with this picture (`/assets/<world>/items/<name>.png`), or null: it keeps its picture. */
export function itemGeometry(t: T, icon: string | undefined, variant: number): Geo | null {
	const name = icon ? /([^/]+)\.png$/.exec(icon)?.[1] : undefined, make = name !== undefined && Object.hasOwn(MODELS, name) ? MODELS[name]! : null;
	if (!make) return null;
	return cached(`item:${name}:${variant}`, () => { const parts: Part[] = []; make(t, parts, rand(`item:${name}:${variant}`)); return merge(t, parts, `item:${name}`); });
}
