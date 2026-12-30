// The list of buildings that fall soon (client/decay.ts), from the tasks as the server words them, and the picture's frame the
// own figure is kept in (client/camera3d.ts intoFrame).
import { test } from "node:test";
import assert from "node:assert/strict";
import { FRAME, intoFrame } from "../client/camera3d.ts";
import { fallingSoon, noted, toTell } from "../client/decay.ts";
import { toEnglish } from "../client/i18n/index.ts";
import { loadWorld } from "../server/engine/world.ts";
import type { ObjView } from "../server/gateway.ts";
import { todosFor } from "../server/todos.ts";

const w = await loadWorld("leuchtfeuer"), DAY = 86_400_000, now = 100 * DAY;
const hut = (id: string, days: number): ObjView => ({ id, kind: "building", plan: "huette", name: "Hütte", ownerId: "me", location: "graue-bucht", x: 4, y: 5, term: now + days * DAY }) as ObjView;
const soon = (...huts: ObjView[]) => fallingSoon(todosFor("me", huts, new Map(), [], w, now, 1, now));

test("the buildings that fall soon are said once a day, and again when one joins them or comes to its last day", () => {
	assert.deepEqual(soon(hut("far", 9)), []);
	assert.equal(toTell([], null, "Mon"), false);
	const one = soon(hut("a", 3), hut("far", 9));
	assert.deepEqual(one, [{ id: "a:verfall", text: "Deine Hütte in Graue Bucht (4 5) hält noch etwa 3 Tage.", urgent: false }]);
	assert.equal(toEnglish(one[0]!.text), "Your Hut in Grey Bay (4 5) lasts about 3 days more.");
	const read = noted(one, "Mon");
	assert.deepEqual([toTell(one, null, "Mon"), toTell(one, read, "Mon"), toTell(one, read, "Tue"), toTell(one, "rubbish", "Mon")], [true, false, true, true]);
	assert.equal(toTell(soon(hut("a", 3), hut("b", 4)), read, "Mon"), true, "another one");
	const last = soon(hut("b", 4), hut("a", 0.5));
	assert.deepEqual(last.map((f) => [f.id, f.urgent]), [["a:verfall", true], ["b:verfall", false]], "the most urgent first");
	assert.equal(toTell(soon(hut("a", 0.5)), read, "Mon"), true, "its last day");
	assert.equal(toTell(one, noted(last, "Mon"), "Mon"), true);
});

test("a figure well inside the picture leaves the view alone, one at the edge or outside comes back to the nearest place inside", () => {
	assert.equal(intoFrame(0, 0), null);
	assert.equal(intoFrame(FRAME.x, FRAME.bottom), null, "at the frame itself: nothing to do");
	assert.deepEqual(intoFrame(0.9, 0.1), { x: FRAME.x, y: 0.1 });
	assert.deepEqual(intoFrame(-3, -2), { x: -FRAME.x, y: FRAME.bottom });
	assert.deepEqual(intoFrame(0, 0.95), { x: 0, y: FRAME.top });
	// a sheet over the lower half: the figure stands above it
	assert.deepEqual(intoFrame(0, -0.5, 0.5), { x: 0, y: 0.3 });
	assert.ok(intoFrame(0, -0.5, 1)!.y < FRAME.top, "a sheet over everything still leaves a frame");
});
