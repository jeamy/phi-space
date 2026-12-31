// The marks of one's own things on the world map (client/atlasMarks.ts): one a kind for what is side by side, none over another.
import { test } from "node:test";
import assert from "node:assert/strict";
import { marksOf } from "../client/atlasMarks.ts";
test("things side by side are one mark with their number, and no mark covers another", () => {
	const m = marksOf([{ kind: "building", x: 100, y: 100 }, { kind: "building", x: 106, y: 100 }, { kind: "bed", x: 101, y: 101 }, { kind: "field", x: 101, y: 102 }, { kind: "building", x: 300, y: 100 }], 24);
	assert.deepEqual(m.map((x) => [x.kind, x.n]), [["building", 2], ["bed", 1], ["field", 1], ["building", 1]]);
	for (const a of m) for (const b of m) assert.ok(a === b || Math.abs(a.x - b.x) >= 24 || Math.abs(a.y - b.y) >= 24);
});
