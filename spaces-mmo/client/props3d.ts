// Models for the 3D map: trees and bushes, the hut, the rain barrel, the windmill, the bakery, the coop, the pen and the loom, a site that grows with its progress, a ruin, the
// fire's stone ring, a signpost at an exit. Built from primitives in a chunky low-poly style (faceted faces, a few warm
// colours, every face a shade lighter or darker), so they need no model file. Each model is one merged geometry with
// vertex colours, made once per kind and variant and shared (userData.shared: the map's dispose keeps it); where it
// stands, how it is turned and how large it is come from the place, so a room looks the same every time it is drawn.
// Everything here is visual only (docs/architektur.en.md, "3D-Ansicht").
import { stableHash } from "./terrain3d.ts";
import { withAo } from "./ao3d.ts";
import { atModelLevel, modelLevel, modelPrimitive, type ModelLevel } from "./modelDetail3d.ts";

import { LEAF_LAYER, SURFACE_COLOUR, SURFACE_HEAD, surfaceLayer, surfaceUniforms, type Surface } from "./surfaces3d.ts";
export type T = typeof import("three");
export type Geo = import("three").BufferGeometry;
export type V3 = [number, number, number];
/** One primitive of a model: its geometry, colour, place, turn and size. */
export type Part = { g: Geo; c: number; p?: V3; r?: V3; s?: V3; m?: Surface | "none" | "leaf" };
/** The colours of lamplight and embers: such faces glow when it gets dark (merge marks them, propMaterial lights them). */
export const LAMP = 0xf2c46a, GLOW = 0xff8a2a;
export const LAMPLIGHT = new Set([LAMP, GLOW]);
/** A part of this "colour" is white in the geometry and takes its colour from the instance (InstancedMesh.setColorAt):
 *  one geometry and one draw call for the blossoms of every colour. The rest of the model keeps its own colours. */
export const TINTED = -1;

export type PlantModel = "tree" | "conifer" | "bush" | "berrybush" | "flower" | "herb" | "grass" | "fern" | "reed" | "palm" | TreeSortModel;
/** The forms of the planted tree sorts (world trees.sorts[].model): each its own trunk and crown. */
export type TreeSortModel = "birch" | "willow" | "apple" | "pear" | "oak" | "buckthorn" | "cornel" | "lilac" | "hydrangea" | "olive" | "berry" | "heath";
export const TREE_SORT_MODELS: ReadonlySet<string> = new Set<TreeSortModel>(["birch", "willow", "apple", "pear", "oak", "buckthorn", "cornel", "lilac", "hydrangea", "olive", "berry", "heath"]);
/** Where a ripe crop hangs on a grown tree of each form (MapView3D): how far out, from which height, and how much higher. */
export const FRUIT_AT: Record<string, { out: number; low: number; step: number }> = {
	tree: { out: 0.42, low: 0.75, step: 0.18 }, apple: { out: 0.55, low: 0.62, step: 0.16 }, pear: { out: 0.3, low: 0.85, step: 0.26 }, buckthorn: { out: 0.36, low: 0.4, step: 0.2 }, cornel: { out: 0.38, low: 0.5, step: 0.2 }, lilac: { out: 0.36, low: 0.62, step: 0.2 }, hydrangea: { out: 0.4, low: 0.42, step: 0.16 }, olive: { out: 0.42, low: 0.7, step: 0.14 }, berry: { out: 0.31, low: 0.3, step: 0.11 }, heath: { out: 0.33, low: 0.16, step: 0.06 },
};
/** How many shapes of each plant there are; a place picks one. */
export const PLANT_VARIANTS = 3;

export const BARK = 0x6b4a2e, LEAF = [0x4f8f3a, 0x5c9c42, 0x437d33], NEEDLE = [0x2f6b3a, 0x3a7a42, 0x285c33];
export const STONE = 0x8a8577, STONE_DARK = 0x6a675e, WOOD = 0x8a6a44, WOOD_DARK = 0x5b3a22, THATCH = [0xb8954e, 0xa98545, 0xc4a25c];

/** A place's own numbers: which variant, how far turned, how large (0.88 to 1.12). */
export function placeLook(key: string): { variant: number; turn: number; size: number } {
	const h = stableHash(key);
	return { variant: h % PLANT_VARIANTS, turn: (((h >>> 4) & 255) / 256) * Math.PI * 2, size: 0.88 + (((h >>> 12) & 255) / 255) * 0.24 };
}

/** A small deterministic random stream for the shape of one variant. */
export function rand(seed: string): () => number {
	let h = stableHash(seed) || 1;
	return () => { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; return ((h >>> 0) % 10_000) / 10_000; };
}

/** Faces that meet at less than this angle shade as one rounded surface; sharper edges stay edges. */
const CREASE = Math.cos(50 * Math.PI / 180);

/** The parts merged into one geometry: positions, a colour per part, and normals that are smooth across faces meeting
 *  at a shallow angle (a trunk, a crown, a bevel are round) and sharp where they meet steeply (a box keeps its edges). */
export function merge(t: T, parts: Part[], seed: string): Geo {
	const pos: number[] = [], col: number[] = [], glow: number[] = [], faces: number[] = [], surface: number[] = [], tint: number[] = [];
	const tinted = parts.some((part) => part.c === TINTED);
	const m = new t.Matrix4(), q = new t.Quaternion(), e = new t.Euler(), c = new t.Color(), edgeA = new t.Vector3(), edgeB = new t.Vector3(), origin = new t.Vector3(), normal = new t.Vector3();
	for (const part of parts) {
		const primitive = modelPrimitive(t, part.g), g = primitive.index ? primitive.toNonIndexed() : primitive;
		m.compose(new t.Vector3(...(part.p ?? [0, 0, 0])), q.setFromEuler(e.set(...(part.r ?? [0, 0, 0]))), new t.Vector3(...(part.s ?? [1, 1, 1])));
		g.applyMatrix4(m);
		const a = g.getAttribute("position");
		const own = part.c === TINTED ? 0 : 1;
		c.setHex(own ? part.c : 0xffffff);
		const lit = LAMPLIGHT.has(part.c) ? 1 : 0, layer = surfaceLayer(part.c, part.m);
		for (let i = 0; i < a.count; i += 3) {
			origin.fromBufferAttribute(a, i); edgeA.fromBufferAttribute(a, i + 1).sub(origin); edgeB.fromBufferAttribute(a, i + 2).sub(origin); normal.crossVectors(edgeA, edgeB);
			// the face's normal, its length the face's size (so a large face weighs more at a shared corner)
			faces.push(normal.x, normal.y, normal.z);
			for (let k = 0; k < 3; k++) { pos.push(a.getX(i + k), a.getY(i + k), a.getZ(i + k)); col.push(c.r, c.g, c.b); glow.push(lit); surface.push(layer); if (tinted) tint.push(1 - own); }
		}
		g.dispose(); if (g !== primitive) primitive.dispose();
	}
	const out = new t.BufferGeometry();
	out.setAttribute("position", new t.Float32BufferAttribute(pos, 3));
	out.setAttribute("color", new t.Float32BufferAttribute(col, 3));
	out.setAttribute("glow", new t.Float32BufferAttribute(glow, 1));
	out.setAttribute("surface", new t.Float32BufferAttribute(surface, 1));
	if (tinted) out.setAttribute("tint", new t.Float32BufferAttribute(tint, 1));
	out.setAttribute("normal", new t.Float32BufferAttribute(creaseNormals(pos, faces), 3));
	out.computeBoundingSphere();
	out.userData.shared = true; out.userData.model = seed;
	return out;
}

/** A normal per corner of a triangle list: the sum of the normals of the faces around that point which lie within
 *  CREASE of the corner's own face. `faces` holds each face's normal, unnormalised. */
export function creaseNormals(pos: readonly number[], faces: readonly number[]): number[] {
	const count = pos.length / 3, around = new Map<number | string, number[]>(), unit: number[] = new Array(faces.length);
	for (let f = 0; f < faces.length; f += 3) { const l = Math.hypot(faces[f]!, faces[f + 1]!, faces[f + 2]!) || 1; unit[f] = faces[f]! / l; unit[f + 1] = faces[f + 1]! / l; unit[f + 2] = faces[f + 2]! / l; }
	// A point's key is its place in steps of 1/2000. As one whole number where the model is small enough for that to be
	// exact (within 30 units of its origin: all but a long road or track), else as text: a crown of leaves is tens of
	// thousands of corners, and a string for each of them held the frame up when a tree's close level was first built.
	let reach = 0;
	for (let i = 0; i < pos.length; i++) { const a = Math.abs(pos[i]!); if (a > reach) reach = a; }
	const OFF = 60_000, SPAN = 2 * OFF + 1, whole = reach * 2000 < OFF;
	const key = (i: number): number | string => {
		const x = Math.round(pos[i * 3]! * 2000), y = Math.round(pos[i * 3 + 1]! * 2000), z = Math.round(pos[i * 3 + 2]! * 2000);
		return whole ? ((x + OFF) * SPAN + (y + OFF)) * SPAN + (z + OFF) : `${x},${y},${z}`;
	};
	const keys: Array<number | string> = new Array(count);
	// a face's three corners follow one another: it is in a point's list already only as the list's last entry
	for (let i = 0; i < count; i++) { const k = keys[i] = key(i), f = Math.floor(i / 3); let list = around.get(k); if (!list) around.set(k, list = []); if (list[list.length - 1] !== f) list.push(f); }
	const out: number[] = new Array(pos.length);
	for (let i = 0; i < count; i++) {
		const own = Math.floor(i / 3) * 3, ox = unit[own]!, oy = unit[own + 1]!, oz = unit[own + 2]!;
		let x = 0, y = 0, z = 0;
		for (const f of around.get(keys[i]!)!) { const j = f * 3; if (unit[j]! * ox + unit[j + 1]! * oy + unit[j + 2]! * oz >= CREASE) { x += faces[j]!; y += faces[j + 1]!; z += faces[j + 2]!; } }
		const l = Math.hypot(x, y, z);
		if (l > 0) { out[i * 3] = x / l; out[i * 3 + 1] = y / l; out[i * 3 + 2] = z / l; } else { out[i * 3] = ox; out[i * 3 + 1] = oy; out[i * 3 + 2] = oz; }
	}
	return out;
}

/** The grain every model's surface carries, by its place on the model (so it stays with a moving animal): two octaves
 *  of value noise, 0 to 1. It varies the colour and the roughness a little and bumps the surface. */
const GRAIN = /* glsl */ `
uniform float uNight;
varying float vGlow;
varying vec3 vModelPos;
float modelHash( vec3 p ) { p = fract( p * 0.3183099 + 0.1 ); p *= 17.0; return fract( p.x * p.y * p.z * ( p.x + p.y + p.z ) ); }
float modelNoise( vec3 p ) {
	vec3 i = floor( p ), f = fract( p ), u = f * f * ( 3.0 - 2.0 * f );
	return mix( mix( mix( modelHash( i ), modelHash( i + vec3( 1, 0, 0 ) ), u.x ), mix( modelHash( i + vec3( 0, 1, 0 ) ), modelHash( i + vec3( 1, 1, 0 ) ), u.x ), u.y ),
		mix( mix( modelHash( i + vec3( 0, 0, 1 ) ), modelHash( i + vec3( 1, 0, 1 ) ), u.x ), mix( modelHash( i + vec3( 0, 1, 1 ) ), modelHash( i + vec3( 1, 1, 1 ) ), u.x ), u.y ), u.z );
}
float modelGrain( vec3 p ) { return 0.62 * modelNoise( p * 9.0 ) + 0.38 * modelNoise( p * 23.0 + 5.0 ); }
// the grain where a pixel covers px world units: an octave finer than two pixels would only flicker, its mean stands
// in for it and it is not worked out (the same on every screen: what is smaller than a pixel is not drawn)
float modelGrainAt( vec3 p, float px ) {
	float fine = smoothstep( 0.035, 0.02, px );
	return 0.62 * modelNoise( p * 9.0 ) + 0.38 * ( fine > 0.0 ? mix( 0.5, modelNoise( p * 23.0 + 5.0 ), fine ) : 0.5 );
}`;

const propMaterials: Partial<Record<PropUse, import("three").MeshStandardMaterial>> = {};
/** How dark it is, 0 by day to 1 at night: the lamplit faces of every model glow by it (setNight). */
const night = { value: 0 };
/** Three works out a material's program anew when a mesh of another make uses it, at every change from one to the other: so a
 *  single mesh, an instanced one and one with a colour an instance have a material each, alike in all else. */
export type PropUse = "one" | "many" | "tinted";
/** The material of every model: the colours are in the vertices, and faces marked `glow` (merge) shine at night with
 *  their own colour, so windows, lanterns and kiln mouths light up without a light per house. */
export function propMaterial(t: T, use: PropUse = "one"): import("three").MeshStandardMaterial {
	let material = propMaterials[use];
	if (!material) {
		material = propMaterials[use] = new t.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, metalness: 0 });
		material.onBeforeCompile = (shader) => {
			shader.uniforms.uNight = night; Object.assign(shader.uniforms, surfaceUniforms(t));
			shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nattribute float glow;\nattribute float surface;\nattribute float tint;\nvarying float vGlow;\nvarying float vSurface;\nvarying vec3 vModelPos;\nvarying vec3 vModelNormal;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvGlow = glow;\nvSurface = surface;\nvModelPos = position;\nvModelNormal = normal;")
				// an instance's colour (setColorAt) tints only the parts marked for it (TINTED), not the whole model
				.replace("#include <color_vertex>", "#include <color_vertex>\n#ifdef USE_INSTANCING_COLOR\n\tvColor.rgb = color * mix( vec3( 1.0 ), instanceColor.rgb, tint );\n#endif");
			shader.fragmentShader = shader.fragmentShader.replace("#include <common>", `#include <common>\n${GRAIN}\n${SURFACE_HEAD}`)
				.replace("#include <color_fragment>", `#include <color_fragment>\n\tfloat modelPx = max( length( dFdx( vViewPosition ) ), length( dFdy( vViewPosition ) ) );\n\t// a leaf has none: its greens vary leaf by leaf, and leaves are most of a room's model pixels\n\tfloat grain = vSurface > ${LEAF_LAYER - 0.5} ? 0.5 : modelGrainAt( vModelPos, modelPx );\n\tdiffuseColor.rgb *= 0.9 + 0.2 * grain;\n${SURFACE_COLOUR}`)
				.replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
	{
		// the grain as a bump: the surface leans by the slope of the grain, less with distance (it would flicker there)
		vec3 gx = dFdx( vViewPosition ), gy = dFdy( vViewPosition );
		vec3 r1 = cross( gy, normal ), r2 = cross( normal, gx );
		// far away the bump is nothing: its fine grain (16 noise values, up to 71 waves a unit) is worked out only where it
		// shows, near the camera and where a pixel is small enough for it
		float det = dot( gx, r1 ), bumpNear = vSurface > ${LEAF_LAYER - 0.5} ? 0.0 : smoothstep( 34.0, 5.0, length( vViewPosition ) ) * smoothstep( 0.03, 0.015, modelPx ), bump = 0.0;
		if ( bumpNear > 0.0 ) bump = ( ( grain + 0.5 * modelGrain( vModelPos * 3.1 + 11.0 ) ) * 0.012 + surfaceHigh * 0.03 ) * bumpNear;
		vec3 slope = sign( det ) * ( dFdx( bump ) * r1 + dFdy( bump ) * r2 );
		normal = normalize( abs( det ) * normal - slope );
	}`)
				.replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\n\troughnessFactor = clamp( ( surfaceArm.g < 0.0 ? roughnessFactor : surfaceArm.g ) + ( grain - 0.5 ) * 0.2, 0.0, 1.0 );")
				.replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += vColor.rgb * vGlow * uNight * 4.0;");
			withAo(shader); // the room's occlusion (ao3d.ts)
		};
		material.userData.shared = true;
	}
	return material;
}
/** Sets how dark it is for every model's lamplight (0 day, 1 night). */
export function setNight(n: number): void { night.value = Math.max(0, Math.min(1, n)); }

const cache = new Map<string, Geo>();
export function cached(key: string, make: () => Geo): Geo {
	const id = `${key}@${modelLevel()}`;
	let g = cache.get(id);
	if (!g) { g = make(); g.userData.modelVariant = (level: ModelLevel) => atModelLevel(level, () => cached(key, make)); cache.set(id, g); }
	return g;
}

export function detailGeometry(t: T, source: Geo): Geo {
	const parameters = (source as Geo & { parameters?: Record<string, unknown> }).parameters;
	if (!parameters) return source;
	const geometry = cached(`shape:${source.type}:${JSON.stringify(parameters)}`, () => merge(t, [{ g: source.clone(), c: 0xffffff }], `shape:${source.type}`));
	source.dispose(); return geometry;
}

export function prepareModelDetails(t: T, root: import("three").Object3D): void {
	root.traverse((object) => {
		const mesh = object as import("three").Mesh;
		if (mesh.isMesh && !mesh.geometry.userData.modelVariant && mesh.material instanceof t.MeshStandardMaterial && !mesh.material.map) mesh.geometry = detailGeometry(t, mesh.geometry);
	});
}

// ---- leaves ----

/** The shade inside a crown, behind its leaves. */
const SHADE = 0x2c5226, LEAF_LIGHT = [0x6aa84a, 0x4f8f3a, 0x5c9c42, 0x437d33], NEEDLE_LIGHT = [0x3f8048, 0x2f6b3a, 0x3a7a42, 0x285c33];

/** One leaf blade as four triangles (both sides), folded a little along its midrib: from `b` along `d` (a unit vector),
 *  `len` long and `wide` across; `turn` rolls it about its own axis. Pushed onto `out` as positions. */
function blade(out: number[], b: V3, d: V3, len: number, wide: number, turn: number): void {
	// a side vector across the leaf: any vector not along d, rolled by `turn`
	const ux = Math.abs(d[1]) > 0.9 ? 1 : 0, uy = Math.abs(d[1]) > 0.9 ? 0 : 1;
	let sx = d[1] * 0 - d[2] * uy, sy = d[2] * ux - d[0] * 0, sz = d[0] * uy - d[1] * ux;
	const sl = Math.hypot(sx, sy, sz) || 1; sx /= sl; sy /= sl; sz /= sl;
	let fx = sy * d[2] - sz * d[1], fy = sz * d[0] - sx * d[2], fz = sx * d[1] - sy * d[0];
	const c = Math.cos(turn), n = Math.sin(turn);
	[sx, sy, sz, fx, fy, fz] = [sx * c + fx * n, sy * c + fy * n, sz * c + fz * n, fx * c - sx * n, fy * c - sy * n, fz * c - sz * n];
	const mid = len * 0.45, half = wide / 2, fold = len * 0.07;
	const T: V3 = [b[0] + d[0] * len, b[1] + d[1] * len, b[2] + d[2] * len];
	const L: V3 = [b[0] + d[0] * mid + sx * half + fx * fold, b[1] + d[1] * mid + sy * half + fy * fold, b[2] + d[2] * mid + sz * half + fz * fold];
	const R: V3 = [b[0] + d[0] * mid - sx * half + fx * fold, b[1] + d[1] * mid - sy * half + fy * fold, b[2] + d[2] * mid - sz * half + fz * fold];
	out.push(...b, ...R, ...T, ...b, ...T, ...L, ...b, ...T, ...R, ...b, ...L, ...T);
}
const unit = (x: number, y: number, z: number): V3 => { const l = Math.hypot(x, y, z) || 1; return [x / l, y / l, z / l]; };

/** Leaves as parts, one per colour of `colours`: `each(push)` calls `push(base, direction, length, width)` per leaf. */
function leaves(t: T, parts: Part[], colours: readonly number[], r: () => number, each: (push: (b: V3, d: V3, len: number, wide: number) => void) => void): void {
	const groups = colours.map(() => [] as number[]);
	each((b, d, len, wide) => blade(groups[Math.floor(r() * groups.length) % groups.length]!, b, d, len, wide, (r() - 0.5) * 1.6));
	groups.forEach((pos, i) => {
		if (!pos.length) return;
		const g = new t.BufferGeometry(); g.setAttribute("position", new t.Float32BufferAttribute(pos, 3));
		parts.push({ g, c: colours[i]!, m: "leaf" });
	});
}

/** A crown of balls as leaves: each ball (centre, radius) keeps a smaller dark mass inside, and leaves stand on its
 *  surface, pointing out and a little down, none where another ball covers the place. Far away the balls stay plain. */
function crown(t: T, parts: Part[], balls: Array<{ p: V3; radius: number; c: number }>, r: () => number, size: number, colours: readonly number[]): void {
	const level = modelLevel();
	for (const ball of balls) parts.push({ g: new t.IcosahedronGeometry(level === "far" ? ball.radius : ball.radius * 0.84, 0), c: level === "far" ? ball.c : SHADE, p: ball.p, r: [r() * 3, r() * 3, r() * 3] });
	if (level === "far") return;
	const dense = level === "near" ? 1500 : 680, long = level === "near" ? size * 0.85 : size;
	leaves(t, parts, colours, r, (push) => {
		for (const ball of balls) {
			const n = Math.round(dense * ball.radius * ball.radius);
			for (let i = 0; i < n; i++) {
				// evenly over the ball (a spiral), each a little off its place
				const y = 1 - (2 * (i + 0.5)) / n, ring = Math.sqrt(1 - y * y), a = i * 2.39996 + r() * 0.5;
				const dir: V3 = [ring * Math.cos(a), y, ring * Math.sin(a)], at = ball.radius * (0.86 + r() * 0.16);
				const b: V3 = [ball.p[0] + dir[0] * at, ball.p[1] + dir[1] * at, ball.p[2] + dir[2] * at];
				if (balls.some((o) => o !== ball && Math.hypot(b[0] - o.p[0], b[1] - o.p[1], b[2] - o.p[2]) < o.radius * 0.8)) continue;
				push(b, unit(dir[0] + (r() - 0.5) * 0.9, dir[1] + (r() - 0.5) * 0.9 - 0.25, dir[2] + (r() - 0.5) * 0.9), long * (0.7 + r() * 0.6), long * 0.5);
			}
		}
	});
}

/** A palm's frond from `top` towards `a`: a rib that rises and then hangs, with narrow leaflets down both its sides. */
function frond(t: T, parts: Part[], top: V3, a: number, len: number, c: number, r: () => number): void {
	const level = modelLevel(), hx = Math.cos(a), hz = Math.sin(a);
	const at = (k: number): V3 => [top[0] + hx * len * k, top[1] + len * (0.42 * k - 0.8 * k * k), top[2] + hz * len * k];
	const steps = level === "far" ? 2 : 5;
	for (let i = 0; i < steps; i++) {
		const p = at(i / steps), q = at((i + 1) / steps), dx = q[0] - p[0], dy = q[1] - p[1], dz = q[2] - p[2], l = Math.hypot(dx, dy, dz);
		// a thin rib piece from p to q (a cylinder stands along y: turned to the piece's direction)
		parts.push({ g: fixed(t, new t.CylinderGeometry(0.008, 0.011, l, 4)), c: 0x6f8a3a, m: "none", p: [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2], r: [0, -a, Math.atan2(dy, Math.hypot(dx, dz)) - Math.PI / 2] });
	}
	const pairs = level === "far" ? 5 : level === "near" ? 16 : 10;
	leaves(t, parts, [c, c === 0x5c9c42 ? 0x4f8f3a : 0x5c9c42], r, (push) => {
		for (let i = 0; i < pairs; i++) {
			const k = 0.1 + 0.9 * (i + 0.5) / pairs, b = at(k), long = len * 0.36 * Math.sin(Math.PI * (0.12 + 0.8 * k)) + 0.03;
			for (const side of [-1, 1]) push(b, unit(-hz * side * 0.85 + hx * 0.4, -0.35 - 0.5 * k + (r() - 0.5) * 0.2, hx * side * 0.85 + hz * 0.4), long, long * (level === "far" ? 0.36 : 0.2));
		}
	});
}

// ---- plants ----

/** A trunk piece from `a` to `b` (a cylinder turned along it). */
export function limb(t: T, parts: Part[], a: V3, b: V3, r0: number, r1: number, c: number, m?: Part["m"]): void {
	const d = new t.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), len = d.length();
	const q = new t.Quaternion().setFromUnitVectors(new t.Vector3(0, 1, 0), d.clone().normalize()), e = new t.Euler().setFromQuaternion(q);
	parts.push({ g: fixed(t, new t.CylinderGeometry(r1, r0, len, 6)), c, p: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], r: [e.x, e.y, e.z], ...(m ? { m } : {}) });
}

/** The planted sorts, each told apart from afar by its trunk and the shape of its crown:
 *  birch — slender, white with dark bands, a light, airy, narrow crown that hangs a little;
 *  willow (a pollard) — a short thick trunk with a knobby head and a shock of thin upright rods, grey-green;
 *  apple — a short crooked trunk, a low, wide, flat crown; pear — straight and tall, a narrow upright crown;
 *  oak — a thick trunk forking into big limbs, a broad, heavy crown of dark lumps. */
function treeSort(t: T, parts: Part[], model: TreeSortModel, variant: number, r: () => number): void {
	if (model === "birch") {
		const high = 1.05 + r() * 0.15, lean = (r() - 0.5) * 0.08;
		limb(t, parts, [0, 0, 0], [lean, high, 0], 0.06, 0.04, 0xe8e4d8, "none");
		// the dark bands of the bark
		for (let i = 0; i < 6; i++) { const y = 0.12 + i * (high - 0.2) / 6 + r() * 0.05; parts.push({ g: new t.CylinderGeometry(0.058 - y * 0.015, 0.06 - y * 0.015, 0.03 + r() * 0.03, 6), c: 0x2e2a26, p: [lean * y / high, y, 0], m: "none" }); }
		const light = [0x8cc060, 0x7ab04e, 0x9ccc6c], balls = [{ radius: 0.3, c: light[variant % 3]!, p: [lean, high + 0.12, 0] as V3 }];
		for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2 + r(); balls.push({ radius: 0.17 + r() * 0.06, c: light[(variant + i) % 3]!, p: [lean + Math.cos(a) * 0.17, high - 0.25 + r() * 0.4, Math.sin(a) * 0.17] }); }
		crown(t, parts, balls, r, 0.1, [0x9ccc6c, 0x8cc060, 0xa8d478]);
		return;
	}
	if (model === "willow") {
		const head = 0.55 + r() * 0.08;
		parts.push({ g: new t.CylinderGeometry(0.13, 0.16, head, 7), c: 0x5e4a36, m: "bark", p: [0, head / 2, 0] });
		parts.push({ g: new t.IcosahedronGeometry(0.19, 0), c: 0x4e3c2a, p: [0, head + 0.04, 0], s: [1, 0.7, 1] });
		const rods = 14 + (variant % 3) * 2, grey = [0x8aa070, 0x9ab07c, 0x7c9464];
		for (let i = 0; i < rods; i++) {
			const a = i * 2.39996 + r() * 0.4, out = 0.06 + r() * 0.08, tip = 0.45 + r() * 0.25, spread = 0.18 + r() * 0.16;
			const from: V3 = [Math.cos(a) * out, head + 0.08, Math.sin(a) * out], to: V3 = [Math.cos(a) * (out + spread), head + 0.08 + tip, Math.sin(a) * (out + spread)];
			limb(t, parts, from, to, 0.012, 0.007, 0x6e5a3e, "none");
		}
		// the narrow leaves along the rods, grey-green
		leaves(t, parts, grey, r, (push) => {
			for (let i = 0; i < rods * 9; i++) {
				const a = Math.floor(i / 9) * 2.39996, k = 0.3 + (i % 9) / 11, out = 0.1 + k * 0.26, up = head + 0.1 + k * 0.6;
				push([Math.cos(a) * out, up, Math.sin(a) * out], unit(Math.cos(a + (r() - 0.5) * 2), 0.2 + (r() - 0.5) * 0.6, Math.sin(a + (r() - 0.5) * 2)), 0.1, 0.022);
			}
		});
		return;
	}
	if (model === "apple") {
		// a short trunk that forks low; the crown wide and flat, lower than a tall tree's
		const fork = 0.42 + r() * 0.06;
		limb(t, parts, [0, 0, 0], [0.04, fork, 0], 0.09, 0.07, 0x5a4030, "bark");
		for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI * 2 + r(); limb(t, parts, [0.04, fork - 0.03, 0], [Math.cos(a) * 0.32, fork + 0.32, Math.sin(a) * 0.32], 0.05, 0.03, 0x5a4030, "bark"); }
		const balls = [{ radius: 0.42, c: LEAF[variant % 3]!, p: [0, fork + 0.5, 0] as V3 }];
		for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2 + r(); balls.push({ radius: 0.27 + r() * 0.07, c: LEAF[(variant + i) % 3]!, p: [Math.cos(a) * 0.45, fork + 0.36 + r() * 0.18, Math.sin(a) * 0.45] }); }
		for (const b of balls) b.p[1] = fork + (b.p[1] - fork) * 0.85;
		crown(t, parts, balls, r, 0.12, LEAF_LIGHT);
		return;
	}
	if (model === "pear") {
		// straight and tall, the crown narrow and upright like a flame
		const trunk = 0.6 + r() * 0.1;
		limb(t, parts, [0, 0, 0], [0, trunk, 0], 0.075, 0.055, 0x4a3a2c, "bark");
		const green = [0x4a8a3c, 0x3f7d34, 0x55944a], balls: Array<{ radius: number; c: number; p: V3 }> = [];
		for (let i = 0; i < 4; i++) { const k = i / 3; balls.push({ radius: 0.34 - k * 0.15, c: green[(variant + i) % 3]!, p: [(r() - 0.5) * 0.06, trunk + 0.22 + k * 0.62, (r() - 0.5) * 0.06] }); }
		for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2 + r(); balls.push({ radius: 0.22, c: green[(variant + i) % 3]!, p: [Math.cos(a) * 0.17, trunk + 0.3 + r() * 0.4, Math.sin(a) * 0.17] }); }
		crown(t, parts, balls, r, 0.11, [0x5a9a48, 0x4a8a3c, 0x62a250]);
		return;
	}
	if (model === "olive") {
		// an old, twisted trunk that parts low, a loose silver-green crown
		const grey = [0x8a9a78, 0x9aa88a, 0x768868], bark = 0x7a6c58;
		limb(t, parts, [0, 0, 0], [0.07, 0.24, 0.03], 0.14, 0.1, bark, "bark"); limb(t, parts, [0.07, 0.22, 0.03], [-0.02, 0.5, 0], 0.1, 0.075, bark, "bark");
		const balls: Array<{ radius: number; c: number; p: V3 }> = [{ radius: 0.28, c: grey[variant % 3]!, p: [0, 1.0, 0] }];
		for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2 + r(), x = Math.cos(a) * 0.34, z = Math.sin(a) * 0.34, y = 0.78 + r() * 0.2; limb(t, parts, [-0.02, 0.46, 0], [x * 0.8, y, z * 0.8], 0.045, 0.02, bark, "bark"); balls.push({ radius: 0.2 + r() * 0.05, c: grey[(variant + i) % 3]!, p: [x, y, z] }); }
		crown(t, parts, balls, r, 0.075, grey);
		return;
	}
	if (model === "berry") {
		// long canes that bow over, with leaves all along them
		const green = [0x5a9a4c, 0x6aa858, 0x4a8a42], canes = 13 + variant;
		for (let i = 0; i < canes; i++) {
			const a = i * 2.4 + r() * 0.5, foot = 0.04 + (i % 4) * 0.035, out = 0.16 + r() * 0.16, high = 0.42 + r() * 0.24; let last: V3 = [Math.cos(a) * foot, 0, Math.sin(a) * foot];
			for (let k = 1; k <= 5; k++) { const f = k / 5, o = foot + out * f * f, y = high * Math.sin(f * 2.1) * 1.08, to: V3 = [Math.cos(a) * o, y, Math.sin(a) * o]; limb(t, parts, last, to, 0.012, 0.009, 0x7a5a44, "none"); for (const s of [-1, 0, 1]) leaf(t, parts, to, a + s * 1.9 + r(), 0.17, green[(i + k + s + 3) % 3]!, 0.35); last = to; }
		}
		return;
	}
	if (model === "heath") {
		// knee-high and dense, small leaves
		const green = [0x4f8a44, 0x62984e, 0x3f7638], balls: Array<{ radius: number; c: number; p: V3 }> = [];
		for (let i = 0; i < 7; i++) { const a = i * 2.4, o = i ? 0.24 : 0; balls.push({ radius: 0.14 + r() * 0.04, c: green[(variant + i) % 3]!, p: [Math.cos(a) * o, 0.15 + r() * 0.08, Math.sin(a) * o] }); limb(t, parts, [Math.cos(a) * 0.04, 0, Math.sin(a) * 0.04], [Math.cos(a) * o, 0.15, Math.sin(a) * o], 0.014, 0.008, 0x6a4e38, "none"); }
		crown(t, parts, balls, r, 0.055, green);
		return;
	}
	if (model === "buckthorn" || model === "cornel" || model === "lilac" || model === "hydrangea") {
		// a shrub: several stems from the ground, spreading; the buckthorn narrow silver leaves, the cornel a round green crown
		const silver = model === "buckthorn", green = silver ? [0x8fa58a, 0x9db396, 0x7f967c] : [0x4a8a42, 0x5a9a4c, 0x3f7c38], stems = 5 + (variant % 2), balls: Array<{ radius: number; c: number; p: V3 }> = [];
		for (let i = 0; i < stems; i++) {
			const a = (i / stems) * Math.PI * 2 + r() * 0.5, out = 0.18 + r() * 0.08, high = (silver ? 0.62 : 0.68) + r() * 0.2, to: V3 = [Math.cos(a) * out, high, Math.sin(a) * out];
			limb(t, parts, [Math.cos(a) * 0.04, 0, Math.sin(a) * 0.04], to, 0.03, 0.016, silver ? 0x6a5a48 : 0x7a6248, "bark");
			balls.push({ radius: (silver ? 0.17 : 0.22) + r() * 0.05, c: green[(variant + i) % 3]!, p: to });
		}
		balls.push({ radius: silver ? 0.2 : 0.28, c: green[variant % 3]!, p: [0, silver ? 0.78 : 0.82, 0] });
		crown(t, parts, balls, r, silver ? 0.07 : 0.1, green);
		return;
	}
	// oak: thick and broad, big limbs, a heavy dark crown of many lumps
	const fork = 0.55 + r() * 0.08;
	limb(t, parts, [0, 0, 0], [0, fork, 0], 0.17, 0.13, 0x4e3e30, "bark");
	for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI * 2 + r(); parts.push({ g: new t.BoxGeometry(0.3, 0.08, 0.1), c: 0x4e3e30, p: [Math.cos(a) * 0.15, 0.04, Math.sin(a) * 0.15], r: [0, -a, 0.3] }); }
	for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2 + r(); limb(t, parts, [0, fork - 0.05, 0], [Math.cos(a) * 0.42, fork + 0.4 + r() * 0.15, Math.sin(a) * 0.42], 0.08, 0.045, 0x4e3e30, "bark"); }
	const dark = [0x2f6a2c, 0x3a7632, 0x285e26], balls = [{ radius: 0.5, c: dark[variant % 3]!, p: [0, fork + 0.7, 0] as V3 }];
	for (let i = 0; i < 7; i++) { const a = (i / 7) * Math.PI * 2 + r(); balls.push({ radius: 0.3 + r() * 0.1, c: dark[(variant + i) % 3]!, p: [Math.cos(a) * 0.55, fork + 0.45 + r() * 0.45, Math.sin(a) * 0.55] }); }
	crown(t, parts, balls, r, 0.13, [0x3f7a36, 0x2f6a2c, 0x4a8640]);
}

/** A pollard willow's grown rods (MapView3D: while its crop is ripe): long thin wands from its head, to be cut. */
export function willowRods(t: T, variant: number): Geo {
	return cached(`willow-rods:${variant}`, () => {
		const r = rand(`willow-rods:${variant}`), parts: Part[] = [];
		for (let i = 0; i < 22; i++) {
			const a = i * 2.39996 + r() * 0.4, out = 0.06 + r() * 0.08, spread = 0.3 + r() * 0.2, tip = 0.85 + r() * 0.35;
			limb(t, parts, [Math.cos(a) * out, 0.66, Math.sin(a) * out], [Math.cos(a) * (out + spread), 0.66 + tip, Math.sin(a) * (out + spread)], 0.012, 0.006, 0x7a5a3a, "none");
		}
		leaves(t, parts, [0x8aa070, 0x9ab07c], r, (push) => {
			for (let i = 0; i < 22 * 8; i++) {
				const a = Math.floor(i / 8) * 2.39996, k = 0.35 + (i % 8) / 11, out = 0.12 + k * 0.4, up = 0.7 + k * 1.05;
				push([Math.cos(a) * out, up, Math.sin(a) * out], unit(Math.cos(a + (r() - 0.5) * 2), 0.1 + (r() - 0.5) * 0.6, Math.sin(a + (r() - 0.5) * 2)), 0.11, 0.022);
			}
		});
		return merge(t, parts, `willow-rods:${variant}`);
	});
}

/** A plant's geometry (about 1.7 units for a tree, 0.6 for a bush), standing on y = 0. */
export function plantGeometry(t: T, model: PlantModel, variant: number, color = 0xf4f0e6): Geo {
	return cached(`${model}:${variant}:${color}`, () => {
		const r = rand(`${model}:${variant}`), parts: Part[] = [];
		if (model === "flower" || model === "herb" || model === "grass" || model === "fern") {
			small(t, model, parts, r, variant, color);
			if (modelLevel() === "near" && model === "fern") for (let frond = 0; frond < 6; frond++) {
				const angle = frond * Math.PI / 3;
				for (let i = 1; i < 5; i++) for (const side of [-1, 1]) leaf(t, parts, [Math.cos(angle) * i * 0.065, 0.04 + i * 0.024, Math.sin(angle) * i * 0.065], angle + side * 0.8, 0.12 - i * 0.015, LEAF[variant % 3]!, 0.2);
			}
			return merge(t, parts, `${model}:${variant}`);
		}
		if (model === "reed") {
			// a stand of stalks, each with long leaves and, most of them, a brown head
			for (let i = 0; i < 11; i++) {
				const a = r() * Math.PI * 2, o = Math.sqrt(r()) * 0.34, x = Math.cos(a) * o, z = Math.sin(a) * o, high = 0.75 + r() * 0.5, lean = (r() - 0.5) * 0.16, c = [0x8fa252, 0x7d9248, 0xa3ac62][i % 3]!;
				parts.push({ g: new t.CylinderGeometry(0.008, 0.012, high, 4), c, p: [x, high / 2, z], r: [lean, 0, lean] });
				if (i % 3) parts.push({ g: new t.CylinderGeometry(0.024, 0.024, 0.15, 6), c: 0x6e4a30, p: [x - lean * high * 0.5, high + 0.02, z + lean * high * 0.5], r: [lean, 0, lean] });
				for (const s of [-1, 1]) parts.push({ g: new t.ConeGeometry(0.018, high * 0.75, 3), c, p: [x + Math.cos(a) * s * 0.07, high * 0.42, z + Math.sin(a) * s * 0.07], r: [Math.sin(a) * s * 0.2, 0, -Math.cos(a) * s * 0.2], s: [1, 1, 0.35] });
			}
			return merge(t, parts, `${model}:${variant}`);
		}
		if (model === "palm") {
			// a trunk of rings that bends to one side, a crown of long drooping fronds and a few coconuts
			const bend = 0.18 + r() * 0.14, rings = 7, high = 1.45 + r() * 0.3;
			let top: V3 = [0, 0, 0];
			for (let i = 0; i < rings; i++) {
				const k = (i + 0.5) / rings, x = bend * k * k, y = high * k, rad = 0.075 - k * 0.025;
				parts.push({ g: new t.CylinderGeometry(rad * 0.9, rad, high / rings + 0.02, 7), c: i % 2 ? 0x8a6a44 : 0x7a5c3a, m: "bark", p: [x, y, 0], r: [0, 0, -2 * bend * k / high] });
				top = [bend, high, 0];
			}
			const fronds = 7 + (variant % 2);
			for (let i = 0; i < fronds; i++) {
				const a = (i / fronds) * Math.PI * 2 + r() * 0.3, len = 0.62 + r() * 0.16, c = [0x4f8f3a, 0x5c9c42, 0x3f7d33][(variant + i) % 3]!;
				frond(t, parts, top, a, len * 1.15, c, r);
			}
			for (let i = 0; i < 3; i++) { const a = i * 2.1 + r(); parts.push({ g: new t.IcosahedronGeometry(0.05, 0), c: 0x5b3f22, p: [top[0] + Math.cos(a) * 0.07, top[1] - 0.06, top[2] + Math.sin(a) * 0.07] }); }
			return merge(t, parts, `${model}:${variant}`);
		}
		if (TREE_SORT_MODELS.has(model)) treeSort(t, parts, model as TreeSortModel, variant, r);
		else if (model === "tree") {
			const trunk = 0.62 + r() * 0.18;
			parts.push({ g: new t.CylinderGeometry(0.07, 0.11, trunk, 6), c: BARK, p: [0, trunk / 2, 0] });
			for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI * 2 + r(); parts.push({ g: new t.BoxGeometry(0.22, 0.06, 0.07), c: BARK, p: [Math.cos(a) * 0.1, 0.03, Math.sin(a) * 0.1], r: [0, -a, 0.25] }); }
			const balls = [{ radius: 0.46 + r() * 0.08, c: LEAF[variant % 3]!, p: [0, trunk + 0.42, 0] as V3 }];
			for (let i = 0; i < 3 + (variant % 2); i++) { const a = (i / 3.5) * Math.PI * 2 + r(); balls.push({ radius: 0.28 + r() * 0.1, c: LEAF[(variant + i) % 3]!, p: [Math.cos(a) * 0.3, trunk + 0.28 + r() * 0.42, Math.sin(a) * 0.3] }); }
			crown(t, parts, balls, r, 0.13, LEAF_LIGHT);
		} else if (model === "conifer") {
			parts.push({ g: new t.CylinderGeometry(0.06, 0.09, 0.4, 6), c: BARK, p: [0, 0.2, 0] });
			const tiers = 3 + (variant % 2);
			for (let i = 0; i < tiers; i++) {
				const k = i / tiers, rad = 0.46 - k * 0.3, hi = 0.62 - k * 0.12;
				const low = 0.48 + i * 0.36 - 0.2, far = modelLevel() === "far";
				parts.push({ g: new t.ConeGeometry(far ? rad : rad * 0.86, hi, 7), c: far ? NEEDLE[(variant + i) % 3]! : 0x1f4a2a, p: [0, low + hi / 2, 0], r: [0, r() * 3, 0] });
				// twigs of needles on the tier's slope, pointing out and down
				if (!far) leaves(t, parts, NEEDLE_LIGHT, r, (push) => {
					const count = Math.round((modelLevel() === "near" ? 420 : 240) * rad);
					for (let k = 0; k < count; k++) {
						// `wide` is 1 at the tier's rim and 0 at its tip; more twigs towards the rim, where the slope is larger
						const wide = Math.sqrt(r()) * 0.95, a = k * 2.39996 + r(), out = rad * 0.88 * wide;
						push([Math.cos(a) * out, low + (1 - wide) * hi, Math.sin(a) * out], unit(Math.cos(a), -0.55 + (r() - 0.5) * 0.4, Math.sin(a)), 0.1 + r() * 0.07, 0.035);
					}
				});
			}
		} else {
			const n = 3 + (variant % 2);
			const balls: Array<{ p: V3; radius: number; c: number }> = [];
			for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2 + r(); balls.push({ radius: 0.2 + r() * 0.09, c: LEAF[(variant + i) % 3]!, p: [Math.cos(a) * 0.15, 0.2 + r() * 0.14, Math.sin(a) * 0.15] }); }
			balls.push({ radius: 0.24, c: LEAF[variant % 3]!, p: [0, 0.34, 0] });
			crown(t, parts, balls, r, 0.085, LEAF_LIGHT);
			if (model === "berrybush") for (let i = 0; i < 9; i++) {
				const a = r() * Math.PI * 2, up = 0.18 + r() * 0.3;
				parts.push({ g: new t.IcosahedronGeometry(0.045, 0), c: 0xc8323a, p: [Math.cos(a) * 0.3, up, Math.sin(a) * 0.3] });
			}
		}
		if (modelLevel() === "near" && (model === "tree" || model === "conifer" || model === "apple" || model === "pear" || model === "oak")) for (let i = 0; i < 5; i++) parts.push({ g: new t.BoxGeometry(0.1, 0.009, 0.012), c: WOOD_DARK, p: [0, 0.1 + i * 0.085, 0.078], r: [0, i * 0.2, -0.1] });
		return merge(t, parts, `${model}:${variant}`);
	});
}

/** A stem from the ground, leaning `lean` towards `a`, with its tip returned. */
export function stem(t: T, parts: Part[], x: number, z: number, high: number, a: number, lean: number, c: number, thick = 0.014): V3 {
	parts.push({ g: fixed(t, new t.CylinderGeometry(thick * 0.7, thick, high, modelLevel() === "near" ? 6 : modelLevel() === "far" ? 3 : 4, 1, modelLevel() === "far")), c, p: [x + (Math.cos(a) * lean) / 2, high / 2, z + (Math.sin(a) * lean) / 2], r: [Math.sin(a) * lean / high, 0, -Math.cos(a) * lean / high] });
	return [x + Math.cos(a) * lean, high, z + Math.sin(a) * lean];
}
/** A geometry the level of detail leaves as it is (modelPrimitive refines only what still carries its parameters): for
 *  the parts of a plant a few pixels large. A leaf is a flattened ball of radius 0.5, which the refinement took for a crown
 *  and gave 320 triangles (1280 close up), and a thin stem got 10 or 16 sides: a flower had over 4000 triangles. */
export function fixed(t: T, g: Geo): Geo { const out = new t.BufferGeometry().copy(g); g.dispose(); return out; }
/** A blossom at `p`: five petals round a yellow eye. */
function blossom(t: T, parts: Part[], p: V3, size: number, c: number, turn: number, eye = 0xe8c23a): void {
	if (modelLevel() === "far") {
		// a few pixels large: the petals as one disc
		parts.push({ g: fixed(t, new t.OctahedronGeometry(size * 1.35, 0)), c, p, r: [0, turn, 0], s: [1, 0.35, 1] }, { g: fixed(t, new t.OctahedronGeometry(size * 0.5, 0)), c: eye, p: [p[0], p[1] + size * 0.35, p[2]] });
		return;
	}
	for (let i = 0; i < 5; i++) {
		const a = turn + (i / 5) * Math.PI * 2;
		parts.push({ g: fixed(t, new t.IcosahedronGeometry(size * 0.6, 0)), c, p: [p[0] + Math.cos(a) * size, p[1], p[2] + Math.sin(a) * size], s: [1, 0.4, 1] });
	}
	parts.push({ g: fixed(t, new t.IcosahedronGeometry(size * 0.5, modelLevel() === "near" ? 1 : 0)), c: eye, p: [p[0], p[1] + size * 0.15, p[2]] });
}
/** A leaf: a flat lens from `p` towards `a`. */
export function leaf(t: T, parts: Part[], p: V3, a: number, len: number, c: number, tilt = 0.5): void {
	parts.push({ g: fixed(t, modelLevel() === "far" ? new t.OctahedronGeometry(0.5, 0) : new t.IcosahedronGeometry(0.5, modelLevel() === "near" ? 1 : 0)), c, p: [p[0] + (Math.cos(a) * len) / 2, p[1] + (tilt * len) / 2, p[2] + (Math.sin(a) * len) / 2], r: [0, -a, tilt], s: [len, 0.03, len * 0.4] });
	if (modelLevel() === "near") parts.push({ g: fixed(t, new t.BoxGeometry(len * 0.78, 0.004, 0.006)), c: 0x386b2e, p: [p[0] + Math.cos(a) * len / 2, p[1] + tilt * len / 2 + 0.012, p[2] + Math.sin(a) * len / 2], r: [0, -a, Math.atan(tilt)] });
}
/** The small plants of the ground, about 0.3 units high, a few to a cell. */
function small(t: T, model: PlantModel, parts: Part[], r: () => number, variant: number, color: number): void {
	const green = LEAF[variant % 3]!;
	if (model === "flower") {
		for (let i = 0; i < 4 + variant; i++) {
			const a = r() * 6.28, far = 0.08 + r() * 0.26, x = Math.cos(a) * far, z = Math.sin(a) * far;
			const tip = stem(t, parts, x, z, 0.16 + r() * 0.16, r() * 6.28, 0.03, green);
			leaf(t, parts, [x, 0.05, z], r() * 6.28, 0.11, green);
			blossom(t, parts, tip, 0.045, color, r() * 6.28);
		}
	} else if (model === "grass") {
		for (let i = 0; i < 12; i++) { const a = r() * 6.28, far = r() * 0.3; stem(t, parts, Math.cos(a) * far, Math.sin(a) * far, 0.14 + r() * 0.2, r() * 6.28, 0.07, LEAF[(variant + i) % 3]!, 0.012); }
	} else if (model === "herb") {
		for (let i = 0; i < 7; i++) leaf(t, parts, [0, 0.03, 0], (i / 7) * 6.28 + r(), 0.28 + r() * 0.1, LEAF[(variant + i) % 3]!, 0.7);
	} else {
		for (let i = 0; i < 6; i++) leaf(t, parts, [0, 0.04, 0], (i / 6) * 6.28 + r(), 0.36 + r() * 0.1, 0x3f7d3a, 0.35);
	}
}

/** What grows in a bed: its form, by the sort (world.garden.sorts[].model). */
export type CropModel = "flower" | "tulip" | "daffodil" | "crocus" | "ramsons" | "rose" | "mist" | "cabbage" | "carrot" | "hops" | "tomato" | "chamomile" | "mint" | "chives" | "woad" | "madder" | "lavender" | "peony" | "daisy" | "onion" | "poppy" | "dandelion" | "bellis" | "teasel" | "carnation" | "strawberry" | "fullrose";
/** What is sown and not up yet: a mound of fine earth and a pale wooden marker, so that one sees how many a bed holds. */
export const sown = (t: T, p: [number, number, number] = [0, 0, 0]): Part[] => [
	{ g: new t.IcosahedronGeometry(0.13, 1), c: 0x8a6442, p: [p[0], p[1] + 0.02, p[2]], s: [1, 0.5, 1] },
	{ g: new t.BoxGeometry(0.035, 0.24, 0.02), c: 0xd8b888, p: [p[0], p[1] + 0.14, p[2] - 0.13] }, { g: new t.BoxGeometry(0.13, 0.08, 0.022), c: 0xf2e6c8, p: [p[0], p[1] + 0.25, p[2] - 0.13] },
];
/** A plant in a bed by its stage: seed (a mound), sprout, grown, wilted; `color` that of the sort or the variety. */
export function cropGeometry(t: T, model: CropModel, stage: number, color: number): Geo {
	return cached(`crop:${model}:${stage}:${color}`, () => {
		const r = rand(`crop:${model}:${stage}`), parts: Part[] = [], green = 0x4f8a3a, dry = 0x7a6a4a;
		if (stage === 0) parts.push(...sown(t));
		else if (stage === 1) { for (let i = 0; i < 3; i++) leaf(t, parts, [0, 0.02, 0], (i / 3) * 6.28 + r(), 0.15, 0x6fb04a, 1); }
		else if (stage === 3) {
			for (let i = 0; i < 4; i++) leaf(t, parts, [0, 0.02, 0], (i / 4) * 6.28 + r(), 0.2, dry, 0.1);
			const tip = stem(t, parts, 0, 0, 0.16, r() * 6.28, 0.1, dry);
			parts.push({ g: new t.IcosahedronGeometry(0.04, 0), c: 0x5b4a33, p: tip });
		} else if (model === "tulip" || model === "daffodil") {
			// long leaves from the bulb, a cup on a straight stem: the tulip's closed, the daffodil's a trumpet in a star of petals
			for (let i = 0; i < 5; i++) leaf(t, parts, [0, 0.01, 0], (i / 5) * 6.28 + r(), 0.3, i % 2 ? green : 0x3f7d3a, 1.15);
			for (let i = 0; i < 3; i++) {
				const a = i * 2.1 + r(), tip = stem(t, parts, Math.cos(a) * 0.05, Math.sin(a) * 0.05, 0.28 + r() * 0.08, a, 0.05, 0x5f9a4a, 0.012);
				if (model === "tulip") {
					parts.push({ g: fixed(t, new t.IcosahedronGeometry(0.05, 1)), c: color, p: [tip[0], tip[1] + 0.03, tip[2]], s: [0.9, 1.25, 0.9] });
					for (let k = 0; k < 3; k++) parts.push({ g: fixed(t, new t.ConeGeometry(0.026, 0.07, 5)), c: color, p: [tip[0] + Math.cos(k * 2.1) * 0.025, tip[1] + 0.085, tip[2] + Math.sin(k * 2.1) * 0.025] });
				} else {
					blossom(t, parts, tip, 0.062, color, a, 0xf09a20);
					parts.push({ g: fixed(t, new t.CylinderGeometry(0.026, 0.018, 0.045, 8)), c: 0xf09a20, p: [tip[0], tip[1] + 0.02, tip[2]] });
				}
			}
		} else if (model === "lavender") {
			// a grey-green tuft, the violet spikes above it
			for (let i = 0; i < 12; i++) leaf(t, parts, [0, 0.02, 0], i * 0.52 + r(), 0.15, i % 2 ? 0x8aa088 : 0x728a70, 1);
			for (let i = 0; i < (modelLevel() === "far" ? 7 : 13); i++) {
				const a = i * 2.4, k = Math.sqrt(i / 13) * 0.08, tip = stem(t, parts, Math.cos(a) * k, Math.sin(a) * k, 0.26 + r() * 0.08, a, 0.06, 0x7f9a78, 0.006);
				for (let q = 0; q < 3; q++) parts.push({ g: fixed(t, new t.IcosahedronGeometry(0.016, 0)), c: q === 1 ? color : 0x7a5fc8, p: [tip[0], tip[1] + q * 0.024, tip[2]], s: [1, 1.15, 1] });
			}
		} else if (model === "peony") {
			// dark divided leaves, two or three heavy balls of petals
			for (let i = 0; i < 9; i++) leaf(t, parts, [0, 0.05 + (i % 3) * 0.05, 0], i * 0.7 + r(), 0.24, i % 2 ? 0x2f6a38 : 0x3f7d3a, 0.6);
			for (let i = 0; i < 3; i++) {
				const a = i * 2.1 + r(), tip = stem(t, parts, Math.cos(a) * 0.05, Math.sin(a) * 0.05, 0.27 + r() * 0.07, a, 0.08, 0x4a7a3a, 0.013);
				parts.push({ g: new t.IcosahedronGeometry(0.066, 1), c: color, p: [tip[0], tip[1] + 0.03, tip[2]], s: [1.1, 0.85, 1.1] });
				for (let k = 0; k < 6; k++) parts.push({ g: fixed(t, new t.IcosahedronGeometry(0.036, 0)), c: k % 2 ? 0xf6a0c0 : color, p: [tip[0] + Math.cos(k * 1.05) * 0.055, tip[1] + 0.022, tip[2] + Math.sin(k * 1.05) * 0.055], s: [1, 0.7, 1] });
			}
		} else if (model === "daisy") {
			for (let i = 0; i < 6; i++) leaf(t, parts, [0, 0.02, 0], i * 1.05 + r(), 0.16, green, 0.5);
			for (let i = 0; i < 6; i++) { const a = i * 1.05 + r(), tip = stem(t, parts, Math.cos(a) * 0.06, Math.sin(a) * 0.06, 0.28 + r() * 0.1, a, 0.05, 0x5f9a4a, 0.008); blossom(t, parts, tip, 0.056, color, r() * 6.28, 0xf0c020); }
		} else if (model === "onion") {
			// the bulb half out of the soil, round hollow leaves above it
			parts.push({ g: new t.IcosahedronGeometry(0.085, 1), c: color, p: [0, 0.05, 0], s: [1, 0.85, 1] }, { g: new t.ConeGeometry(0.035, 0.08, 7), c: 0xb8803a, p: [0, 0.14, 0] });
			for (let i = 0; i < 7; i++) stem(t, parts, 0, 0, 0.28 + r() * 0.1, i * 0.9 + r(), 0.09, i % 2 ? 0x4f9a58 : 0x6aae5e, 0.012);
		} else if (model === "poppy") {
			for (let i = 0; i < 6; i++) leaf(t, parts, [0, 0.02, 0], i * 1.05 + r(), 0.17, 0x6a9a58, 0.6);
			for (let i = 0; i < 4; i++) {
				const a = i * 1.57 + r(), tip = stem(t, parts, Math.cos(a) * 0.05, Math.sin(a) * 0.05, 0.3 + r() * 0.1, a, 0.06, 0x6a9a58, 0.007);
				for (let k = 0; k < 4; k++) parts.push({ g: fixed(t, new t.IcosahedronGeometry(0.05, 1)), c: color, p: [tip[0] + Math.cos(k * 1.57) * 0.032, tip[1] + 0.012, tip[2] + Math.sin(k * 1.57) * 0.032], s: [1, 0.3, 1], r: [Math.sin(k * 1.57) * -0.35, 0, Math.cos(k * 1.57) * 0.35] });
				parts.push({ g: fixed(t, new t.IcosahedronGeometry(0.02, 0)), c: 0x1e1a20, p: [tip[0], tip[1] + 0.022, tip[2]] });
			}
		} else if (model === "dandelion" || model === "bellis") {
			// a flat rosette; the dandelion's thick yellow heads, the daisy's small white ones low over the grass
			const lion = model === "dandelion";
			for (let i = 0; i < 9; i++) leaf(t, parts, [0, 0.01, 0], i * 0.7 + r(), lion ? 0.2 : 0.11, i % 2 ? green : 0x5c9c42, 0.2);
			for (let i = 0; i < (lion ? 3 : 6); i++) {
				const a = i * 2.1 + r(), tip = stem(t, parts, Math.cos(a) * 0.05, Math.sin(a) * 0.05, (lion ? 0.2 : 0.12) + r() * 0.06, a, 0.05, 0x8ab068, 0.008);
				if (lion) for (let k = 0; k < 9; k++) parts.push({ g: fixed(t, new t.IcosahedronGeometry(0.018, 0)), c: k % 2 ? 0xf8da50 : color, p: [tip[0] + Math.cos(k * 2.4) * Math.sqrt(k / 9) * 0.045, tip[1] + 0.01 - k * 0.0015, tip[2] + Math.sin(k * 2.4) * Math.sqrt(k / 9) * 0.045], s: [1, 0.7, 1] });
				else blossom(t, parts, tip, 0.036, color, r() * 6.28, 0xf4c820);
			}
		} else if (model === "teasel") {
			for (let i = 0; i < 7; i++) leaf(t, parts, [0, 0.02, 0], i * 0.9 + r(), 0.2, 0x6a8a4a, 0.3);
			for (let i = 0; i < 3; i++) {
				const a = i * 2.1 + r(), tip = stem(t, parts, Math.cos(a) * 0.05, Math.sin(a) * 0.05, 0.42 + r() * 0.1, a, 0.05, 0x7a8a4a, 0.01);
				parts.push({ g: fixed(t, new t.IcosahedronGeometry(0.035, 1)), c: color, p: [tip[0], tip[1] + 0.045, tip[2]], s: [1, 1.7, 1] }, { g: fixed(t, new t.CylinderGeometry(0.037, 0.037, 0.014, 9)), c: 0xb090d8, p: [tip[0], tip[1] + 0.05, tip[2]] });
				for (let k = 0; k < 5; k++) parts.push({ g: fixed(t, new t.ConeGeometry(0.005, 0.1, 3)), c: 0x8a9a58, p: [tip[0] + Math.cos(k * 1.26) * 0.05, tip[1] + 0.03, tip[2] + Math.sin(k * 1.26) * 0.05], r: [Math.sin(k * 1.26) * 0.6, 0, -Math.cos(k * 1.26) * 0.6] });
			}
		} else if (model === "carnation") {
			for (let i = 0; i < 10; i++) leaf(t, parts, [0, 0.02, 0], i * 0.63 + r(), 0.16, i % 2 ? 0x7a9a80 : 0x8aa890, 0.9);
			for (let i = 0; i < 4; i++) {
				const a = i * 1.57 + r(), tip = stem(t, parts, Math.cos(a) * 0.05, Math.sin(a) * 0.05, 0.27 + r() * 0.08, a, 0.06, 0x7a9a80, 0.009);
				for (let k = 0; k < 8; k++) parts.push({ g: fixed(t, new t.IcosahedronGeometry(0.024, 0)), c: k % 3 ? color : 0xf8b8d0, p: [tip[0] + Math.cos(k * 2.4) * Math.sqrt(k / 8) * 0.045, tip[1] + 0.02 - k * 0.002, tip[2] + Math.sin(k * 2.4) * Math.sqrt(k / 8) * 0.045], s: [1, 0.75, 1] });
			}
		} else if (model === "fullrose") {
			// a small bush, its blossoms cupped and full: petals in two rings round a darker heart
			const deep = ((color >> 16) * 0.68 << 16) | (((color >> 8) & 255) * 0.62 << 8) | ((color & 255) * 0.66 | 0);
			for (let i = 0; i < 12; i++) leaf(t, parts, [0, 0.05 + (i % 4) * 0.05, 0], i * 0.9 + r(), 0.18, i % 2 ? 0x2f6a34 : 0x3f8040, 0.5);
			for (let i = 0; i < 4; i++) {
				const a = i * 1.57 + r(), tip = stem(t, parts, Math.cos(a) * 0.05, Math.sin(a) * 0.05, 0.27 + r() * 0.1, a, 0.08, 0x3a6a34, 0.011);
				parts.push({ g: fixed(t, new t.IcosahedronGeometry(0.034, 1)), c: deep, p: [tip[0], tip[1] + 0.03, tip[2]], s: [1, 0.9, 1] });
				for (const [n, out, up, size] of [[5, 0.03, 0.03, 0.03], [7, 0.05, 0.014, 0.034]] as const) for (let k = 0; k < n; k++) { const q = (k / n) * 6.28 + n; parts.push({ g: fixed(t, new t.IcosahedronGeometry(size, 1)), c: k % 3 ? color : deep, p: [tip[0] + Math.cos(q) * out, tip[1] + up, tip[2] + Math.sin(q) * out], s: [1, 0.8, 1] }); }
			}
		} else if (model === "strawberry") {
			for (let i = 0; i < 12; i++) leaf(t, parts, [0, 0.06 + (i % 3) * 0.03, 0], i * 0.52 + r(), 0.17, i % 2 ? green : 0x5c9c42, 0.55);
			for (let i = 0; i < 6; i++) { const a = i * 1.05 + r(), o = 0.15 + r() * 0.05; parts.push({ g: fixed(t, new t.ConeGeometry(0.034, 0.065, 7)), c: color, p: [Math.cos(a) * o, 0.045, Math.sin(a) * o], r: [Math.PI, 0, 0] }, { g: fixed(t, new t.IcosahedronGeometry(0.02, 0)), c: 0x4f9a48, p: [Math.cos(a) * o, 0.08, Math.sin(a) * o], s: [1.3, 0.4, 1.3] }); }
			for (let i = 0; i < 2; i++) { const a = i * 3 + r(), tip = stem(t, parts, Math.cos(a) * 0.05, Math.sin(a) * 0.05, 0.18, a, 0.06, 0x8ab068, 0.006); blossom(t, parts, tip, 0.03, 0xfafaf4, a, 0xf4c820); }
		} else if (model === "crocus") {
			for (let i = 0; i < 9; i++) leaf(t, parts, [0, 0.01, 0], i * 0.7 + r(), 0.15, 0x3f7d3a, 1.1);
			for (let i = 0; i < 5; i++) {
				const a = i * 1.26 + r(), x = Math.cos(a) * 0.08, z = Math.sin(a) * 0.08;
				parts.push({ g: fixed(t, new t.CylinderGeometry(0.008, 0.008, 0.1, 5)), c: 0xe4dcf0, p: [x, 0.05, z] }, { g: fixed(t, new t.ConeGeometry(0.036, 0.085, 6)), c: color, p: [x, 0.13, z], r: [Math.PI, a, 0] }, { g: fixed(t, new t.ConeGeometry(0.008, 0.05, 4)), c: 0xf09a20, p: [x, 0.165, z] });
			}
		} else if (model === "ramsons") {
			for (let i = 0; i < 8; i++) leaf(t, parts, [0, 0.01, 0], (i / 8) * 6.28 + r(), 0.27, i % 2 ? 0x4f9a48 : 0x3f8440, 0.8);
			for (let i = 0; i < 3; i++) {
				const a = i * 2.1 + r(), tip = stem(t, parts, Math.cos(a) * 0.04, Math.sin(a) * 0.04, 0.26 + r() * 0.06, a, 0.04, 0x86c86a, 0.008);
				for (let k = 0; k < 7; k++) parts.push({ g: fixed(t, new t.IcosahedronGeometry(0.014, 0)), c: color, p: [tip[0] + Math.cos(k * 1.05) * 0.03, tip[1] + (k % 2) * 0.018, tip[2] + Math.sin(k * 1.05) * 0.03] });
			}
		} else if (model === "cabbage") {
			parts.push({ g: new t.IcosahedronGeometry(0.17, 1), c: color, p: [0, 0.15, 0], s: [1, 0.85, 1] });
			for (let i = 0; i < 7; i++) leaf(t, parts, [0, 0.05, 0], (i / 7) * 6.28 + r(), 0.3, i % 2 ? color : green, 0.55);
		} else if (model === "carrot") {
			parts.push({ g: new t.ConeGeometry(0.075, 0.16, 6), c: color, p: [0, 0.05, 0], r: [Math.PI, 0, 0] });
			for (let i = 0; i < 6; i++) stem(t, parts, 0, 0, 0.26 + r() * 0.1, (i / 6) * 6.28 + r(), 0.09, 0x5c9c42, 0.016);
		} else if (model === "hops") {
			// a bine climbing its pole, the green cones hanging from it
			for (const side of [-1, 1]) parts.push({ g: new t.BoxGeometry(0.024, 0.65, 0.024), c: WOOD_DARK, p: [side * 0.16, 0.325, 0] });
			parts.push({ g: new t.BoxGeometry(0.36, 0.022, 0.022), c: WOOD, p: [0, 0.64, 0] }, { g: new t.CylinderGeometry(0.006, 0.006, 0.55, 4), c: 0x69734b, p: [0, 0.29, 0] });
			for (let i = 0; i < 6; i++) { const a = i * 2.1 + r(), y = 0.1 + i * 0.08; leaf(t, parts, [Math.cos(a) * 0.03, y, Math.sin(a) * 0.03], a, 0.11, green, 0.4); }
			for (let i = 0; i < 4; i++) { const a = i * 1.7 + r(); parts.push({ g: new t.ConeGeometry(0.035, 0.08, 6), c: color, p: [Math.cos(a) * 0.07, 0.24 + i * 0.09, Math.sin(a) * 0.07], r: [Math.PI, 0, 0] }); }
		} else if (model === "tomato") {
			// a plant tied to its stake, red fruit between the leaves
			parts.push({ g: new t.BoxGeometry(0.02, 0.6, 0.02), c: WOOD, p: [0, 0.3, 0] });
			for (let i = 0; i < 9; i++) leaf(t, parts, [0, 0.1 + i * 0.05, 0], i * 2.4 + r(), 0.18 - i * 0.008, i % 2 ? green : 0x5c9c42, 0.3);
			for (let i = 0; i < 6; i++) { const a = i * 2.1 + r(); parts.push({ g: fixed(t, new t.IcosahedronGeometry(0.042, 1)), c: color, p: [Math.cos(a) * 0.1, 0.14 + i * 0.065, Math.sin(a) * 0.1] }); }
		} else if (model === "mint") {
			// upright stems, their leaves in crossed pairs
			for (let i = 0; i < 6; i++) {
				const a = (i / 6) * 6.28 + r(), x = Math.cos(a) * 0.08, z = Math.sin(a) * 0.08, high = 0.22 + r() * 0.08;
				stem(t, parts, x, z, high, a, 0.03, 0x4a7a3a, 0.01);
				for (let k = 1; k < 5; k++) for (const side of [0, Math.PI]) leaf(t, parts, [x, (high * k) / 4, z], a + side + (k % 2) * 1.57, 0.09, k % 2 ? color : 0x6fb870, 0.3);
			}
		} else if (model === "woad" || model === "madder") {
			// woad: blue-green leaves round tall stems with a cloud of yellow blossom; madder: low whorls of leaves, the red root showing
			const wd = model === "woad";
			for (let i = 0; i < 7; i++) leaf(t, parts, [0, 0.03, 0], (i / 7) * 6.28 + r(), wd ? 0.22 : 0.15, wd ? 0x5a8a7a : 0x4f8a3a, wd ? 0.5 : 0.25);
			for (let i = 0; i < 4; i++) {
				const a = i * 1.57 + r(), high = wd ? 0.36 + r() * 0.08 : 0.2 + r() * 0.05, tip = stem(t, parts, Math.cos(a) * 0.05, Math.sin(a) * 0.05, high, a, 0.05, wd ? 0x6a9a5a : 0x5a8a44, 0.009);
				if (wd) for (let k = 0; k < 6; k++) parts.push({ g: fixed(t, new t.IcosahedronGeometry(0.018, 0)), c: color, p: [tip[0] + (r() - 0.5) * 0.09, tip[1] + (r() - 0.6) * 0.07, tip[2] + (r() - 0.5) * 0.09] });
				else for (let k = 1; k < 4; k++) for (let q = 0; q < 4; q++) leaf(t, parts, [tip[0], (high * k) / 3.3, tip[2]], q * 1.57 + k * 0.7, 0.07, 0x6aa04e, 0.2);
			}
			if (!wd) for (let i = 0; i < 3; i++) parts.push({ g: fixed(t, new t.ConeGeometry(0.018, 0.12, 5)), c: color, p: [Math.cos(i * 2.1) * 0.1, 0.02, Math.sin(i * 2.1) * 0.1], r: [Math.PI / 2, i * 2.1, 0] });
		} else if (model === "chives") {
			// a tuft of thin tubes, round heads of blossom on some
			for (let i = 0; i < 22; i++) {
				const a = i * 2.4, k = Math.sqrt(i / 22) * 0.09, tip = stem(t, parts, Math.cos(a) * k, Math.sin(a) * k, 0.24 + r() * 0.1, a, 0.05, i % 3 ? 0x4f9a48 : 0x3f8440, 0.007);
				if (i % 4 === 0) parts.push({ g: fixed(t, new t.IcosahedronGeometry(0.032, 1)), c: color, p: tip });
			}
		} else if (model === "chamomile") {
			// thin stems with little daisies
			for (let i = 0; i < 7; i++) { const a = (i / 7) * 6.28 + r(), tip = stem(t, parts, Math.cos(a) * 0.07, Math.sin(a) * 0.07, 0.2 + r() * 0.12, a, 0.05, 0x6fa04a, 0.007); blossom(t, parts, tip, 0.034, color, r() * 6.28, 0xf0c020); }
		} else if (model === "rose") {
			for (let i = 0; i < 5; i++) { const a = (i / 5) * 6.28 + r(); leaf(t, parts, [0, 0.1 + r() * 0.15, 0], a, 0.15, 0x3f7d3a); }
			for (let i = 0; i < 3; i++) {
				const tip = stem(t, parts, (i - 1) * 0.08, r() * 0.1 - 0.05, 0.3 + r() * 0.12, r() * 6.28, 0.05, 0x3f7d3a, 0.02);
				parts.push({ g: new t.IcosahedronGeometry(0.075, 1), c: color, p: tip, s: [1, 0.85, 1] });
				parts.push({ g: new t.IcosahedronGeometry(0.04, 0), c: 0xffffff, p: [tip[0], tip[1] + 0.05, tip[2]] });
			}
		} else if (model === "mist") {
			const count = modelLevel() === "near" ? 14 : 8;
			for (let i = 0; i < count; i++) {
				const angle = i * 2.4, radius = 0.04 + (i % 3) * 0.035;
				const tip = stem(t, parts, Math.cos(angle) * radius, Math.sin(angle) * radius, 0.25 + r() * 0.14, angle, 0.025, 0x7fa89a, 0.007);
				parts.push({ g: modelLevel() === "far" ? fixed(t, new t.OctahedronGeometry(0.026, 0)) : new t.IcosahedronGeometry(0.021, 0), c: color, p: tip });
			}
			leaf(t, parts, [0, 0.05, 0], 1, 0.16, 0x7fa89a); leaf(t, parts, [0, 0.05, 0], 4, 0.16, 0x7fa89a);
		} else {
			for (let i = 0; i < 3; i++) {
				const tip = stem(t, parts, (i - 1) * 0.08, r() * 0.12 - 0.06, 0.26 + r() * 0.12, r() * 6.28, 0.05, green);
				blossom(t, parts, tip, 0.06, color, r() * 6.28);
			}
			for (let i = 0; i < 4; i++) leaf(t, parts, [0, 0.03, 0], (i / 4) * 6.28 + r(), 0.16, green);
		}
		return merge(t, parts, `crop:${model}:${stage}`);
	});
}

/** What stands on a field: its form, by the crop (world.fields.crops[].model). */
export type FieldModel = "grain" | "tuber" | "beet" | "flax" | "pea" | "bean" | "maize" | "sunflower" | "rape" | "pumpkin" | "clover";
/** A field's crop w×d in rows along x: `grown` 0.4 for young plants, 1 ripe; `color` its colour then, `limp` when it stands too long. */
/** The taller and the creeping crops of a field: maize with its cobs, sunflowers, rape in bloom, pumpkins on their vines, a carpet of clover. */
function tallCrop(t: T, model: FieldModel, w: number, d: number, grown: number, color: number, limp: boolean, r: () => number): Part[] {
	const parts: Part[] = [], ripe = grown === 1, green = limp ? 0x8a7a44 : 0x4f8f34, near = modelLevel() === "near";
	const each = model === "clover" ? 5 : model === "rape" ? 4 : model === "pumpkin" ? 1 : 2, rows = model === "pumpkin" ? d : d * (model === "clover" ? 4 : 2);
	for (let row = 0; row < rows; row++) for (let i = 0; i < w * each; i++) {
		const x = -w / 2 + ((i + 0.5) / (w * each)) * w + (r() - 0.5) * 0.08, z = -d / 2 + ((row + 0.5) / rows) * d + (r() - 0.5) * 0.08, turn = r() * 6.28;
		if (model === "maize" || model === "sunflower") {
			const high = (model === "maize" ? 0.95 : 0.9) * grown * (0.88 + r() * 0.2), tip = stem(t, parts, x, z, high, turn, limp ? 0.2 : 0.02, green, 0.018);
			for (let k = 0; k < 4; k++) leaf(t, parts, [x, high * (0.18 + k * 0.17), z], turn + k * 1.9, (model === "maize" ? 0.3 : 0.2) * (0.5 + grown / 2), green, limp ? 0.1 : 0.5);
			if (ripe && model === "maize") {
				parts.push({ g: fixed(t, new t.CylinderGeometry(0.03, 0.036, 0.17, 7)), c: limp ? 0xa08a50 : color, p: [x + Math.cos(turn) * 0.045, high * 0.52, z + Math.sin(turn) * 0.045], r: [0, 0, -0.25 * Math.cos(turn)] }, { g: fixed(t, new t.ConeGeometry(0.035, 0.14, 5)), c: 0xc8b070, p: [tip[0], tip[1] + 0.05, tip[2]] });
				if (near) for (let k = 0; k < 3; k++) parts.push({ g: new t.ConeGeometry(0.008, 0.12, 3), c: 0xd8c488, p: [tip[0] + Math.cos(k * 2.1) * 0.03, tip[1] + 0.05, tip[2] + Math.sin(k * 2.1) * 0.03], r: [Math.sin(k * 2.1) * 0.5, 0, -Math.cos(k * 2.1) * 0.5] });
			}
			if (ripe && model === "sunflower") {
				const petals = near ? 12 : 7;
				parts.push({ g: fixed(t, new t.CylinderGeometry(0.062, 0.062, 0.022, 10)), c: 0x5a3a1c, p: [tip[0], tip[1], tip[2] + 0.02], r: [limp ? 2.4 : 1.15, 0, 0] });
				for (let k = 0; k < petals; k++) { const a = (k / petals) * 6.28, q = Math.cos(limp ? 2.4 : 1.15), v = Math.sin(limp ? 2.4 : 1.15); parts.push({ g: new t.IcosahedronGeometry(0.032, 0), c: limp ? 0xa88a3a : color, p: [tip[0] + Math.cos(a) * 0.088, tip[1] + Math.sin(a) * 0.088 * v, tip[2] + 0.012 - Math.sin(a) * 0.088 * q], s: [0.75, 0.75, 0.3] }); }
			}
		} else if (model === "rape") {
			const high = 0.52 * grown * (0.85 + r() * 0.3), tip = stem(t, parts, x, z, high, turn, limp ? 0.16 : 0.04, green, 0.011);
			leaf(t, parts, [x, high * 0.3, z], turn, 0.14, green, 0.5); leaf(t, parts, [x, high * 0.55, z], turn + 2.6, 0.11, green, 0.5);
			if (ripe) for (let k = 0; k < (near ? 6 : 3); k++) parts.push({ g: new t.IcosahedronGeometry(0.019, 0), c: limp ? 0x9a8a4a : color, p: [tip[0] + Math.cos(k * 1.3) * 0.03, tip[1] - k * 0.014, tip[2] + Math.sin(k * 1.3) * 0.03] });
		} else if (model === "pumpkin") {
			for (let k = 0; k < 7; k++) { const a = turn + k * 0.9, o = 0.12 + (k % 3) * 0.13; leaf(t, parts, [x + Math.cos(a) * o * grown, 0.05, z + Math.sin(a) * o * grown], a, 0.22 * grown, green, limp ? 0.05 : 0.5); }
			if (ripe) { const c = limp ? 0x8a6a3a : color; for (let k = 0; k < (near ? 6 : 4); k++) { const a = (k / (near ? 6 : 4)) * 3.14; parts.push({ g: fixed(t, new t.IcosahedronGeometry(0.125, 1)), c, p: [x, 0.11, z], s: [0.62, 0.84, 1.12], r: [0, a, 0] }); } parts.push({ g: new t.CylinderGeometry(0.014, 0.02, 0.07, 5), c: 0x5a6a2a, p: [x, 0.235, z], r: [0.2, 0, 0.2] }); }
		} else {
			const high = 0.24 * grown * (0.8 + r() * 0.4), tip = stem(t, parts, x, z, high, turn, limp ? 0.1 : 0.03, green, 0.008);
			for (let k = 0; k < 3; k++) leaf(t, parts, [x, high * 0.55, z], turn + k * 2.1, 0.09, green, 0.4);
			if (ripe && (i + row) % 2 === 0) parts.push({ g: new t.IcosahedronGeometry(0.027, near ? 1 : 0), c: limp ? 0x9a8a6a : color, p: [tip[0], tip[1] + 0.015, tip[2]], s: [0.85, 1.35, 0.85] });
		}
	}
	return parts;
}
export function fieldCropGeometry(t: T, model: FieldModel, w: number, d: number, grown: number, color: number, limp: boolean): Geo {
	return cached(`field:${model}:${w}:${d}:${grown}:${color}:${limp}`, () => {
		const r = rand(`field:${model}:${w}:${d}`), parts: Part[] = [], rows = Math.max(2, d * 2), each = model === "grain" || model === "flax" ? 6 : 3;
		if (model === "maize" || model === "sunflower" || model === "rape" || model === "pumpkin" || model === "clover") return merge(t, tallCrop(t, model, w, d, grown, color, limp, r), `field:${model}`);
		const pods = model === "pea" || model === "bean", c = grown < 1 || (pods && !limp) ? 0x5f9a3a : color, high = (model === "grain" ? 0.5 : model === "flax" ? 0.46 : model === "pea" ? 0.4 : model === "bean" ? 0.34 : 0.26) * grown;
		for (let row = 0; row < rows; row++) for (let i = 0; i < w * each; i++) {
			const x = -w / 2 + ((i + 0.5) / (w * each)) * w + (r() - 0.5) * 0.05, z = -d / 2 + ((row + 0.5) / rows) * d + (r() - 0.5) * 0.06;
			if (model === "grain" || model === "flax") {
				const tip = stem(t, parts, x, z, high * (0.85 + r() * 0.3), r() * 6.28, limp ? 0.16 : 0.04, c, 0.012);
				if (grown === 1 && model === "grain") parts.push({ g: new t.IcosahedronGeometry(0.03, 0), c, p: tip, s: [0.8, 2, 0.8] });
				if (grown === 1 && model === "flax") {
					if (modelLevel() === "near") blossom(t, parts, tip, 0.022, limp ? c : 0x6f8fe0, r() * Math.PI * 2);
					else parts.push({ g: new t.IcosahedronGeometry(0.03, 0), c: limp ? c : 0x6f8fe0, p: tip });
				}
				if (grown === 1 && model === "grain" && modelLevel() === "near") for (const side of [-1, 1]) parts.push({ g: new t.BoxGeometry(0.006, 0.07, 0.005), c: 0xe4c26e, p: [tip[0] + side * 0.018, tip[1] + 0.035, tip[2]], r: [0, 0, side * -0.4] });
			} else {
				for (let k = 0; k < 4; k++) leaf(t, parts, [x, 0.01, z], (k / 4) * 6.28 + r(), (pods ? 0.2 : high * 1.1), c, limp ? 0.1 : 0.8);
				if (pods) {
					// a stem with leaves up it (the pea at a twig), ripe with its pods hanging down
					const tip = stem(t, parts, x, z, high, r() * 6.28, limp ? 0.12 : 0.03, model === "pea" ? 0x8a6a44 : c, 0.01);
					for (let k = 0; k < 3; k++) leaf(t, parts, [x, high * (0.4 + k * 0.25), z], k * 2.1 + r(), 0.13, c, limp ? 0.1 : 0.4);
					if (grown === 1) for (let k = 0; k < 3; k++) { const a = k * 2.1 + r(); parts.push({ g: fixed(t, new t.IcosahedronGeometry(0.03, 0)), c: color, p: [tip[0] + Math.cos(a) * 0.05, high * (0.45 + k * 0.17), tip[2] + Math.sin(a) * 0.05], s: [0.5, 1.9, 0.5] }); }
				}
				if (model === "beet" && grown === 1) parts.push({ g: new t.IcosahedronGeometry(0.06, 0), c: 0xb8486a, p: [x, 0.03, z] });
			}
		}
		return merge(t, parts, `field:${model}`);
	});
}

// ---- buildings ----

/** A plank hut w×d on a stone plinth: corner posts, a straw gable roof with a ridge beam, a door and a window towards +z,
 *  a stone chimney, a stack of firewood beside it. About 1.7 units high for 2×2. */
export function hut(t: T, w: number, d: number, wall: number, variant: number): Geo {
	return cached(`hut:${w}x${d}:${wall}:${variant}`, () => {
		const r = rand(`hut:${variant}`), parts: Part[] = [], ww = w * 0.8, dd = d * 0.78, wh = 0.72, roofC = THATCH[variant % 3]!;
		parts.push({ g: new t.BoxGeometry(w * 0.9, 0.12, d * 0.9), c: STONE, p: [0, 0.06, 0] });
		parts.push({ g: new t.BoxGeometry(ww, wh, dd), c: wall, p: [0, 0.12 + wh / 2, 0] });
		// planks: a darker strip every so often around the walls
		for (let i = 1; i < 4; i++) parts.push({ g: new t.BoxGeometry(ww + 0.02, 0.03, dd + 0.02), c: WOOD_DARK, p: [0, 0.12 + (wh * i) / 4, 0] });
		for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) parts.push({ g: new t.BoxGeometry(0.11, wh + 0.06, 0.11), c: WOOD_DARK, p: [sx * ww / 2, 0.12 + wh / 2 + 0.03, sz * dd / 2] });
		// the gables (a triangle, extruded along x) and the two roof planes over them, the ridge along x
		const rise = 0.5, top = 0.12 + wh;
		const tri = new t.Shape(); tri.moveTo(-dd / 2, 0); tri.lineTo(dd / 2, 0); tri.lineTo(0, rise); tri.closePath();
		parts.push({ g: new t.ExtrudeGeometry(tri, { depth: ww, bevelEnabled: false }), c: wall, p: [-ww / 2, top, 0], r: [0, Math.PI / 2, 0] });
		const slope = Math.atan2(rise, dd / 2), len = Math.hypot(rise, dd / 2) + 0.16;
		for (const side of [-1, 1]) {
			parts.push({ g: new t.BoxGeometry(w * 0.98, 0.07, len), c: roofC, p: [0, top + rise / 2 + 0.04, side * (dd / 4 + 0.04)], r: [side * slope, 0, 0] });
			// v2: the thatch's eave as a darker, thicker edge
			parts.push({ g: new t.BoxGeometry(w * 1.0, 0.1, 0.07), c: WOOD_DARK, p: [0, top + rise / 2 + 0.02 - (len / 2) * Math.sin(slope), side * (dd / 4 + 0.04 + (len / 2) * Math.cos(slope))], r: [side * slope, 0, 0] });
		}
		parts.push({ g: new t.BoxGeometry(w * 1.0, 0.08, 0.1), c: WOOD_DARK, p: [0, top + rise + 0.05, 0] });
		// door and window on the front (+z), the chimney on one side of the ridge
		const front = dd / 2 + 0.015;
		parts.push({ g: new t.BoxGeometry(0.3, 0.48, 0.04), c: 0x3a2a18, p: [w > 1.5 ? -0.25 : 0, 0.12 + 0.24, front] });
		if (w > 1.5) {
			parts.push({ g: new t.BoxGeometry(0.28, 0.24, 0.04), c: WOOD_DARK, p: [0.35, 0.12 + 0.44, front] });
			parts.push({ g: new t.BoxGeometry(0.2, 0.16, 0.05), c: LAMP, p: [0.35, 0.12 + 0.44, front] }); // lamplight
		}
		const cx = (variant % 2 ? 1 : -1) * ww * 0.28;
		parts.push({ g: new t.BoxGeometry(0.16, 0.5, 0.16), c: STONE_DARK, p: [cx, top + rise * 0.55 + 0.2, -dd * 0.18] });
		// firewood stacked against the left wall
		for (let i = 0; i < 5; i++) parts.push({ g: new t.CylinderGeometry(0.045, 0.045, 0.34, 6), c: i % 2 ? BARK : WOOD, p: [-ww / 2 - 0.08, 0.17 + Math.floor(i / 3) * 0.08, -0.15 + (i % 3) * 0.1 + (i >= 3 ? 0.05 : 0)], r: [Math.PI / 2, 0, 0] });
		void r;
		return merge(t, parts, `hut:${variant}`);
	});
}

/** The rain barrel: staves, two iron hoops, rainwater at the top, on a flat stone. */
export function barrel(t: T, detailed = false): Geo {
	if (detailed) return cached("barrel:near", () => {
		const parts: Part[] = [
			{ g: new t.CylinderGeometry(0.36, 0.38, 0.08, 12), c: STONE, p: [0, 0.04, 0] },
			{ g: new t.CylinderGeometry(0.24, 0.24, 0.02, 24), c: 0x3d7fa0, p: [0, 0.68, 0] },
		];
		for (let i = 0; i < 20; i++) {
			const angle = i * Math.PI * 2 / 20;
			parts.push({ g: new t.BoxGeometry(0.077, 0.61, 0.035), c: i % 2 ? WOOD : WOOD_DARK, p: [Math.sin(angle) * 0.25, 0.39, Math.cos(angle) * 0.25], r: [0, angle, 0] });
		}
		for (const y of [0.22, 0.58]) {
			parts.push({ g: new t.TorusGeometry(0.272, 0.027, 6, 32), c: 0x44464a, p: [0, y, 0], r: [Math.PI / 2, 0, 0] });
			for (let i = 0; i < 8; i++) {
				const angle = i * Math.PI / 4;
				parts.push({ g: new t.IcosahedronGeometry(0.013, 0), c: 0x89909a, p: [Math.sin(angle) * 0.297, y, Math.cos(angle) * 0.297] });
			}
		}
		return merge(t, parts, "barrel:near");
	});
	return cached("barrel", () => modelLevel() === "near" ? barrel(t, true) : merge(t, [
		{ g: new t.CylinderGeometry(0.36, 0.38, 0.08, 8), c: STONE, p: [0, 0.04, 0] },
		{ g: new t.CylinderGeometry(0.27, 0.24, 0.62, 12), c: WOOD, p: [0, 0.39, 0] },
		{ g: new t.TorusGeometry(0.265, 0.025, 4, 14), c: 0x44464a, p: [0, 0.22, 0], r: [Math.PI / 2, 0, 0] },
		{ g: new t.TorusGeometry(0.275, 0.025, 4, 14), c: 0x44464a, p: [0, 0.58, 0], r: [Math.PI / 2, 0, 0] },
		{ g: new t.CylinderGeometry(0.24, 0.24, 0.02, 12), c: 0x3d7fa0, p: [0, 0.68, 0] },
	], "barrel"));
}

/** The hive: a straw skep of coiled rings on a stand of two driftwood boards, its entrance dark at the foot, a few bees
 *  about it. About 0.8 high. */
function hive(t: T): Geo {
	return cached("hive", () => {
		const straw = 0xd8a83a, parts: Part[] = [
			{ g: new t.BoxGeometry(0.6, 0.06, 0.6), c: WOOD_DARK, p: [0, 0.3, 0] },
			...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sz]) => ({ g: new t.BoxGeometry(0.06, 0.3, 0.06), c: WOOD_DARK, p: [sx! * 0.24, 0.15, sz! * 0.24] as V3 })),
			{ g: new t.SphereGeometry(0.27, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), c: straw, p: [0, 0.42, 0], s: [1, 1.45, 1] },
			{ g: new t.CylinderGeometry(0.27, 0.27, 0.1, 12), c: straw, p: [0, 0.38, 0] },
			{ g: new t.BoxGeometry(0.1, 0.06, 0.04), c: 0x2a1a10, p: [0, 0.37, 0.265] },
		];
		for (const [y, r] of [[0.48, 0.265], [0.6, 0.235], [0.71, 0.17]] as const) parts.push({ g: new t.TorusGeometry(r, 0.018, 4, 16), c: 0xa87a22, p: [0, y, 0], r: [Math.PI / 2, 0, 0] });
		for (const [x, y, z] of [[0.32, 0.62, 0.1], [-0.25, 0.75, 0.22], [0.12, 0.88, -0.2]] as const) parts.push({ g: new t.IcosahedronGeometry(0.025, 0), c: 0xe8b830, p: [x, y, z] });
		return merge(t, parts, "hive");
	});
}

/** The scarecrow: a driftwood post and crossbar in a patched shirt, a straw head under a wide hat, straw sticking out
 *  of the sleeves, on a little mound. About 1.3 units high. */
function scarecrow(t: T, variant: number): Geo {
	return cached(`scarecrow:${variant}`, () => {
		const shirt = [0x8a4a3a, 0x4a6a8a, 0x6a7a3a][variant % 3]!, straw = 0xd8b45a, parts: Part[] = [
			{ g: new t.CylinderGeometry(0.22, 0.3, 0.1, 8), c: 0x6b5236, p: [0, 0.05, 0] },
			{ g: new t.BoxGeometry(0.07, 1.05, 0.07), c: WOOD_DARK, p: [0, 0.55, 0] },
			{ g: new t.BoxGeometry(0.78, 0.06, 0.06), c: WOOD_DARK, p: [0, 0.82, 0] },
			{ g: new t.BoxGeometry(0.3, 0.36, 0.18), c: shirt, p: [0, 0.74, 0], r: [0, 0, 0.04] },
			{ g: new t.BoxGeometry(0.62, 0.12, 0.13), c: shirt, p: [0, 0.84, 0] },
			{ g: new t.BoxGeometry(0.1, 0.06, 0.19), c: 0xc8a050, p: [0.06, 0.66, 0.0] }, // a patch
			{ g: new t.ConeGeometry(0.06, 0.16, 5), c: straw, p: [0.39, 0.82, 0], r: [0, 0, -Math.PI / 2] },
			{ g: new t.ConeGeometry(0.06, 0.16, 5), c: straw, p: [-0.39, 0.82, 0], r: [0, 0, Math.PI / 2] },
			{ g: new t.ConeGeometry(0.1, 0.14, 6), c: straw, p: [0, 0.52, 0], r: [Math.PI, 0, 0] }, // straw from the shirt's hem
			{ g: new t.IcosahedronGeometry(0.14, 0), c: straw, p: [0, 1.05, 0] },
			{ g: new t.BoxGeometry(0.035, 0.035, 0.02), c: 0x2a2018, p: [-0.05, 1.07, 0.13] },
			{ g: new t.BoxGeometry(0.035, 0.035, 0.02), c: 0x2a2018, p: [0.05, 1.07, 0.13] },
			{ g: new t.CylinderGeometry(0.26, 0.26, 0.03, 9), c: 0x7a5a30, p: [0, 1.16, 0], r: [0.12, 0, 0.05] },
			{ g: new t.ConeGeometry(0.13, 0.2, 7), c: 0x7a5a30, p: [0, 1.27, 0], r: [0.12, 0, 0.05] },
		];
		return merge(t, parts, `scarecrow:${variant}`);
	});
}

/** The windmill: a tapering eight-sided tower of planks on a stone plinth, a thatched cap, and four linen sails on a hub
 *  towards +z (one turned a little per variant), a door at the foot. About 2.6 units high. */
function windmill(t: T, variant: number): Geo {
	return cached(`windmill:${variant}`, () => {
		const LINEN = 0xe8e0cc, parts: Part[] = [
			{ g: new t.CylinderGeometry(0.85, 0.9, 0.14, 8), c: STONE, p: [0, 0.07, 0] },
			{ g: new t.CylinderGeometry(0.42, 0.7, 1.6, 8), c: WOOD, p: [0, 0.94, 0] },
			{ g: new t.CylinderGeometry(0.6, 0.6, 0.05, 8), c: WOOD_DARK, p: [0, 0.6, 0] },
			{ g: new t.CylinderGeometry(0.5, 0.5, 0.05, 8), c: WOOD_DARK, p: [0, 1.2, 0] },
			{ g: new t.ConeGeometry(0.58, 0.55, 8), c: THATCH[variant % 3]!, p: [0, 2.0, 0] },
			{ g: new t.BoxGeometry(0.28, 0.46, 0.06), c: 0x3a2a18, p: [0, 0.37, 0.66], r: [-0.12, 0, 0] },
			{ g: new t.CylinderGeometry(0.07, 0.07, 0.36, 6), c: WOOD_DARK, p: [0, 1.85, 0.5], r: [Math.PI / 2, 0, 0] },
		];
		const turn = (variant * Math.PI) / 7;
		for (let i = 0; i < 4; i++) {
			const a = turn + (i * Math.PI) / 2, cx = Math.cos(a), cy = Math.sin(a), y = 1.85, z = 0.7;
			parts.push({ g: new t.BoxGeometry(0.05, 1.05, 0.04), c: WOOD_DARK, p: [-cy * 0.52, y + cx * 0.52, z], r: [0, 0, a] }); // the stock
			parts.push({ g: new t.BoxGeometry(0.24, 0.8, 0.02), c: LINEN, p: [-cy * 0.6 + cx * 0.13, y + cx * 0.6 + cy * 0.13, z + 0.02], r: [0, 0, a] }); // the sail
		}
		return merge(t, parts, `windmill:${variant}`);
	});
}

/** The bakery: a squat stone house with a plank roof, and beside it the round clay oven with its mouth and chimney.
 *  About 1.5 units high for 2×2. */
function bakery(t: T, w: number, d: number, variant: number): Geo {
	return cached(`bakery:${w}x${d}:${variant}`, () => {
		const CLAY = 0xb0604a, ww = w * 0.55, dd = d * 0.75, wh = 0.62, parts: Part[] = [
			{ g: new t.BoxGeometry(w * 0.92, 0.1, d * 0.9), c: STONE, p: [0, 0.05, 0] },
			{ g: new t.BoxGeometry(ww, wh, dd), c: STONE_DARK, p: [-w * 0.18, 0.1 + wh / 2, 0] },
			{ g: new t.BoxGeometry(ww + 0.16, 0.08, dd + 0.16), c: WOOD_DARK, p: [-w * 0.18, 0.1 + wh + 0.04, 0], r: [0, 0, 0.12] },
			{ g: new t.BoxGeometry(0.26, 0.42, 0.04), c: 0x3a2a18, p: [-w * 0.18, 0.1 + 0.21, dd / 2 + 0.015] },
			{ g: new t.SphereGeometry(0.42, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2), c: CLAY, p: [w * 0.27, 0.1, 0.05] },
			{ g: new t.BoxGeometry(0.2, 0.16, 0.06), c: 0x2a1a10, p: [w * 0.27, 0.18, 0.46] },
			{ g: new t.BoxGeometry(0.14, 0.12, 0.05), c: 0xf2a04a, p: [w * 0.27, 0.17, 0.47] }, // embers
			{ g: new t.CylinderGeometry(0.07, 0.09, 0.4, 6), c: STONE_DARK, p: [w * 0.27, 0.62, -0.1] },
		];
		for (let i = 0; i < 3; i++) parts.push({ g: new t.CylinderGeometry(0.04, 0.04, 0.3, 6), c: i % 2 ? BARK : WOOD, p: [w * 0.27 + (i - 1) * 0.09, 0.14, -0.42], r: [0, 0, Math.PI / 2] });
		return merge(t, parts, `bakery:${variant}`);
	});
}

/** A hen, small, facing +z, at a place: body, tail, head, red comb. */
function henParts(t: T, x: number, z: number, turn: number): Part[] {
	const c = Math.cos(turn), s = Math.sin(turn), at = (dx: number, y: number, dz: number): V3 => [x + dx * c + dz * s, y, z - dx * s + dz * c];
	return [
		{ g: new t.IcosahedronGeometry(0.11, 0), c: 0xb0703a, p: at(0, 0.12, 0), s: [1, 0.9, 1.3] },
		{ g: new t.ConeGeometry(0.06, 0.12, 4), c: 0x6e3e1a, p: at(0, 0.2, -0.12), r: [-0.8, turn, 0] },
		{ g: new t.IcosahedronGeometry(0.065, 0), c: 0xb0703a, p: at(0, 0.24, 0.1) },
		{ g: new t.BoxGeometry(0.02, 0.05, 0.06), c: 0xd83a2a, p: at(0, 0.31, 0.1) },
	];
}

/** A model's parts turned by `turn` about the vertical, made `size` as large and put at a place. */
function turnedParts(t: T, parts: Part[], x: number, z: number, turn: number, size = 1): Part[] {
	const about = new t.Quaternion().setFromAxisAngle(new t.Vector3(0, 1, 0), turn);
	return parts.map((part) => {
		const p = new t.Vector3(...(part.p ?? [0, 0, 0])).multiplyScalar(size).applyQuaternion(about), e = new t.Euler().setFromQuaternion(about.clone().multiply(new t.Quaternion().setFromEuler(new t.Euler(...(part.r ?? [0, 0, 0]))))), s = part.s ?? [1, 1, 1];
		return { ...part, p: [p.x + x, p.y, p.z + z], r: [e.x, e.y, e.z], s: [s[0] * size, s[1] * size, s[2] * size] };
	});
}
/** Where the animals of a pen stand, in parts of its half, and how each is turned: clear of the shelter, the trough and each other. */
const PEN_SPOTS: ReadonlyArray<readonly [number, number, number]> = [[0.1, 0.02, 0.15], [0.56, -0.56, Math.PI - 0.3], [-0.52, 0.24, 0.3], [-0.3, 0.68, -0.15], [0.62, 0.3, Math.PI + 0.4], [0.02, -0.66, -0.2], [0.12, 0.36, Math.PI], [-0.72, 0.56, 1.3]];

/** The hen house w×1: a little plank shed on legs, a pent roof, a ramp to its hatch towards +z, and hens about it (none while it is empty). */
function coop(t: T, w: number, variant: number, hens: number, chicks: number): Geo {
	return cached(`coop:${w}:${variant}:${hens}:${chicks}`, () => {
		const ww = w * 0.55, parts: Part[] = [
			...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sz]) => ({ g: new t.BoxGeometry(0.06, 0.22, 0.06), c: WOOD_DARK, p: [-w * 0.18 + sx! * ww * 0.45, 0.11, sz! * 0.25] as V3 })),
			{ g: new t.BoxGeometry(ww, 0.4, 0.6), c: WOOD, p: [-w * 0.18, 0.42, 0] },
			{ g: new t.BoxGeometry(ww + 0.14, 0.05, 0.74), c: THATCH[variant % 3]!, p: [-w * 0.18, 0.66, 0], r: [0.22, 0, 0] },
			{ g: new t.BoxGeometry(0.14, 0.14, 0.03), c: 0x2a1a10, p: [-w * 0.18, 0.4, 0.31] },
			{ g: new t.BoxGeometry(0.14, 0.03, 0.42), c: WOOD_DARK, p: [-w * 0.18, 0.18, 0.48], r: [0.55, 0, 0] },
		];
		const r = rand(`coop:${variant}`);
		// each at a place of its own beside the house, so that one can count them
		for (let i = 0; i < Math.min(12, hens + chicks); i++) parts.push(...turnedParts(t, henParts(t, 0, 0, 0), w * (0.17 + (i % 3) * 0.14) + (r() - 0.5) * 0.06, [-0.3, 0.26, -0.02, 0.5][Math.floor(i / 3)]! + (r() - 0.5) * 0.08, r() * Math.PI * 2, i < hens ? 1 : 0.55));
		return merge(t, parts, `coop:${variant}`);
	});
}

/** The pen w×d: a driftwood fence of posts and two rails, a trough, a little shelter in a corner, and its animals: a
 *  sheep, a goat, a cow, a pig, ducks by a puddle, geese and others, as many as live in it (none while it is empty), the
 *  young ones smaller. Without a number: one large animal, two fowl or three rabbits. */
function pen(t: T, w: number, d: number, variant: number, herd: string | undefined, count?: number, young = 0): Geo {
	return cached(`pen:${w}x${d}:${variant}:${herd ?? ""}:${count ?? ""}:${young}`, () => {
		const ww = w * 0.92, dd = d * 0.92, parts: Part[] = [];
		const posts = (n: number) => Array.from({ length: n + 1 }, (_, i) => i / n - 0.5);
		for (const f of posts(Math.round(w * 2))) for (const sz of [-1, 1]) parts.push({ g: new t.BoxGeometry(0.07, 0.42, 0.07), c: WOOD_DARK, p: [f * ww, 0.21, (sz * dd) / 2] });
		for (const f of posts(Math.round(d * 2))) for (const sx of [-1, 1]) parts.push({ g: new t.BoxGeometry(0.07, 0.42, 0.07), c: WOOD_DARK, p: [(sx * ww) / 2, 0.21, f * dd] });
		for (const y of [0.16, 0.33]) {
			for (const sz of [-1, 1]) parts.push({ g: new t.BoxGeometry(ww, 0.04, 0.04), c: WOOD, p: [0, y, (sz * dd) / 2] });
			for (const sx of [-1, 1]) parts.push({ g: new t.BoxGeometry(0.04, 0.04, dd), c: WOOD, p: [(sx * ww) / 2, y, 0] });
		}
		parts.push({ g: new t.BoxGeometry(0.5, 0.12, 0.18), c: WOOD_DARK, p: [ww * 0.2, 0.06, dd * 0.32] }); // the trough
		parts.push({ g: new t.BoxGeometry(0.7, 0.45, 0.6), c: WOOD, p: [-ww * 0.3, 0.23, -dd * 0.3] });  // the shelter
		parts.push({ g: new t.BoxGeometry(0.82, 0.05, 0.74), c: THATCH[variant % 3]!, p: [-ww * 0.3, 0.5, -dd * 0.3], r: [0.2, 0, 0] });
		/** Animal `i` of the herd at the middle, its head towards +x. */
		const one = (i: number): Part[] => {
			const beast: Part[] = [];
			const four = (fur: number, legs: number, head: number, x: number, horns: boolean) => {
				beast.push({ g: new t.IcosahedronGeometry(0.2, 0), c: fur, p: [x, 0.28, 0], s: [1.3, 0.9, 1] });
				beast.push({ g: new t.IcosahedronGeometry(0.09, 0), c: head, p: [x + 0.27, 0.34, 0] });
				if (modelLevel() === "near") {
					for (const side of [-1, 1]) beast.push({ g: new t.IcosahedronGeometry(0.012, 0), c: 0x171410, p: [x + 0.32, 0.36, side * 0.066] });
					if (herd === "schaf") for (let i = 0; i < 6; i++) beast.push({ g: new t.IcosahedronGeometry(0.065, 0), c: i % 2 ? fur : 0xf0ece0, p: [x - 0.13 + (i % 3) * 0.13, 0.4, i < 3 ? -0.08 : 0.08] });
					if (herd === "rind") for (const side of [-1, 1]) beast.push({ g: new t.IcosahedronGeometry(0.085, 0), c: 0xe5d9bc, p: [x - 0.04, 0.29, side * 0.17], s: [1.4, 1, 0.25] });
				}
				if (horns) for (const dz of [-0.04, 0.04]) beast.push({ g: new t.ConeGeometry(0.02, 0.12, 4), c: 0x5e5240, p: [x + 0.24, 0.46, dz], r: [0, 0, 0.5] });
				for (const [dx, dz] of [[-0.12, -0.08], [-0.12, 0.08], [0.14, -0.08], [0.14, 0.08]] as const) beast.push({ g: new t.BoxGeometry(0.04, 0.16, 0.04), c: legs, p: [x + dx, 0.08, dz] });
			};
			const fowl = (body: number, head: number, x: number, z: number, neck: number) => {
				beast.push({ g: new t.IcosahedronGeometry(0.1, 0), c: body, p: [x, 0.1, z], s: [1.4, 0.9, 1] });
				beast.push({ g: new t.BoxGeometry(0.04, neck, 0.04), c: body, p: [x + 0.11, 0.12 + neck / 2, z] });
				beast.push({ g: new t.IcosahedronGeometry(0.05, 0), c: head, p: [x + 0.12, 0.14 + neck, z] });
				beast.push({ g: new t.BoxGeometry(0.06, 0.02, 0.03), c: 0xe8902c, p: [x + 0.18, 0.14 + neck, z] });
				if (modelLevel() === "near") for (const side of [-1, 1]) beast.push({ g: new t.IcosahedronGeometry(0.008, 0), c: 0x171410, p: [x + 0.145, 0.15 + neck, z + side * 0.036] }, { g: new t.BoxGeometry(0.018, 0.045, 0.026), c: 0xd99a38, p: [x, 0.023, z + side * 0.03] });
			};
			if (herd === "schaf") four([0xe8e4d8, 0xd8d0c0, 0xf0ece0][variant % 3]!, 0x3a3430, 0x3a3430, 0, false);
			if (herd === "ziege") four(0xa89a80, 0x5e5240, 0xa89a80, 0, true);
			if (herd === "rind") four(0x7a5a3a, 0x4a3522, 0x7a5a3a, 0, true);
			if (herd === "schwein") four(0xe8a0a0, 0xb06a6e, 0xf0b0ac, 0, false);
			if (herd === "lama" || herd === "pferd" || herd === "esel") {
				// a taller animal: the body on long legs, a neck leaning forward, the head with its ears, mane and tail
				const k = herd === "pferd" ? 1.2 : herd === "esel" ? 0.95 : 1, x = 0, up = (herd === "lama" ? 0.5 : 0.34) * k;
				const [fur, mane, leg] = herd === "lama" ? [[0xc89a68, 0xf0e4cc, 0x6a4a38][variant % 3]!, 0xf0e4cc, 0xf0e4cc] : herd === "pferd" ? [[0x8a5230, 0x3c2c24, 0xc8b090][variant % 3]!, 0x33241c, 0x4a3426] : [0x8c8880, 0x3c3834, 0x8c8880];
				beast.push({ g: new t.IcosahedronGeometry(0.17 * k, 1), c: fur, p: [x, 0.36 * k, 0], s: [1.5, 0.95, 0.9] });
				for (const [dx, dz] of [[-0.17, -0.08], [-0.17, 0.08], [0.17, -0.08], [0.17, 0.08]] as const) beast.push({ g: new t.BoxGeometry(0.045 * k, 0.28 * k, 0.045 * k), c: leg, p: [x + dx * k, 0.14 * k, dz * k] });
				const tilt = herd === "lama" ? 0.12 : 0.6, hx = x + 0.2 * k + Math.sin(tilt) * up, hy = 0.4 * k + Math.cos(tilt) * up;
				beast.push({ g: new t.CylinderGeometry(0.05 * k, 0.08 * k, up, 7), c: herd === "lama" ? mane : fur, p: [x + 0.2 * k + (Math.sin(tilt) * up) / 2, 0.4 * k + (Math.cos(tilt) * up) / 2, 0], r: [0, 0, -tilt] });
				beast.push({ g: new t.IcosahedronGeometry(0.075 * k, 1), c: herd === "lama" ? mane : fur, p: [hx + 0.06 * k, hy, 0], s: [herd === "lama" ? 1.3 : 1.7, 0.85, 0.8], r: [0, 0, herd === "lama" ? 0 : -0.5] });
				const ear = herd === "pferd" ? 0.07 : herd === "esel" ? 0.17 : 0.11;
				for (const side of [-1, 1]) beast.push({ g: new t.ConeGeometry(0.022 * k, ear, 5), c: herd === "lama" ? mane : fur, p: [hx - 0.01, hy + 0.05 * k + ear / 2, side * 0.035 * k], r: [side * 0.15, 0, 0.1] });
				if (herd !== "lama") { beast.push({ g: new t.BoxGeometry(0.03 * k, up * 0.95, 0.03 * k), c: mane, p: [x + 0.14 * k + (Math.sin(tilt) * up) / 2, 0.45 * k + (Math.cos(tilt) * up) / 2, 0], r: [0, 0, -tilt] }); beast.push({ g: new t.BoxGeometry(0.035 * k, 0.26 * k, 0.035 * k), c: herd === "esel" ? fur : mane, p: [x - 0.27 * k, 0.27 * k, 0], r: [0, 0, -0.15] }); }
				if (herd === "esel") beast.push({ g: new t.IcosahedronGeometry(0.045, 0), c: 0xe4ddcf, p: [hx + 0.15, hy - 0.055, 0] });
				if (modelLevel() === "near") for (const side of [-1, 1]) beast.push({ g: new t.IcosahedronGeometry(0.011 * k, 0), c: 0x171410, p: [hx + 0.07 * k, hy + 0.02 * k, side * 0.058 * k] });
			}
			if (herd === "truthahn") {
				const x = 0, z = 0;
				fowl(0x4a3a34, 0x7a9ac8, x, z, 0.12);
				for (let i = -3; i <= 3; i++) beast.push({ g: new t.BoxGeometry(0.02, 0.22, 0.045), c: i % 2 ? 0x8a5a3a : 0x6a4230, p: [x - 0.13, 0.19 + Math.cos(i * 0.4) * 0.08, z + Math.sin(i * 0.4) * 0.13], r: [i * 0.4, 0, 0.2] });
				beast.push({ g: new t.BoxGeometry(0.02, 0.06, 0.02), c: 0xcc3c34, p: [x + 0.17, 0.2, z] });
			}
			if (herd === "kaninchen") {
				const x = 0, z = 0, c = [0xb89878, 0xf0ece4, 0x6a5a50][i % 3]!;
				beast.push({ g: new t.IcosahedronGeometry(0.075, 1), c, p: [x, 0.075, z], s: [1.35, 1, 0.95] }, { g: new t.IcosahedronGeometry(0.045, 1), c, p: [x + 0.1, 0.12, z] }, { g: new t.IcosahedronGeometry(0.026, 0), c: 0xf6f2ea, p: [x - 0.1, 0.08, z] });
				for (const side of [-1, 1]) beast.push({ g: new t.BoxGeometry(0.02, 0.1, 0.022), c, p: [x + 0.08, 0.2, z + side * 0.02], r: [side * 0.12, 0, 0.2] });
			}
			if (herd === "ente") fowl(0x8a7a5a, 0x2f6a4a, 0, 0, 0.04);
			if (herd === "gans") fowl(0xf0ece0, 0xf0ece0, 0, 0, 0.16);
			return beast;
		};
		if (herd === "ente") parts.push({ g: new t.CylinderGeometry(0.3, 0.3, 0.02, 10), c: 0x3d7fa0, p: [ww * 0.15, 0.01, -dd * 0.05] }); // a puddle
		const grown = herd ? count ?? (herd === "kaninchen" ? 3 : ["truthahn", "ente", "gans"].includes(herd) ? 2 : 1) : 0;
		for (let i = 0; i < Math.min(PEN_SPOTS.length, grown + young); i++) {
			const [x, z, turn] = PEN_SPOTS[i]!;
			parts.push(...turnedParts(t, one(i), (x * ww) / 2, (z * dd) / 2, turn, i < grown ? 1 : 0.6));
		}
		return merge(t, parts, `pen:${variant}`);
	});
}

/** The loom w×1: an open lean-to on four posts and under it the loom's frame, a cloth on its beam, a stool. */
/** A jetty as a small bridge over its long side: planks on a low arch one can walk over, piles at each cell, a handrail on both sides. */
export function jettyGeometry(t: T, w: number, d: number): Geo {
	return cached(`jetty:${w}x${d}`, () => {
		const along = w >= d, long = (along ? w : d) * 0.98, wide = (along ? d : w) * 0.84, rise = 0.07, parts: Part[] = [], cells = Math.round(along ? w : d), n = cells * 7;
		const high = (f: number) => 0.12 + rise * (1 - 4 * f * f), slope = (f: number) => Math.atan((-8 * rise * f) / long);
		/** A beam `len` long over the bridge, at `at` along it and `side` across, leaning with the arch by `a`. */
		const beam = (len: number, tall: number, thick: number, at: number, y: number, side: number, a: number, c: number): Part => (along
			? { g: new t.BoxGeometry(len, tall, thick), c, p: [at, y, side], r: [0, 0, a] }
			: { g: new t.BoxGeometry(thick, tall, len), c, p: [side, y, at], r: [-a, 0, 0] });
		for (let i = 0; i < n; i++) {
			const f = (i + 0.5) / n - 0.5;
			parts.push(beam((long / n) * 0.86, 0.035, wide, f * long, high(f), 0, slope(f), i % 3 ? WOOD : 0x7a5c3a));
		}
		for (const sz of [-1, 1]) {
			const side = (sz * wide) / 2;
			for (let i = 0; i <= cells; i++) {
				const f = i / cells - 0.5, top = high(f) + 0.3;
				parts.push(beam(0.07, top + 0.2, 0.07, f * long, (top - 0.2) / 2, side, 0, WOOD_DARK));
			}
			for (let i = 0; i < cells; i++) {
				const f = (i + 0.5) / cells - 0.5, len = (long / cells) * 1.04;
				parts.push(beam(len, 0.04, 0.04, f * long, high(f) + 0.28, side, slope(f), WOOD));
				parts.push(beam(len, 0.03, 0.03, f * long, high(f) + 0.15, side, slope(f), WOOD));
			}
		}
		return merge(t, parts, "jetty");
	});
}

/** A built jetty: a flat deck of planks across its long side on piles standing in the water, a mooring post at each
 *  corner and a coiled rope; no arch and no rail (the bridge of jettyGeometry is the crossings' scenery). */
export function pierGeometry(t: T, w: number, d: number): Geo {
	return cached(`pier:${w}x${d}`, () => {
		const along = w >= d, long = (along ? w : d) * 0.98, wide = (along ? d : w) * 0.8, cells = Math.round(along ? w : d), n = cells * 6, deck = 0.14, parts: Part[] = [];
		const box = (lx: number, h: number, lz: number, at: number, y: number, side: number, c: number): Part => (along
			? { g: new t.BoxGeometry(lx, h, lz), c, p: [at, y, side] }
			: { g: new t.BoxGeometry(lz, h, lx), c, p: [side, y, at] });
		// the planks lie across, with a narrow gap between them
		for (let i = 0; i < n; i++) parts.push(box((long / n) * 0.88, 0.035, wide, ((i + 0.5) / n - 0.5) * long, deck, 0, i % 4 ? WOOD : 0x7a5c3a));
		// two stringers under them along the length, the piles down into the water
		for (const sz of [-1, 1]) {
			parts.push(box(long, 0.05, 0.06, 0, deck - 0.04, (sz * wide) / 2.6, WOOD_DARK));
			for (let i = 0; i <= cells; i++) parts.push(box(0.08, 0.6, 0.08, (i / cells - 0.5) * long * 0.96, deck - 0.3, (sz * wide) / 2.2, WOOD_DARK));
		}
		// mooring posts at the corners, a little above the deck
		for (const ex of [-1, 1]) for (const sz of [-1, 1]) parts.push(along
			? { g: new t.CylinderGeometry(0.05, 0.06, 0.22, 8), c: WOOD_DARK, p: [(ex * long) / 2.1, deck + 0.1, (sz * wide) / 2.2] }
			: { g: new t.CylinderGeometry(0.05, 0.06, 0.22, 8), c: WOOD_DARK, p: [(sz * wide) / 2.2, deck + 0.1, (ex * long) / 2.1] });
		parts.push({ g: new t.TorusGeometry(0.08, 0.025, 6, 12), c: 0xc8b48a, p: along ? [long * 0.3, deck + 0.04, wide * 0.15] : [wide * 0.15, deck + 0.04, long * 0.3], r: [Math.PI / 2, 0, 0] });
		return merge(t, parts, "pier");
	});
}

function loom(t: T, w: number, variant: number): Geo {
	return cached(`loom:${w}:${variant}`, () => {
		const ww = w * 0.85, cloth = [0x8a6a9a, 0x6a8a9a, 0x9a6a5a][variant % 3]!, parts: Part[] = [
			{ g: new t.BoxGeometry(w * 0.92, 0.06, 0.86), c: STONE, p: [0, 0.03, 0] },
			...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sz]) => ({ g: new t.BoxGeometry(0.07, 0.9, 0.07), c: WOOD_DARK, p: [sx! * ww / 2, 0.48, sz! * 0.36] as V3 })),
			{ g: new t.BoxGeometry(ww + 0.2, 0.05, 0.95), c: THATCH[variant % 3]!, p: [0, 0.95, 0], r: [0.18, 0, 0] },
			// the loom: two side frames, the beams, the warp and the cloth woven so far
			{ g: new t.BoxGeometry(0.05, 0.6, 0.4), c: WOOD, p: [-0.4, 0.36, 0] },
			{ g: new t.BoxGeometry(0.05, 0.6, 0.4), c: WOOD, p: [0.4, 0.36, 0] },
			{ g: new t.BoxGeometry(0.85, 0.05, 0.05), c: WOOD_DARK, p: [0, 0.64, -0.12] },
			{ g: new t.BoxGeometry(0.85, 0.05, 0.05), c: WOOD_DARK, p: [0, 0.32, 0.16] },
			{ g: new t.BoxGeometry(0.7, 0.3, 0.01), c: 0xe8e0cc, p: [0, 0.5, -0.0], r: [-0.8, 0, 0] },
			{ g: new t.BoxGeometry(0.7, 0.12, 0.012), c: cloth, p: [0, 0.37, 0.12], r: [-0.8, 0, 0] },
			{ g: new t.CylinderGeometry(0.1, 0.1, 0.22, 6), c: WOOD, p: [0, 0.11, 0.38] }, // the stool
		];
		return merge(t, parts, `loom:${variant}`);
	});
}

/** The compost heap: a frame of slats round dark earth, green waste on top. */
function compostHeap(t: T): Geo {
	return cached("compost", () => {
		const parts: Part[] = [
			{ g: new t.IcosahedronGeometry(0.34, 1), c: 0x4a3424, p: [0, 0.2, 0], s: [1, 0.75, 1] },
			{ g: new t.IcosahedronGeometry(0.13, 0), c: 0x7f9a4a, p: [0.1, 0.43, 0.06], s: [1.2, 0.5, 1] },
			{ g: new t.IcosahedronGeometry(0.11, 0), c: 0x93b058, p: [-0.12, 0.42, -0.05], s: [1.1, 0.5, 1.2] },
		];
		for (const s of [-1, 1]) for (let i = 0; i < 3; i++) parts.push(
			{ g: new t.BoxGeometry(0.84, 0.09, 0.03), c: i % 2 ? WOOD : WOOD_DARK, p: [0, 0.07 + i * 0.13, s * 0.4] },
			{ g: new t.BoxGeometry(0.03, 0.09, 0.84), c: i % 2 ? WOOD : WOOD_DARK, p: [s * 0.4, 0.07 + i * 0.13, 0] });
		for (const x of [-0.4, 0.4]) for (const z of [-0.4, 0.4]) parts.push({ g: new t.BoxGeometry(0.06, 0.44, 0.06), c: WOOD_DARK, p: [x, 0.22, z] });
		return merge(t, parts, "compost");
	});
}

/** A building by its plan: the hut, the rain barrel, the scarecrow, the windmill, the bakery, the coop, the pen (with
 *  its `herd`), the loom, the jetty (a pier into the water), any other plan a hut in its colour. */
/** A saddled horse to ride, looking to +z, its back about 0.66 high: the body, and one leg to hang at the shoulder or the hip (RIDE_LEGS). */
export function horseGeometry(t: T, part: "body" | "leg"): Geo {
	return cached(`horse:${part}`, () => {
		const fur = 0x8a5230, dark = 0x33241c, parts: Part[] = [];
		if (part === "leg") return merge(t, [{ g: new t.CylinderGeometry(0.05, 0.034, 0.24, 7), c: fur, p: [0, -0.1, 0] }, { g: new t.CylinderGeometry(0.032, 0.028, 0.2, 7), c: dark, p: [0, -0.3, 0] }, { g: new t.CylinderGeometry(0.04, 0.046, 0.05, 8), c: 0x1c1512, p: [0, -0.415, 0.006] }], "horse:leg");
		parts.push({ g: new t.IcosahedronGeometry(0.2, 2), c: fur, p: [0, 0.52, 0], s: [0.8, 0.82, 1.75] }, { g: new t.IcosahedronGeometry(0.165, 2), c: fur, p: [0, 0.54, -0.24], s: [0.95, 0.95, 1] }, { g: new t.IcosahedronGeometry(0.15, 2), c: fur, p: [0, 0.54, 0.25], s: [0.9, 1, 0.9] });
		parts.push({ g: new t.CylinderGeometry(0.068, 0.12, 0.42, 9), c: fur, p: [0, 0.74, 0.39], r: [0.62, 0, 0] }, { g: new t.IcosahedronGeometry(0.085, 1), c: fur, p: [0, 0.91, 0.53], s: [0.82, 0.95, 1.15] }, { g: new t.CylinderGeometry(0.064, 0.048, 0.2, 8), c: fur, p: [0, 0.855, 0.635], r: [2.05, 0, 0] }, { g: new t.IcosahedronGeometry(0.05, 1), c: 0x5a3a28, p: [0, 0.81, 0.72], s: [0.95, 0.85, 0.9] }, { g: new t.BoxGeometry(0.03, 0.012, 0.16), c: 0xf0e8dc, p: [0, 0.925, 0.635], r: [0.48, 0, 0] });
		for (const s of [-1, 1]) parts.push({ g: new t.ConeGeometry(0.022, 0.085, 5), c: fur, p: [s * 0.042, 1.01, 0.5], r: [-0.1, 0, -s * 0.15] }, { g: new t.IcosahedronGeometry(0.014, 1), c: 0x141010, p: [s * 0.066, 0.925, 0.58] });
		for (let i = 0; i < 7; i++) parts.push({ g: new t.BoxGeometry(0.03, 0.13, 0.075), c: dark, p: [0, 0.99 - i * 0.052, 0.47 - i * 0.045], r: [-0.55, 0, 0] });
		parts.push({ g: new t.CylinderGeometry(0.03, 0.05, 0.36, 7), c: dark, p: [0, 0.42, -0.43], r: [0.2, 0, 0] }, { g: new t.BoxGeometry(0.045, 0.07, 0.08), c: dark, p: [0, 1.0, 0.56] });
		// the cloth, the saddle, the girth, bridle and reins
		parts.push({ g: new t.CylinderGeometry(0.17, 0.17, 0.34, 14, 1, true, -1.25, 2.5), c: 0xb5402f, p: [0, 0.525, 0], r: [-Math.PI / 2, 0, 0] }, { g: new t.IcosahedronGeometry(0.1, 1), c: 0x5b3a22, p: [0, 0.68, 0], s: [1, 0.35, 1.25] }, { g: new t.BoxGeometry(0.12, 0.07, 0.03), c: 0x5b3a22, p: [0, 0.71, -0.12] }, { g: new t.TorusGeometry(0.168, 0.01, 5, 20), c: 0x4a3423, p: [0, 0.525, 0.04] });
		for (const s of [-1, 1]) parts.push({ g: new t.BoxGeometry(0.008, 0.012, 0.44), c: 0x4a3423, p: [s * 0.075, 0.83, 0.43], r: [-0.25, s * 0.12, 0] });
		return merge(t, parts, "horse:body");
	});
}
/** Where a ridden horse's legs hang. */
export const RIDE_LEGS: ReadonlyArray<readonly [number, number, number]> = [[-0.085, 0.44, 0.25], [0.085, 0.44, 0.25], [-0.085, 0.44, -0.27], [0.085, 0.44, -0.27]];
/** What stands in the open to sit and lie on, the front towards +z: a lounger of slats with a striped cloth, a chair, a round table, a parasol. */
function outdoors(t: T, plan: string): Geo {
	return cached(`outdoors:${plan}`, () => {
		const parts: Part[] = [], box = (w: number, h: number, d: number, c: number, x: number, y: number, z: number, r?: V3) => parts.push({ g: new t.BoxGeometry(w, h, d), c, p: [x, y, z], ...(r ? { r } : {}) });
		if (plan === "strandliege") {
			for (const sx of [-1, 1]) { box(0.05, 0.05, 1.56, WOOD_DARK, sx * 0.27, 0.24, 0); for (const z of [-0.62, 0.05, 0.66]) box(0.05, 0.22, 0.05, WOOD_DARK, sx * 0.27, 0.11, z); }
			for (let i = 0; i < 13; i++) box(0.54, 0.02, 0.09, WOOD, 0, 0.275, -0.72 + i * 0.12);
			for (let i = 0; i < 12; i++) box(0.46, 0.014, 0.122, i % 2 ? 0xf2ead8 : 0x3f7fa8, 0, 0.292, -0.67 + i * 0.122);
			box(0.4, 0.06, 0.2, 0xf2ead8, 0, 0.32, -0.6, [0.12, 0, 0]);
		} else if (plan === "gartensessel") {
			for (const sx of [-1, 1]) { for (const z of [-0.2, 0.22]) box(0.05, z < 0 ? 0.3 : 0.46, 0.05, WOOD_DARK, sx * 0.27, z < 0 ? 0.15 : 0.23, z); box(0.07, 0.03, 0.52, WOOD, sx * 0.27, 0.47, 0.01); box(0.05, 0.62, 0.05, WOOD_DARK, sx * 0.25, 0.55, -0.25, [-0.14, 0, 0]); }
			for (let i = 0; i < 4; i++) box(0.52, 0.025, 0.1, WOOD, 0, 0.3, -0.16 + i * 0.115);
			for (let i = 0; i < 5; i++) box(0.085, 0.52, 0.02, WOOD, -0.2 + i * 0.1, 0.6, -0.25, [-0.14, 0, 0]);
			box(0.46, 0.04, 0.42, 0xd86a4a, 0, 0.33, 0.01);
		} else if (plan === "gartentisch") {
			parts.push({ g: new t.CylinderGeometry(0.4, 0.4, 0.035, 20), c: WOOD, p: [0, 0.46, 0] }, { g: new t.CylinderGeometry(0.035, 0.045, 0.44, 8), c: WOOD_DARK, p: [0, 0.23, 0] });
			for (const a of [0, 1, 2]) box(0.06, 0.04, 0.34, WOOD_DARK, Math.sin(a * 2.094) * 0.14, 0.03, Math.cos(a * 2.094) * 0.14, [0, a * 2.094, 0]);
			parts.push({ g: new t.CylinderGeometry(0.05, 0.04, 0.12, 10), c: 0x6f9fb0, p: [0.1, 0.535, 0.06] }, { g: new t.CylinderGeometry(0.09, 0.09, 0.015, 14), c: 0xf2ead8, p: [-0.12, 0.485, -0.02] });
		} else {
			parts.push({ g: new t.CylinderGeometry(0.16, 0.19, 0.08, 12), c: STONE, p: [0, 0.04, 0] }, { g: new t.CylinderGeometry(0.022, 0.026, 1.6, 8), c: WOOD, p: [0, 0.84, 0] });
			for (let i = 0; i < 12; i++) parts.push({ g: new t.ConeGeometry(0.78, 0.3, 2, 1, true, (i * Math.PI) / 6, Math.PI / 6), c: i % 2 ? 0xf2ead8 : 0xd86a4a, p: [0, 1.56, 0] }, { g: new t.ConeGeometry(0.775, 0.285, 2, 1, true, (i * Math.PI) / 6, Math.PI / 6).scale(-1, 1, 1), c: i % 2 ? 0xd8cfba : 0xb0543a, p: [0, 1.555, 0] });
			parts.push({ g: new t.IcosahedronGeometry(0.035, 0), c: WOOD_DARK, p: [0, 1.73, 0] });
		}
		return merge(t, parts, `outdoors:${plan}`);
	});
}
export function buildingGeometry(t: T, plan: string | undefined, w: number, d: number, color: number, variant: number, herd?: string, count?: number, young = 0): Geo {
	if (plan === "strandliege" || plan === "gartensessel" || plan === "gartentisch" || plan === "sonnenschirm") return outdoors(t, plan);
	return plan === "regentonne" ? barrel(t) : plan === "komposthaufen" ? compostHeap(t) : plan === "teich" ? pondGeometry(t, w, d) : plan === "fischteich" ? pondGeometry(t, w, d, true) : plan === "vogelscheuche" ? scarecrow(t, variant % 3) : plan === "windmuehle" ? windmill(t, variant % 3) : plan === "backhaus" ? bakery(t, w, d, variant % 3) : plan === "huehnerstall" ? coop(t, w, variant % 3, herd === "huhn" ? count ?? 3 : 0, herd === "huhn" ? young : 0) : plan === "bienenstock" ? hive(t) : plan === "gehege" ? pen(t, w, d, variant % 3, herd, count, young) : plan === "webstuhl" ? loom(t, w, variant % 3) : plan === "steg" ? pierGeometry(t, w, d) : hut(t, w, d, color, variant % 3);
}

/** A hare, sitting up a little, its nose towards +z: body, haunches, head, long ears, a white scut. About 0.4 high. */
export function hareGeometry(t: T, variant: number): Geo {
	return cached(`hare:${variant}`, () => {
		const fur = [0x9a7f5e, 0x8a7258, 0xa88e6a][variant % 3]!, belly = 0xd9c9ae;
		return merge(t, [
			{ g: new t.IcosahedronGeometry(0.15, 0), c: fur, p: [0, 0.16, -0.04], s: [1, 0.95, 1.35] },
			{ g: new t.IcosahedronGeometry(0.1, 0), c: fur, p: [0.09, 0.1, -0.12] },
			{ g: new t.IcosahedronGeometry(0.1, 0), c: fur, p: [-0.09, 0.1, -0.12] },
			{ g: new t.IcosahedronGeometry(0.09, 0), c: belly, p: [0, 0.13, 0.08], s: [1, 1.1, 0.8] },
			{ g: new t.IcosahedronGeometry(0.095, 0), c: fur, p: [0, 0.3, 0.13], s: [0.95, 0.9, 1.15] },
			{ g: new t.BoxGeometry(0.045, 0.2, 0.025), c: fur, p: [0.04, 0.45, 0.09], r: [-0.35, 0, 0.18] },
			{ g: new t.BoxGeometry(0.045, 0.2, 0.025), c: fur, p: [-0.04, 0.45, 0.09], r: [-0.35, 0, -0.18] },
			{ g: new t.BoxGeometry(0.025, 0.14, 0.01), c: 0xd8a0a0, p: [0.04, 0.45, 0.105], r: [-0.35, 0, 0.18] },
			{ g: new t.BoxGeometry(0.025, 0.14, 0.01), c: 0xd8a0a0, p: [-0.04, 0.45, 0.105], r: [-0.35, 0, -0.18] },
			{ g: new t.IcosahedronGeometry(0.02, 0), c: 0x3a2a2a, p: [0, 0.3, 0.23] },
			{ g: new t.BoxGeometry(0.02, 0.02, 0.02), c: 0x111111, p: [0.055, 0.33, 0.19] },
			{ g: new t.BoxGeometry(0.02, 0.02, 0.02), c: 0x111111, p: [-0.055, 0.33, 0.19] },
			{ g: new t.IcosahedronGeometry(0.045, 0), c: 0xf2efe8, p: [0, 0.17, -0.25] },
			{ g: new t.BoxGeometry(0.04, 0.04, 0.12), c: fur, p: [0.05, 0.03, 0.12] },
			{ g: new t.BoxGeometry(0.04, 0.04, 0.12), c: fur, p: [-0.05, 0.03, 0.12] },
		], `hare:${variant}`);
	});
}

function closeEyes(t: T, parts: Part[], width: number, y: number, z: number): void {
	if (modelLevel() !== "near") return;
	for (const side of [-1, 1]) parts.push({ g: new t.IcosahedronGeometry(0.012, 0), c: 0x16120f, p: [side * width, y, z] });
}

function whiskers(t: T, y: number, z: number): Part[] {
	if (modelLevel() !== "near") return [];
	const parts: Part[] = [];
	for (const side of [-1, 1]) for (let i = -1; i <= 1; i++) parts.push({ g: new t.BoxGeometry(0.065, 0.002, 0.002), c: 0xd8cbb8, p: [side * 0.04, y + i * 0.008, z], r: [0, 0, side * i * 0.12] });
	return parts;
}

/** A deer, slender on four long legs, facing +z: body, neck and head, big ears, a white scut. */
function deerGeometry(t: T, variant: number): Geo {
	return cached(`deer:${variant}`, () => {
		const fur = [0xa0703e, 0x946638, 0xa87a48][variant % 3]!, dark = 0x4a3220;
		const parts: Part[] = [
			{ g: new t.IcosahedronGeometry(0.18, 0), c: fur, p: [0, 0.48, 0], s: [0.85, 0.85, 1.6] },
			{ g: new t.BoxGeometry(0.08, 0.26, 0.08), c: fur, p: [0, 0.66, 0.24], r: [0.45, 0, 0] },
			{ g: new t.IcosahedronGeometry(0.08, 0), c: fur, p: [0, 0.8, 0.32], s: [0.9, 0.9, 1.4] },
			{ g: new t.ConeGeometry(0.035, 0.12, 4), c: fur, p: [0.06, 0.9, 0.3], r: [0, 0, -0.5] },
			{ g: new t.ConeGeometry(0.035, 0.12, 4), c: fur, p: [-0.06, 0.9, 0.3], r: [0, 0, 0.5] },
			{ g: new t.IcosahedronGeometry(0.02, 0), c: 0x1a1410, p: [0, 0.79, 0.43] },
			{ g: new t.IcosahedronGeometry(0.045, 0), c: 0xf2efe8, p: [0, 0.52, -0.28] },
		];
		for (const [dx, dz] of [[-0.07, -0.18], [0.07, -0.18], [-0.07, 0.18], [0.07, 0.18]] as const) parts.push({ g: new t.BoxGeometry(0.035, 0.4, 0.035), c: dark, p: [dx, 0.2, dz] });
		closeEyes(t, parts, 0.056, 0.82, 0.385);
		return merge(t, parts, `deer:${variant}`);
	});
}

/** A fox, low and long, facing +z: rust body with a white chest, black socks, pointed ears, a bushy tail with a white tip. */
function foxGeometry(t: T, variant: number): Geo {
	return cached(`fox:${variant}`, () => {
		const fur = [0xc8642a, 0xb85a24, 0xd0703a][variant % 3]!;
		const parts: Part[] = [
			{ g: new t.IcosahedronGeometry(0.13, 0), c: fur, p: [0, 0.22, 0], s: [0.9, 0.85, 1.6] },
			{ g: new t.IcosahedronGeometry(0.07, 0), c: 0xf2efe8, p: [0, 0.2, 0.15] },
			{ g: new t.IcosahedronGeometry(0.08, 0), c: fur, p: [0, 0.3, 0.24] },
			{ g: new t.ConeGeometry(0.045, 0.12, 4), c: fur, p: [0, 0.27, 0.34], r: [Math.PI / 2, 0, 0] },
			{ g: new t.IcosahedronGeometry(0.015, 0), c: 0x111111, p: [0, 0.27, 0.4] },
			{ g: new t.ConeGeometry(0.03, 0.08, 4), c: 0x3a2418, p: [0.045, 0.39, 0.22] },
			{ g: new t.ConeGeometry(0.03, 0.08, 4), c: 0x3a2418, p: [-0.045, 0.39, 0.22] },
			{ g: new t.IcosahedronGeometry(0.07, 0), c: fur, p: [0, 0.22, -0.28], s: [0.9, 0.9, 2] },
			{ g: new t.IcosahedronGeometry(0.04, 0), c: 0xf2efe8, p: [0, 0.2, -0.42] },
		];
		for (const [dx, dz] of [[-0.06, -0.12], [0.06, -0.12], [-0.06, 0.12], [0.06, 0.12]] as const) parts.push({ g: new t.BoxGeometry(0.035, 0.16, 0.035), c: 0x2a1a12, p: [dx, 0.08, dz] });
		closeEyes(t, parts, 0.055, 0.33, 0.29); parts.push(...whiskers(t, 0.275, 0.36));
		return merge(t, parts, `fox:${variant}`);
	});
}

/** A mouse, tiny, facing +z: a grey body, round ears, a long thin tail. */
function mouseGeometry(t: T, variant: number): Geo {
	return cached(`mouse:${variant}`, () => {
		const fur = [0x8a8278, 0x7a6e62, 0x9a9088][variant % 3]!;
		return merge(t, [
			{ g: new t.IcosahedronGeometry(0.06, 0), c: fur, p: [0, 0.05, 0], s: [0.9, 0.8, 1.4] },
			{ g: new t.IcosahedronGeometry(0.035, 0), c: fur, p: [0, 0.06, 0.08] },
			{ g: new t.CylinderGeometry(0.025, 0.025, 0.01, 6), c: 0xd8a0a0, p: [0.025, 0.1, 0.07], r: [Math.PI / 2, 0, 0] },
			{ g: new t.CylinderGeometry(0.025, 0.025, 0.01, 6), c: 0xd8a0a0, p: [-0.025, 0.1, 0.07], r: [Math.PI / 2, 0, 0] },
			{ g: new t.IcosahedronGeometry(0.008, 0), c: 0x111111, p: [0, 0.06, 0.12] },
			{ g: new t.BoxGeometry(0.008, 0.008, 0.16), c: 0xc8a0a0, p: [0, 0.03, -0.15], r: [0.2, 0, 0] },
		], `mouse:${variant}`);
	});
}

/** A gull standing, facing +z: white body, grey wings with black tips, a yellow beak. */
function gullGeometry(t: T, variant: number): Geo {
	return cached(`gull:${variant}`, () => {
		const white = 0xf2f0ea, grey = [0x9aa4ae, 0x8a949e, 0xa8b0b8][variant % 3]!, black = 0x2a2a30, yellow = 0xe8b830;
		const parts: Part[] = [
			{ g: new t.IcosahedronGeometry(0.11, 0), c: white, p: [0, 0.2, 0], s: [0.85, 0.8, 1.4] },
			{ g: new t.IcosahedronGeometry(0.065, 0), c: white, p: [0, 0.31, 0.12] },
			{ g: new t.ConeGeometry(0.018, 0.08, 4), c: yellow, p: [0, 0.3, 0.2], r: [Math.PI / 2, 0, 0] },
			{ g: new t.IcosahedronGeometry(0.01, 0), c: 0x111111, p: [0.04, 0.33, 0.15] },
			{ g: new t.IcosahedronGeometry(0.01, 0), c: 0x111111, p: [-0.04, 0.33, 0.15] },
			{ g: new t.BoxGeometry(0.08, 0.025, 0.1), c: black, p: [0, 0.2, -0.17] },
		];
		for (const side of [-1, 1]) {
			parts.push({ g: new t.BoxGeometry(0.03, 0.08, 0.22), c: grey, p: [side * 0.09, 0.22, -0.02], r: [0, 0, side * 0.2] });
			parts.push({ g: new t.BoxGeometry(0.025, 0.05, 0.07), c: black, p: [side * 0.09, 0.22, -0.15], r: [0, 0, side * 0.2] });
			parts.push({ g: new t.CylinderGeometry(0.008, 0.008, 0.11, 4), c: yellow, p: [side * 0.035, 0.055, 0] });
		}
		return merge(t, parts, `gull:${variant}`);
	});
}

/** The kinds of the meadow (engine/commands/meadow.ts) that fly about their place. */
export const FLIERS: ReadonlySet<string> = new Set(["schmetterling", "zitronenfalter", "blaeuling", "hummel", "marienkaefer", "libelle", "rohrweihe", "mauersegler", "prachtlibelle", "admiral", "kleiner-fuchs", "distelfalter", "schwalbenschwanz", "kaisermantel", "schachbrett", "trauermantel"]);
/** The birds that swim on a lake (server: meadow.ts `swims`): they stand for no shadow and drift about. */
export const SWIMMERS: ReadonlySet<string> = new Set(["stockente", "reiherente", "tafelente", "gaensesaeger", "hoeckerschwan", "haubentaucher", "zwergtaucher", "blaesshuhn", "teichralle"]);
/** Plants and mushrooms among them: they stand still and are looked at, not watched. */
export const ROOTED: ReadonlySet<string> = new Set(["kuhschelle", "aronstab", "wurmfarn", "frauenfarn", "hirschzunge", "pfifferling", "champignon", "steinpilz", "knollenblaetterpilz", "fliegenpilz", "seepferdchen", "ameisenhuegel"]);
/** An animal of the meadow, facing +z; those that fly are built round their own middle (MapView3D lifts them). */
export function meadowGeometry(t: T, kind: string): Geo | null {
	const songbird = (back: number, breast: number, beak: number, size: number, crest = false): Part[] => {
		const parts: Part[] = [
			{ g: new t.IcosahedronGeometry(0.1 * size, 1), c: back, p: [0, 0.15 * size, 0], s: [0.85, 0.85, 1.3] },
			{ g: new t.IcosahedronGeometry(0.08 * size, 1), c: breast, p: [0, 0.14 * size, 0.055 * size], s: [0.85, 0.9, 0.9] },
			{ g: new t.IcosahedronGeometry(0.065 * size, 1), c: back, p: [0, 0.26 * size, 0.09 * size] },
			{ g: new t.ConeGeometry(0.016 * size, 0.06 * size, 5), c: beak, p: [0, 0.255 * size, 0.17 * size], r: [Math.PI / 2, 0, 0] },
			{ g: new t.BoxGeometry(0.055 * size, 0.018 * size, 0.16 * size), c: back, p: [0, 0.17 * size, -0.17 * size], r: [0.35, 0, 0] },
		];
		if (crest) parts.push({ g: new t.ConeGeometry(0.025 * size, 0.06 * size, 4), c: back, p: [0, 0.33 * size, 0.06 * size], r: [-0.6, 0, 0] });
		for (const s of [-1, 1]) parts.push(
			{ g: new t.IcosahedronGeometry(0.011 * size, 0), c: 0x111111, p: [s * 0.045 * size, 0.275 * size, 0.125 * size] },
			{ g: new t.BoxGeometry(0.02 * size, 0.06 * size, 0.17 * size), c: back, p: [s * 0.085 * size, 0.16 * size, -0.02 * size] },
			{ g: new t.CylinderGeometry(0.006 * size, 0.006 * size, 0.08 * size, 4), c: 0x6a4a30, p: [s * 0.03 * size, 0.04 * size, 0] });
		return parts;
	};
	/** A mushroom with a round cap: `k` its size, `fat` how thick its stem. */
	const fungus = (cap: number, foot: number, gills: number, k: number, fat: number): Part[] => [
		{ g: new t.CylinderGeometry(0.018 * k * fat, 0.022 * k * fat, 0.14 * k, 8), c: foot, p: [0, 0.07 * k, 0] },
		{ g: new t.SphereGeometry(0.085 * k, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), c: cap, p: [0, 0.14 * k, 0], s: [1, 0.8, 1] },
		{ g: new t.CylinderGeometry(0.084 * k, 0.03 * k, 0.014 * k, 12), c: gills, p: [0, 0.134 * k, 0] },
	];
	/** A heron on its long legs, the neck in an S. */
	const heron = (back: number, front: number, beak: number, grey: boolean): Part[] => {
		const parts: Part[] = [
			{ g: new t.IcosahedronGeometry(0.13, 1), c: back, p: [0, 0.48, -0.03], s: [0.8, 0.8, 1.45], r: [-0.2, 0, 0] }, { g: new t.BoxGeometry(0.1, 0.03, 0.14), c: back, p: [0, 0.45, -0.22], r: [0.2, 0, 0] },
			{ g: new t.CylinderGeometry(0.03, 0.045, 0.2, 7), c: front, p: [0, 0.6, 0.13], r: [0.75, 0, 0] }, { g: new t.CylinderGeometry(0.024, 0.03, 0.2, 7), c: front, p: [0, 0.75, 0.15], r: [-0.45, 0, 0] },
			{ g: new t.IcosahedronGeometry(0.045, 1), c: front, p: [0, 0.86, 0.14], s: [0.85, 0.85, 1.35] }, { g: new t.ConeGeometry(0.018, 0.2, 5), c: beak, p: [0, 0.855, 0.29], r: [Math.PI / 2, 0, 0] },
		];
		for (const s of [-1, 1]) parts.push({ g: new t.CylinderGeometry(0.01, 0.01, 0.4, 4), c: grey ? 0x9a8a5a : 0x2a2a28, p: [s * 0.04, 0.2, 0] }, { g: new t.IcosahedronGeometry(0.009, 0), c: 0x111111, p: [s * 0.035, 0.87, 0.18] });
		if (grey) parts.push({ g: new t.BoxGeometry(0.03, 0.014, 0.15), c: 0x1e2226, p: [0, 0.885, 0.05], r: [0.25, 0, 0] });
		return parts;
	};
	/** A bird on the water, its body half in it: `k` its size. */
	const swimmer = (o: { body: number; breast: number; head: number; beak: number; flank?: number; ring?: number; crest?: number; shield?: number; eye?: number; k?: number; neck?: number; bill?: number }): Part[] => {
		const k = o.k ?? 1, up = (o.neck ?? 0.1) * k, hy = 0.12 * k + up, parts: Part[] = [
			{ g: new t.IcosahedronGeometry(0.13 * k, 1), c: o.body, p: [0, 0.055 * k, 0], s: [0.85, 0.62, 1.6] }, { g: new t.IcosahedronGeometry(0.1 * k, 1), c: o.breast, p: [0, 0.055 * k, 0.12 * k], s: [0.92, 0.75, 1] },
			{ g: new t.ConeGeometry(0.05 * k, 0.14 * k, 5), c: o.body, p: [0, 0.09 * k, -0.23 * k], r: [-1.2, 0, 0], s: [1, 1, 0.5] }, { g: new t.CylinderGeometry(0.032 * k, 0.045 * k, up + 0.06 * k, 7), c: o.head, p: [0, 0.07 * k + up / 2, 0.16 * k], r: [0.12, 0, 0] },
			{ g: new t.IcosahedronGeometry(0.058 * k, 1), c: o.head, p: [0, hy + 0.03 * k, 0.185 * k], s: [0.88, 0.95, 1.1] }, { g: new t.BoxGeometry(0.036 * k, 0.018 * k, (o.bill ?? 0.085) * k), c: o.beak, p: [0, hy + 0.018 * k, 0.24 * k + (o.bill ?? 0.085) * k * 0.4] },
		];
		if (o.flank !== undefined) for (const s of [-1, 1]) parts.push({ g: new t.IcosahedronGeometry(0.09 * k, 1), c: o.flank, p: [s * 0.055 * k, 0.045 * k, -0.01 * k], s: [0.75, 0.6, 1.5] });
		if (o.ring !== undefined) parts.push({ g: new t.CylinderGeometry(0.04 * k, 0.044 * k, 0.014 * k, 8), c: o.ring, p: [0, 0.125 * k, 0.165 * k] });
		if (o.crest !== undefined) parts.push({ g: new t.ConeGeometry(0.02 * k, 0.1 * k, 4), c: o.crest, p: [0, hy + 0.03 * k, 0.115 * k], r: [-2, 0, 0] });
		if (o.shield !== undefined) parts.push({ g: new t.BoxGeometry(0.026 * k, 0.045 * k, 0.014 * k), c: o.shield, p: [0, hy + 0.05 * k, 0.245 * k], r: [-0.3, 0, 0] });
		for (const s of [-1, 1]) parts.push({ g: new t.IcosahedronGeometry(0.01 * k, 0), c: o.eye ?? 0x111111, p: [s * 0.042 * k, hy + 0.042 * k, 0.215 * k] }, { g: new t.IcosahedronGeometry(0.085 * k, 1), c: o.body, p: [s * 0.06 * k, 0.095 * k, -0.03 * k], s: [0.45, 0.5, 1.5] });
		return parts;
	};
	/** A goose on the shore: `patch` the brown round the eye and on the breast of the Egyptian goose. */
	const goose = (body: number, neck: number, leg: number, beak: number, patch?: number): Part[] => {
		const parts: Part[] = [
			{ g: new t.IcosahedronGeometry(0.17, 1), c: body, p: [0, 0.3, -0.02], s: [0.82, 0.8, 1.4] }, { g: new t.ConeGeometry(0.07, 0.16, 5), c: 0xe8e4da, p: [0, 0.32, -0.29], r: [-1.3, 0, 0], s: [1, 1, 0.5] },
			{ g: new t.CylinderGeometry(0.036, 0.06, 0.28, 7), c: neck, p: [0, 0.48, 0.19], r: [0.2, 0, 0] }, { g: new t.IcosahedronGeometry(0.06, 1), c: neck, p: [0, 0.63, 0.23], s: [0.85, 0.9, 1.15] }, { g: new t.ConeGeometry(0.03, 0.11, 6), c: beak, p: [0, 0.62, 0.33], r: [Math.PI / 2, 0, 0] },
		];
		if (patch !== undefined) parts.push({ g: new t.IcosahedronGeometry(0.03, 0), c: patch, p: [0, 0.27, 0.19] });
		for (const s of [-1, 1]) parts.push({ g: new t.CylinderGeometry(0.014, 0.014, 0.18, 5), c: leg, p: [s * 0.055, 0.09, 0] }, { g: new t.BoxGeometry(0.06, 0.012, 0.09), c: leg, p: [s * 0.055, 0.008, 0.03] }, { g: new t.IcosahedronGeometry(0.12, 1), c: darkened(body), p: [s * 0.09, 0.33, -0.05], s: [0.35, 0.6, 1.5] }, { g: new t.IcosahedronGeometry(patch !== undefined ? 0.024 : 0.009, 0), c: patch ?? 0x111111, p: [s * 0.042, 0.645, 0.255] }, ...(patch !== undefined ? [{ g: new t.IcosahedronGeometry(0.01, 0), c: 0x111111, p: [s * 0.062, 0.648, 0.265] } as Part] : []));
		return parts;
	};
	/** A bird of the garden, from the size of a wren to that of a crow (`k`); each colour its own field. */
	const gardenbird = (o: { back: number; breast: number; beak: number; k: number; head?: number; cheek?: number; wing?: number; bar?: number; tail?: number; bib?: number; cap?: number; ring?: number; dots?: number; up?: boolean; fork?: boolean; long?: boolean }): Part[] => {
		const k = o.k, head = o.head ?? o.back, tail = o.tail ?? o.back, parts: Part[] = [
			{ g: new t.IcosahedronGeometry(0.1 * k, 1), c: o.back, p: [0, 0.15 * k, 0], s: [0.85, 0.85, 1.3] }, { g: new t.IcosahedronGeometry(0.084 * k, 1), c: o.breast, p: [0, 0.137 * k, 0.05 * k], s: [0.88, 0.9, 0.95] },
			{ g: new t.IcosahedronGeometry(0.065 * k, 1), c: head, p: [0, 0.26 * k, 0.09 * k] }, { g: new t.ConeGeometry(0.014 * k, 0.05 * k, 5), c: o.beak, p: [0, 0.255 * k, 0.168 * k], r: [Math.PI / 2, 0, 0] },
		];
		if (o.fork) for (const s of [-1, 1]) parts.push({ g: new t.BoxGeometry(0.016 * k, 0.012 * k, 0.2 * k), c: tail, p: [s * 0.03 * k, 0.16 * k, -0.19 * k], r: [0.3, s * -0.16, 0] });
		else { const len = (o.long ? 0.27 : 0.16) * k; parts.push({ g: new t.BoxGeometry(0.055 * k, 0.018 * k, len), c: tail, p: o.up ? [0, 0.235 * k, -0.13 * k] : [0, 0.17 * k - (o.long ? 0.02 * k : 0), -0.09 * k - len / 2], r: [o.up ? 1.15 : 0.35, 0, 0] }); }
		if (o.cap !== undefined) parts.push({ g: new t.IcosahedronGeometry(0.056 * k, 1), c: o.cap, p: [0, 0.285 * k, 0.078 * k], s: [1, 0.75, 1.05] });
		if (o.bib !== undefined) parts.push({ g: new t.IcosahedronGeometry(0.034 * k, 1), c: o.bib, p: [0, 0.222 * k, 0.127 * k], s: [0.95, 0.9, 0.7] });
		if (o.ring !== undefined) for (const s of [-1, 1]) parts.push({ g: new t.BoxGeometry(0.014 * k, 0.026 * k, 0.05 * k), c: o.ring, p: [s * 0.055 * k, 0.215 * k, 0.07 * k] });
		if (o.dots !== undefined) for (let i = 0; i < 9; i++) { const a = -0.9 + (i % 3) * 0.9, y = 0.11 + Math.floor(i / 3) * 0.035; parts.push({ g: fixed(t, new t.IcosahedronGeometry(0.007 * k, 0)), c: o.dots, p: [Math.sin(a) * 0.066 * k, y * k, (0.05 + Math.cos(a) * (0.083 - Math.abs(y - 0.137) * 0.25)) * k] }); }
		for (const s of [-1, 1]) {
			parts.push({ g: new t.IcosahedronGeometry(0.01 * k, 0), c: 0x111111, p: [s * 0.047 * k, 0.275 * k, 0.125 * k] }, { g: new t.BoxGeometry(0.02 * k, 0.065 * k, 0.18 * k), c: o.wing ?? darkened(o.back), p: [s * 0.085 * k, 0.165 * k, -0.025 * k] }, { g: new t.CylinderGeometry(0.006 * k, 0.006 * k, 0.08 * k, 4), c: 0x6a4a30, p: [s * 0.03 * k, 0.04 * k, 0] });
			if (o.cheek !== undefined) parts.push({ g: new t.IcosahedronGeometry(0.028 * k, 1), c: o.cheek, p: [s * 0.043 * k, 0.25 * k, 0.108 * k], s: [0.7, 0.8, 1] });
			if (o.bar !== undefined) parts.push({ g: new t.BoxGeometry(0.008 * k, 0.016 * k, 0.1 * k), c: o.bar, p: [s * 0.097 * k, 0.175 * k, 0 ], r: [0.35, 0, 0] });
		}
		return parts;
	};
	/** A frog or toad that sits: `k` its size. */
	const toad = (c: number, belly: number, k: number): Part[] => [
		{ g: new t.IcosahedronGeometry(0.1 * k, 1), c, p: [0, 0.08 * k, 0], s: [0.95, 0.65, 1.2], r: [-0.35, 0, 0] }, { g: new t.IcosahedronGeometry(0.07 * k, 1), c: belly, p: [0, 0.065 * k, 0.06 * k], s: [0.95, 0.6, 1] },
		...[-1, 1].flatMap((s): Part[] => [{ g: new t.IcosahedronGeometry(0.026 * k, 1), c, p: [s * 0.045 * k, 0.15 * k, 0.07 * k] }, { g: new t.IcosahedronGeometry(0.014 * k, 0), c: 0x111111, p: [s * 0.06 * k, 0.155 * k, 0.085 * k] }, { g: new t.IcosahedronGeometry(0.05 * k, 0), c: darkened(c), p: [s * 0.09 * k, 0.05 * k, -0.05 * k], s: [0.6, 0.7, 1.5] }, { g: new t.BoxGeometry(0.02 * k, 0.07 * k, 0.02 * k), c: darkened(c), p: [s * 0.065 * k, 0.035 * k, 0.08 * k] }]),
	];
	/** A lizard, its tail in a bow: `side` its flanks (the throat of the green one), `k` its size. */
	const lizard = (back: number, side: number, spots: number, k: number): Part[] => [
		{ g: new t.IcosahedronGeometry(0.042 * k, 1), c: back, p: [0, 0.048 * k, 0], s: [0.9, 0.62, 2.1] }, { g: new t.IcosahedronGeometry(0.04 * k, 1), c: side, p: [0, 0.038 * k, 0.005], s: [1, 0.5, 2] }, { g: new t.IcosahedronGeometry(0.031 * k, 1), c: back, p: [0, 0.064 * k, 0.11 * k], s: [0.85, 0.65, 1.35] }, { g: new t.IcosahedronGeometry(0.026 * k, 1), c: side, p: [0, 0.052 * k, 0.1 * k], s: [0.9, 0.6, 1.2] },
		...Array.from({ length: 9 }, (_, i): Part => ({ g: new t.IcosahedronGeometry((0.026 - i * 0.0019) * k, 1), c: back, p: [Math.sin(i * 0.36) * 0.06 * k, (0.036 - i * 0.0022) * k, (-0.085 - i * 0.025) * k], s: [1, 0.75, 1.7] })),
		...[-1, 1].flatMap((s): Part[] => [...[0.055, -0.055].flatMap((z): Part[] => [{ g: new t.BoxGeometry(0.06 * k, 0.012 * k, 0.014 * k), c: back, p: [s * 0.055 * k, 0.03 * k, z * k], r: [0, s * (z > 0 ? -0.5 : 0.6), s * -0.4] }, { g: new t.BoxGeometry(0.03 * k, 0.006 * k, 0.03 * k), c: back, p: [s * 0.085 * k, 0.008 * k, (z * 1.4) * k] }]), { g: new t.IcosahedronGeometry(0.006 * k, 0), c: 0x111111, p: [s * 0.023 * k, 0.072 * k, 0.123 * k] }]),
		...[0, 1, 2, 3, 4, 5, 6].map((i): Part => ({ g: fixed(t, new t.IcosahedronGeometry(0.008 * k, 0)), c: spots, p: [(i % 2 ? 1 : -1) * 0.014 * k, 0.073 * k, (0.06 - i * 0.02) * k], s: [1, 0.4, 1.3] })),
	];
	/** A snake or slow worm: the grass snake's shape in other colours, without its collar. */
	const serpent = (a: number, b: number): Part[] => make.ringelnatter!().filter((p) => p.c !== 0xf0d838).map((p): Part => ({ ...p, c: p.c === 0x6a7468 ? a : p.c === 0x5c665c ? b : p.c }));
	const darkened = (c: number) => [16, 8, 0].reduce((n, i) => n | (Math.round(((c >> i) & 255) * 0.78) << i), 0);
	const wings = (c: number, spots: number, w: number): Part[] => [-1, 1].flatMap((s) => [
		{ g: new t.CylinderGeometry(w, w, 0.008, 9), c, p: [s * w * 0.95, 0.03, w * 0.35], s: [1, 1, 0.8], r: [0, 0, s * 0.45] } as Part,
		{ g: new t.CylinderGeometry(w * 0.75, w * 0.75, 0.008, 9), c, p: [s * w * 0.75, 0.02, -w * 0.7], s: [1, 1, 0.8], r: [0, 0, s * 0.4] } as Part,
		{ g: new t.CylinderGeometry(w * 0.32, w * 0.32, 0.012, 8), c: spots, p: [s * w * 1.25, 0.062 + w * 0.12, w * 0.45], r: [0, 0, s * 0.45] } as Part,
	]);
	const make: Record<string, () => Part[]> = {
		amsel: () => songbird(0x1c1a1e, 0x26242a, 0xf0a020, 1.15),
		rotkehlchen: () => songbird(0x7a6448, 0xe0662c, 0x3a3028, 0.9),
		lerche: () => songbird(0xa8865a, 0xe8dcc0, 0x8a6a44, 0.95, true),
		steinkauz: () => {
			const parts: Part[] = [
				{ g: new t.IcosahedronGeometry(0.13, 1), c: 0x7a6044, p: [0, 0.17, 0], s: [1, 1.2, 0.9] },
				{ g: new t.IcosahedronGeometry(0.1, 1), c: 0xe0d4bc, p: [0, 0.16, 0.045], s: [0.95, 1.1, 0.9] },
				{ g: new t.IcosahedronGeometry(0.11, 1), c: 0x86694a, p: [0, 0.34, 0.01], s: [1.15, 0.8, 1] },
				{ g: new t.ConeGeometry(0.014, 0.04, 4), c: 0xd8c070, p: [0, 0.32, 0.12], r: [Math.PI, 0, 0] },
			];
			for (const s of [-1, 1]) parts.push({ g: new t.CylinderGeometry(0.036, 0.036, 0.012, 10), c: 0xf2d23a, p: [s * 0.045, 0.35, 0.105], r: [Math.PI / 2, 0, 0] }, { g: new t.CylinderGeometry(0.017, 0.017, 0.016, 8), c: 0x111111, p: [s * 0.045, 0.35, 0.108], r: [Math.PI / 2, 0, 0] });
			return parts;
		},
		igel: () => {
			const parts: Part[] = [
				{ g: new t.IcosahedronGeometry(0.13, 1), c: 0x5a4430, p: [0, 0.12, -0.02], s: [1, 0.85, 1.25] },
				{ g: new t.ConeGeometry(0.06, 0.13, 7), c: 0xb8946a, p: [0, 0.085, 0.18], r: [Math.PI / 2, 0, 0] },
				{ g: new t.IcosahedronGeometry(0.018, 0), c: 0x111111, p: [0, 0.085, 0.25] },
			];
			for (let i = 0; i < 46; i++) { const a = i * 2.39996, up = 0.12 + (i / 46) * 0.88, out = Math.sqrt(1 - Math.min(1, up) ** 2), v: V3 = [Math.cos(a) * out, up, Math.sin(a) * out]; parts.push({ g: fixed(t, new t.ConeGeometry(0.009, 0.075, 3)), c: i % 3 ? 0x7a6044 : 0xcab48a, p: [v[0] * 0.14, 0.11 + v[1] * 0.12, -0.03 + v[2] * 0.17], r: [Math.atan2(v[2], Math.hypot(v[0], v[1])) || 0.01, 0, -Math.atan2(v[0], v[1])] }); }
			for (const s of [-1, 1]) parts.push({ g: new t.IcosahedronGeometry(0.012, 0), c: 0x111111, p: [s * 0.04, 0.12, 0.18] });
			return parts;
		},
		frosch: () => {
			const green = 0x7a8a3c, parts: Part[] = [
				{ g: new t.IcosahedronGeometry(0.1, 1), c: green, p: [0, 0.08, 0], s: [0.95, 0.65, 1.2], r: [-0.35, 0, 0] },
				{ g: new t.IcosahedronGeometry(0.07, 1), c: 0xd8d49a, p: [0, 0.065, 0.06], s: [0.95, 0.6, 1] },
			];
			for (const s of [-1, 1]) parts.push({ g: new t.IcosahedronGeometry(0.026, 1), c: green, p: [s * 0.045, 0.15, 0.07] }, { g: new t.IcosahedronGeometry(0.014, 0), c: 0x111111, p: [s * 0.06, 0.155, 0.085] },
				{ g: new t.IcosahedronGeometry(0.05, 0), c: 0x6a7a34, p: [s * 0.09, 0.05, -0.05], s: [0.6, 0.7, 1.5] }, { g: new t.BoxGeometry(0.02, 0.07, 0.02), c: 0x6a7a34, p: [s * 0.065, 0.035, 0.08] });
			return parts;
		},
		kuhschelle: () => {
			const parts: Part[] = [];
			for (let i = 0; i < 7; i++) leaf(t, parts, [0, 0.02, 0], i * 0.9, 0.11, 0x8aa878, 0.5);
			for (const [x, z, h] of [[0, 0, 0.17], [0.07, 0.04, 0.13], [-0.05, 0.06, 0.12]] as const) parts.push({ g: new t.CylinderGeometry(0.008, 0.01, h, 5), c: 0xa8b89a, p: [x, h / 2, z] }, { g: new t.ConeGeometry(0.045, 0.07, 6), c: 0x7a4ab0, p: [x, h + 0.02, z], r: [Math.PI - 0.35, 0, 0.2] }, { g: new t.IcosahedronGeometry(0.018, 0), c: 0xf4c830, p: [x, h + 0.05, z] });
			return parts;
		},
		aronstab: () => {
			const parts: Part[] = [{ g: new t.CylinderGeometry(0.012, 0.016, 0.14, 6), c: 0x6a9a4a, p: [0, 0.07, 0] }, { g: new t.ConeGeometry(0.055, 0.2, 7), c: 0xcfe0a0, p: [0, 0.22, -0.02], s: [1, 1, 0.55] }, { g: new t.CylinderGeometry(0.012, 0.014, 0.13, 6), c: 0x6a3a58, p: [0, 0.22, 0.022] }];
			for (let i = 0; i < 4; i++) leaf(t, parts, [0, 0.01, 0], i * 1.57 + 0.4, 0.2, 0x2f6a34, 0.45);
			return parts;
		},
		pfifferling: () => [[0, 0, 1], [0.09, 0.05, 0.7], [-0.06, 0.08, 0.55]].flatMap(([x, z, k]): Part[] => [{ g: new t.CylinderGeometry(0.075 * k!, 0.016 * k!, 0.12 * k!, 9), c: 0xf0a82a, p: [x!, 0.06 * k!, z!] }, { g: new t.CylinderGeometry(0.06 * k!, 0.03 * k!, 0.012, 9), c: 0xd88a1a, p: [x!, 0.122 * k!, z!] }]),
		champignon: () => fungus(0xf4f0e6, 0xece4d4, 0xd88a8a, 1, 1),
		steinpilz: () => fungus(0x8a5428, 0xe8d4ac, 0xe8dca8, 1.25, 1.9),
		knollenblaetterpilz: () => [...fungus(0xa8b468, 0xf0ecd8, 0xffffff, 1.1, 0.8), { g: new t.CylinderGeometry(0.03, 0.036, 0.008, 9), c: 0xf8f4e8, p: [0, 0.1, 0] }, { g: new t.IcosahedronGeometry(0.036, 1), c: 0xf0ecdc, p: [0, 0.012, 0], s: [1, 0.7, 1] }],
		fliegenpilz: () => [...fungus(0xd82a20, 0xf4ecdc, 0xffffff, 1.3, 1), { g: new t.CylinderGeometry(0.036, 0.042, 0.008, 9), c: 0xf8f4e8, p: [0, 0.13, 0] },
			...[[0, 0.062, 0], [0.05, 0.046, 0.03], [-0.045, 0.048, 0.035], [0.01, 0.046, -0.06], [0.07, 0.022, -0.03], [-0.075, 0.022, -0.015], [0.02, 0.03, 0.075]].map(([x, y, z]): Part => ({ g: new t.IcosahedronGeometry(0.011, 0), c: 0xffffff, p: [x!, 0.185 + y!, z!], s: [1, 0.6, 1] }))],
		hirsch: () => {
			const fur = 0x8a5628, horn = 0xd8c090, parts: Part[] = [
				{ g: new t.IcosahedronGeometry(0.24, 1), c: fur, p: [0, 0.62, 0], s: [0.8, 0.85, 1.6] }, { g: new t.CylinderGeometry(0.075, 0.12, 0.36, 7), c: 0x74461f, p: [0, 0.86, 0.34], r: [0.5, 0, 0] },
				{ g: new t.IcosahedronGeometry(0.1, 1), c: fur, p: [0, 1.06, 0.46], s: [0.85, 0.85, 1.45] }, { g: new t.IcosahedronGeometry(0.03, 0), c: 0x1a1410, p: [0, 1.04, 0.6] }, { g: new t.IcosahedronGeometry(0.07, 0), c: 0xf0e4cc, p: [0, 0.66, -0.36] },
			];
			for (const s of [-1, 1]) {
				parts.push({ g: new t.ConeGeometry(0.035, 0.13, 4), c: fur, p: [s * 0.11, 1.12, 0.4], r: [0, 0, -s * 1.1] }, { g: new t.IcosahedronGeometry(0.014, 0), c: 0x111111, p: [s * 0.072, 1.09, 0.52] });
				// the antlers: a beam that leans out and back, three tines on it
				parts.push({ g: new t.CylinderGeometry(0.014, 0.02, 0.42, 5), c: horn, p: [s * 0.13, 1.33, 0.34], r: [-0.25, 0, -s * 0.42] });
				for (const [y, l] of [[1.22, 0.16], [1.34, 0.17], [1.46, 0.14]] as const) parts.push({ g: new t.ConeGeometry(0.013, l, 4), c: horn, p: [s * (0.1 + (y - 1.18) * 0.42), y + 0.03, 0.4 - (y - 1.2) * 0.2], r: [0.95, 0, -s * 0.2] });
				for (const z of [-0.24, 0.24]) parts.push({ g: new t.CylinderGeometry(0.026, 0.02, 0.5, 5), c: 0x5a3a1e, p: [s * 0.09, 0.25, z] });
			}
			return parts;
		},
		wildschwein: () => {
			const fur = 0x4a3c34, parts: Part[] = [
				{ g: new t.IcosahedronGeometry(0.2, 1), c: fur, p: [0, 0.34, 0], s: [0.8, 0.95, 1.5] }, { g: new t.IcosahedronGeometry(0.15, 1), c: 0x54453c, p: [0, 0.34, 0.27], s: [0.8, 0.9, 1.1] },
				{ g: new t.CylinderGeometry(0.045, 0.075, 0.2, 7), c: 0x5e4c42, p: [0, 0.29, 0.44], r: [Math.PI / 2, 0, 0] }, { g: new t.CylinderGeometry(0.046, 0.046, 0.02, 8), c: 0x9a7468, p: [0, 0.29, 0.55], r: [Math.PI / 2, 0, 0] },
			];
			for (let i = 0; i < 9; i++) parts.push({ g: new t.ConeGeometry(0.022, 0.1, 4), c: 0x2a221e, p: [0, 0.52 - Math.abs(i - 5) * 0.008, 0.26 - i * 0.06], r: [-0.5, 0, 0] });
			for (const s of [-1, 1]) {
				parts.push({ g: new t.ConeGeometry(0.04, 0.1, 4), c: fur, p: [s * 0.08, 0.49, 0.24], r: [0, 0, -s * 0.4] }, { g: new t.IcosahedronGeometry(0.013, 0), c: 0x111111, p: [s * 0.075, 0.39, 0.38] }, { g: new t.ConeGeometry(0.01, 0.06, 4), c: 0xf4ecd8, p: [s * 0.05, 0.3, 0.49], r: [-0.4, 0, -s * 0.3] });
				for (const z of [-0.18, 0.2]) parts.push({ g: new t.CylinderGeometry(0.03, 0.022, 0.2, 5), c: 0x2e2622, p: [s * 0.085, 0.1, z] });
			}
			return parts;
		},
		eichhoernchen: () => {
			const fur = 0xb0562a, parts: Part[] = [
				{ g: new t.IcosahedronGeometry(0.06, 1), c: fur, p: [0, 0.08, 0], s: [0.85, 1.25, 0.95] }, { g: new t.IcosahedronGeometry(0.042, 1), c: 0xf4ead8, p: [0, 0.08, 0.028], s: [0.8, 1.2, 0.8] }, { g: new t.IcosahedronGeometry(0.042, 1), c: fur, p: [0, 0.18, 0.03], s: [0.9, 0.9, 1.1] },
				{ g: new t.IcosahedronGeometry(0.02, 0), c: 0x8a6a34, p: [0, 0.12, 0.085], s: [0.9, 1.2, 0.9] }, { g: new t.IcosahedronGeometry(0.008, 0), c: 0x1a1410, p: [0, 0.178, 0.078] },
			];
			// the tail, an S behind it
			for (const [y, z, k] of [[0.05, -0.06, 0.7], [0.11, -0.1, 0.95], [0.18, -0.105, 1.1], [0.245, -0.075, 0.95], [0.27, -0.03, 0.6]] as const) parts.push({ g: new t.IcosahedronGeometry(0.045 * k, 1), c: k > 0.9 ? 0xc06a3a : fur, p: [0, y, z] });
			for (const s of [-1, 1]) parts.push({ g: new t.ConeGeometry(0.012, 0.045, 4), c: fur, p: [s * 0.024, 0.228, 0.02] }, { g: new t.IcosahedronGeometry(0.008, 0), c: 0x111111, p: [s * 0.03, 0.19, 0.056] }, { g: new t.BoxGeometry(0.016, 0.016, 0.06), c: fur, p: [s * 0.026, 0.125, 0.05] }, { g: new t.IcosahedronGeometry(0.03, 0), c: fur, p: [s * 0.035, 0.03, 0.02], s: [0.7, 0.7, 1.4] });
			return parts;
		},
		// a place for the pointer and the picture of the model list; the lights themselves are MapView3D's
		gluehwuermchen: () => [{ g: new t.IcosahedronGeometry(0.018, 0), c: 0xd8ff6a, p: [0, 0, 0] }],
		wurmfarn: () => { const parts: Part[] = []; for (let f = 0; f < 9; f++) { const a = f * 0.7, n = modelLevel() === "far" ? 5 : 9; for (let i = 1; i <= n; i++) { const k = i / n, o = 0.06 + k * 0.3, y = 0.5 * Math.sin(k * 1.9) * 0.95; for (const s of [-1, 1]) leaf(t, parts, [Math.cos(a) * o, y, Math.sin(a) * o], a + s * 1.15, 0.15 * (1.12 - k), f % 2 ? 0x3f7d33 : 0x4f8f3a, 0.15); } } for (let i = 0; i < 2; i++) parts.push({ g: new t.TorusGeometry(0.03, 0.011, 5, 10), c: 0x8aa850, p: [0.05 - i * 0.1, 0.24 + i * 0.05, 0.02], r: [0, i * 1.4, 0] }, { g: new t.CylinderGeometry(0.01, 0.012, 0.22 + i * 0.05, 5), c: 0x8aa050, p: [0.05 - i * 0.1, 0.11 + i * 0.02, 0.02] }); return parts; },
		frauenfarn: () => { const parts: Part[] = []; for (let f = 0; f < 11; f++) { const a = f * 0.571, n = modelLevel() === "far" ? 5 : 10; for (let i = 1; i <= n; i++) { const k = i / n, o = 0.04 + k * 0.33, y = 0.4 * Math.sin(k * 2.3); for (const s of [-1, 1]) leaf(t, parts, [Math.cos(a) * o, y, Math.sin(a) * o], a + s * 1.05, 0.12 * (1.1 - k), f % 2 ? 0x7cb858 : 0x92c86a, 0.05); } } return parts; },
		hirschzunge: () => { const parts: Part[] = [{ g: new t.IcosahedronGeometry(0.16, 0), c: STONE, p: [-0.08, 0.05, -0.06], s: [1.2, 0.7, 1] }, { g: new t.IcosahedronGeometry(0.1, 0), c: STONE_DARK, p: [0.14, 0.03, -0.1] }]; for (let i = 0; i < 9; i++) { const a = i * 0.7, lean = 0.5 + (i % 3) * 0.15; parts.push({ g: new t.IcosahedronGeometry(0.17, 1), c: i % 2 ? 0x3f9a44 : 0x2f7d38, p: [Math.cos(a) * 0.1, 0.17, Math.sin(a) * 0.1], s: [0.24, 1, 0.07], r: [Math.sin(a) * lean, -a + Math.PI / 2, -Math.cos(a) * lean] }); } return parts; },
		// the rare animals, one on each island
		wiedehopf: () => [...songbird(0xd89a62, 0xe0a878, 0x3a3028, 1.05), { g: new t.ConeGeometry(0.01, 0.13, 5), c: 0x3a3028, p: [0, 0.26, 0.22], r: [Math.PI / 2 + 0.25, 0, 0] },
			...[-2, -1, 0, 1, 2].flatMap((i): Part[] => [{ g: new t.BoxGeometry(0.012, 0.13, 0.022), c: 0xd88a4a, p: [0, 0.36 - Math.abs(i) * 0.012, 0.075 - i * 0.026], r: [i * -0.28, 0, 0] }, { g: new t.BoxGeometry(0.014, 0.03, 0.024), c: 0x1e1a18, p: [0, 0.425 - Math.abs(i) * 0.02, 0.08 - i * 0.045], r: [i * -0.28, 0, 0] }]),
			...[-1, 1].flatMap((s) => [0, 1, 2].map((i): Part => ({ g: new t.BoxGeometry(0.012, 0.05, 0.03), c: i % 2 ? 0xf4f0e6 : 0x1e1a18, p: [s * 0.092, 0.17, 0.02 - i * 0.05], r: [0.3, 0, 0] })))],
		papageitaucher: () => [
			{ g: new t.IcosahedronGeometry(0.14, 1), c: 0x1c1e24, p: [0, 0.22, -0.01], s: [0.85, 1.15, 0.9] }, { g: new t.IcosahedronGeometry(0.12, 1), c: 0xf6f4ee, p: [0, 0.2, 0.035], s: [0.82, 1.1, 0.85] },
			{ g: new t.IcosahedronGeometry(0.085, 1), c: 0x1c1e24, p: [0, 0.4, 0.01] }, { g: new t.IcosahedronGeometry(0.072, 1), c: 0xe8e6e0, p: [0, 0.395, 0.03] },
			{ g: new t.ConeGeometry(0.045, 0.12, 6), c: 0xe8622a, p: [0, 0.39, 0.13], r: [Math.PI / 2, 0, 0], s: [0.5, 1, 1.25] }, { g: new t.BoxGeometry(0.036, 0.08, 0.018), c: 0x3a5a78, p: [0, 0.39, 0.088] }, { g: new t.BoxGeometry(0.04, 0.07, 0.008), c: 0xf0c848, p: [0, 0.39, 0.101] },
			...[-1, 1].flatMap((s): Part[] => [{ g: new t.BoxGeometry(0.06, 0.016, 0.1), c: 0xe8722a, p: [s * 0.05, 0.02, 0.05] }, { g: new t.CylinderGeometry(0.012, 0.012, 0.1, 5), c: 0xe8722a, p: [s * 0.05, 0.06, 0.02] }, { g: new t.IcosahedronGeometry(0.01, 0), c: 0x111111, p: [s * 0.05, 0.415, 0.075] }, { g: new t.BoxGeometry(0.025, 0.17, 0.09), c: 0x1c1e24, p: [s * 0.12, 0.22, -0.02], r: [0.1, 0, s * 0.15] }]),
		],
		schleiereule: () => [
			{ g: new t.IcosahedronGeometry(0.13, 1), c: 0xd8a860, p: [0, 0.22, -0.01], s: [0.85, 1.3, 0.85] }, { g: new t.IcosahedronGeometry(0.11, 1), c: 0xf8f2e4, p: [0, 0.2, 0.04], s: [0.82, 1.3, 0.8] }, { g: new t.IcosahedronGeometry(0.1, 1), c: 0xd0a058, p: [0, 0.43, 0], s: [1.05, 1, 0.9] },
			...[-1, 1].flatMap((s): Part[] => [{ g: new t.CylinderGeometry(0.056, 0.05, 0.02, 12), c: 0xfcf8f0, p: [s * 0.036, 0.445, 0.085], r: [Math.PI / 2, 0, 0], s: [1, 1, 1.25] }, { g: new t.IcosahedronGeometry(0.015, 1), c: 0x14100e, p: [s * 0.036, 0.45, 0.1] }, { g: new t.BoxGeometry(0.03, 0.26, 0.12), c: 0xc8944c, p: [s * 0.112, 0.21, -0.03], r: [0.12, 0, s * 0.1] }, { g: new t.CylinderGeometry(0.012, 0.014, 0.08, 5), c: 0xe8dcc0, p: [s * 0.04, 0.04, 0.02] }]),
			{ g: new t.ConeGeometry(0.012, 0.045, 5), c: 0xe8c8a8, p: [0, 0.42, 0.105], r: [Math.PI, 0, 0] }, { g: new t.BoxGeometry(0.09, 0.02, 0.12), c: 0xd0a058, p: [0, 0.07, -0.12], r: [0.7, 0, 0] },
		],
		meeresschildkroete: () => [
			{ g: new t.IcosahedronGeometry(0.27, 2), c: 0x8a5a30, p: [0, 0.1, 0], s: [0.9, 0.42, 1.15] }, { g: new t.IcosahedronGeometry(0.26, 1), c: 0xe0c890, p: [0, 0.07, 0], s: [0.92, 0.26, 1.15] },
			...[[0, 0.14], [0, -0.03], [0, -0.19], [0.12, 0.07], [-0.12, 0.07], [0.12, -0.11], [-0.12, -0.11]].map(([x, z], i): Part => ({ g: new t.CylinderGeometry(0.066, 0.078, 0.02, 6), c: i % 2 ? 0x6e4424 : 0xa06a38, p: [x!, 0.2 - Math.abs(x!) * 0.35 - Math.abs(z!) * 0.12, z!], r: [z! * 0.9, 0.5, -x! * 2.2] })),
			{ g: new t.IcosahedronGeometry(0.085, 1), c: 0xb08850, p: [0, 0.12, 0.38], s: [0.85, 0.8, 1.15] }, { g: new t.CylinderGeometry(0.05, 0.06, 0.12, 7), c: 0xb89868, p: [0, 0.1, 0.3], r: [1.3, 0, 0] },
			...[-1, 1].flatMap((s): Part[] => [{ g: new t.IcosahedronGeometry(0.13, 1), c: 0xa07c48, p: [s * 0.32, 0.04, 0.17], s: [1.35, 0.2, 0.55], r: [0, s * 0.6, 0] }, { g: new t.IcosahedronGeometry(0.08, 1), c: 0xa07c48, p: [s * 0.2, 0.035, -0.28], s: [1, 0.2, 0.8], r: [0, s * -0.6, 0] }, { g: new t.IcosahedronGeometry(0.013, 0), c: 0x111111, p: [s * 0.06, 0.14, 0.43] }]),
		],
		luchs: () => {
			const fur = 0xb98a58, dark = 0x3a2c22, parts: Part[] = [
				{ g: new t.IcosahedronGeometry(0.17, 1), c: fur, p: [0, 0.38, -0.02], s: [0.78, 0.85, 1.6] }, { g: new t.IcosahedronGeometry(0.12, 1), c: 0xe8d8bc, p: [0, 0.32, 0.02], s: [0.7, 0.7, 1.7] }, { g: new t.IcosahedronGeometry(0.11, 1), c: fur, p: [0, 0.55, 0.27] },
				{ g: new t.IcosahedronGeometry(0.055, 1), c: 0xf4ead8, p: [0, 0.515, 0.355], s: [1.2, 0.8, 0.8] }, { g: new t.IcosahedronGeometry(0.014, 0), c: 0xb0605a, p: [0, 0.54, 0.4] }, { g: new t.CylinderGeometry(0.028, 0.032, 0.1, 6), c: fur, p: [0, 0.44, -0.3], r: [-0.8, 0, 0] }, { g: new t.CylinderGeometry(0.03, 0.03, 0.04, 6), c: 0x1a1614, p: [0, 0.48, -0.345], r: [-0.8, 0, 0] },
			];
			for (const s of [-1, 1]) {
				parts.push({ g: new t.ConeGeometry(0.04, 0.1, 4), c: fur, p: [s * 0.07, 0.67, 0.25] }, { g: new t.ConeGeometry(0.008, 0.07, 4), c: 0x14100e, p: [s * 0.072, 0.745, 0.25] }, { g: new t.ConeGeometry(0.035, 0.1, 4), c: 0xf0e4cc, p: [s * 0.1, 0.47, 0.28], r: [Math.PI, 0, s * 0.3] }, { g: new t.IcosahedronGeometry(0.016, 0), c: 0xd8b030, p: [s * 0.045, 0.565, 0.365] }, { g: new t.IcosahedronGeometry(0.008, 0), c: 0x111111, p: [s * 0.046, 0.565, 0.38] });
				for (const z of [0.17, -0.2]) parts.push({ g: new t.CylinderGeometry(0.036, 0.032, 0.3, 6), c: fur, p: [s * 0.08, 0.16, z] }, { g: new t.IcosahedronGeometry(0.048, 1), c: 0xd8b88c, p: [s * 0.08, 0.03, z + 0.02], s: [1, 0.6, 1.3] });
				for (let i = 0; i < 6; i++) parts.push({ g: new t.IcosahedronGeometry(0.02, 0), c: dark, p: [s * (0.1 + (i % 2) * 0.022), 0.45 - (i % 3) * 0.05, 0.16 - i * 0.07] });
			}
			return parts;
		},
		kegelrobbe: () => [
			{ g: new t.IcosahedronGeometry(0.17, 2), c: 0xf8f6f0, p: [0, 0.14, -0.05], s: [0.95, 0.78, 1.75] }, { g: new t.IcosahedronGeometry(0.125, 2), c: 0xfcfaf6, p: [0, 0.24, 0.24] }, { g: new t.IcosahedronGeometry(0.06, 1), c: 0xffffff, p: [0, 0.205, 0.34], s: [1.1, 0.8, 0.8] }, { g: new t.IcosahedronGeometry(0.02, 0), c: 0x1a1618, p: [0, 0.23, 0.385] },
			...[-1, 1].flatMap((s): Part[] => [{ g: new t.IcosahedronGeometry(0.024, 1), c: 0x141216, p: [s * 0.052, 0.27, 0.335] }, { g: new t.IcosahedronGeometry(0.007, 0), c: 0xffffff, p: [s * 0.046, 0.28, 0.355] }, { g: new t.IcosahedronGeometry(0.07, 1), c: 0xeae6dc, p: [s * 0.17, 0.05, 0.1], s: [1.3, 0.3, 0.8], r: [0, s * 0.5, 0] }, { g: new t.IcosahedronGeometry(0.065, 1), c: 0xeae6dc, p: [s * 0.06, 0.07, -0.36], s: [0.6, 0.35, 1.5], r: [0, s * -0.3, 0] }]),
		],
		feuersalamander: () => [
			{ g: new t.IcosahedronGeometry(0.06, 1), c: 0x17161a, p: [0, 0.05, 0], s: [0.9, 0.7, 2.3] }, { g: new t.IcosahedronGeometry(0.055, 1), c: 0x17161a, p: [0, 0.06, 0.17], s: [1.1, 0.7, 1.15] }, { g: new t.ConeGeometry(0.035, 0.26, 6), c: 0x17161a, p: [0, 0.042, -0.24], r: [-Math.PI / 2, 0, 0] },
			...[-1, 1].flatMap((s): Part[] => [...[0.1, -0.09].map((z): Part => ({ g: new t.BoxGeometry(0.1, 0.018, 0.024), c: 0x17161a, p: [s * 0.08, 0.02, z], r: [0, s * (z > 0 ? -0.5 : 0.5), s * -0.15] })), { g: new t.IcosahedronGeometry(0.012, 0), c: 0x050505, p: [s * 0.04, 0.085, 0.205] }, { g: new t.IcosahedronGeometry(0.02, 0), c: 0xf4c81c, p: [s * 0.032, 0.085, 0.16], s: [1, 0.5, 1.4] }, { g: new t.IcosahedronGeometry(0.02, 0), c: 0xf4c81c, p: [s * 0.03, 0.082, 0.05], s: [1, 0.5, 1.7] }, { g: new t.IcosahedronGeometry(0.018, 0), c: 0xf4c81c, p: [s * 0.032, 0.078, -0.06], s: [1, 0.5, 1.6] }]), { g: new t.IcosahedronGeometry(0.014, 0), c: 0xf4c81c, p: [0, 0.07, -0.2], s: [1, 0.5, 2.2] },
		],
		// upright in a little pool among seagrass
		seepferdchen: () => [
			{ g: new t.CylinderGeometry(0.3, 0.3, 0.012, 18), c: 0x5aa8c8, m: "none", p: [0, 0.008, 0], s: [1.1, 1, 0.9] }, ...[0, 1, 2, 3, 4, 5].map((i): Part => ({ g: new t.ConeGeometry(0.01, 0.2 + (i % 3) * 0.05, 4), c: 0x4a8a3c, p: [Math.cos(i * 1.1) * 0.15 - 0.03, 0.11, Math.sin(i * 1.1) * 0.12], r: [Math.sin(i) * 0.2, 0, Math.cos(i * 2) * 0.2] })),
			...[[0, 0.1, -0.01, 0.022], [0.0, 0.135, 0.008, 0.03], [0, 0.175, 0.018, 0.038], [0, 0.215, 0.016, 0.04], [0, 0.255, 0, 0.033], [0, 0.29, -0.006, 0.027]].map(([x, y, z, r]): Part => ({ g: new t.IcosahedronGeometry(r!, 1), c: 0xe89a3c, p: [x!, y!, z!], s: [0.8, 0.85, 1] })),
			{ g: new t.IcosahedronGeometry(0.036, 1), c: 0xe89a3c, p: [0, 0.325, 0.014], s: [0.75, 0.9, 1.15] }, { g: new t.CylinderGeometry(0.009, 0.013, 0.075, 6), c: 0xd8862c, p: [0, 0.312, 0.075], r: [1.35, 0, 0] }, { g: new t.TorusGeometry(0.028, 0.011, 6, 12), c: 0xd8862c, p: [0, 0.07, 0.016], r: [0, Math.PI / 2, 0] }, { g: new t.ConeGeometry(0.02, 0.04, 5), c: 0xf4c86a, p: [0, 0.37, 0], r: [-0.3, 0, 0] }, { g: new t.BoxGeometry(0.004, 0.06, 0.045), c: 0xf8dca0, p: [0, 0.22, -0.045] },
			...[-1, 1].map((s): Part => ({ g: new t.IcosahedronGeometry(0.008, 0), c: 0x141216, p: [s * 0.026, 0.335, 0.03] })),
		],
		flussregenpfeifer: () => [...songbird(0xa88a62, 0xf4f0e6, 0x2a2420, 0.85), { g: new t.CylinderGeometry(0.05, 0.055, 0.022, 9), c: 0x1a1618, p: [0, 0.18, 0.06], r: [0.5, 0, 0] }, { g: new t.TorusGeometry(0.013, 0.005, 5, 10), c: 0xf0c030, p: [0.04, 0.235, 0.105], r: [0, 1.2, 0] }, { g: new t.TorusGeometry(0.013, 0.005, 5, 10), c: 0xf0c030, p: [-0.04, 0.235, 0.105], r: [0, -1.2, 0] }],
		flussuferlaeufer: () => songbird(0x7a6a50, 0xf2eee2, 0x4a3c2c, 0.95),
		kormoran: () => {
			const black = 0x1e2224, parts: Part[] = [
				{ g: new t.IcosahedronGeometry(0.14, 1), c: black, p: [0, 0.3, 0], s: [0.85, 1.35, 0.9], r: [0.25, 0, 0] }, { g: new t.CylinderGeometry(0.035, 0.055, 0.26, 7), c: black, p: [0, 0.54, 0.05], r: [0.12, 0, 0] },
				{ g: new t.IcosahedronGeometry(0.055, 1), c: black, p: [0, 0.68, 0.08], s: [0.9, 0.85, 1.2] }, { g: new t.ConeGeometry(0.018, 0.13, 5), c: 0xc8b070, p: [0, 0.675, 0.18], r: [Math.PI / 2, 0, 0] }, { g: new t.IcosahedronGeometry(0.03, 0), c: 0xf0c848, p: [0, 0.65, 0.12] },
			];
			// its wings spread to dry
			for (const s of [-1, 1]) parts.push({ g: new t.BoxGeometry(0.34, 0.2, 0.02), c: 0x2a3032, p: [s * 0.27, 0.4, -0.02], r: [0, s * 0.25, s * 0.22] }, { g: new t.BoxGeometry(0.2, 0.15, 0.018), c: 0x1a1e20, p: [s * 0.5, 0.42, -0.08], r: [0, s * 0.4, s * -0.25] }, { g: new t.IcosahedronGeometry(0.011, 0), c: 0x2ac8a0, p: [s * 0.04, 0.69, 0.11] }, { g: new t.CylinderGeometry(0.014, 0.014, 0.12, 4), c: 0x1a1a1a, p: [s * 0.045, 0.06, 0] });
			return parts;
		},
		graureiher: () => heron(0x8c98a4, 0xe8ecee, 0xe0a030, true),
		silberreiher: () => heron(0xf6f6f2, 0xffffff, 0xe8b830, false),
		stockente: () => swimmer({ body: 0xa8a49c, breast: 0x6a3a26, head: 0x1f7a48, beak: 0xd8c040, ring: 0xf4f4f0 }),
		reiherente: () => swimmer({ body: 0x26242c, breast: 0x26242c, head: 0x2c2438, beak: 0x8aa0b8, flank: 0xf4f2ec, crest: 0x2c2438, eye: 0xf0c830, k: 0.92 }),
		tafelente: () => swimmer({ body: 0xb8b8b6, breast: 0x262426, head: 0x9a4a28, beak: 0x5a6a7a, eye: 0xd83a2a, k: 0.95 }),
		gaensesaeger: () => swimmer({ body: 0xf2eee4, breast: 0xf6ece0, head: 0x1e5a40, beak: 0xc83a2a, k: 1.15, bill: 0.12 }),
		hoeckerschwan: () => [...swimmer({ body: 0xf8f8f4, breast: 0xf8f8f4, head: 0xf8f8f4, beak: 0xe8722a, k: 1.9, neck: 0.2 }), { g: new t.IcosahedronGeometry(0.03, 0), c: 0x1a1618, p: [0, 0.685, 0.462] }],
		graugans: () => goose(0x8e8578, 0xa0968a, 0xe0a090, 0xe8965a),
		nilgans: () => goose(0xb89a74, 0xd8c8ac, 0xe08a9a, 0xe0909a, 0x7a3a22),
		haubentaucher: () => [...swimmer({ body: 0x6a5442, breast: 0xf4efe4, head: 0xf4efe4, beak: 0xd88a6a, eye: 0xc02a20, k: 1.05, neck: 0.18, bill: 0.11 }), ...[-1, 1].flatMap((s): Part[] => [{ g: new t.ConeGeometry(0.022, 0.1, 4), c: 0x1e1a1a, p: [s * 0.03, 0.43, 0.16], r: [-0.4, 0, -s * 0.35] }, { g: new t.IcosahedronGeometry(0.034, 0), c: 0xb0582a, p: [s * 0.05, 0.325, 0.17], s: [0.6, 1.2, 1] }]), { g: new t.BoxGeometry(0.07, 0.02, 0.1), c: 0x1e1a1a, p: [0, 0.405, 0.185] }],
		zwergtaucher: () => swimmer({ body: 0x5a4232, breast: 0x6a4a36, head: 0x4a2e24, beak: 0x2a2420, flank: 0xa88a64, k: 0.68, neck: 0.06, bill: 0.05 }),
		blaesshuhn: () => swimmer({ body: 0x2c2e34, breast: 0x2c2e34, head: 0x1e2024, beak: 0xf4f2ec, shield: 0xffffff, eye: 0xc83a2a, k: 0.95, bill: 0.06 }),
		teichralle: () => swimmer({ body: 0x4a4038, breast: 0x3e464e, head: 0x343a42, beak: 0xf0c830, flank: 0x6a6660, shield: 0xd8342a, eye: 0xc83a2a, k: 0.82, bill: 0.06 }),
		// stiff among the reeds, its beak to the sky
		rohrdommel: () => [
			{ g: new t.IcosahedronGeometry(0.13, 1), c: 0xb8904e, p: [0, 0.36, 0], s: [0.8, 1.25, 0.9] }, { g: new t.CylinderGeometry(0.045, 0.08, 0.3, 8), c: 0xc89e5c, p: [0, 0.6, 0.03] }, { g: new t.IcosahedronGeometry(0.05, 1), c: 0xb8904e, p: [0, 0.76, 0.04], s: [0.85, 1.1, 0.95] }, { g: new t.ConeGeometry(0.02, 0.17, 5), c: 0xa8a048, p: [0, 0.89, 0.06], r: [0.15, 0, 0] },
			...[0, 1, 2, 3, 4, 5].map((i): Part => ({ g: new t.BoxGeometry(0.014, 0.1, 0.012), c: 0x5e3f22, p: [((i % 3) - 1) * 0.035, 0.38 + Math.floor(i / 3) * 0.2, 0.112 - Math.floor(i / 3) * 0.035], r: [-0.12, 0, 0] })),
			...[-1, 1].flatMap((s): Part[] => [{ g: new t.CylinderGeometry(0.014, 0.014, 0.22, 5), c: 0x8a9a48, p: [s * 0.045, 0.11, 0] }, { g: new t.IcosahedronGeometry(0.009, 0), c: 0x111111, p: [s * 0.036, 0.78, 0.075] }, { g: new t.IcosahedronGeometry(0.1, 1), c: 0x8a6434, p: [s * 0.08, 0.36, -0.03], s: [0.35, 1.2, 0.9] }]),
			...[0, 1, 2, 3, 4, 5, 6].map((i): Part => ({ g: new t.CylinderGeometry(0.008, 0.011, 0.8 + (i % 3) * 0.14, 4), c: i % 2 ? 0x8fa252 : 0x7d9248, p: [Math.cos(i * 0.9 + 2) * 0.2, 0.42, Math.sin(i * 0.9 + 2) * 0.16 - 0.06] })),
		],
		// it clings to a stalk of reed
		teichrohrsaenger: () => [...songbird(0xa07a50, 0xefe2c4, 0x7a6048, 0.8).map((x): Part => ({ ...x, p: [x.p![0], x.p![1] + 0.42, x.p![2]] })), ...[0, 1, 2].map((i): Part => ({ g: new t.CylinderGeometry(0.009, 0.012, 0.95 - i * 0.1, 4), c: i % 2 ? 0x8fa252 : 0x7d9248, p: [(i - 1) * 0.07, 0.46, -0.02 + i * 0.01] })), { g: new t.CylinderGeometry(0.024, 0.024, 0.14, 6), c: 0x6e4a30, p: [0.07, 0.86, 0] }],
		rohrweihe: () => [
			{ g: new t.IcosahedronGeometry(0.08, 1), c: 0x6e4a30, p: [0, 0.5, 0], s: [0.8, 0.8, 1.9] }, { g: new t.IcosahedronGeometry(0.05, 1), c: 0xd8b878, p: [0, 0.53, 0.16] }, { g: new t.ConeGeometry(0.016, 0.05, 4), c: 0x2a2420, p: [0, 0.52, 0.215], r: [Math.PI / 2 + 0.3, 0, 0] }, { g: new t.BoxGeometry(0.09, 0.012, 0.2), c: 0xb0aca4, p: [0, 0.5, -0.22] },
			...[-1, 1].flatMap((s): Part[] => [{ g: new t.BoxGeometry(0.24, 0.014, 0.17), c: 0x6e4a30, p: [s * 0.16, 0.55, 0.01], r: [0, 0, s * 0.35] }, { g: new t.BoxGeometry(0.2, 0.012, 0.14), c: 0xa8a8a6, p: [s * 0.35, 0.625, 0], r: [0, s * 0.15, s * 0.35] }, { g: new t.BoxGeometry(0.12, 0.012, 0.09), c: 0x1e1a1a, p: [s * 0.49, 0.675, -0.03], r: [0, s * 0.3, s * 0.35] }]),
		],
		schmetterling: () => [...wings(0xb8402a, 0x3a5ab8, 0.075), { g: new t.CylinderGeometry(0.01, 0.012, 0.16, 5), c: 0x2a201c, p: [0, 0.015, 0], r: [Math.PI / 2, 0, 0] }],
		zitronenfalter: () => [...wings(0xf0e24a, 0xe08a2a, 0.072), { g: new t.CylinderGeometry(0.01, 0.012, 0.15, 5), c: 0x6a5a34, p: [0, 0.015, 0], r: [Math.PI / 2, 0, 0] }],
		blaeuling: () => [...wings(0x4a78e0, 0xdfe8ff, 0.055), { g: new t.CylinderGeometry(0.008, 0.01, 0.12, 5), c: 0x4a5268, p: [0, 0.012, 0], r: [Math.PI / 2, 0, 0] }],
		// out of its hill of earth: the head, the snout and the two pink hands
		maulwurf: () => [
			{ g: new t.IcosahedronGeometry(0.2, 1), c: 0x5e432c, p: [0, 0, 0], s: [1.15, 0.5, 1.1] }, ...[0, 1, 2, 3, 4, 5, 6].map((i): Part => ({ g: new t.IcosahedronGeometry(0.045, 0), c: i % 2 ? 0x6e5036 : 0x4c3522, p: [Math.cos(i * 0.9) * 0.2, 0.03, Math.sin(i * 0.9) * 0.19] })),
			{ g: new t.IcosahedronGeometry(0.095, 1), c: 0x37333c, p: [0, 0.13, 0.03], s: [1, 1.05, 1.15] }, { g: new t.ConeGeometry(0.032, 0.09, 7), c: 0xeaa09a, p: [0, 0.14, 0.155], r: [Math.PI / 2, 0, 0] },
			...[-1, 1].flatMap((s): Part[] => [{ g: new t.IcosahedronGeometry(0.042, 1), c: 0xeaa09a, p: [s * 0.11, 0.095, 0.1], s: [1.1, 0.45, 1.2] }, { g: new t.IcosahedronGeometry(0.008, 0), c: 0x141216, p: [s * 0.04, 0.17, 0.11] }]),
		],
		hummel: () => [
			{ g: new t.IcosahedronGeometry(0.05, 1), c: 0x201a18, p: [0, 0, 0], s: [1, 0.95, 1.3] }, { g: new t.CylinderGeometry(0.05, 0.05, 0.022, 10), c: 0xf0b820, p: [0, 0, 0.035], r: [Math.PI / 2, 0, 0] },
			{ g: new t.IcosahedronGeometry(0.036, 1), c: 0xf2ece0, p: [0, 0, -0.05] }, { g: new t.IcosahedronGeometry(0.03, 1), c: 0x201a18, p: [0, 0.005, 0.07] },
			...[-1, 1].map((s): Part => ({ g: new t.IcosahedronGeometry(0.04, 0), c: 0xd8e4ea, m: "none", p: [s * 0.055, 0.045, -0.005], s: [1.2, 0.15, 0.7], r: [0, 0, s * 0.4] })),
		],
		marienkaefer: () => [
			{ g: new t.IcosahedronGeometry(0.05, 1), c: 0xd0281e, p: [0, 0, 0], s: [1, 0.7, 1.15] }, { g: new t.IcosahedronGeometry(0.028, 1), c: 0x1a1618, p: [0, -0.003, 0.055] }, { g: new t.BoxGeometry(0.004, 0.012, 0.1), c: 0x1a1618, p: [0, 0.032, -0.005] },
			...([[0.022, 0.02], [-0.022, 0.02], [0.03, -0.018], [-0.03, -0.018]] as const).map(([x, z]): Part => ({ g: new t.IcosahedronGeometry(0.011, 0), c: 0x1a1618, p: [x, 0.028, z] })),
		],
		kohlmeise: () => gardenbird({ back: 0x7a8a4a, breast: 0xf0d23c, beak: 0x3a3a40, k: 0.9, head: 0x1e1c20, cheek: 0xf6f4ec, wing: 0x5a7090, bib: 0x1e1c20 }),
		blaumeise: () => gardenbird({ back: 0x7a9a58, breast: 0xf4dc58, beak: 0x4a4a50, k: 0.8, head: 0x4a88d8, cheek: 0xf8f6ee, wing: 0x4a80c8, tail: 0x4a80c8 }),
		buchfink: () => gardenbird({ back: 0x8a5a40, breast: 0xd88a6a, beak: 0x7a8498, k: 0.95, head: 0x7088a8, wing: 0x2e2a2c, bar: 0xf4f0e8, tail: 0x3a3436 }),
		haussperling: () => gardenbird({ back: 0x8a5c38, breast: 0xc8b898, beak: 0x2e2a2a, k: 0.95, head: 0x8a8680, cheek: 0xd8d4c8, wing: 0x6a4428, bar: 0xf0e8d8, bib: 0x1e1c20 }),
		feldsperling: () => gardenbird({ back: 0x9a6a42, breast: 0xdccfb4, beak: 0x2e2a2a, k: 0.88, head: 0x8a4a2a, cheek: 0xf6f2e6, wing: 0x6a4428, bar: 0xf0e8d8, bib: 0x2a2422 }),
		zaunkoenig: () => gardenbird({ back: 0x8a5a36, breast: 0xc8a07a, beak: 0x6a4a34, k: 0.7, wing: 0x6a4428, up: true }),
		star: () => gardenbird({ back: 0x2a2834, breast: 0x34304a, beak: 0xe8c030, k: 1.1, head: 0x2e2a44, wing: 0x3a3a34, dots: 0xe8e0c0 }),
		moenchsgrasmuecke: () => gardenbird({ back: 0x8a887e, breast: 0xc8c6ba, beak: 0x3a3a3e, k: 0.9, head: 0xa8a69c, cap: 0x1e1c20, wing: 0x6e6c62 }),
		stieglitz: () => gardenbird({ back: 0xb08a58, breast: 0xf0e6d4, beak: 0xe8d0b0, k: 0.85, head: 0xf6f0e4, cap: 0x1e1c20, bib: 0xc8242a, wing: 0x1e1c20, bar: 0xf4cc28, tail: 0x1e1c20 }),
		elster: () => gardenbird({ back: 0x1e1c20, breast: 0xf8f6f2, beak: 0x2a2a2e, k: 1.5, wing: 0x2a58a0, bar: 0xf4f2ee, tail: 0x1e4a5a, long: true }),
		eichelhaeher: () => gardenbird({ back: 0xb88a72, breast: 0xd0a48e, beak: 0x2e2a2a, k: 1.45, wing: 0x1e1c20, bar: 0x4a9ae0, tail: 0x1e1c20, bib: 0x1e1c20 }),
		rabenkraehe: () => gardenbird({ back: 0x22222a, breast: 0x2c2c36, beak: 0x1a1a20, k: 1.75 }),
		dohle: () => gardenbird({ back: 0x2a2a32, breast: 0x4a4a54, beak: 0x1e1e22, k: 1.4, head: 0x8a8c98, cap: 0x1e1c20 }),
		ringeltaube: () => gardenbird({ back: 0x8a98ac, breast: 0xc8a0ac, beak: 0xf0a040, k: 1.6, wing: 0x7a8698, bar: 0xf6f6f4, ring: 0xf6f6f4 }),
		tuerkentaube: () => gardenbird({ back: 0xc8b8a8, breast: 0xdccabc, beak: 0x4a4448, k: 1.35, wing: 0xb0a090, ring: 0x2a2628 }),
		rauchschwalbe: () => gardenbird({ back: 0x24386a, breast: 0xf4ead8, beak: 0x22222a, k: 0.9, bib: 0xa83a22, fork: true }),
		mehlschwalbe: () => gardenbird({ back: 0x24386a, breast: 0xfafaf6, beak: 0x22222a, k: 0.85, bar: 0xfafaf6, fork: true }),
		hausrotschwanz: () => gardenbird({ back: 0x3e3e46, breast: 0x2a2a30, beak: 0x1e1e22, k: 0.92, bar: 0xe0e0dc, tail: 0xd8582a }),
		turmfalke: () => gardenbird({ back: 0xb0683c, breast: 0xe8d0a4, beak: 0x4a4c54, k: 1.45, head: 0x8a94a0, wing: 0xb0683c, tail: 0x8a94a0, dots: 0x4a2c1c, long: true }),
		buntspecht: () => gardenbird({ back: 0x1e1c20, breast: 0xf0e8dc, beak: 0x4a4a50, k: 1.25, cheek: 0xfaf6ee, wing: 0x1e1c20, bar: 0xfaf6ee, cap: 0xc8242a, tail: 0xc8242a }),
		admiral: () => [...wings(0x2a2026, 0xd8442a, 0.074), { g: new t.CylinderGeometry(0.01, 0.012, 0.15, 5), c: 0x2a201c, p: [0, 0.015, 0], r: [Math.PI / 2, 0, 0] }],
		"kleiner-fuchs": () => [...wings(0xe0702a, 0x2a201c, 0.066), { g: new t.CylinderGeometry(0.01, 0.012, 0.15, 5), c: 0x2a201c, p: [0, 0.015, 0], r: [Math.PI / 2, 0, 0] }],
		distelfalter: () => [...wings(0xe8985a, 0x2a2022, 0.074), { g: new t.CylinderGeometry(0.01, 0.012, 0.15, 5), c: 0x2a201c, p: [0, 0.015, 0], r: [Math.PI / 2, 0, 0] }],
		schwalbenschwanz: () => [...wings(0xf4e070, 0x26221e, 0.088), { g: new t.CylinderGeometry(0.01, 0.012, 0.15, 5), c: 0x2a201c, p: [0, 0.015, 0], r: [Math.PI / 2, 0, 0] }, ...[-1, 1].map((s): Part => ({ g: new t.BoxGeometry(0.012, 0.006, 0.07), c: 0x26221e, p: [s * 0.06, 0.03, -0.14] }))],
		kaisermantel: () => [...wings(0xe8882e, 0x5a3418, 0.082), { g: new t.CylinderGeometry(0.01, 0.012, 0.15, 5), c: 0x2a201c, p: [0, 0.015, 0], r: [Math.PI / 2, 0, 0] }],
		schachbrett: () => [...wings(0xf4f2ea, 0x26222a, 0.068), { g: new t.CylinderGeometry(0.01, 0.012, 0.15, 5), c: 0x2a201c, p: [0, 0.015, 0], r: [Math.PI / 2, 0, 0] }],
		trauermantel: () => [...wings(0x5a2430, 0xf4e6a8, 0.086), { g: new t.CylinderGeometry(0.01, 0.012, 0.15, 5), c: 0x2a201c, p: [0, 0.015, 0], r: [Math.PI / 2, 0, 0] }],
		zauneidechse: () => lizard(0x8a7448, 0x6aa838, 0x4a3a24, 1),
		mauereidechse: () => lizard(0x7a6a52, 0x8a7c64, 0x3a3026, 0.85),
		smaragdeidechse: () => lizard(0x4ab838, 0x3a9ad0, 0x2f7a28, 1.3),
		blindschleiche: () => serpent(0xb07a48, 0x9a683c),
		schlingnatter: () => serpent(0x8a7a66, 0x5e5040),
		aeskulapnatter: () => serpent(0x8a8448, 0x6e6a38),
		steinkrebs: () => make.edelkrebs!().map((p): Part => ({ ...p, c: p.c === 0x111111 ? p.c : p.c === 0x8a563c ? 0x8a8a68 : 0x6a6c50 })),
		bachflohkrebs: () => [...[0, 1, 2, 3, 4, 5].map((i): Part => ({ g: new t.IcosahedronGeometry(0.03 - Math.abs(i - 2) * 0.003, 1), c: i % 2 ? 0xc89a5a : 0xb4864a, p: [0, 0.035 + Math.sin(i * 0.55) * 0.045, 0.06 - i * 0.028], s: [0.6, 1, 0.8] })), ...[-1, 1].flatMap((s): Part[] => [{ g: new t.CylinderGeometry(0.002, 0.002, 0.07, 3), c: 0x9a6a34, p: [s * 0.01, 0.06, 0.11], r: [1.2, 0, s * -0.3] }, ...[0, 1, 2].map((i): Part => ({ g: new t.BoxGeometry(0.004, 0.035, 0.006), c: 0x9a6a34, p: [s * 0.014, 0.018, 0.04 - i * 0.03] }))]), { g: new t.IcosahedronGeometry(0.07, 0), c: STONE, p: [-0.1, 0.02, -0.04], s: [1.2, 0.6, 1] }],
		koecherfliege: () => [...Array.from({ length: 22 }, (_, i): Part => ({ g: new t.IcosahedronGeometry(0.019, 0), c: [0xa8a292, 0x7a7468, 0xc8b890, 0x8a6a4a][i % 4]!, p: [Math.cos(i * 2.1) * 0.026, 0.034 + Math.sin(i * 2.1) * 0.026, 0.06 - i * 0.008] })), { g: new t.CylinderGeometry(0.014, 0.016, 0.05, 6), c: 0xc8a468, p: [0, 0.034, 0.085], r: [Math.PI / 2, 0, 0] }, { g: new t.IcosahedronGeometry(0.016, 1), c: 0x4a2f1c, p: [0, 0.036, 0.115] }, ...[-1, 1].flatMap((s) => [0.085, 0.1].map((z): Part => ({ g: new t.BoxGeometry(0.035, 0.004, 0.005), c: 0x4a2f1c, p: [s * 0.024, 0.024, z], r: [0, s * -0.4, s * -0.5] })))],
		prachtlibelle: () => [{ g: new t.CylinderGeometry(0.008, 0.006, 0.24, 6), c: 0x1f6a78, p: [0, 0, -0.08], r: [Math.PI / 2, 0, 0] }, { g: new t.IcosahedronGeometry(0.02, 1), c: 0x1a5a6a, p: [0, 0.004, 0.045] }, { g: new t.IcosahedronGeometry(0.021, 1), c: 0x143a48, p: [0, 0.006, 0.075] }, ...[-1, 1].flatMap((s) => [0.045, 0.01].map((z): Part => ({ g: new t.IcosahedronGeometry(0.08, 1), c: z > 0.03 ? 0x1f3a9a : 0x2a4ab0, p: [s * 0.085, 0.035, z - 0.01], s: [1, 0.05, 0.38], r: [0, s * (z > 0.03 ? -0.1 : 0.3), s * 0.35] })))],
		gebirgsstelze: () => gardenbird({ back: 0x7a8490, breast: 0xf0dc40, beak: 0x2a2a2e, k: 0.95, wing: 0x3a3a40, bib: 0x1e1c20, tail: 0x2a2a30, long: true }),
		wasseramsel: () => gardenbird({ back: 0x4a3830, breast: 0x5a3a2a, beak: 0x2a2624, k: 1.1, bib: 0xfafaf6, up: true }),
		eisvogel: () => [...gardenbird({ back: 0x1f8ad0, breast: 0xe8802a, beak: 0x2a2624, k: 1, cheek: 0xf0a050, wing: 0x1a7a98, ring: 0xfafaf6, dots: 0xe8802a }), { g: new t.ConeGeometry(0.013, 0.11, 5), c: 0x2a2624, p: [0, 0.255, 0.2], r: [Math.PI / 2, 0, 0] }],
		// a heap of needles with its ants on it, a stump beside
		ameisenhuegel: () => [
			{ g: new t.ConeGeometry(0.3, 0.3, 12), c: 0x8a6238, p: [0, 0.14, 0] }, { g: new t.IcosahedronGeometry(0.15, 1), c: 0x7a5630, p: [0, 0.2, 0], s: [1, 0.8, 1] }, { g: new t.CylinderGeometry(0.08, 0.1, 0.16, 8), c: 0x6b4a2e, p: [0.24, 0.07, -0.16] }, { g: new t.CylinderGeometry(0.07, 0.07, 0.012, 8), c: 0xc8a06a, p: [0.24, 0.155, -0.16] },
			...Array.from({ length: modelLevel() === "far" ? 10 : 46 }, (_, i): Part => { const a = i * 2.4, k = (i + 1) / 47, o = 0.29 * k; return { g: fixed(t, new t.BoxGeometry(0.06, 0.006, 0.006)), c: [0xb08850, 0x5a3c20, 0xc8a468][i % 3]!, p: [Math.cos(a) * o, 0.295 - k * 0.27, Math.sin(a) * o], r: [0, i * 1.7, 0.5 - (i % 3) * 0.4] }; }),
			...Array.from({ length: modelLevel() === "far" ? 0 : 12 }, (_, i): Part => { const a = i * 1.9, k = 0.25 + (i % 5) * 0.17, o = 0.3 * k; return { g: fixed(t, new t.IcosahedronGeometry(0.011, 0)), c: i % 2 ? 0x8a2f1e : 0x2a1612, p: [Math.cos(a) * o, 0.312 - k * 0.27, Math.sin(a) * o], r: [0, a, 0], s: [0.8, 0.7, 1.8] }; }),
		],
		// it never lands: a dark crescent in the air
		mauersegler: () => [{ g: new t.IcosahedronGeometry(0.045, 1), c: 0x3a342e, p: [0, 0.3, 0], s: [0.9, 0.8, 2.2] }, ...[-1, 1].flatMap((s): Part[] => [{ g: new t.BoxGeometry(0.15, 0.01, 0.06), c: 0x3a342e, p: [s * 0.09, 0.32, 0.01], r: [0, s * 0.3, s * 0.1] }, { g: new t.BoxGeometry(0.17, 0.008, 0.035), c: 0x2e2a26, p: [s * 0.23, 0.33, -0.06], r: [0, s * 0.65, s * 0.05] }, { g: new t.BoxGeometry(0.014, 0.008, 0.09), c: 0x3a342e, p: [s * 0.022, 0.3, -0.13], r: [0, s * -0.25, 0] }])],
		laubfrosch: () => toad(0x6ac83a, 0xf0ecd0, 0.8),
		erdkroete: () => [...toad(0x8a6a44, 0xd8c8a4, 1.2), ...[0, 1, 2, 3, 4, 5, 6].map((i): Part => ({ g: new t.IcosahedronGeometry(0.014, 0), c: 0x5a4228, p: [Math.sin(i * 2.4) * 0.07, 0.15 - (i % 3) * 0.012, -0.03 + Math.cos(i * 2.4) * 0.06] }))],
		bergmolch: () => [
			{ g: new t.IcosahedronGeometry(0.05, 1), c: 0x4a5f88, p: [0, 0.055, 0], s: [0.85, 0.65, 2] }, { g: new t.IcosahedronGeometry(0.044, 1), c: 0xf0802a, p: [0, 0.042, 0.01], s: [0.85, 0.6, 1.9] }, { g: new t.IcosahedronGeometry(0.038, 1), c: 0x4a5f88, p: [0, 0.062, 0.12], s: [0.95, 0.65, 1.1] },
			...[0, 1, 2, 3].map((i): Part => ({ g: new t.BoxGeometry(0.018, 0.045 - i * 0.008, 0.06), c: 0x3f5278, p: [Math.sin(i * 0.7) * 0.03, 0.05, -0.12 - i * 0.045], r: [0, Math.cos(i * 0.7) * -0.4, 0] })),
			...[-1, 1].flatMap((s) => [0.07, -0.06].map((z): Part => ({ g: new t.BoxGeometry(0.075, 0.014, 0.018), c: 0x4a5f88, p: [s * 0.06, 0.024, z], r: [0, s * (z > 0 ? -0.5 : 0.5), s * -0.35] }))), ...[-1, 1].map((s): Part => ({ g: new t.IcosahedronGeometry(0.008, 0), c: 0x111111, p: [s * 0.024, 0.08, 0.135] })),
		],
		sumpfschildkroete: () => [
			{ g: new t.SphereGeometry(0.15, 12, 7, 0, Math.PI * 2, 0, Math.PI / 2), c: 0x3a4634, p: [0, 0.05, 0], s: [0.9, 0.62, 1.15] }, { g: new t.CylinderGeometry(0.15, 0.14, 0.022, 14), c: 0x8a8a50, p: [0, 0.045, 0], s: [0.9, 1, 1.15] },
			...[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((i): Part => { const a = i * 2.4, o = 0.035 + (i % 3) * 0.035; return { g: new t.BoxGeometry(0.008, 0.006, 0.026), c: 0xe8d850, p: [Math.cos(a) * o, 0.05 + 0.093 * Math.sqrt(1 - (o / 0.135) ** 2) + 0.002, Math.sin(a) * o * 1.2], r: [0, a, 0] }; }),
			{ g: new t.CylinderGeometry(0.026, 0.032, 0.09, 7), c: 0x3e4a34, p: [0, 0.075, 0.18], r: [1.1, 0, 0] }, { g: new t.IcosahedronGeometry(0.036, 1), c: 0x3e4a34, p: [0, 0.1, 0.23], s: [0.9, 0.8, 1.15] },
			...[-1, 1].flatMap((s): Part[] => [...[0.1, -0.1].map((z): Part => ({ g: new t.IcosahedronGeometry(0.036, 1), c: 0x2e3a2c, p: [s * 0.13, 0.028, z], s: [1.3, 0.6, 1] })), { g: new t.IcosahedronGeometry(0.007, 0), c: 0xe8d850, p: [s * 0.03, 0.112, 0.25] }]),
		],
		ringelnatter: () => [
			...Array.from({ length: 18 }, (_, i): Part => ({ g: new t.IcosahedronGeometry(0.03 - i * 0.0008, 1), c: i % 2 ? 0x6a7468 : 0x5c665c, p: [Math.sin(i * 0.55) * 0.07, 0.024, 0.16 - i * 0.027], s: [1.15, 0.9, 1.5] })),
			{ g: new t.CylinderGeometry(0.019, 0.022, 0.1, 7), c: 0x6a7468, p: [0, 0.055, 0.18], r: [0.6, 0, 0] }, { g: new t.IcosahedronGeometry(0.03, 1), c: 0x5c665c, p: [0, 0.1, 0.22], s: [0.9, 0.6, 1.3] },
			...[-1, 1].flatMap((s): Part[] => [{ g: new t.IcosahedronGeometry(0.014, 0), c: 0xf0d838, p: [s * 0.02, 0.1, 0.188] }, { g: new t.IcosahedronGeometry(0.006, 0), c: 0x111111, p: [s * 0.022, 0.108, 0.235] }]), { g: new t.BoxGeometry(0.004, 0.003, 0.04), c: 0xc83a2a, p: [0, 0.095, 0.27] },
		],
		biber: () => [
			{ g: new t.IcosahedronGeometry(0.16, 1), c: 0x7a5234, p: [0, 0.16, -0.02], s: [0.95, 0.95, 1.15] }, { g: new t.IcosahedronGeometry(0.1, 1), c: 0x7a5234, p: [0, 0.29, 0.13], s: [0.95, 0.9, 1.15] }, { g: new t.IcosahedronGeometry(0.055, 1), c: 0x9a7450, p: [0, 0.265, 0.225] }, { g: new t.BoxGeometry(0.03, 0.035, 0.01), c: 0xf0a040, p: [0, 0.225, 0.258] },
			{ g: new t.CylinderGeometry(0.085, 0.07, 0.02, 10), c: 0x4a3c34, p: [0, 0.03, -0.27], s: [0.85, 1, 1.6] }, { g: new t.CylinderGeometry(0.012, 0.012, 0.3, 5), c: 0xb08a58, p: [0, 0.17, 0.19], r: [0, 0, Math.PI / 2 - 0.15] },
			...[-1, 1].flatMap((s): Part[] => [{ g: new t.IcosahedronGeometry(0.01, 0), c: 0x111111, p: [s * 0.06, 0.315, 0.215] }, { g: new t.IcosahedronGeometry(0.022, 0), c: 0x5e3e28, p: [s * 0.075, 0.37, 0.1] }, { g: new t.IcosahedronGeometry(0.03, 1), c: 0x4a3c34, p: [s * 0.055, 0.17, 0.175] }, { g: new t.IcosahedronGeometry(0.05, 1), c: 0x4a3c34, p: [s * 0.09, 0.03, 0.09], s: [0.9, 0.5, 1.5] }]),
		],
		fischotter: () => [
			{ g: new t.IcosahedronGeometry(0.11, 1), c: 0x6e5038, p: [0, 0.13, -0.05], s: [0.85, 0.8, 1.9] }, { g: new t.CylinderGeometry(0.055, 0.08, 0.18, 8), c: 0x6e5038, p: [0, 0.22, 0.14], r: [0.5, 0, 0] }, { g: new t.IcosahedronGeometry(0.068, 1), c: 0x6e5038, p: [0, 0.32, 0.2], s: [1, 0.8, 1.15] }, { g: new t.IcosahedronGeometry(0.042, 1), c: 0xd8c4a4, p: [0, 0.3, 0.255] }, { g: new t.IcosahedronGeometry(0.013, 0), c: 0x1a1618, p: [0, 0.317, 0.296] },
			{ g: new t.IcosahedronGeometry(0.05, 1), c: 0xc8b08c, p: [0, 0.2, 0.19], s: [0.8, 1.5, 0.6], r: [0.5, 0, 0] }, { g: new t.ConeGeometry(0.05, 0.32, 7), c: 0x5e432e, p: [0, 0.08, -0.38], r: [-Math.PI / 2 - 0.15, 0, 0] },
			...[-1, 1].flatMap((s): Part[] => [...[0.07, -0.17].map((z): Part => ({ g: new t.CylinderGeometry(0.024, 0.03, 0.1, 6), c: 0x5e432e, p: [s * 0.065, 0.05, z] })), { g: new t.IcosahedronGeometry(0.009, 0), c: 0x111111, p: [s * 0.036, 0.34, 0.262] }, { g: new t.IcosahedronGeometry(0.014, 0), c: 0x5e432e, p: [s * 0.06, 0.365, 0.18] }, { g: new t.BoxGeometry(0.06, 0.002, 0.002), c: 0xf0ece4, p: [s * 0.06, 0.298, 0.28], r: [0, s * 0.4, 0] }]),
		],
		wasserspitzmaus: () => [
			{ g: new t.IcosahedronGeometry(0.06, 1), c: 0x2e2c34, p: [0, 0.055, 0], s: [0.9, 0.85, 1.4] }, { g: new t.IcosahedronGeometry(0.05, 1), c: 0xe0dcd4, p: [0, 0.038, 0.01], s: [0.9, 0.7, 1.4] }, { g: new t.IcosahedronGeometry(0.038, 1), c: 0x2e2c34, p: [0, 0.062, 0.085] }, { g: new t.ConeGeometry(0.016, 0.065, 6), c: 0x4a464c, p: [0, 0.055, 0.135], r: [Math.PI / 2, 0, 0] }, { g: new t.IcosahedronGeometry(0.007, 0), c: 0xe89a98, p: [0, 0.055, 0.168] },
			{ g: new t.CylinderGeometry(0.004, 0.007, 0.13, 5), c: 0x6a625c, p: [0, 0.035, -0.14], r: [Math.PI / 2 - 0.15, 0, 0] }, ...[-1, 1].flatMap((s): Part[] => [{ g: new t.IcosahedronGeometry(0.006, 0), c: 0x111111, p: [s * 0.022, 0.075, 0.113] }, { g: new t.BoxGeometry(0.016, 0.03, 0.022), c: 0xc8b0a4, p: [s * 0.035, 0.014, 0.045] }, { g: new t.BoxGeometry(0.018, 0.03, 0.026), c: 0xc8b0a4, p: [s * 0.038, 0.014, -0.045] }]),
		],
		edelkrebs: () => [
			{ g: new t.IcosahedronGeometry(0.05, 1), c: 0x7a4a34, p: [0, 0.045, 0.04], s: [0.85, 0.7, 1.5] }, ...[0, 1, 2, 3].map((i): Part => ({ g: new t.CylinderGeometry(0.036 - i * 0.003, 0.036 - i * 0.003, 0.032, 9), c: i % 2 ? 0x8a563c : 0x6e402c, p: [0, 0.038, -0.045 - i * 0.03], r: [Math.PI / 2, 0, 0], s: [1, 1, 0.7] })), ...[-1, 0, 1].map((i): Part => ({ g: new t.BoxGeometry(0.03, 0.008, 0.05), c: 0x7a4a34, p: [i * 0.03, 0.028, -0.175], r: [0, i * -0.5, 0] })),
			...[-1, 1].flatMap((s): Part[] => [{ g: new t.CylinderGeometry(0.01, 0.01, 0.1, 5), c: 0x7a4a34, p: [s * 0.07, 0.04, 0.12], r: [Math.PI / 2, 0, s * -0.6] }, { g: new t.IcosahedronGeometry(0.03, 1), c: 0x8a563c, p: [s * 0.1, 0.042, 0.19], s: [0.75, 0.55, 1.6] }, { g: new t.CylinderGeometry(0.002, 0.003, 0.2, 3), c: 0xa8745a, p: [s * 0.05, 0.08, 0.19], r: [1.3, 0, s * -0.4] }, { g: new t.IcosahedronGeometry(0.007, 0), c: 0x111111, p: [s * 0.02, 0.072, 0.1] },
				...[0, 1, 2].map((i): Part => ({ g: new t.BoxGeometry(0.075, 0.008, 0.009), c: 0x6e402c, p: [s * 0.065, 0.026, 0.06 - i * 0.032], r: [0, s * (0.35 - i * 0.35), s * -0.4] }))]),
		],
		teichmuschel: () => [...[-1, 1].map((s): Part => ({ g: new t.SphereGeometry(0.1, 12, 7), c: s < 0 ? 0x6a6438 : 0x7a7440, p: [0, 0.045 + s * 0.012, 0], s: [1.35, 0.3, 0.8], r: [s * -0.12, 0, 0] })), { g: new t.BoxGeometry(0.2, 0.01, 0.01), c: 0xe8e4d8, p: [0, 0.046, 0.074] }, { g: new t.IcosahedronGeometry(0.05, 0), c: STONE, p: [-0.15, 0.02, -0.06], s: [1.2, 0.7, 1] }],
		libelle: () => [
			{ g: new t.CylinderGeometry(0.009, 0.006, 0.24, 6), c: 0x2a8ac8, p: [0, 0, -0.08], r: [Math.PI / 2, 0, 0] }, { g: new t.IcosahedronGeometry(0.022, 1), c: 0x2a6a88, p: [0, 0.004, 0.045] }, { g: new t.IcosahedronGeometry(0.024, 1), c: 0x3aa070, p: [0, 0.006, 0.075] },
			...[-1, 1].flatMap((s) => [0.05, 0.015].map((z): Part => ({ g: new t.BoxGeometry(0.16, 0.003, 0.028), c: 0xd8ecf2, m: "none", p: [s * 0.09, 0.018, z], r: [0, s * (z > 0.03 ? -0.15 : 0.2), s * 0.08] }))),
		],
	};
	const parts = Object.hasOwn(make, kind) ? make[kind]! : null;
	return parts && cached(`meadow:${kind}`, () => merge(t, parts(), `meadow:${kind}`));
}
/** A pond w×d: stones round dark water, reeds and lily pads. */
/** `fish`: a fish pond with a plank to angle from; its fish swim in it by themselves (fish3d.ts pondFish). */
export function pondGeometry(t: T, w: number, d: number, fish = false): Geo {
	return cached(`pond:${w}x${d}:${fish ? "fish" : ""}`, () => {
		const r = rand("pond"), parts: Part[] = [
			{ g: new t.CylinderGeometry(0.5, 0.46, 0.05, 20), c: 0x4a3a28, p: [0, 0.02, 0], s: [w * 0.92, 1, d * 0.92] },
			{ g: new t.CylinderGeometry(0.44, 0.44, 0.03, 20), c: 0x3f86b0, m: "none", p: [0, 0.045, 0], s: [w * 0.92, 1, d * 0.92] },
		];
		for (let i = 0; i < 18; i++) { const a = (i / 18) * Math.PI * 2; parts.push({ g: new t.IcosahedronGeometry(0.07 + r() * 0.04, 0), c: i % 3 ? STONE : STONE_DARK, p: [Math.cos(a) * w * 0.44, 0.05, Math.sin(a) * d * 0.44], s: [1.2, 0.8, 1], r: [0, r() * 3, 0] }); }
		for (let i = 0; i < 9; i++) { const a = 0.6 + r() * 0.9, tip = stem(t, parts, Math.cos(a) * w * (0.3 + r() * 0.08), -Math.sin(a) * d * (0.3 + r() * 0.08), 0.4 + r() * 0.25, r() * 6.28, 0.05, 0x5a8a3c, 0.012); if (i % 3 === 0) parts.push({ g: new t.CylinderGeometry(0.02, 0.02, 0.1, 6), c: 0x6a4426, p: tip }); }
		for (const [x, z] of [[-0.18, 0.12], [-0.05, 0.22], [-0.24, -0.04]] as const) parts.push({ g: new t.CylinderGeometry(0.07, 0.07, 0.008, 10), c: 0x4f9a48, p: [x * w, 0.066, z * d] });
		parts.push({ g: new t.IcosahedronGeometry(0.03, 0), c: 0xf4d8e8, p: [-0.18 * w, 0.09, 0.12 * d] });
		if (fish) {
			for (const [x, z] of [[0.2, 0.38], [0.36, 0.38]] as const) parts.push({ g: new t.CylinderGeometry(0.03, 0.03, 0.2, 6), c: WOOD_DARK, p: [x * w, 0.06, z * d] });
			for (let i = 0; i < 5; i++) parts.push({ g: new t.BoxGeometry(w * 0.22, 0.03, d * 0.055), c: i % 2 ? WOOD : WOOD_DARK, p: [0.28 * w, 0.17, (0.46 - i * 0.062) * d] });
		}
		return merge(t, parts, "pond");
	});
}

/** An animal from the fog by its kind (wild.ts): hare, deer, fox, mouse or gull; or one of the meadow. */
export function wildGeometry(t: T, kind: string | undefined, variant: number): Geo {
	const meadow = kind ? meadowGeometry(t, kind) : null;
	if (meadow) return meadow;
	return kind === "reh" ? deerGeometry(t, variant) : kind === "fuchs" ? foxGeometry(t, variant) : kind === "maus" ? mouseGeometry(t, variant) : kind === "moewe" ? gullGeometry(t, variant) : hareGeometry(t, variant);
}

/** A dog or a cat on guard at a building (animals.ts), facing +z: the dog stands with its tail up, the cat sits. */
export function keeperGeometry(t: T, kind: string, variant: number): Geo {
	return cached(`keeper:${kind}:${variant}`, () => {
		if (kind === "katze") {
			const fur = [0xc8904a, 0x6a6460, 0x2a2420][variant % 3]!;
			return merge(t, [
				{ g: new t.IcosahedronGeometry(0.1, 0), c: fur, p: [0, 0.12, 0], s: [1, 1.2, 1] },
				{ g: new t.IcosahedronGeometry(0.07, 0), c: fur, p: [0, 0.27, 0.03] },
				{ g: new t.ConeGeometry(0.025, 0.06, 4), c: fur, p: [0.035, 0.34, 0.03] },
				{ g: new t.ConeGeometry(0.025, 0.06, 4), c: fur, p: [-0.035, 0.34, 0.03] },
				{ g: new t.IcosahedronGeometry(0.012, 0), c: 0x6aa04a, p: [0.025, 0.28, 0.09] },
				{ g: new t.IcosahedronGeometry(0.012, 0), c: 0x6aa04a, p: [-0.025, 0.28, 0.09] },
				{ g: new t.BoxGeometry(0.025, 0.025, 0.2), c: fur, p: [0.06, 0.03, -0.06], r: [0, 0.7, 0] },
				...whiskers(t, 0.255, 0.095),
			], `keeper:${kind}`);
		}
		const fur = [0x8a6a4a, 0x4a3a2a, 0xc8b08a][variant % 3]!;
		const parts: Part[] = [
			{ g: new t.IcosahedronGeometry(0.13, 0), c: fur, p: [0, 0.25, 0], s: [0.9, 0.85, 1.5] },
			{ g: new t.IcosahedronGeometry(0.085, 0), c: fur, p: [0, 0.38, 0.2] },
			{ g: new t.BoxGeometry(0.06, 0.05, 0.08), c: fur, p: [0, 0.35, 0.3] },
			{ g: new t.IcosahedronGeometry(0.015, 0), c: 0x111111, p: [0, 0.37, 0.34] },
			{ g: new t.BoxGeometry(0.03, 0.08, 0.05), c: 0x3a2a1a, p: [0.07, 0.38, 0.18], r: [0, 0, -0.3] },
			{ g: new t.BoxGeometry(0.03, 0.08, 0.05), c: 0x3a2a1a, p: [-0.07, 0.38, 0.18], r: [0, 0, 0.3] },
			{ g: new t.BoxGeometry(0.03, 0.03, 0.14), c: fur, p: [0, 0.34, -0.22], r: [-0.8, 0, 0] },
		];
		for (const [dx, dz] of [[-0.06, -0.1], [0.06, -0.1], [-0.06, 0.1], [0.06, 0.1]] as const) parts.push({ g: new t.BoxGeometry(0.04, 0.18, 0.04), c: fur, p: [dx, 0.09, dz] });
		closeEyes(t, parts, 0.055, 0.4, 0.255);
		if (modelLevel() === "near") parts.push({ g: new t.TorusGeometry(0.066, 0.008, 4, 12), c: 0xa34c31, p: [0, 0.34, 0.18], r: [Math.PI / 2, 0, 0] });
		return merge(t, parts, `keeper:${kind}`);
	});
}

/** A fence round a bed w×d: driftwood posts of uneven height at the corners and between the cells, two rails on each
 *  side, a little gate in the front rail. */
export function fenceGeometry(t: T, w: number, d: number): Geo {
	return cached(`fence:${w}x${d}`, () => {
		const r = rand(`fence:${w}x${d}`), parts: Part[] = [], wood = 0x9a7a4a, grey = 0x8f8676;
		for (let i = 0; i <= w; i++) for (let j = 0; j <= d; j++) {
			if (i > 0 && i < w && j > 0 && j < d) continue;
			const hh = 0.34 + r() * 0.08;
			parts.push({ g: new t.BoxGeometry(0.07, hh, 0.07), c: r() < 0.5 ? wood : grey, p: [i - w / 2, hh / 2, j - d / 2], r: [0, r() * 0.6, (r() - 0.5) * 0.08] });
		}
		for (const y of [0.14, 0.27]) {
			parts.push({ g: new t.BoxGeometry(w, 0.04, 0.035), c: wood, p: [0, y, -d / 2] });
			parts.push({ g: new t.BoxGeometry(0.035, 0.04, d), c: wood, p: [-w / 2, y, 0] });
			parts.push({ g: new t.BoxGeometry(0.035, 0.04, d), c: wood, p: [w / 2, y, 0] });
			// the front: rails beside the gate, the gate's own boards a little darker
			parts.push({ g: new t.BoxGeometry(w / 2 - 0.25, 0.04, 0.035), c: wood, p: [-w / 4 - 0.125, y, d / 2] });
			parts.push({ g: new t.BoxGeometry(w / 2 - 0.25, 0.04, 0.035), c: wood, p: [w / 4 + 0.125, y, d / 2] });
			parts.push({ g: new t.BoxGeometry(0.46, 0.05, 0.03), c: WOOD_DARK, p: [0, y, d / 2 + 0.01] });
		}
		parts.push({ g: new t.BoxGeometry(0.04, 0.2, 0.03), c: WOOD_DARK, p: [0, 0.2, d / 2 + 0.01], r: [0, 0, 0.9] }); // the gate's brace
		return merge(t, parts, `fence:${w}x${d}`);
	});
}

/** A site w×d at `progress` (0..1): its corner posts and sill, the walls rising in planks, a scaffold that comes with
 *  them, a pile of driftwood and a coil of rope beside it. One geometry per tenth of progress. */
export function siteGeometry(t: T, plan: string | undefined, w: number, d: number, color: number, progress: number): Geo {
	const step = Math.round(Math.max(0, Math.min(1, progress)) * 10);
	return cached(`site:${plan}:${w}x${d}:${color}:${step}`, () => {
		const r = rand(`site:${step}`), parts: Part[] = [], ww = w * 0.8, dd = d * 0.78, done = step / 10, wh = 0.72 * done;
		parts.push({ g: new t.BoxGeometry(w * 0.9, 0.06, d * 0.9), c: 0x9a8160, p: [0, 0.03, 0] }); // trodden earth
		for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) parts.push({ g: new t.BoxGeometry(0.1, 0.85, 0.1), c: WOOD_DARK, p: [sx * ww / 2, 0.08 + 0.425, sz * dd / 2] });
		if (wh > 0.02) {
			const rows = Math.max(1, Math.round(done * 5));
			for (let i = 0; i < rows; i++) {
				const y = 0.08 + (i + 0.5) * (wh / rows);
				for (const side of [-1, 1]) {
					parts.push({ g: new t.BoxGeometry(ww, wh / rows - 0.015, 0.1), c: i % 2 ? color : WOOD, p: [0, y, side * dd / 2] });
					parts.push({ g: new t.BoxGeometry(0.1, wh / rows - 0.015, dd), c: i % 2 ? WOOD : color, p: [side * ww / 2, y, 0] });
				}
			}
		}
		// scaffold: a pole at each corner a little outside, rails at the height the walls have reached
		const sh = Math.max(0.5, wh + 0.3);
		for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) parts.push({ g: new t.CylinderGeometry(0.025, 0.025, sh, 5), c: 0xa58a5e, p: [sx * (ww / 2 + 0.16), sh / 2, sz * (dd / 2 + 0.16)] });
		for (const y of [sh * 0.45, sh - 0.04]) for (const side of [-1, 1]) {
			parts.push({ g: new t.BoxGeometry(ww + 0.32, 0.03, 0.03), c: 0xa58a5e, p: [0, y, side * (dd / 2 + 0.16)] });
			parts.push({ g: new t.BoxGeometry(0.03, 0.03, dd + 0.32), c: 0xa58a5e, p: [side * (ww / 2 + 0.16), y, 0] });
		}
		// what still waits to be built: the pile shrinks as the walls grow
		const logs = Math.max(1, Math.round((1 - done) * 6));
		for (let i = 0; i < logs; i++) parts.push({ g: new t.CylinderGeometry(0.045, 0.045, Math.min(0.5, ww * 0.6), 6), c: i % 2 ? WOOD : BARK, p: [(i % 3 - 1) * 0.1, 0.06 + Math.floor(i / 3) * 0.08, dd / 2 + 0.1], r: [0, 0, Math.PI / 2] });
		if (done < 1) parts.push({ g: new t.TorusGeometry(0.09, 0.035, 5, 10), c: 0x6f7a3c, p: [-ww / 2 + 0.12, 0.12, -dd / 2 - 0.08], r: [Math.PI / 2, 0, 0] });
		void r; void plan;
		return merge(t, parts, `site:${step}`);
	});
}

/** A ruin w×d: the plinth cracked, two wall stubs with jagged tops, roof beams fallen across, stones about. */
export function ruinGeometry(t: T, w: number, d: number, variant: number): Geo {
	return cached(`ruin:${w}x${d}:${variant}`, () => {
		const r = rand(`ruin:${variant}`), parts: Part[] = [], ww = w * 0.8, dd = d * 0.78;
		parts.push({ g: new t.BoxGeometry(w * 0.84, 0.08, d * 0.84), c: STONE, p: [0, 0.04, 0] });
		for (let i = 0; i < 4; i++) { const hh = 0.2 + r() * 0.45; parts.push({ g: new t.BoxGeometry(ww / 4 - 0.02, hh, 0.1), c: i % 2 ? WOOD_DARK : 0x6e5a40, p: [-ww / 2 + ww / 8 + (i * ww) / 4, 0.1 + hh / 2, -dd / 2] }); }
		for (let i = 0; i < 3; i++) { const hh = 0.12 + r() * 0.35; parts.push({ g: new t.BoxGeometry(0.1, hh, dd / 3 - 0.02), c: 0x6e5a40, p: [-ww / 2, 0.1 + hh / 2, -dd / 2 + dd / 6 + (i * dd) / 3] }); }
		parts.push({ g: new t.BoxGeometry(0.11, 0.6, 0.11), c: WOOD_DARK, p: [ww / 2, 0.4, dd / 2] });
		for (let i = 0; i < 3; i++) parts.push({ g: new t.BoxGeometry(w * 0.7, 0.07, 0.09), c: i ? 0x7a6a4a : WOOD_DARK, p: [(r() - 0.5) * 0.3, 0.14 + i * 0.06, (r() - 0.5) * dd * 0.6], r: [0, (r() - 0.5) * 1.2, (r() - 0.5) * 0.3] });
		for (let i = 0; i < 6; i++) parts.push({ g: new t.DodecahedronGeometry(0.06 + r() * 0.06, 0), c: STONE, p: [(r() - 0.5) * w * 1.05, 0.08, (r() - 0.5) * d * 1.05], r: [r() * 3, r() * 3, 0] });
		return merge(t, parts, `ruin:${variant}`);
	});
}

// ---- the fire, exits, a shadow ----

/** The fire's stone ring on a low plinth, logs leaning together in it (the flame and its light are the map's). */
export function fireGeometry(t: T): Geo {
	return cached("fire", () => {
		const parts: Part[] = [{ g: new t.CylinderGeometry(0.42, 0.46, 0.1, 10), c: STONE_DARK, p: [0, 0.05, 0] }];
		for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2; parts.push({ g: new t.DodecahedronGeometry(0.1, 0), c: i % 3 ? STONE : STONE_DARK, p: [Math.cos(a) * 0.32, 0.15, Math.sin(a) * 0.32], r: [a, a * 2, 0] }); }
		for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2 + 0.4; parts.push({ g: new t.CylinderGeometry(0.04, 0.05, 0.42, 6), c: i % 2 ? BARK : 0x3a2a1a, p: [Math.cos(a) * 0.09, 0.26, Math.sin(a) * 0.09], r: [Math.sin(a) * 0.6, 0, -Math.cos(a) * 0.6] }); }
		return merge(t, parts, "fire");
	});
}

/** A signpost at an exit: a post and a board pointing on. */
export function signGeometry(t: T): Geo {
	return cached("sign", () => merge(t, [
		{ g: new t.BoxGeometry(0.08, 0.7, 0.08), c: WOOD_DARK, p: [0, 0.35, 0] },
		{ g: new t.BoxGeometry(0.42, 0.14, 0.04), c: WOOD, p: [0.1, 0.56, 0] },
		{ g: new t.ConeGeometry(0.1, 0.12, 3), c: WOOD, p: [0.36, 0.56, 0], r: [0, 0, -Math.PI / 2] },
		{ g: new t.DodecahedronGeometry(0.08, 0), c: STONE, p: [0.05, 0.03, 0.04] },
	], "sign"));
}

/** A flat disc on the ground, 1 across, dark at its middle and clear at its rim by the alpha of its vertices: `mid` at the
 *  centre, `ring` at 45 % of the radius. No texture: a canvas gradient as map or alpha map did not show in the 3D view
 *  (checked headless 2026-11-20: a plain colour showed, the gradient did not). */
function shadowDisc(t: T, mid: number, ring: number): Geo {
	const n = 24, pos: number[] = [0, 0, 0], col: number[] = [0, 0, 0, mid], idx: number[] = [];
	for (const [r, a] of [[0.225, ring], [0.5, 0]] as const) for (let k = 0; k < n; k++) { const q = (k / n) * Math.PI * 2; pos.push(Math.cos(q) * r, 0, Math.sin(q) * r); col.push(0, 0, 0, a); }
	for (let k = 0; k < n; k++) { const a = 1 + k, b = 1 + ((k + 1) % n), c = 1 + n + k, e = 1 + n + ((k + 1) % n); idx.push(0, b, a, a, b, e, a, e, c); }
	const g = new t.BufferGeometry();
	g.setAttribute("position", new t.Float32BufferAttribute(pos, 3)); g.setAttribute("color", new t.Float32BufferAttribute(col, 4)); g.setIndex(idx);
	g.userData.shared = true;
	return g;
}
let shadowMaterial: import("three").MeshBasicMaterial | null = null, shadowGeo: Geo | null = null;
/** A soft round shadow on the ground, `w`×`d` across. */
export function propShadow(t: T, w: number, d: number): import("three").Mesh {
	if (!shadowMaterial) {
		shadowMaterial = new t.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: t.DoubleSide }); shadowMaterial.userData.shared = true;
		shadowGeo = shadowDisc(t, 0.42, 0.26);
	}
	const m = new t.Mesh(shadowGeo!, shadowMaterial); m.scale.set(w, 1, d); m.position.y = 0.012; m.renderOrder = 1;
	return m;
}
let contactMaterial: import("three").MeshBasicMaterial | null = null, contactGeo: Geo | null = null;
/** A darker shadow for a thing lying on the ground, shown as an upright picture, `w`×`d` across. Not fogged, as the picture
 *  above it is not. */
export function contactShadow(t: T, w: number, d: number): import("three").Mesh {
	if (!contactMaterial) {
		contactMaterial = new t.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, fog: false, side: t.DoubleSide }); contactMaterial.userData.shared = true;
		contactGeo = shadowDisc(t, 0.55, 0.38);
	}
	const m = new t.Mesh(contactGeo!, contactMaterial); m.scale.set(w, 1, d); m.position.y = 0.02; m.renderOrder = 1;
	return m;
}
/** The soft shadows of many things as one instanced mesh (one draw call): each at `x, y, z`, `size` across. */
export function propShadows(t: T, spots: ReadonlyArray<{ x: number; y: number; z: number; size: number }>): import("three").InstancedMesh {
	const one = propShadow(t, 1, 1), mesh = new t.InstancedMesh(one.geometry, one.material, spots.length), matrix = new t.Matrix4();
	spots.forEach((s, i) => mesh.setMatrixAt(i, matrix.makeScale(s.size, 1, s.size).setPosition(s.x, s.y, s.z)));
	mesh.instanceMatrix.needsUpdate = true; mesh.computeBoundingSphere(); mesh.renderOrder = 1;
	return mesh;
}

const plain = new Map<string, import("three").MeshStandardMaterial>();
/** A plain material that shows a merged geometry's own colours, without the models' grain and surfaces; shared. */
export function plainMaterial(t: T, roughness = 1, metalness = 0, emissive = 0): import("three").MeshStandardMaterial {
	const key = `${roughness}:${metalness}:${emissive}`;
	let m = plain.get(key);
	if (!m) { m = new t.MeshStandardMaterial({ vertexColors: true, roughness, metalness, emissive }); m.userData.shared = true; plain.set(key, m); }
	return m;
}
/** Parts built for one thing (a track, a bed, a field) as one mesh with a plain material: one draw call instead of one
 *  per part. The geometry is the thing's own and goes with it. */
export function solidMesh(t: T, parts: Part[], seed: string, roughness = 1, metalness = 0, emissive = 0): import("three").Mesh {
	const g = merge(t, parts.map((p) => ({ m: "none" as const, ...p })), seed); g.userData.shared = false;
	return new t.Mesh(g, plainMaterial(t, roughness, metalness, emissive));
}

/** A mesh of a shared geometry with the shared material. */
export function propMesh(t: T, g: Geo): import("three").Mesh {
	return new t.Mesh(g, propMaterial(t));
}
