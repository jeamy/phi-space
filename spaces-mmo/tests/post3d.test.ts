import { test } from "node:test";
import assert from "node:assert/strict";
import { LuminosityHighPassShader } from "three/addons/shaders/LuminosityHighPassShader.js";
import { safeHighPass } from "../client/post3d.ts";

test("the bloom takes neither a pixel that is not a number nor an endless one", () => {
	const shader = safeHighPass(LuminosityHighPassShader.fragmentShader);
	assert.match(shader, /isnan\( texel \)[\s\S]*isinf\( texel \)[\s\S]*clamp\( texel, 0\.0, 32\.0 \)[\s\S]*luminance\( texel/);
	assert.throws(() => safeHighPass("void main() {}"));
});
