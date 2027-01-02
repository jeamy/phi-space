// A person for the 3D map (3D v3 phase 6, docs/3D-V3/README.md): a body of lofted shapes (rings joined to a skin), knees
// and elbows that bend while the figure walks, a face, hair, a coat with collar, belt and hem, boots, a shadow on the
// ground. Built from numbers, so it needs no model file; the whole figure is one skinned mesh. A player's chosen look
// (shared/appearance.ts: figure type, colours, hat, glasses, gloves) decides it; without one it comes from the
// character's skin number and id (the same skin number picks the sprite in the 2D map). Everything here is visual only.
import { stableHash } from "./terrain3d.ts";
import { aoInstalled, withAo } from "./ao3d.ts";
import { cached, merge } from "./props3d.ts";
import { loftGeometry, type Ring } from "./loft3d.ts";
import { modelLevel } from "./modelDetail3d.ts";
import type { Pose } from "../shared/seats.ts";
import { COATS, hairLength, HAIRS, SKINS, type Appearance } from "../shared/appearance.ts";
import type { WornView } from "../shared/frames.ts";

type T = typeof import("three");
type G = import("three").Object3D;

const SKIN = [0xf0c8a0, 0xdcae82, 0xc08a5c, 0x95643f, 0xe8b894];
const HAIR = [0x2a1c12, 0x5b3a1e, 0xc4952e, 0x8d8d90, 0x15120f, 0x9a3b1f];
/** tunic and trousers per skin number (the five 2D skins) */
const TUNIC = [0x3f6fa8, 0xb5533c, 0x4f8a4a, 0x8a5aa8, 0xc9a23c];
const TROUSERS = [0x3a3f4d, 0x4a3a2c, 0x33402f, 0x2f2a3a, 0x4a4436];
/** a person a little larger than life, so that they read from the whole-room view */
const FIGURE_SCALE = 1.3;
const AI_TUNIC = 0x4aa3d8, OWN_TUNIC = 0x86ad34;
/** felt and wool for hats and caps */
const HAT = [0x4a3a2c, 0x5a4a3a, 0x2f3a4a, 0x7a3426, 0x3f4f3a];

/** `style`: what the player chose (none: from the id and skin number). */
export type Look = { id: string; skin: number; own: boolean; ai: boolean; style?: Appearance; /** the clothes it wears (engine/commands/clothes.ts) */ worn?: WornView; /** on a horse: a long skirt is gathered up, so it does not hang through it */ rides?: boolean };
/** Proportions of the figure types (appearance.ts FIGURES): width, height, dress (a long skirt instead of trousers), long hair. */
const BUILD = [
	{ wide: 1, tall: 1, dress: false, long: false },
	{ wide: 0.94, tall: 0.98, dress: true, long: true },
	{ wide: 1.18, tall: 0.95, dress: false, long: false },
	{ wide: 0.88, tall: 1.1, dress: false, long: false },
];
const GLOVE = 0x5a3a22, RIM = 0x2a2a2e;
export type Figure = {
	group: G; body: G; legL: G; legR: G; armL: G; armR: G; head: G; torso: G;
	/** the lower legs and forearms, on the knees and elbows */
	shinL: G; shinR: G; foreL: G; foreR: G;
	/** the whole figure as one skinned mesh on those bones */
	mesh: import("three").SkinnedMesh;
	heading: number; phase: number; swing: number;
	/** the body's height by its build (the breath moves round it), and where in its breath the figure is */
	tall: number; breath: number;
};

let shadowTexture: import("three").CanvasTexture | null = null;
function shadow(t: T): import("three").CanvasTexture {
	if (shadowTexture) return shadowTexture;
	const c = document.createElement("canvas"); c.width = c.height = 64;
	const g = c.getContext("2d")!, grad = g.createRadialGradient(32, 32, 2, 32, 32, 30);
	grad.addColorStop(0, "rgba(0,0,0,.55)"); grad.addColorStop(1, "rgba(0,0,0,0)");
	g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
	shadowTexture = new t.CanvasTexture(c); shadowTexture.userData.shared = true;
	return shadowTexture;
}

let flat: { blob: import("three").BufferGeometry; blobMaterial: import("three").MeshBasicMaterial; ring: import("three").BufferGeometry; ringMaterial: import("three").MeshBasicMaterial } | null = null;
/** The soft shadow under every figure and the ring under one's own: made once and shared by all figures. */
function flats(t: T): NonNullable<typeof flat> {
	if (!flat) {
		flat = { blob: new t.CircleGeometry(0.34, 20), blobMaterial: new t.MeshBasicMaterial({ map: shadow(t), transparent: true, depthWrite: false }), ring: new t.RingGeometry(0.27, 0.33, 28), ringMaterial: new t.MeshBasicMaterial({ color: 0xaed83c, transparent: true, opacity: 0.85, depthWrite: false }) };
		for (const x of Object.values(flat)) x.userData.shared = true;
	}
	return flat;
}

type V3 = [number, number, number];
type Geo = import("three").BufferGeometry;
/** A primitive as its kind and the numbers three's geometry of that name takes: it names itself (the cache's key) and is
 *  built only when a part is made for the first time, and anew for every level of detail. */
type Prim = [kind: "Capsule" | "Box" | "Cylinder" | "Sphere" | "Torus" | "Loft", ...args: Array<number | boolean>];
/** A skin over rings from top to bottom, closed at both ends; `round` its corners at room level (fewer far, more near). */
const loft = (round: number, rings: Ring[]): Prim => ["Loft", round, ...rings.flatMap(([y, rx, rz, cx = 0, cz = 0]) => [y, rx, rz, cx, cz])];
const primitive = (t: T, [kind, ...args]: Prim): Geo => kind === "Loft" ? loftGeometry(t, args[0] as number, Array.from({ length: (args.length - 1) / 5 }, (_, i) => args.slice(1 + i * 5, 6 + i * 5) as unknown as Ring)) : new (t[`${kind}Geometry`] as unknown as new (...a: Array<number | boolean>) => Geo)(...args);
/** One shape of a figure's part: its primitive, colour, place, turn and scale. */
type Shape = { g: Prim; c: number; p: V3; r?: V3; s?: V3; /** cloth: it shows its weave close up */ woven?: true };

let cloth: import("three").MeshStandardMaterial | null = null;
/** The one material of every figure: the colours are in the vertices, as for the models (props3d.ts). */
function figureMaterial(t: T): import("three").MeshStandardMaterial {
	if (!cloth) {
		cloth = new t.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }); cloth.userData.shared = true;
		cloth.onBeforeCompile = (shader) => {
			shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nattribute float woven;\nvarying vec4 vCloth;").replace("#include <begin_vertex>", "#include <begin_vertex>\n\tvCloth = vec4( position, woven );");
			// threads over and under, and a slow unevenness of the dye: only where a thread is wider than a pixel
			shader.fragmentShader = shader.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec4 vCloth;").replace("#include <color_fragment>", `#include <color_fragment>
	float clothPx = length( fwidth( vCloth.xyz ) );
	if ( vCloth.w > 0.5 && clothPx < 0.008 ) {
		float threads = sin( ( vCloth.x + vCloth.z ) * 520.0 ) * sin( vCloth.y * 520.0 );
		diffuseColor.rgb *= 1.0 + smoothstep( 0.008, 0.003, clothPx ) * ( 0.13 * threads + 0.05 * sin( vCloth.x * 31.0 + vCloth.y * 17.0 ) * sin( vCloth.z * 27.0 - vCloth.y * 23.0 ) );
	}`);
			if (aoInstalled()) withAo(shader); // the room's occlusion (ao3d.ts); the avatar panel has none
		};
		cloth.customProgramCacheKey = () => `figure3d:${aoInstalled()}`;
	}
	return cloth;
}

/** The shapes of one moving part (a leg, the head) as one geometry, shared by every figure with the same part, at the
 *  level of detail being built (cached). */
const partGeometry = (t: T, shapes: Shape[]): Geo => cached(`figure:${shapesKey(shapes)}`, () => merge(t, shapes.map((s) => ({ g: primitive(t, s.g), c: s.c, p: s.p, ...(s.r ? { r: s.r } : {}), ...(s.s ? { s: s.s } : {}), m: s.woven ? "wood" as const : "none" as const })), "figure")); // the surface marks the cloth, no more
const shapesKey = (shapes: Shape[]) => shapes.map((s) => `${s.g}|${s.c}|${s.p}|${s.r ?? ""}|${s.s ?? ""}${s.woven ? "|w" : ""}`).join(";");

/** A part's shapes and the bone that moves them; a fine part shows only close up. `joint`: from this height of the part
 *  down it follows the bone `to` (a knee, an elbow), over a soft stretch, so the sleeve bends instead of breaking. */
type PartSpec = { bone: number; shapes: Shape[]; fine: boolean; joint?: { y: number; to: number } };
/** Half the stretch a joint bends over. */
const SOFT = 0.035;

/** All the parts of a figure as one skinned geometry: each part's vertices placed where its bone holds them at rest and
 *  bound to that bone, at a joint shared with the next one. A figure is one draw call (and one in the shadow map) instead of one per part. The fine
 *  parts are in it only at the near level of detail. */
function skinned(t: T, specs: PartSpec[], rest: import("three").Matrix4[]): Geo {
	const near = modelLevel() === "near";
	const parts = specs.filter((p) => near || !p.fine).map((p) => ({ g: partGeometry(t, p.shapes), m: rest[p.bone]!, bone: p.bone, joint: p.joint }));
	const count = parts.reduce((n, p) => n + p.g.getAttribute("position").count, 0);
	const pos = new Float32Array(count * 3), nor = new Float32Array(count * 3), col = new Float32Array(count * 3), index = new Uint16Array(count * 4), weight = new Float32Array(count * 4), woven = new Float32Array(count);
	const v = new t.Vector3(), normals = new t.Matrix3();
	let at = 0;
	for (const p of parts) {
		const ps = p.g.getAttribute("position"), ns = p.g.getAttribute("normal"), cs = p.g.getAttribute("color"), cloths = p.g.getAttribute("surface");
		normals.getNormalMatrix(p.m);
		for (let i = 0; i < ps.count; i++, at++) {
			v.fromBufferAttribute(ps, i).applyMatrix4(p.m); pos.set([v.x, v.y, v.z], at * 3);
			v.fromBufferAttribute(ns, i).applyMatrix3(normals).normalize(); nor.set([v.x, v.y, v.z], at * 3);
			col.set([cs.getX(i), cs.getY(i), cs.getZ(i)], at * 3);
			woven[at] = cloths.getX(i) > 0 ? 1 : 0;
			const k = p.joint ? Math.max(0, Math.min(1, (p.joint.y + SOFT - ps.getY(i)) / (2 * SOFT))) : 0;
			index[at * 4] = p.bone; weight[at * 4] = 1 - k;
			if (k > 0) { index[at * 4 + 1] = p.joint!.to; weight[at * 4 + 1] = k; }
		}
	}
	const out = new t.BufferGeometry();
	out.setAttribute("position", new t.BufferAttribute(pos, 3));
	out.setAttribute("normal", new t.BufferAttribute(nor, 3));
	out.setAttribute("color", new t.BufferAttribute(col, 3));
	out.setAttribute("woven", new t.BufferAttribute(woven, 1));
	out.setAttribute("skinIndex", new t.Uint16BufferAttribute(index, 4));
	out.setAttribute("skinWeight", new t.BufferAttribute(weight, 4));
	out.computeBoundingSphere();
	out.userData.shared = true;
	return out;
}

/** A small round thing (an eye, an ear, a button) of a few faces, `rx` × `ry` × `rz` round its middle. */
const bead = (round: number, rx: number, ry: number, rz: number): Prim => loft(round, [[ry, rx * 0.4, rz * 0.4], [ry * 0.5, rx * 0.88, rz * 0.88], [-ry * 0.5, rx * 0.88, rz * 0.88], [-ry, rx * 0.4, rz * 0.4]]);
/** How high the hips stand, and how far below them the knees and below the shoulders the elbows are. */
const HIP = 0.44, KNEE = -0.205, ELBOW = -0.14;
/** A colour times `k`. */
const darker = (c: number, k: number) => (Math.round((c >> 16) * k) << 16) | (Math.round(((c >> 8) & 255) * k) << 8) | Math.round((c & 255) * k);
const mixed = (a: number, b: number, k: number) => [16, 8, 0].reduce((c, i) => c | (Math.round(((a >> i) & 255) * (1 - k) + ((b >> i) & 255) * k) << i), 0);

export function makeFigure(t: T, look: Look): Figure {
	const h = stableHash(look.id), s = Math.abs(look.skin), st = look.style;
	const skin = st ? SKINS[st.skin]!.color : SKIN[(h >>> 3) % SKIN.length]!, hair = st ? HAIRS[st.hair]!.color : HAIR[(h >>> 7) % HAIR.length]!;
	// a chosen colour shows on one's own figure too (the ring and the label mark it); a figure a model plays stays blue
	const worn = look.worn, dyed = (c: string) => Number.parseInt(c.slice(1), 16);
	const tunic = worn?.top ? dyed(worn.top.color) : look.ai ? AI_TUNIC : st ? COATS[st.coat]!.color : look.own ? OWN_TUNIC : TUNIC[s % TUNIC.length]!;
	const trousers = worn?.legs ? dyed(worn.legs.color) : TROUSERS[(st ? st.coat : s) % TROUSERS.length]!;
	// a dress or a shirt decides the cut; trousers of one's own show, so no skirt hides them
	const build = { ...BUILD[st?.body ?? 0]!, ...(worn?.top ? { dress: !!worn.top.dress } : worn?.legs ? { dress: false } : {}), ...(look.rides ? { dress: false } : {}) };
	const length = st ? hairLength(st) : build.long ? 2 : 0;
	const trim = darker(tunic, 0.62), boots = 0x33261b, sole = 0x1c1611, leather = 0x4a3423;
	const wear = st ? [-1, 0, 1, 2][st.hat]! : [0, 1, -1, -1][(h >>> 11) % 4]!, felt = HAT[(st ? st.coat : h >>> 13) % HAT.length]!;
	const cloths = new Set([tunic, trim, trousers, felt, darker(felt, 0.8)]);
	const shape = (g: Prim, c: number, x = 0, y = 0, z = 0, r?: V3, sc?: V3): Shape => ({ g, c, p: [x, y, z], ...(r ? { r } : {}), ...(sc ? { s: sc } : {}), ...(cloths.has(c) ? { woven: true as const } : {}) });
	const group = new t.Group(); group.userData.owned = true;
	const flat = flats(t), blob = new t.Mesh(flat.blob, flat.blobMaterial);
	blob.position.y = 0.012; blob.rotation.x = -Math.PI / 2; blob.renderOrder = 1;
	group.add(blob);
	if (look.own) {
		const ring = new t.Mesh(flat.ring, flat.ringMaterial);
		ring.position.y = 0.02; ring.rotation.x = -Math.PI / 2; ring.renderOrder = 2; group.add(ring);
	}
	// the body stands on y = 0 and faces +z; everything inside `body` is in metres of the cell (a person ≈ 0.9 high)
	const specs: PartSpec[] = [];
	const part = (bone: number, shapes: Shape[], fine = false, joint?: PartSpec["joint"]) => { if (shapes.length) specs.push({ bone, shapes, fine, ...(joint ? { joint } : {}) }); };
	// the bones: 0 the body, 1 and 2 the thighs, 3 the torso, 4 and 5 the upper arms, 6 the head, 7 and 8 the lower legs,
	// 9 and 10 the forearms
	const body = new t.Bone(); body.scale.set(FIGURE_SCALE * build.wide, FIGURE_SCALE * build.tall, FIGURE_SCALE * build.wide); group.add(body);
	const leg = (side: number) => {
		const g = new t.Bone(), shin = new t.Bone(); g.position.set(side * 0.06, HIP, 0); shin.position.set(0, KNEE, 0); g.add(shin); body.add(g);
		// trousers wide at the hip, narrow at the knee, tucked into the boots
		part(side < 0 ? 1 : 2, [shape(loft(6, [[0.01, 0.036, 0.05], [-0.07, 0.053, 0.063], [-0.17, 0.047, 0.052], [KNEE, 0.044, 0.05, 0, 0.003], [-0.25, 0.045, 0.049, 0, -0.004], [-0.3, 0.042, 0.045, 0, -0.004]]), trousers)], false, { y: KNEE, to: side < 0 ? 7 : 8 });
		const b = -KNEE; // the boot in the lower leg's own measure
		part(side < 0 ? 7 : 8, [
			shape(loft(6, [[-0.255 + b, 0.052, 0.056, 0, -0.003], [-0.28 + b, 0.053, 0.057, 0, -0.003], [-0.35 + b, 0.042, 0.047, 0, -0.002], [-0.385 + b, 0.041, 0.062, 0, 0.014], [-0.415 + b, 0.043, 0.083, 0, 0.032], [-0.43 + b, 0.043, 0.085, 0, 0.033]]), boots),
		]);
		part(side < 0 ? 7 : 8, [shape(loft(6, [[-0.25 + b, 0.055, 0.059, 0, -0.003], [-0.275 + b, 0.056, 0.06, 0, -0.003]]), leather), shape(loft(6, [[-0.427 + b, 0.046, 0.089, 0, 0.033], [-0.442 + b, 0.046, 0.089, 0, 0.033]]), sole)], true); // the turned-down top and the sole
		return [g, shin] as const;
	};
	const [legL, shinL] = leg(-1), [legR, shinR] = leg(1);
	const torso = new t.Bone(); body.add(torso);
	const waist = build.dress ? 0.088 : 0.099;
	const chest: Shape[] = [
		shape(loft(8, [[0.765, 0.044, 0.044, 0, -0.004], [0.752, 0.066, 0.05, 0, -0.004], [0.735, 0.108, 0.058, 0, -0.004], [0.69, 0.128, 0.077, 0, -0.002], [0.62, 0.12, 0.084, 0, 0.004], [0.54, 0.105, 0.077, 0, 0.002], [0.485, waist, 0.074]]), tunic),
		shape(loft(8, [[0.503, waist + 0.006, 0.08], [0.472, waist + 0.008, 0.082]]), leather), // belt
		build.dress
			? shape(loft(8, [[0.485, waist, 0.074], [0.43, 0.116, 0.096], [0.27, 0.146, 0.132], [0.155, 0.165, 0.15]]), tunic) // a long skirt down to the boots
			: shape(loft(8, [[0.485, waist, 0.074], [0.44, 0.116, 0.09], [0.345, 0.128, 0.102]]), tunic), // the coat's skirt
		build.dress ? shape(loft(8, [[0.172, 0.1645, 0.1495], [0.145, 0.169, 0.154]]), trim) : shape(loft(8, [[0.36, 0.128, 0.102], [0.335, 0.131, 0.105]]), trim), // the hem
		shape(loft(6, [[0.785, 0.048, 0.05, 0, -0.004], [0.752, 0.062, 0.058, 0, -0.004]]), trim), // the collar
	];
	const arm = (side: number) => {
		const g = new t.Bone(), fore = new t.Bone(); g.position.set(side * 0.13, 0.7, 0); fore.position.set(side * 0.018, ELBOW, 0); g.add(fore); torso.add(g);
		part(side < 0 ? 4 : 5, [shape(loft(6, [[0.036, 0.014, 0.026, side * -0.022], [0.024, 0.032, 0.041, side * -0.012], [-0.008, 0.042, 0.047, side * -0.001], [-0.055, 0.041, 0.045, side * 0.006], [ELBOW, 0.034, 0.037, side * 0.018], [-0.25, 0.032, 0.034, side * 0.024]]), tunic)], false, { y: ELBOW, to: side < 0 ? 9 : 10 });
		const e = -ELBOW, x = side * 0.007, palm = st?.gloves ? GLOVE : skin, thick = st?.gloves ? 0.003 : 0;
		part(side < 0 ? 9 : 10, [
			shape(loft(6, [[-0.225 + e, 0.036 + thick, 0.038 + thick, x], [-0.255 + e, 0.038 + thick * 2, 0.04 + thick * 2, x]]), st?.gloves ? GLOVE : trim), // the cuff
			shape(loft(4, [[-0.25 + e, 0.018 + thick, 0.024 + thick, x], [-0.285 + e, 0.018 + thick, 0.033 + thick, x, 0.002], [-0.32 + e, 0.016 + thick, 0.03 + thick, x, 0.004], [-0.345 + e, 0.009, 0.017, x - side * 0.004, 0.006]]), palm),
		]);
		part(side < 0 ? 9 : 10, [shape(["Capsule", 0.0085, 0.024, 3, 6], palm, x - side * 0.006, -0.283 + e, 0.035, [-0.5, 0, 0])], true); // the thumb
		return [g, fore] as const;
	};
	const [armL, foreL] = arm(-1), [armR, foreR] = arm(1);
	const head = new t.Bone(); head.position.set(0, 0.8, 0); body.add(head);
	// a beard on some of those who chose no look (not under long hair)
	const beard = !st && !build.long && (h >>> 21) % 3 === 0;
	const face: Shape[] = [
		shape(loft(6, [[-0.03, 0.036, 0.038, 0, -0.008], [-0.085, 0.041, 0.042, 0, -0.006]]), skin), // neck
		shape(loft(8, [[0.108, 0.034, 0.042, 0, -0.008], [0.09, 0.06, 0.072, 0, -0.007], [0.055, 0.073, 0.087, 0, -0.003], [0.02, 0.073, 0.086, 0, 0.001], [-0.015, 0.066, 0.078, 0, 0.007], [-0.045, 0.054, 0.062, 0, 0.016], [-0.065, 0.037, 0.043, 0, 0.028], [-0.076, 0.018, 0.022, 0, 0.034]]), skin),
		// the hair: over the crown, down behind the ears to the neck
		shape(loft(8, [[0.126, 0.03, 0.038, 0, -0.012], [0.111, 0.062, 0.074, 0, -0.011], [0.08, 0.079, 0.091, 0, -0.005], [0.055, 0.082, 0.078, 0, -0.022], [0.015, 0.08, 0.06, 0, -0.038], [-0.03, 0.066, 0.045, 0, -0.045], [-0.055, 0.046, 0.026, 0, -0.045]]), hair),
		...[-0.029, 0.029].map((x) => shape(loft(4, [[0.031, 0.006, 0.004, x, 0.079], [0.02, 0.0095, 0.009, x, 0.0795], [0.009, 0.006, 0.004, x, 0.0795]]), 0x18120e)),
		shape(loft(4, [[0.022, 0.005, 0.006, 0, 0.085], [-0.004, 0.013, 0.014, 0, 0.09], [-0.012, 0.009, 0.007, 0, 0.086]]), darker(skin, 0.94)), // nose
		shape(loft(4, [[-0.0275, 0.0175, 0.005, 0, beard ? 0.085 : 0.0785], [-0.0335, 0.011, 0.005, 0, beard ? 0.085 : 0.078]]), mixed(darker(skin, 0.7), 0x8a3f34, 0.5)), // mouth
	];
	if (beard) face.push(shape(loft(8, [[-0.008, 0.069, 0.072, 0, 0.007], [-0.03, 0.064, 0.074, 0, 0.0115], [-0.055, 0.047, 0.056, 0, 0.025], [-0.088, 0.022, 0.026, 0, 0.038]]), hair));
	// its length: to the shoulders, long down the back, or a plait with a ribbon at its end
	if (length === 1) face.push(shape(loft(8, [[0.04, 0.083, 0.062, 0, -0.036], [-0.02, 0.087, 0.058, 0, -0.04], [-0.07, 0.084, 0.05, 0, -0.043], [-0.1, 0.066, 0.034, 0, -0.045]]), hair));
	if (length === 2) face.push(shape(loft(8, [[0.03, 0.08, 0.05, 0, -0.045], [-0.05, 0.082, 0.042, 0, -0.056], [-0.15, 0.08, 0.034, 0, -0.07], [-0.25, 0.07, 0.027, 0, -0.078], [-0.3, 0.042, 0.016, 0, -0.078]]), hair));
	if (length === 3) {
		for (let i = 0; i < 5; i++) face.push(shape(bead(6, 0.03 - i * 0.0025, 0.036, 0.026 - i * 0.002), i % 2 ? darker(hair, 0.86) : hair, 0, -0.05 - i * 0.05, -0.078 - i * 0.004));
		face.push(shape(loft(6, [[-0.268, 0.021, 0.019, 0, -0.096], [-0.284, 0.021, 0.019, 0, -0.096]]), trim), shape(loft(5, [[-0.28, 0.014, 0.013, 0, -0.096], [-0.325, 0.019, 0.015, 0, -0.098], [-0.345, 0.006, 0.005, 0, -0.098]]), hair));
	}
	if (st?.glasses) { // two round rims and a bridge, before the eyes
		for (const side of [-1, 1]) face.push(shape(["Torus", 0.021, 0.004, 6, 16], RIM, side * 0.03, 0.02, 0.092));
		face.push(shape(["Box", 0.02, 0.005, 0.005], RIM, 0, 0.024, 0.095));
		for (const side of [-1, 1]) face.push(shape(["Box", 0.005, 0.005, 0.09], RIM, side * 0.073, 0.022, 0.05, [0, side * -0.25, 0]));
	}
	// the hat: the chosen one (appearance.ts HATS: none, hat, cap, captain's cap), else from the id, so that a crowd up close
	// is not a row of twins (docs/3D-V2, catalogue sheet 4)
	if (wear === 0) { // a brimmed hat, its brim bent up a little at the sides
		face.push(shape(loft(9, [[0.094, 0.136, 0.144, 0, -0.004], [0.078, 0.139, 0.148, 0, -0.004]]), felt));
		face.push(shape(loft(8, [[0.172, 0.036, 0.05, 0, -0.006], [0.166, 0.062, 0.074, 0, -0.006], [0.125, 0.076, 0.089, 0, -0.006], [0.09, 0.084, 0.098, 0, -0.006]]), felt));
		face.push(shape(loft(8, [[0.112, 0.0815, 0.095, 0, -0.006], [0.092, 0.086, 0.1, 0, -0.006]]), leather));
	} else if (wear === 1) { // a knitted cap
		face.push(shape(loft(8, [[0.158, 0.018, 0.022, 0, -0.016], [0.146, 0.05, 0.058, 0, -0.014], [0.11, 0.079, 0.092, 0, -0.009], [0.07, 0.087, 0.1, 0, -0.006]]), felt));
		face.push(shape(loft(8, [[0.082, 0.091, 0.105, 0, -0.006], [0.05, 0.091, 0.104, 0, -0.006]]), darker(felt, 0.8)));
	} else if (wear === 2) { // a captain's cap: a flat crown, a band and a visor over the eyes
		face.push(shape(loft(8, [[0.142, 0.092, 0.104, 0, -0.008], [0.132, 0.106, 0.118, 0, -0.006], [0.1, 0.09, 0.104, 0, -0.006]]), 0x1f2a3e));
		face.push(shape(loft(8, [[0.103, 0.0885, 0.102, 0, -0.006], [0.068, 0.087, 0.1, 0, -0.006]]), 0x111111));
		face.push(shape(["Cylinder", 0.066, 0.066, 0.007, 14, 1, false, -Math.PI / 2, Math.PI], 0x111111, 0, 0.066, 0.055, [0.22, 0, 0]));
		face.push(shape(["Box", 0.026, 0.022, 0.006], 0xc49c49, 0, 0.098, 0.099)); // the badge
	}
	const satchel = (h >>> 17) % 3 !== 0;
	if (satchel) { // a satchel on the left hip, its strap across the chest
		chest.push(shape(["Box", 0.045, 0.095, 0.115], 0x8a6a44, -0.098, 0.42, -0.098, [0, 0.75, 0]));
		chest.push(shape(["Box", 0.018, 0.335, 0.012], 0x5b3a22, 0, 0.6, 0.086, [-0.03, 0, -0.62]));
	}
	part(6, face); part(3, chest);
	// shown only close up: the whites of the eyes, brows, ears, a buckle, buttons, the coat's edge, the satchel's flap
	const fineFace: Shape[] = [], fineChest: Shape[] = [];
	for (const side of [-1, 1]) {
		fineFace.push(shape(bead(8, 0.0165, 0.0112, 0.0125), 0xf0ebe2, side * 0.029, 0.02, 0.0735));
		fineFace.push(shape(["Box", 0.03, 0.006, 0.007], darker(hair, 0.85), side * 0.03, 0.042, 0.081, [0, side * 0.3, side * 0.05]));
		fineFace.push(shape(bead(6, 0.0085, 0.0195, 0.0136), skin, side * 0.074, 0.008, -0.002));
	}
	fineChest.push(shape(["Box", 0.034, 0.03, 0.01], 0xc49c49, 0, 0.487, 0.082));
	fineChest.push(shape(["Box", 0.006, 0.2, 0.006], trim, 0.018, 0.61, 0.0855, [-0.02, 0, 0]));
	for (const y of [0.54, 0.59, 0.64, 0.69]) fineChest.push(shape(bead(5, 0.0065, 0.0065, 0.0065), 0xc9b98a, 0.004, y, y > 0.66 ? 0.077 : 0.0855));
	if (satchel) { fineChest.push(shape(["Box", 0.048, 0.05, 0.119], 0x75552f, -0.0985, 0.446, -0.0985, [0, 0.75, 0])); fineChest.push(shape(["Box", 0.009, 0.02, 0.019], 0xb9a16c, -0.115, 0.42, -0.116, [0, 0.75, 0])); }
	part(6, fineFace, true); part(3, fineChest, true);
	// one skinned mesh for the whole figure, bound to the bones as they stand now (the figure at the origin)
	const bones = [body, legL, legR, torso, armL, armR, head, shinL, shinR, foreL, foreR];
	group.updateMatrixWorld(true);
	const rest = bones.map((b) => b.matrixWorld.clone());
	const key = `figure:skin:${st?.body ?? 0}${build.dress ? "d" : ""}:${specs.map((p) => `${p.bone}${p.fine ? "f" : ""}=${shapesKey(p.shapes)}`).join("/")}`;
	const mesh = new t.SkinnedMesh(cached(key, () => skinned(t, specs, rest)), figureMaterial(t));
	mesh.frustumCulled = false; // its bounds move with the bones; a handful of figures
	group.add(mesh); group.updateMatrixWorld(true);
	mesh.bind(new t.Skeleton(bones));
	return { group, mesh, body, legL, legR, armL, armR, head, torso, shinL, shinR, foreL, foreR, heading: 0, phase: 0, swing: 0, tall: FIGURE_SCALE * build.tall, breath: ((h >>> 5) % 628) / 100 };
}

const turn = (from: number, to: number, k: number) => { let d = ((to - from + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI; return from + d * k; };

/** Lays the figure on its back or sits it down, over what animateFigure made of this frame; without a pose it stands. */
export function poseFigure(f: Figure, pose: Pose | undefined, facing = 0): void {
	f.body.rotation.x = pose === "lie" ? -Math.PI / 2 + 0.1 : 0;
	f.body.position.z = pose === "lie" ? 0.56 : 0;
	if (!pose) return;
	f.group.rotation.y = f.heading = facing; // as its seat is turned (shared/seats.ts turned)
	if (pose === "lie") { f.body.position.y = 0.36; f.armL.rotation.x = f.armR.rotation.x = 0.1; f.legL.rotation.x = -0.16; f.shinL.rotation.x = 0.3; return; }
	f.body.position.y = -0.2;
	for (const leg of [f.legL, f.legR]) leg.rotation.x = -1.5;
	for (const shin of [f.shinL, f.shinR]) shin.rotation.x = 1.45;
	for (const arm of [f.armL, f.armR]) arm.rotation.x = -0.45;
	for (const fore of [f.foreL, f.foreR]) fore.rotation.x = -0.8;
}

/** Seats the figure on its horse, over what animateFigure made of this frame: the legs to both sides, the hands at the reins, up and down with its trot. */
export function rideFigure(f: Figure, legs: G[], horse: G): void {
	const s = Math.sin(f.phase) * f.swing, bob = Math.abs(Math.cos(f.phase)) * 0.045 * f.swing;
	// the diagonal pairs go together, as in a trot
	legs.forEach((leg, i) => { leg.rotation.x = (i === 0 || i === 3 ? s : -s) * 0.62; });
	horse.position.y = bob;
	f.body.position.y = 0.15 + bob * 1.3; f.body.rotation.z = 0;
	for (const [leg, side] of [[f.legL, -1], [f.legR, 1]] as const) leg.rotation.set(-0.95, 0, side * 0.62);
	for (const shin of [f.shinL, f.shinR]) shin.rotation.x = 0.95;
	for (const arm of [f.armL, f.armR]) arm.rotation.x = -0.55;
	for (const fore of [f.foreL, f.foreR]) fore.rotation.x = -0.75;
	f.torso.rotation.set(0.04, 0, 0);
}

/** Walks the limbs and turns the figure towards where it goes. `dx`/`dz`: how far it moved this frame, `dt` in seconds. */
export function animateFigure(f: Figure, dx: number, dz: number, dt: number, time: number): void {
	const speed = dt > 0 ? Math.hypot(dx, dz) / dt : 0;
	if (speed > 0.15) f.heading = turn(f.heading, Math.atan2(dx, dz), 1 - Math.exp(-14 * dt));
	f.group.rotation.y = f.heading;
	const target = Math.min(1, speed / 2.2);
	f.swing += (target - f.swing) * (1 - Math.exp(-12 * dt));
	f.phase += dt * (4 + 7 * f.swing);
	const s = Math.sin(f.phase) * f.swing;
	// a leg swings back straight and comes forward with its knee bent; the arm goes with the other leg, its elbow bending
	// more in front; the shoulders turn against the hips
	const forward = Math.max(0, -Math.cos(f.phase)), other = Math.max(0, Math.cos(f.phase));
	f.legL.rotation.x = s * 0.58 - 0.08 * f.swing; f.legR.rotation.x = -s * 0.58 - 0.08 * f.swing;
	f.shinL.rotation.x = f.swing * (0.12 + forward * 0.95); f.shinR.rotation.x = f.swing * (0.12 + other * 0.95);
	f.armL.rotation.x = -s * 0.5; f.armR.rotation.x = s * 0.5;
	f.foreL.rotation.x = -0.14 - f.swing * (0.25 + Math.max(0, s) * 0.45); f.foreR.rotation.x = -0.14 - f.swing * (0.25 + Math.max(0, -s) * 0.45);
	f.torso.rotation.y = -s * 0.13; f.torso.rotation.x = 0.05 * f.swing;
	f.body.position.y = Math.abs(Math.cos(f.phase)) * 0.022 * f.swing - 0.012 * f.swing;
	f.body.rotation.z = Math.sin(f.phase) * 0.025 * f.swing;
	const idle = 1 - f.swing; // a slow breath and a glance about while standing
	// round the build's own height (setting 1 here made every figure the same height), each figure at its own moment
	f.body.scale.y = f.tall * (1 + Math.sin(time * 1.8 + f.breath) * 0.008 * idle);
	f.head.rotation.y = Math.sin(time * 0.6 + f.heading) * 0.22 * idle;
}
