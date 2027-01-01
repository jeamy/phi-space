// The keys of the map's view (client/viewKeys.ts): which there are, and what holding them does.
import { test } from "node:test";
import assert from "node:assert/strict";
import { TAP, viewKey, viewMotion, type ViewKey } from "../client/viewKeys.ts";

const key = (key: string, more: Partial<Record<"altKey" | "ctrlKey" | "metaKey", boolean>> = {}) => ({ key, altKey: false, ctrlKey: false, metaKey: false, ...more });

test("plus and minus zoom, 0 puts the view back, Alt with the arrows turns and tilts; the arrows alone and Ctrl stay what they are", () => {
	assert.deepEqual(["+", "-", "0"].map((k) => viewKey(key(k), true)), ["in", "out", "reset"]);
	assert.deepEqual(["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].map((k) => viewKey(key(k, { altKey: true }), true)), ["left", "right", "up", "down"]);
	for (const k of ["ArrowLeft", "ArrowUp", "a", "1", " ", "Enter"]) assert.equal(viewKey(key(k), true), null, k);
	for (const k of ["+", "-", "0"]) for (const mod of ["ctrlKey", "metaKey"] as const) assert.equal(viewKey(key(k, { [mod]: true }), true), null, "the browser's own zoom");
	assert.equal(viewKey(key("ArrowLeft", { altKey: true }), false), null, "2D does not turn");
	assert.equal(viewKey(key("+"), false), "in");
});

test("a held key moves evenly whatever the frames; opposite keys cancel out; two at once do both", () => {
	const held = (...k: ViewKey[]) => new Set(k);
	const once = viewMotion(held("in", "right"), .2), a = viewMotion(held("in", "right"), .1);
	assert.ok(Math.abs(once.zoom - a.zoom * a.zoom) < 1e-9 && Math.abs(once.turn - 2 * a.turn) < 1e-9 && once.tilt === 0);
	assert.deepEqual(viewMotion(held("left", "right", "in", "out"), 1), { zoom: 1, turn: 0, tilt: 0 });
	assert.ok(viewMotion(held("up"), 1).tilt > 0 && viewMotion(held("down"), 1).tilt < 0 && viewMotion(held("out"), TAP).zoom < .9);
});
