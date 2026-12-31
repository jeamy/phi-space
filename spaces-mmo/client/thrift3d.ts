// What a pixel of the 3D view need not work out (3D v3, docs/3D-V3/README.md, "On a phone"). Measured on a phone the ground and
// the models spend most of a frame on two things that hardly show:
//
// - the sky's mirror image, looked up a second time for every surface, also for grass, plaster and thatch, which mirror
//   nothing: at their roughness it is the same blurred sky as the light from it, which was looked up a moment before.
//   Above MATTE a surface takes that one; what shines (the water, wet sand) keeps its mirror image.
// - three lamps that are always there, so that a room with a fire and one without have the same programs (MapView3D.tsx
//   POINT_LIGHTS): by day, or out of their reach, they light nothing, and are now passed over.
//
// Both are changes of three's own pieces of shader, made once before any material is drawn; a three that words them
// otherwise is refused here and in tests/thrift3d.test.ts instead of silently drawing as before.

type T = typeof import("three");
type Chunks = Record<string, string>;

/** From this roughness on a surface mirrors nothing that can be told from the light of the sky; below MIRROR it has its
 *  whole mirror image, and between the two one passes into the other, so that no line shows where sand gets wet. */
export const MATTE = 0.72, MIRROR = 0.58;

function swap(text: string, from: string, to: string): string {
	if (text.split(from).length !== 2) throw new Error(`thrift3d: three's shader no longer reads as expected: ${from.slice(0, 60)}`);
	return text.replace(from, () => to);
}
/** The piece that reads the sky, with the second look only for what shines. */
export const skyOnce = (chunk: string): string => swap(chunk, "		vec3 iblRadiance = getIBLRadiance( geometryViewDir, geometryNormal, material.roughness );", `		#if defined( RE_IndirectDiffuse ) && defined( ENVMAP_TYPE_CUBE_UV ) && defined( STANDARD )
			vec3 iblRadiance = iblIrradiance * RECIPROCAL_PI;
			if ( material.roughness < ${MATTE.toFixed(2)} ) iblRadiance = mix( getIBLRadiance( geometryViewDir, geometryNormal, material.roughness ), iblRadiance, smoothstep( ${MIRROR.toFixed(2)}, ${MATTE.toFixed(2)}, material.roughness ) );
		#else
			vec3 iblRadiance = getIBLRadiance( geometryViewDir, geometryNormal, material.roughness );
		#endif`);
/** The piece that goes through the lights: a lamp that is out is passed over before anything of it is worked out (the same for
 *  the whole picture, so a phone does not work out both ways), and one whose light does not reach here before it is added. */
export function darkLamps(chunk: string): string {
	const from = chunk.indexOf("#if ( NUM_POINT_LIGHTS > 0 ) && defined( RE_Direct )"), to = chunk.indexOf("#pragma unroll_loop_end", from);
	if (from < 0 || to < 0) throw new Error("thrift3d: three's shader no longer goes through its lamps as expected");
	return chunk.slice(0, from) + swap(swap(chunk.slice(from, to), "		pointLight = pointLights[ i ];", "		pointLight = pointLights[ i ];\n		if ( pointLights[ i ].color != vec3( 0.0 ) ) {"), "		RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );", "		if ( directLight.visible ) RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );\n		}") + chunk.slice(to);
}

let done = false;
export function installThrift(t: T): void {
	if (done) return;
	done = true;
	const chunks = t.ShaderChunk as unknown as Chunks;
	chunks.lights_fragment_maps = skyOnce(chunks.lights_fragment_maps!);
	chunks.lights_fragment_begin = darkLamps(chunks.lights_fragment_begin!);
}
