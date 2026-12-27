// Tufts of grass that move in the wind, close up in the 3D view (3D v3 phase 4, docs/3D-V3/README.md). From the room's view
// a blade is thinner than a pixel, so the tufts are drawn only from GRASS_FROM on and grow in with the zoom; before that
// they cost nothing. They stand in patches (one instanced mesh each), so close up only those in sight are drawn. The wind
// is worked out per blade tip in the vertex shader. They cast no shadow, take no tap and change no rule: visual only.
import { withAo } from "./ao3d.ts";
import { rand } from "./props3d.ts";
import { lumps } from "./soil3d.ts";
import { stableHash } from "./terrain3d.ts";
import { edgeSides } from "./terrace.ts";
import { cellEdge, toWorld } from "./cell3d.ts";

type T = typeof import("three");

/** The zoom the tufts begin at, and the one they are full grown at. */
export const GRASS_FROM = 2.2, GRASS_FULL = 2.8;
/** Tufts per square world unit where grass stands thick, blades per tuft, a patch's side in world units. */
const PER_UNIT = 6, BLADES = 5, PATCH = 8;
/** A tuft keeps this far (world units) from a side where its terrace rounds down to lower ground. */
const OFF_EDGE = 0.36;

export type Tuft = { x: number; z: number; size: number; turn: number; shade: number };

/** Where the tufts of a room stand (world units, the room's middle at 0): on grass, in clumps, none on a cell of `covered`
 *  (something is built, dug or grows there). The same for everyone, from the room's name and the cell. */
export function grassTufts(roomId: string, ground: readonly string[], height: (key: string) => number, covered: (x: number, y: number) => boolean, e = cellEdge()): Tuft[] {
	const h = ground.length, w = ground[0]?.length ?? 0, out: Tuft[] = [], thick = lumps(stableHash(`${roomId}:grass`)), per = PER_UNIT * e * e;
	for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
		if (ground[y]![x] !== "," || covered(x, y)) continue;
		const r = rand(`${roomId}:${x}:${y}:tufts`), side = edgeSides(ground, height, x, y), count = Math.floor(per + r());
		for (let i = 0; i < count; i++) {
			let u = r(), v = r();
			const off = Math.min(0.5, OFF_EDGE / e);
			if (side.w) u = Math.max(u, off); if (side.e) u = Math.min(u, 1 - off);
			if (side.n) v = Math.max(v, off); if (side.s) v = Math.min(v, 1 - off);
			const px = toWorld(x - 0.5 + u, w, e), pz = toWorld(y - 0.5 + v, h, e), dense = thick(px * 0.9 + 60, pz * 0.9 + 60);
			if (dense < 0.3 + r() * 0.25) continue;
			out.push({ x: px, z: pz, size: 0.7 + dense * 0.5 + r() * 0.25, turn: r() * Math.PI * 2, shade: r() });
		}
	}
	return out;
}

const wind = { uGrassTime: { value: 0 }, uGrassWind: { value: 0.45 }, uGrassGrown: { value: 0 } };
/** How hard the wind blows by its name (the world's wind.names); a name not known here is a light breeze. */
const FORCE: Record<string, number> = { "Flaute": 0.12, "Eine leichte Brise": 0.45, "Frischer Wind": 0.85, "Sturm": 1.35 };
export const windForce = (name: string | undefined): number => FORCE[name ?? ""] ?? 0.45;

let blades: import("three").BufferGeometry | null = null, material: import("three").MeshStandardMaterial | null = null;
/** A tuft: single triangles that lean out from the middle, dark at the foot, light at the tip; lit from above like the
 *  ground they stand on, so they belong to it. */
function tuftGeometry(t: T): import("three").BufferGeometry {
	if (blades) return blades;
	const r = rand("tuft"), pos: number[] = [], nor: number[] = [], col: number[] = [], foot = new t.Color(0x3d5a1c), tip = new t.Color(0xc4e070);
	for (let i = 0; i < BLADES; i++) {
		const a = (i / BLADES) * Math.PI * 2 + r(), out = 0.02 + r() * 0.05, lean = 0.05 + r() * 0.11, high = 0.18 + r() * 0.15, half = 0.021 + r() * 0.01;
		const cx = Math.cos(a), cz = Math.sin(a), bx = cx * out, bz = cz * out;
		pos.push(bx - cz * half, -0.01, bz + cx * half, bx + cz * half, -0.01, bz - cx * half, bx + cx * lean, high, bz + cz * lean);
		for (let k = 0; k < 3; k++) nor.push(cx * 0.25, 0.95, cz * 0.25);
		col.push(foot.r, foot.g, foot.b, foot.r, foot.g, foot.b, tip.r, tip.g, tip.b);
	}
	const g = blades = new t.BufferGeometry();
	g.setAttribute("position", new t.Float32BufferAttribute(pos, 3)); g.setAttribute("normal", new t.Float32BufferAttribute(nor, 3)); g.setAttribute("color", new t.Float32BufferAttribute(col, 3));
	g.userData.shared = true;
	return g;
}
function grassMaterial(t: T): import("three").MeshStandardMaterial {
	if (material) return material;
	const m = material = new t.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0, side: t.DoubleSide });
	m.userData.shared = true;
	m.onBeforeCompile = (shader) => {
		Object.assign(shader.uniforms, wind);
		shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nuniform float uGrassTime;\nuniform float uGrassWind;\nuniform float uGrassGrown;")
			// gusts run over the ground along +x, each tuft trembling a little on its own; the foot stays where it is
			.replace("#include <begin_vertex>", `#include <begin_vertex>
	{
		vec3 root = instanceMatrix[ 3 ].xyz;
		float gust = sin( root.x * 0.9 + root.z * 0.5 - uGrassTime * ( 1.1 + uGrassWind * 1.3 ) ) * 0.5 + 0.5;
		float tremble = sin( uGrassTime * 5.3 + root.x * 7.0 + root.z * 11.0 );
		float bend = max( 0.0, position.y ) * uGrassWind * ( 0.18 + 0.75 * gust + 0.14 * tremble );
		// the wind's way in the turned tuft's own axes (the turn is about y alone)
		vec2 along = normalize( vec2( instanceMatrix[ 0 ].x, instanceMatrix[ 2 ].x ) );
		transformed.xz += along * bend;
		transformed.y -= bend * bend * 1.2;
		transformed *= uGrassGrown;
	}`);
		// both sides of a blade take the light from above
		shader.fragmentShader = shader.fragmentShader.replace("#include <normal_fragment_begin>", "#include <normal_fragment_begin>\n\tnormal = normalize( vNormal );");
		withAo(shader);
	};
	m.customProgramCacheKey = () => "grass3d";
	return m;
}

/** The tufts as instanced patches in one group; `y` is the grass's height. */
export function grass(t: T, tufts: readonly Tuft[], y: number): import("three").Group {
	const group = new t.Group(), patches = new Map<string, Tuft[]>();
	for (const c of tufts) { const key = `${Math.floor(c.x / PATCH)},${Math.floor(c.z / PATCH)}`, list = patches.get(key); if (list) list.push(c); else patches.set(key, [c]); }
	const matrix = new t.Matrix4(), q = new t.Quaternion(), up = new t.Vector3(0, 1, 0), at = new t.Vector3(), size = new t.Vector3(), colour = new t.Color();
	for (const list of patches.values()) {
		const mesh = new t.InstancedMesh(tuftGeometry(t), grassMaterial(t), list.length);
		list.forEach((c, i) => { mesh.setMatrixAt(i, matrix.compose(at.set(c.x, y, c.z), q.setFromAxisAngle(up, c.turn), size.setScalar(c.size))); mesh.setColorAt(i, colour.setHSL(0.17 + c.shade * 0.08, 0.4, 0.74 + c.shade * 0.24)); });
		mesh.instanceMatrix.needsUpdate = true; mesh.instanceColor!.needsUpdate = true; mesh.computeBoundingSphere();
		mesh.castShadow = false; mesh.receiveShadow = true;
		group.add(mesh);
	}
	return group;
}

/** A frame of the grass: grown in by the zoom (hidden before it), moved by the wind at `seconds`; a change of the wind
 *  comes in slowly. */
export function grassTick(group: import("three").Object3D, zoom: number, seconds: number, dt: number, force: number): void {
	const k = Math.max(0, Math.min(1, (zoom - GRASS_FROM) / (GRASS_FULL - GRASS_FROM)));
	group.visible = k > 0;
	if (!group.visible) return;
	wind.uGrassGrown.value = k * k * (3 - 2 * k); wind.uGrassTime.value = seconds % 3600;
	wind.uGrassWind.value += (force - wind.uGrassWind.value) * (1 - Math.exp(-0.8 * dt));
}
