// The ground's materials in the 3D view (3D v3, docs/3D-V3/README.md): instead of the tile art, photographed surfaces
// (colour, normals, and occlusion with roughness: public/materials/<name>/, CC0, worlds/leuchtfeuer/assets/CREDITS.md)
// on the terraces of each tile kind. Sand is wet and dark where the water is near, grass and paving thin out into the sand
// beside them, and every surface varies a little over the room so the repeat of its picture does not show. What of that
// depends on the place is worked out once per room into a small picture (`groundField`), so a pixel pays one read for it. A tile kind without a material here keeps the tile art, and
// until the pictures have loaded (or where the page is served without them) a surface shows its plain colour.
// Visual only.
import { SHORE_REACH, shoreDistances } from "./water3d.ts";
import { lumps } from "./soil3d.ts";
import { cellEdge } from "./cell3d.ts";
import { withAo } from "./ao3d.ts";
import type { TerraceLook } from "./terraces3d.ts";

type T = typeof import("three");
type Texture = import("three").Texture;

/** The material of each tile kind: its folder, how many world units (cells of scale 1) one picture covers, a tint (and a gain on it, where the
 *  photograph is darker than the game's ground), and whether it gets wet near the water. */
type Spec = { name: string; cells: number; tint: number; gain?: number; wet?: boolean };
export const GROUND: Record<string, Spec> = {
	".": { name: "sand", cells: 2, tint: 0xfff4de, gain: 1.3, wet: true },
	",": { name: "grass", cells: 2.5, tint: 0xd0f59a, gain: 1.15 },
	":": { name: "paving", cells: 2, tint: 0xe6e8ee },
	"_": { name: "planks", cells: 2, tint: 0xf2dcc0 },
	"#": { name: "plaster", cells: 1.5, tint: 0xf4ecda },
};
/** The earth of a terrace's wall, below the rounded edge. */
const EARTH: Spec = { name: "rock", cells: 2, tint: 0xb89a78 };

type Maps = { color: Texture; normal: Texture; arm: Texture };
const loading = new Map<string, Promise<Maps | null>>();
/** The three pictures of a material, loaded once and shared between rooms; null where they are not served. */
export function groundMaps(t: T, name: string, cells: number, anisotropy: number): Promise<Maps | null> {
	const id = `${name}@${cells}`;
	let p = loading.get(id);
	if (!p) {
		const loader = new t.TextureLoader();
		const one = (file: string, srgb: boolean) => loader.loadAsync(`/materials/${name}/${file}.jpg`).then((texture) => {
			texture.wrapS = texture.wrapT = t.RepeatWrapping; texture.repeat.set(1 / cells, 1 / cells); texture.anisotropy = anisotropy;
			if (srgb) texture.colorSpace = t.SRGBColorSpace;
			texture.userData.shared = true;
			return texture;
		});
		p = Promise.all([one("color", true), one("normal", false), one("arm", false)]).then(([color, normal, arm]) => ({ color, normal, arm }), () => null);
		loading.set(id, p);
	}
	return p;
}

/** Which kinds run out into which one beside them, and how far in from the border (world units). */
const RUNS_OUT: Record<string, { into: string; reach: number }> = { ",": { into: ".", reach: 0.62 }, ":": { into: ".", reach: 0.2 } };
/** Points of the room's picture per world unit. */
const FIELD_TEXELS = 10;
const step = (a: number, b: number, v: number) => { const k = Math.max(0, Math.min(1, (v - a) / (b - a))); return k * k * (3 - 2 * k); };

/** What the ground looks like by its place, row by row, four bytes a point: the slow unevenness of every surface (red), how
 *  far a kind has run out into its neighbour (green, along a ragged line), how wet it is by the water (blue). */
export function groundField(ground: readonly string[], water: (key: string) => boolean, e = cellEdge(), texels = FIELD_TEXELS): { data: Uint8Array; w: number; h: number } {
	const rows = ground.length, cols = ground[0]?.length ?? 0, per = texels * e, w = Math.max(1, Math.round(cols * per)), h = Math.max(1, Math.round(rows * per)), data = new Uint8Array(w * h * 4);
	const near = shoreDistances(ground, (key) => !water(key), SHORE_REACH / e), noise = lumps(7);
	const cell = (x: number, y: number) => ground[y]?.[x];
	const wetFrom = (x: number, y: number) => near[Math.max(0, Math.min(rows - 1, y)) * cols + Math.max(0, Math.min(cols - 1, x))]! * e;
	// the neighbours a cell runs out into, looked up once a cell: most cells have none
	const beside: Array<Array<[number, number]> | null> = [];
	for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
		const own = RUNS_OUT[cell(x, y)!], list: Array<[number, number]> = [], span = own ? Math.ceil(own.reach / e) : 0;
		for (let ny = y - span; ny <= y + span; ny++) for (let nx = x - span; nx <= x + span; nx++) if (own && cell(nx, ny) === own.into) list.push([nx, ny]);
		beside.push(list.length ? list : null);
	}
	// the slow unevenness on a grid four times as wide, between whose points it is all but straight
	const cw = Math.ceil(w / 4) + 2, coarse = new Float32Array(cw * (Math.ceil(h / 4) + 2));
	for (let k = 0; k < coarse.length; k++) { const x = ((k % cw) * 4 * e) / per, z = (Math.floor(k / cw) * 4 * e) / per; coarse[k] = 0.6 * noise(x * 0.37, z * 0.37) + 0.4 * noise(x * 1.3 + 7, z * 1.3 + 7); }
	for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
		// the place in cells, and in world units from the room's corner
		const cx = (i + 0.5) / per, cy = (j + 0.5) / per, x = cx * e, z = cy * e, gx = Math.min(cols - 1, Math.floor(cx)), gy = Math.min(rows - 1, Math.floor(cy)), at = (j * w + i) * 4;
		const ci = i >> 2, cj = j >> 2, cu = (i & 3) / 4, cv = (j & 3) / 4, c0 = cj * cw + ci;
		data[at] = 255 * ((coarse[c0]! * (1 - cu) + coarse[c0 + 1]! * cu) * (1 - cv) + (coarse[c0 + cw]! * (1 - cu) + coarse[c0 + cw + 1]! * cu) * cv);
		// how near the neighbour it runs out into is: within the cells its reach spans. A point of that neighbour beside the
		// border counts as the border itself, so the picture's smoothing does not bring the own surface back there
		let out = 0;
		const own = RUNS_OUT[cell(gx, gy)!];
		if (own) {
			let d = Infinity;
			for (const [nx, ny] of beside[gy * cols + gx] ?? []) d = Math.min(d, Math.hypot(Math.max(nx - cx, 0, cx - nx - 1), Math.max(ny - cy, 0, cy - ny - 1)) * e);
			if (d < own.reach) {
				const k = 1 - d / own.reach, ragged = (noise(x * 3.3, z * 3.3 + 20) - 0.5) * 0.9 + (noise(x * 6 + 31, z * 6) - 0.5) * 0.7;
				out = step(0.42, 0.8, k + ragged * 4 * k * (1 - k));
			}
		} else if (!water(cell(gx, gy) ?? "")) {
			const one = 1.01 / per;
			for (const [dx, dy] of [[one, 0], [-one, 0], [0, one], [0, -one]] as const) if (RUNS_OUT[cell(Math.floor(cx + dx), Math.floor(cy + dy)) ?? ""]?.into === cell(gx, gy)) out = 1;
		}
		data[at + 1] = 255 * out;
		// the shore between the middles of the cells round the place
		const sx = cx - 0.5, sy = cy - 0.5, fx = Math.floor(sx), fy = Math.floor(sy), u = sx - fx, v = sy - fy;
		const shore = (wetFrom(fx, fy) * (1 - u) + wetFrom(fx + 1, fy) * u) * (1 - v) + (wetFrom(fx, fy + 1) * (1 - u) + wetFrom(fx + 1, fy + 1) * u) * v;
		data[at + 2] = shore > 1.5 ? 0 : 255 * (1 - step(0.55, 1.3, shore + (noise(x * 2.4, z * 2.4 + 50) - 0.5) * 0.35));
		data[at + 3] = 255;
	}
	return { data, w, h };
}

const HEAD = (out: boolean) => /* glsl */ `
uniform sampler2D uField;
uniform vec2 uRoom;
varying vec3 vGroundPos;${out ? `
uniform sampler2D uLow;
uniform vec3 uLowTint;
uniform float uLowSpan;
uniform float uLowOn;` : ""}`;
/** `out`: the surface runs out into its neighbour's; the second picture is read only where it does. */
const COLOUR = (wet: boolean, out: boolean) => /* glsl */ `
	vec3 groundAt = texture2D( uField, vGroundPos.xz / uRoom + 0.5 ).rgb;${out ? `
	if ( uLowOn > 0.5 ) {
		vec2 lowAt = vec2( vGroundPos.x + uRoom.x * 0.5, - vGroundPos.z - uRoom.y * 0.5 ) / uLowSpan, lowX = dFdx( lowAt ), lowY = dFdy( lowAt );
		if ( groundAt.g > 0.01 ) diffuseColor.rgb = mix( diffuseColor.rgb, textureGrad( uLow, lowAt, lowX, lowY ).rgb * uLowTint, groundAt.g );
	}` : ""}
	diffuseColor.rgb *= 0.86 + 0.28 * groundAt.r;
	float groundWet = ${wet ? "groundAt.b" : "0.0"};
	diffuseColor.rgb *= mix( 1.0, 0.58, groundWet );`;

/** The looks of a room's tile kinds: `look(key, plain)` gives a kind's three materials (top, rounded edge, wall), or
 *  null for a kind without a material here. `plain` is the colour it shows until its pictures are there. The looks own
 *  one small texture (groundField); `dispose` on any of the materials' userData frees it. */
export function groundLooks(t: T, ground: readonly string[], water: (key: string) => boolean, anisotropy: number, e = cellEdge()): (key: string, plain: number) => TerraceLook | null {
	const h = ground.length * e, w = (ground[0]?.length ?? 0) * e;
	// made with the first material: a room without any of these kinds makes none, and nothing would free it
	let field: import("three").DataTexture | null = null;
	const uniforms = { uField: { value: null as import("three").DataTexture | null }, uRoom: { value: new t.Vector2(Math.max(e, w), Math.max(e, h)) } };
	const fieldTexture = () => {
		const f = groundField(ground, water, e), x = new t.DataTexture(f.data, f.w, f.h);
		x.magFilter = x.minFilter = t.LinearFilter; x.needsUpdate = true;
		return x;
	};
	const make = (spec: Spec, plain: number, shade: number, key?: string) => {
		const material = new t.MeshStandardMaterial({ color: new t.Color(plain).multiplyScalar(shade), roughness: 0.95, metalness: 0 });
		const wet = !!spec.wet, own = field ??= fieldTexture();
		uniforms.uField.value = own;
		// the neighbour this kind runs out into, where the room has one
		const into = key !== undefined ? RUNS_OUT[key]?.into : undefined, low = into !== undefined && ground.some((row) => row.includes(into)) ? GROUND[into] : undefined;
		const below = low ? { uLow: { value: null as Texture | null }, uLowTint: { value: new t.Color(low.tint).multiplyScalar((low.gain ?? 1) * shade) }, uLowSpan: { value: low.cells }, uLowOn: { value: 0 } } : null;
		material.onBeforeCompile = (shader) => {
			Object.assign(shader.uniforms, uniforms, below ?? {});
			shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vGroundPos;")
				.replace("#include <begin_vertex>", "#include <begin_vertex>\n\tvGroundPos = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;");
			shader.fragmentShader = shader.fragmentShader.replace("#include <common>", `#include <common>\n${HEAD(!!below)}`)
				.replace("#include <color_fragment>", `#include <color_fragment>\n${COLOUR(wet, !!below)}`)
				.replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\n\troughnessFactor = mix( roughnessFactor, 0.28, groundWet );");
			withAo(shader); // the room's occlusion (ao3d.ts)
		};
		material.customProgramCacheKey = () => `ground3d:${wet}:${!!below}`;
		material.userData.dispose = () => own.dispose();
		if (below && low) void groundMaps(t, low.name, low.cells, anisotropy).then((m) => { if (m) { below.uLow.value = m.color; below.uLowOn.value = 1; } });
		void groundMaps(t, spec.name, spec.cells, anisotropy).then((m) => {
			if (!m) return;
			material.map = m.color; material.normalMap = m.normal; material.roughnessMap = m.arm; material.aoMap = m.arm;
			material.roughness = 1; material.color.setHex(spec.tint).multiplyScalar(shade * (spec.gain ?? 1)); material.needsUpdate = true;
		});
		return material;
	};
	const made = new Map<string, TerraceLook>();
	let wall: import("three").MeshStandardMaterial | null = null;
	return (key, plain) => {
		const spec = GROUND[key];
		if (!spec) return null;
		let look = made.get(key);
		if (!look) { look = { top: make(spec, plain, 1, key), flank: make(spec, plain, 0.88, key), wall: RUNS_OUT[key] ? make(EARTH, 0x6b5236, 1, key) : wall ??= make(EARTH, 0x6b5236, 1) }; made.set(key, look); }
		return look;
	};
}
