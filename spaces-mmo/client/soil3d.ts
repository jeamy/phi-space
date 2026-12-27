// The dug earth of beds and fields in the 3D view (3D v3, docs/3D-V3/README.md): a low mound with ridges and an uneven rim
// that runs out into the grass, clods on it and weeds where nobody weeds, instead of a flat slab. One geometry per size,
// kind and form, made once and shared with its levels of detail (props3d.ts `cached`), so a bed is still one mesh. Visual only.
import { cached, fixed, merge, rand, stem, type Geo, type Part, type T } from "./props3d.ts";
import { withAo } from "./ao3d.ts";
import { modelLevel } from "./modelDetail3d.ts";
import { stableHash } from "./terrain3d.ts";

/** A part of the earth that carries the soil's picture (any surface does: soilMaterial asks only whether there is one). */
const SOIL = "rock";
/** The mean colour of the soil's picture (linear). */
export const MEAN = [0.1142, 0.096, 0.0739] as const;
let material: import("three").MeshStandardMaterial | null = null;
/** The material of dug earth: the soil's picture laid on from above, once. Beds and fields fill much of the picture, and with
 *  the models' material (six reads and the grain's noise a pixel) a phone drew three frames a second fewer. */
export function soilMaterial(t: T): import("three").MeshStandardMaterial {
	if (material) return material;
	const m = material = new t.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 });
	const white = new t.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); white.needsUpdate = true;
	const uniforms = { uSoil: { value: white as import("three").Texture }, uSoilGain: { value: new t.Vector3(1, 1, 1) } };
	m.onBeforeCompile = (shader) => {
		Object.assign(shader.uniforms, uniforms);
		shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nattribute float surface;\nvarying vec3 vSoil;\nvarying float vRidge;")
			// a steep side leans the picture by its height, so it does not smear there
			.replace("#include <begin_vertex>", "#include <begin_vertex>\n\tvSoil = vec3( ( position.xz + position.y * vec2( 0.7, 0.9 ) ) / 1.3, step( 0.5, surface ) );\n\t// the furrows damp and dark, the ridges dry and lighter: by the height, so few points are enough\n\tvRidge = mix( 1.0, mix( 0.62, 1.22, smoothstep( 0.02, 0.07, position.y ) ), vSoil.z );");
		shader.fragmentShader = shader.fragmentShader.replace("#include <common>", "#include <common>\nuniform sampler2D uSoil;\nuniform vec3 uSoilGain;\nvarying vec3 vSoil;\nvarying float vRidge;")
			.replace("#include <color_fragment>", "#include <color_fragment>\n\tdiffuseColor.rgb *= mix( vec3( 1.0 ), texture2D( uSoil, vSoil.xy ).rgb * uSoilGain, vSoil.z ) * vRidge;");
		withAo(shader); // the room's occlusion (ao3d.ts)
	};
	m.customProgramCacheKey = () => "soil3d";
	m.userData.shared = true;
	if (typeof document !== "undefined") new t.TextureLoader().load("/materials/soil/color.jpg", (map) => {
		map.wrapS = map.wrapT = t.RepeatWrapping; map.colorSpace = t.SRGBColorSpace; map.userData.shared = true;
		// divided by the picture's mean colour, so the earth keeps its own (as surfaces3d.ts does)
		uniforms.uSoil.value = map; uniforms.uSoilGain.value.set(1 / MEAN[0], 1 / MEAN[1], 1 / MEAN[2]);
	}); // served without the picture: the plain colour stays
	return m;
}

/** How high the ridges stand over the grass: what grows stands on them. */
export const SOIL_TOP = 0.075;
/** The forms of a mound; a place picks one. */
export const SOIL_FORMS = 3;

/** Smooth noise over the plane, 0 to 1, the same for the same seed. */
export function lumps(seed: number): (x: number, z: number) => number {
	const at = (i: number, j: number) => { let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ seed; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
	return (x, z) => {
		const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
		return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b;
	};
}

/** Dug earth `w` × `d` (world units), its middle at the origin. `bed`: three ridges a unit; `field`: a ridge under each row
 *  of the crop (props3d.ts fieldCropGeometry), `rows` of them ploughed so far, the rest still flat; `fallow`: flat, drier. */
export function soilGeometry(t: T, kind: "bed" | "field" | "fallow", w: number, d: number, form: number, o: { rows?: number; weedy?: boolean } = {}): Geo {
	const all = Math.max(2, d * 2), ploughed = kind === "field" ? Math.min(all, o.rows ?? all) : 0;
	return cached(`soil:${kind}:${w}x${d}:${form % SOIL_FORMS}:${ploughed}:${o.weedy ? 1 : 0}`, () => {
		const level = modelLevel(), key = `soil:${kind}:${form % SOIL_FORMS}`, r = rand(key), noise = lumps(stableHash(key)), parts: Part[] = [];
		// the ridges run along x, so the mound needs its points across them
		const perX = level === "far" ? 2 : level === "room" ? 3 : 10, perZ = level === "far" ? 2 : kind === "fallow" ? perX : (kind === "bed" ? 9 : 6) * (level === "near" ? 2 : 1);
		const nx = Math.max(3, Math.round(w * perX)), nz = Math.max(3, Math.round(d * perZ)), colour = kind === "fallow" ? 0x7c5e40 : 0x5c3f2a;
		const high = (x: number, z: number): number => {
			const rim = Math.min(w / 2 - Math.abs(x), d / 2 - Math.abs(z)) - 0.02 - 0.12 * noise(x * 3.1 + 40, z * 3.1), k = Math.max(0, Math.min(1, rim / 0.14)), up = k * k * (3 - 2 * k);
			const step = kind === "bed" ? 1 / 3 : d / all, row = (z + d / 2) / step, ridged = kind === "bed" || (kind === "field" && row < ploughed);
			const ridge = ridged && level !== "far" ? -Math.cos(row * Math.PI * 2 + (noise(x * 1.7, z) - 0.5) * 1.2) : 0;
			return -0.04 + up * (0.04 + 0.05 + ridge * 0.026 + (noise(x * 7, z * 7 + 9) - 0.5) * 0.03);
		};
		const pos: number[] = [], P = (i: number, j: number): [number, number, number] => { const x = (i / nx - 0.5) * w, z = (j / nz - 0.5) * d; return [x, high(x, z), z]; };
		for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
			const a = P(i, j), b = P(i + 1, j), c = P(i, j + 1), e = P(i + 1, j + 1);
			if (Math.max(a[1], b[1], c[1], e[1]) <= -0.039) continue; // all under the grass
			pos.push(...a, ...c, ...b, ...b, ...c, ...e);
		}
		const g = new t.BufferGeometry(); g.setAttribute("position", new t.Float32BufferAttribute(pos, 3));
		parts.push({ g, c: colour, m: SOIL });
		if (level !== "far") {
			const clods = Math.min(60, Math.round(w * d * (level === "near" ? 9 : 1.5)));
			for (let i = 0; i < clods; i++) {
				const x = (r() - 0.5) * (w - 0.3), z = (r() - 0.5) * (d - 0.3), size = 0.018 + r() * 0.03, stone = i % 7 === 6;
				parts.push({ g: fixed(t, new t.IcosahedronGeometry(size, 0)), c: stone ? 0x8a8577 : colour, m: stone ? "none" : SOIL, p: [x, high(x, z) + size * 0.25, z], r: [r() * 3, r() * 3, r() * 3], s: [1, 0.7, 1.2] });
			}
		}
		if (o.weedy) for (let i = 0; i < Math.round(w * d * 1.5) + 2; i++) {
			const x = (r() - 0.5) * (w - 0.4), z = (r() - 0.5) * (d - 0.4);
			for (let k = 0; k < (level === "far" ? 2 : 6); k++) stem(t, parts, x + (r() - 0.5) * 0.06, z + (r() - 0.5) * 0.06, 0.15 + r() * 0.14, r() * 6.28, 0.07, k % 2 ? 0x7a9a3e : 0x5c8436, 0.011);
		}
		return merge(t, parts, `soil:${kind}`);
	});
}
