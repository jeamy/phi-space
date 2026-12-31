// The small plants of a room (client/bloom3d.ts): each as finely as it is large on the screen, none lost or doubled, and
// what is far away is cheap.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as t from "three";
import { bloomLevel, Blooms, FINE_FROM, FULL_FROM, type BloomPlace } from "../client/bloom3d.ts";
import { cropGeometry, plantGeometry, propMaterial, TINTED } from "../client/props3d.ts";

const triangles = (g: t.BufferGeometry) => g.getAttribute("position").count / 3;

test("a far plant has a fifth of the triangles or less, and is as high and wide as the full one", () => {
	for (const [name, geo] of [["flower 0", plantGeometry(t, "flower", 0, TINTED)], ["flower 2", plantGeometry(t, "flower", 2, TINTED)], ["mist", cropGeometry(t, "mist", 2, TINTED)], ["chamomile", cropGeometry(t, "chamomile", 2, 0xffffff)]] as const) {
		const far = geo.userData.modelVariant("far") as t.BufferGeometry, room = geo.userData.modelVariant("room") as t.BufferGeometry;
		assert.ok(triangles(far) * 5 <= triangles(room) && triangles(far) <= 240, `${name}: ${triangles(far)} of ${triangles(room)}`);
		far.computeBoundingBox(); room.computeBoundingBox();
		const a = far.boundingBox!.getSize(new t.Vector3()), b = room.boundingBox!.getSize(new t.Vector3());
		for (const k of ["x", "y", "z"] as const) assert.ok(Math.abs(a[k] - b[k]) < 0.05, `${name} ${k}: ${a[k]} against ${b[k]}`);
	}
});

test("each plant goes to the level its size on the screen asks for, with its place and colour; a camera at rest costs nothing", () => {
	assert.deepEqual([1, FULL_FROM, FINE_FROM].map(bloomLevel), ["far", "room", "near"]);
	const blooms = new Blooms(t), places: BloomPlace[] = Array.from({ length: 40 }, (_, i) => ({ matrix: new t.Matrix4().makeTranslation(0, 0, -i), colour: new t.Color(i / 40, 0, 0) }));
	const meshes = blooms.add(plantGeometry(t, "flower", 1, TINTED), propMaterial(t, "tinted"), places);
	const camera = new t.PerspectiveCamera(); camera.position.set(0, 0, 2); camera.updateMatrixWorld();
	const counts = () => meshes.map((m) => (m.visible ? m.count : 0));
	assert.deepEqual(counts(), [40, 0, 0], "far until it is known where the camera stands");
	assert.equal(blooms.place(camera, 1000), true);
	const [far, room, near] = counts();
	assert.equal(far! + room! + near!, 40);
	assert.ok(near! > 3 && room! > 3 && far! > 15, String(counts()));
	// every place once, with its own colour
	const seen = meshes.flatMap((m) => Array.from({ length: m.count }, (_, i) => { const at = new t.Matrix4(), c = new t.Color(); m.getMatrixAt(i, at); m.getColorAt(i, c); return [Math.round(-at.elements[14]!), Math.round(c.r * 40)]; })).sort((a, b) => a[0]! - b[0]!);
	assert.deepEqual(seen, places.map((_, i) => [i, i]));
	assert.equal(blooms.place(camera, 1000), false);
	camera.position.set(0, 0, 500); camera.updateMatrixWorld();
	assert.equal(blooms.place(camera, 1000), true);
	assert.deepEqual(counts(), [40, 0, 0]);
});

test("a single mesh, an instanced one and one with colours have a material each: three would work the program out anew at every change", () => {
	const all = [propMaterial(t), propMaterial(t, "many"), propMaterial(t, "tinted")];
	assert.equal(new Set(all).size, 3);
	assert.equal(propMaterial(t, "many"), all[1]);
	assert.equal(new Set(all.map((m) => m.customProgramCacheKey())).size, 1, "alike in all else");
});
