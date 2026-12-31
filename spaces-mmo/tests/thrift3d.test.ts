// The two pieces of three's shader the 3D view changes (client/thrift3d.ts): they are there to change, exactly once.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as t from "three";
import { darkLamps, MATTE, MIRROR, skyOnce } from "../client/thrift3d.ts";

test("three's shader reads as the changes expect it; another wording is refused, not passed over", () => {
	const chunks = t.ShaderChunk as unknown as Record<string, string>, sky = chunks.lights_fragment_maps!, lamps = chunks.lights_fragment_begin!;
	const once = skyOnce(sky);
	assert.match(once, /if \( material\.roughness < 0\.72 \)/);
	assert.ok(MIRROR < MATTE);
	const dark = darkLamps(lamps), calls = (s: string) => s.split("RE_Direct( directLight,").length - 1;
	assert.equal(calls(dark), calls(lamps), "every light is still asked");
	assert.equal(dark.split("if ( directLight.visible ) RE_Direct").length - 1, 1, "only the lamps are passed over: the sun has a shadow to work out");
	assert.equal(dark.split("if ( pointLights[ i ].color != vec3( 0.0 ) ) {").length - 1, 1);
	assert.ok(dark.indexOf("if ( directLight.visible ) RE_Direct") > dark.indexOf("NUM_POINT_LIGHTS > 0 ) && defined"));
	assert.throws(() => skyOnce(once.replaceAll("getIBLRadiance", "other")), /no longer reads/);
	assert.throws(() => darkLamps("void main() {}"), /no longer goes/);
});
