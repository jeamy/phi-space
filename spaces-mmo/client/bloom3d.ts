// The small plants of a room (flowers, herbs, grass: a few hundred on a grown meadow), each drawn as finely as it is large on
// the screen. One mesh for all of a kind had one form for all: seen from the start view a flower is six pixels high on a
// phone and had 800 triangles, two thirds of the whole picture. Here a kind has a mesh for each level of detail, and a
// plant moves from one to the other as the camera comes near. The levels are chosen by `bloomLevel`, pure and tested.
import type { Camera, Color, InstancedMesh, Material, Matrix4 } from "three";
import type { ModelLevel } from "./modelDetail3d.ts";

type T = typeof import("three");
type Geo = import("three").BufferGeometry;
const LEVELS: readonly ModelLevel[] = ["far", "room", "near"];

/** From how many CSS pixels a world unit on (a plant is about a third of one high): its full form, and the fine one. */
export const FULL_FROM = 66, FINE_FROM = 115;
export const bloomLevel = (pxPerUnit: number): ModelLevel => (pxPerUnit < FULL_FROM ? "far" : pxPerUnit < FINE_FROM ? "room" : "near");

export type BloomPlace = { matrix: Matrix4; colour?: Color };
export class Blooms {
	readonly #kinds: Array<{ places: BloomPlace[]; at: Array<import("three").Vector3>; levels: Uint8Array; meshes: InstancedMesh[] }> = [];
	readonly #t: T;
	readonly #eye: import("three").Vector3;
	readonly #last: import("three").Vector3;
	#px = 0;
	constructor(t: T) { this.#t = t; this.#eye = new t.Vector3(); this.#last = new t.Vector3(Infinity, 0, 0); }

	/** All plants of one kind, `geometry` as cached (props3d.ts: it knows its forms at the other levels). Gives its meshes. */
	add(geometry: Geo, material: Material, places: BloomPlace[]): InstancedMesh[] {
		const t = this.#t, variant = geometry.userData.modelVariant as (level: ModelLevel) => Geo;
		const meshes = LEVELS.map((level) => {
			const mesh = new t.InstancedMesh(variant(level), material, places.length);
			mesh.userData.ownDetail = true; // modelDetail3d.ts leaves it alone
			if (places[0]?.colour) mesh.setColorAt(0, places[0].colour);
			return mesh;
		});
		const kind = { places, at: places.map((p) => new t.Vector3().setFromMatrixPosition(p.matrix)), levels: new Uint8Array(places.length), meshes };
		this.#kinds.push(kind); this.#fill(kind);
		return meshes;
	}

	/** Puts every plant into the mesh its size on the screen asks for; `pxAtOne`: how many CSS pixels a unit is at distance 1.
	 *  Does nothing while the camera stands. True when a plant changed its form. */
	place(camera: Camera, pxAtOne: number): boolean {
		camera.getWorldPosition(this.#eye);
		if (this.#eye.distanceToSquared(this.#last) < 0.04 && pxAtOne === this.#px) return false;
		this.#last.copy(this.#eye); this.#px = pxAtOne;
		let changed = false;
		for (const kind of this.#kinds) {
			let moved = false;
			for (let i = 0; i < kind.at.length; i++) {
				const level = LEVELS.indexOf(bloomLevel(pxAtOne / Math.max(0.1, kind.at[i]!.distanceTo(this.#eye))));
				if (kind.levels[i] !== level) { kind.levels[i] = level; moved = true; }
			}
			if (moved) { this.#fill(kind); changed = true; }
		}
		return changed;
	}

	#fill(kind: { places: BloomPlace[]; levels: Uint8Array; meshes: InstancedMesh[] }): void {
		for (const [level, mesh] of kind.meshes.entries()) {
			let n = 0;
			for (let i = 0; i < kind.places.length; i++) {
				if (kind.levels[i] !== level) continue;
				const p = kind.places[i]!;
				mesh.setMatrixAt(n, p.matrix); if (p.colour) mesh.setColorAt(n, p.colour);
				n++;
			}
			mesh.count = n; mesh.visible = n > 0; mesh.instanceMatrix.needsUpdate = true;
			if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
			if (n) mesh.computeBoundingSphere();
		}
	}
}
