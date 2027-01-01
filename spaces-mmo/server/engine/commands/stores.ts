// What one has stored and where, for the page "Ich" (GET /api/lager): the chests of one's own buildings in every region, thing by thing.
import type { SpaceLike } from "phi-spaces";
import { fieldsOf, type BuildingFields, type ItemFields } from "../../model.ts";
import type { StoresView } from "../../../shared/frames.ts";
import type { WorldDef } from "../world.ts";
import { planOf } from "./build.ts";

export async function storesView(w: WorldDef, spaces: SpaceLike[], accountId: string): Promise<StoresView> {
	const places: StoresView["places"] = [], roomName = (r: string) => (w.allRooms ?? w.rooms).find((x) => x.roomId === r);
	for (const s of spaces) for (const e of await s.readAll({ type: "Building", fields: { accountId } })) {
		const b = fieldsOf<BuildingFields>(e), plan = planOf(w, b.plan);
		if (!plan?.chest || plan.store) continue;
		const things = new Map<string, { name: string; icon?: string; n: number }>();
		for (const i of (await s.readAll({ type: "Item", fields: { location: b.buildId } })).map((x) => fieldsOf<ItemFields>(x))) {
			const icon = i.icon ?? w.prototypes.find((p) => p.key === i.proto)?.icon; // a thing carries one only where it is not its prototype's
			const t = things.get(i.name) ?? { name: i.name, ...(icon ? { icon: `/assets/${w.id}/${icon}` } : {}), n: 0 };
			t.n++; things.set(i.name, t);
		}
		places.push({ id: b.buildId, name: b.name, place: roomName(b.room)?.name ?? b.room, island: roomName(b.room)?.island ?? "", things: [...things.values()].sort((x, y) => x.name.localeCompare(y.name, "de")) });
	}
	return { places: places.sort((x, y) => x.place.localeCompare(y.place, "de") || x.id.localeCompare(y.id)) };
}
