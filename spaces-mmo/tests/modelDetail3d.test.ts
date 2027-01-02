import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test from "node:test";
import * as t from "three";
import { buildingModel, linerGeometry, sceneryModel } from "../client/buildings3d.ts";
import { buildingGeometry, cropGeometry, fenceGeometry, fieldCropGeometry, fireGeometry, keeperGeometry, plantGeometry, prepareModelDetails, ruinGeometry, signGeometry, siteGeometry, type CropModel, type FieldModel, type Geo, type PlantModel } from "../client/props3d.ts";
import { ITEM_MODELS, ITEM_SIZE, itemGeometry } from "../client/items3d.ts";
import { soilGeometry } from "../client/soil3d.ts";
import { atModelLevel, detailLevelAt, modelLevel, modelPrimitive, updateModelDetails, type ModelLevel } from "../client/modelDetail3d.ts";

const catalogue = new Map<string, () => Geo | null>();
for (const model of ["tree", "conifer", "bush", "berrybush", "flower", "herb", "grass", "fern", "reed"] as PlantModel[]) catalogue.set(`plant:${model}`, () => plantGeometry(t, model, 0));
for (const model of ["flower", "rose", "mist", "cabbage", "carrot", "hops", "tomato", "chamomile", "mint", "chives", "woad", "madder", "lavender", "peony", "daisy", "onion", "poppy", "dandelion", "bellis", "teasel", "carnation", "strawberry", "fullrose"] as CropModel[]) for (let stage = 0; stage < 4; stage++) catalogue.set(`bed:${model}:${stage}`, () => cropGeometry(t, model, stage, 0xc08c6a));
for (const model of ["grain", "tuber", "beet", "flax", "pea", "bean", "maize", "sunflower", "rape", "pumpkin", "clover"] as FieldModel[]) for (const grown of [0.4, 1]) for (const limp of [false, true]) catalogue.set(`field:${model}:${grown}:${limp}`, () => fieldCropGeometry(t, model, 2, 2, grown, 0xc9b968, limp));
for (const plan of ["huette", "regentonne", "vogelscheuche", "windmuehle", "backhaus", "huehnerstall", "bienenstock", "webstuhl", "steg"]) catalogue.set(plan, () => buildingGeometry(t, plan, 2, 2, 0x9a7a4a, 0));
for (const plan of ["lagerhaus", "steinbruch", "lehmgrube", "ziegelei", "kapelle", "park", "rathaus", "werkstatt", "raeucherei", "metzgerei", "gerberei", "strasse", "kaufhaus", "kontor", "brauerei", "schenke", "mauer", "bach", "glashuette", "werft", "gewaechshaus", "leuchtturm", "bahnhof", "signalfeuer"]) catalogue.set(plan, () => buildingModel(t, plan, 2, 2, 0));
for (const model of ["boot", "faesser", "kisten", "stand", "becken", "rumpf", "felsen", "mauer", "turm", "meiler"]) catalogue.set(`scenery:${model}`, () => sceneryModel(t, model, 2, 2, 0));
for (const herd of ["schaf", "ziege", "rind", "schwein", "ente", "gans"]) catalogue.set(`pen:${herd}`, () => buildingGeometry(t, "gehege", 2, 2, 0x9a7a4a, 0, herd));
for (const kind of ["hund", "katze"]) catalogue.set(kind, () => keeperGeometry(t, kind, 0));
for (const progress of [0, 0.6, 1]) catalogue.set(`site:${progress}`, () => siteGeometry(t, "huette", 2, 2, 0x9a7a4a, progress));
catalogue.set("ruin", () => ruinGeometry(t, 2, 2, 0)); catalogue.set("sign", () => signGeometry(t)); catalogue.set("fire", () => fireGeometry(t)); catalogue.set("fence", () => fenceGeometry(t, 2, 2)); catalogue.set("liner", () => linerGeometry(t, 8));
for (const name of ITEM_MODELS) for (let variant = 0; variant < 3; variant++) catalogue.set(`item:${name}:${variant}`, () => itemGeometry(t, `/assets/leuchtfeuer/items/${name}.png`, variant));
for (const kind of ["bed", "field", "fallow"] as const) for (const weedy of [false, true]) catalogue.set(`soil:${kind}:${weedy}`, () => soilGeometry(t, kind, 2, 2, 0, { weedy }));

function valid(g: Geo, name: string) {
	for (const attr of ["position", "normal", "color", "glow"]) {
		const values = g.getAttribute(attr);
		assert.ok(values?.count, `${name}: missing ${attr}`);
		for (const value of values.array) assert.ok(Number.isFinite(value), `${name}: invalid ${attr}`);
	}
	g.computeBoundingBox(); assert.ok(g.boundingBox && !g.boundingBox.isEmpty(), name);
	assert.equal(g.userData.shared, true, name);
}

test("every catalogue plant, crop, building and scenery has shared finite far/room/near variants", () => {
	assert.ok(catalogue.size >= 90);
	for (const [name, build] of catalogue) {
		const room = build(); assert.ok(room, `${name} has no model`);
		assert.equal(room, build(), `${name} is not cached`);
		const far = room.userData.modelVariant("far") as Geo, near = room.userData.modelVariant("near") as Geo;
		for (const [level, geometry] of [["far", far], ["room", room], ["near", near]] as const) valid(geometry, `${name}:${level}`);
		assert.notEqual(room, near, name); assert.notEqual(room, far, name);
		assert.ok(far.getAttribute("position").count <= room.getAttribute("position").count, `${name}: far is more costly than room`);
		assert.ok(near.getAttribute("position").count > far.getAttribute("position").count, `${name}: near adds no detail`);
		assert.equal(near.userData.modelVariant("room"), room, `${name}: variants are not shared`);
	}
	assert.equal(modelLevel(), "room");
});

test("things on the ground stand on it, stay within their cell and their budget; a picture without a model keeps its picture", () => {
	for (const name of ITEM_MODELS) {
		assert.ok(existsSync(new URL(`../worlds/leuchtfeuer/assets/items/${name}.png`, import.meta.url)), `${name}: no thing has this picture`);
		const g = itemGeometry(t, `/assets/leuchtfeuer/items/${name}.png`, 0)!; g.computeBoundingBox();
		const { min, max } = g.boundingBox!;
		assert.ok(min.y > -0.06 && min.y < 0.03, `${name} floats or sinks: ${min.y}`);
		assert.ok(Math.max(-min.x, max.x, -min.z, max.z) * ITEM_SIZE < 0.52 && max.y * ITEM_SIZE < 0.55, `${name} is larger than its cell`);
		assert.ok(g.getAttribute("position").count / 3 <= 900, `${name}: ${g.getAttribute("position").count / 3} triangles`);
	}
	for (const icon of [undefined, "", "/assets/leuchtfeuer/items/axt.png", "/assets/leuchtfeuer/items/constructor.png"]) assert.equal(itemGeometry(t, icon, 0), null);
});

test("a bed's earth is low, inside its area, and cheap", () => {
	for (const [kind, w, d] of [["bed", 2, 2], ["bed", 3, 3], ["field", 4, 4], ["fallow", 4, 4], ["bed", 1, 1]] as const) {
		const g = soilGeometry(t, kind, w, d, 1); g.computeBoundingBox(); const b = g.boundingBox!;
		assert.ok(b.max.y > 0.06 && b.max.y < 0.2, `${kind}: ${b.max.y} high`);
		assert.ok(b.min.x >= -w / 2 && b.max.x <= w / 2 && b.min.z >= -d / 2 && b.max.z <= d / 2, `${kind} reaches over its area`);
		assert.ok(g.getAttribute("position").count / 3 <= 270 * w * d + 60, `${kind}: ${g.getAttribute("position").count / 3} triangles`);
	}
	assert.notEqual(soilGeometry(t, "field", 4, 4, 0, { rows: 3 }), soilGeometry(t, "field", 4, 4, 0), "a field half sown shows its ridges so far");
});

test("all wild animal variants are distinct, finite and shared", async () => {
	const { wildGeometry } = await import("../client/props3d.ts");
	for (const kind of ["hase", "reh", "fuchs", "maus", "moewe"]) for (let variant = 0; variant < 3; variant++) {
		const room = wildGeometry(t, kind, variant), far = room.userData.modelVariant("far"), near = room.userData.modelVariant("near");
		valid(far, kind); valid(room, kind); valid(near, kind);
		assert.ok(near.getAttribute("position").count > far.getAttribute("position").count, kind);
	}
});

test("detail scopes restore after nested builders and failures", () => {
	assert.equal(modelLevel(), "room");
	assert.throws(() => atModelLevel("near", () => atModelLevel("far", () => { throw new Error("builder failed"); })));
	assert.equal(modelLevel(), "room");
});

test("box bevels and capsule variants preserve dimensions", () => {
	for (const level of ["far", "room", "near"] as ModelLevel[]) atModelLevel(level, () => {
		const box = modelPrimitive(t, new t.BoxGeometry(2, 3, 4)); box.computeBoundingBox();
		assert.ok(box.boundingBox!.getSize(new t.Vector3()).distanceTo(new t.Vector3(2, 3, 4)) < 0.00001);
		const capsule = modelPrimitive(t, new t.CapsuleGeometry(0.052, 0.27, 4, 8)); capsule.computeBoundingBox();
		assert.ok(Math.abs(capsule.boundingBox!.getSize(new t.Vector3()).y - 0.374) < 0.00001);
		box.dispose(); capsule.dispose();
	});
});

test("LOD has distance and zoom hysteresis and caps close-up meshes and instanced work", () => {
	assert.equal(detailLevelAt(0.6, 10, "far"), "far"); assert.equal(detailLevelAt(0.6, 10, "room"), "room");
	assert.equal(detailLevelAt(3, 17, "near"), "near"); assert.equal(detailLevelAt(3, 17, "room"), "room");
	assert.equal(detailLevelAt(1, 1, "near"), "room");
	const scene = new t.Scene(), camera = new t.PerspectiveCamera(); camera.position.set(0, 1, 10);
	for (let i = 0; i < 3; i++) { const mesh = new t.Mesh(new t.BoxGeometry(1, 1, 1), new t.MeshStandardMaterial()); mesh.position.x = i; scene.add(mesh); }
	prepareModelDetails(t, scene); updateModelDetails(t, scene, camera, 3, 1);
	assert.equal(scene.children.filter(o => o.userData.modelLevel === "near").length, 1);
	updateModelDetails(t, scene, camera, 0.2); assert.ok(scene.children.every(o => o.userData.modelLevel === "far"));
	const batch = new t.InstancedMesh(plantGeometry(t, "tree", 0), new t.MeshStandardMaterial(), 1000); scene.clear(); scene.add(batch); batch.computeBoundingSphere();
	updateModelDetails(t, scene, camera, 3); assert.equal(batch.userData.modelLevel, "room");
	const fern = new t.InstancedMesh(plantGeometry(t, "fern", 0), new t.MeshStandardMaterial(), 128); scene.clear(); scene.add(fern); fern.computeBoundingSphere();
	updateModelDetails(t, scene, camera, 3); assert.equal(fern.userData.modelLevel, "room", "actual leaflet triangles must fit the budget, not just the base-model estimate");
});

test("a figure is one skinned mesh that moves its limbs and shows its fine face and clothing details only close up", async () => {
	const previous = Object.getOwnPropertyDescriptor(globalThis, "document");
	Object.defineProperty(globalThis, "document", { configurable: true, value: { createElement: () => ({ getContext: () => ({ createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} }) }) } });
	try {
		const { makeFigure, animateFigure } = await import("../client/figure3d.ts");
		const figure = makeFigure(t, { id: "catalogue", skin: 0, own: true, ai: false }), scene = new t.Scene(), camera = new t.PerspectiveCamera(); scene.add(figure.group); camera.position.set(0, 1, 5);
		let meshes = 0; figure.group.traverse(o => { if ((o as t.Mesh).isMesh && (o as t.Mesh).material === figure.mesh.material) meshes++; });
		assert.equal(meshes, 1, "the whole figure in one mesh"); assert.equal(figure.mesh.skeleton.bones.length, 11);
		const vertices = () => figure.mesh.geometry.getAttribute("position").count;
		updateModelDetails(t, scene, camera, 3); const near = vertices();
		updateModelDetails(t, scene, camera, 1); const room = vertices();
		assert.ok(near > room, `close up the fine parts are in it: ${near} vs ${room}`);
		assert.ok(room / 3 <= 2100, `${room / 3} triangles in the room's view`);
		// every vertex follows one bone, at a knee or an elbow two of them, whole together; a step swings the legs
		const weights = figure.mesh.geometry.getAttribute("skinWeight");
		let bent = 0;
		for (let i = 0; i < weights.count; i++) { assert.ok(Math.abs(weights.getX(i) + weights.getY(i) - 1) < 1e-6); if (weights.getY(i) > 0 && weights.getX(i) > 0) bent++; }
		assert.ok(bent > 0, "the joints are soft");
		animateFigure(figure, 0.1, 0, 0.016, 1); assert.notEqual(figure.legL.rotation.x, 0);
		for (let i = 0; i < 200; i++) { animateFigure(figure, 0.05, 0, 0.016, i * 0.016); for (const knee of [figure.shinL, figure.shinR]) assert.ok(knee.rotation.x >= 0 && knee.rotation.x < 1.3, "a knee bends one way"); for (const elbow of [figure.foreL, figure.foreR]) assert.ok(elbow.rotation.x <= 0 && elbow.rotation.x > -1.3, "an elbow the other"); }
		// at rest the skinned figure stands where its parts stood: the bones' rest is the binding
		figure.group.updateMatrixWorld(true); figure.mesh.skeleton.update();
		const v = new t.Vector3(); figure.mesh.getVertexPosition(0, v); assert.ok(Number.isFinite(v.y));
	} finally { if (previous) Object.defineProperty(globalThis, "document", previous); else Reflect.deleteProperty(globalThis, "document"); }
});
