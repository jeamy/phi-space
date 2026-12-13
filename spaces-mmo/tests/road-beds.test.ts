// What the map draws of a road and of a bed's plants at a finer grid (client/road-beds.ts, client/bed-spots.ts): a road
// paves whole cells of scale 1, as wide as the cobble path it follows was resampled, and a plant alone in a block of a
// cell of scale 1 stands in that block's middle; at scale 1 both are drawn by their cells as before.
import assert from "node:assert/strict";
import test from "node:test";
import { roadBeds } from "../client/road-beds.ts";
import { plantSpot } from "../client/bed-spots.ts";

const all = () => true;
const keys = (l: Array<{ x: number; y: number; paved?: boolean }>) => l.map((b) => `${b.x},${b.y}${b.paved === false ? "-" : ""}`).sort();

test("a road at scale 1: its own cells", () => {
	const cells = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }];
	assert.deepEqual(roadBeds(cells, 2, all, 1), [{ x: 0, y: 0, paved: true }, { x: 1, y: 0, paved: true }, { x: 1, y: 1, paved: false }]);
});

test("a migrated road at scale 2 paves the resampled path, two cells wide", () => {
	// a road of scale 1 along y = 0 from x = 0 to 2, migrated (scripts/migrate-grid.ts scaleRouteCells): a line on y = 0
	const cells = [0, 1, 2, 3, 4].map((x) => ({ x, y: 0 }));
	assert.deepEqual(keys(roadBeds(cells, 5, all, 2)), ["0,0", "0,1", "1,0", "1,1", "2,0", "2,1", "3,0", "3,1", "4,0", "4,1", "5,0", "5,1"].sort());
	// paved part way: a block is paved once a road cell in it is
	assert.deepEqual(keys(roadBeds(cells, 1, all, 2)), ["0,0", "0,1", "1,0", "1,1", "2,0-", "2,1-", "3,0-", "3,1-", "4,0-", "4,1-", "5,0-", "5,1-"].sort());
});

test("no slab on ground one cannot walk, the road's own cells always", () => {
	const cells = [{ x: 0, y: 0 }, { x: 1, y: 0 }];
	assert.deepEqual(keys(roadBeds(cells, 2, (_x, y) => y === 0, 2)), ["0,0", "1,0"]);
});

test("a plant alone in its block stands in the block's middle, two in one block at their cells", () => {
	const bed = { w: 4, h: 4 };
	const a = { x: 0, y: 0 }, b = { x: 2, y: 2 };
	assert.deepEqual(plantSpot(a, [a, b], bed, 2), { x: 1, y: 1 });
	assert.deepEqual(plantSpot(b, [a, b], bed, 2), { x: 3, y: 3 });
	const c = { x: 1, y: 0 };
	assert.deepEqual(plantSpot(a, [a, c], bed, 2), { x: 0.5, y: 0.5 });
	// a block reaching past the bed (an odd width): at the cell
	assert.deepEqual(plantSpot({ x: 2, y: 0 }, [{ x: 2, y: 0 }], { w: 3, h: 2 }, 2), { x: 2.5, y: 0.5 });
	assert.deepEqual(plantSpot(a, [a], bed, 1), { x: 0.5, y: 0.5 });
});
