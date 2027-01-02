// What one has built, dug and planted, for the page "Ich" (GET /api/bauten): buildings, sites, beds, fields, trees and ruins in every region.
import type { SpaceLike } from "phi-spaces";
import { fieldsOf, type BedFields, type BuildingFields, type FieldFields, type RoomFields, type RuinFields, type SiteFields, type TreeFields } from "../../model.ts";
import type { HoldingsView } from "../../../shared/frames.ts";
import type { WorldDef } from "../world.ts";
import { fieldView } from "./field.ts";
import { bedWord, plantName } from "./garden.ts";
import { treeView } from "./trees.ts";

type Item = HoldingsView["items"][number];
const KINDS: Array<Item["kind"]> = ["building", "site", "bed", "field", "tree", "ruin"];
const FIELD = { brach: "liegt brach", saat: "wird gesät", waechst: "wächst", reif: "reif", spaet: "überreif" } as const;

/** Names counted, the most first. */
function counted(names: string[]): Item["things"] {
	const m = new Map<string, number>();
	for (const n of names) m.set(n, (m.get(n) ?? 0) + 1);
	return [...m].map(([name, n]) => ({ name, n })).sort((a, b) => b.n - a.n || a.name.localeCompare(b.name, "de"));
}

export async function holdingsView(w: WorldDef, spaces: SpaceLike[], accountId: string): Promise<HoldingsView> {
	const items: Item[] = [];
	for (const s of spaces) {
		const of = async <T>(type: string) => (await s.readAll({ type, fields: { accountId } })).map((e) => fieldsOf<T>(e));
		const rooms = new Map<string, Pick<Item, "place" | "island">>();
		// a place the world does not name (dug by a builder, or the inside of a building, which is where that building stands)
		const at = async (id: string): Promise<Pick<Item, "place" | "island">> => {
			const had = rooms.get(id), def = (w.allRooms ?? w.rooms).find((r) => r.roomId === id);
			if (had) return had;
			const e = def ? null : (await s.readAll({ type: "Room", fields: { roomId: id } }))[0], r = e ? fieldsOf<RoomFields>(e) : def;
			const inside = e ? fieldsOf<RoomFields>(e).building : undefined, out = inside ? await at(inside.room) : null;
			const where = out ? { place: `${out.place}: ${inside!.name}`, island: out.island } : { place: r?.name ?? id, island: r?.island ?? "" };
			rooms.set(id, where);
			return where;
		};
		const put = async (kind: Item["kind"], id: string, name: string, f: { room: string; x: number; y: number }, things: Item["things"] = [], notes: string[] = []) => { items.push({ id, kind, name, n: 1, ...(await at(f.room)), x: f.x, y: f.y, things, notes }); };
		for (const b of await of<BuildingFields>("Building")) await put("building", b.buildId, b.name, b);
		for (const b of await of<SiteFields>("Site")) await put("site", b.buildId, b.name, b, [...b.needs.filter((n) => n.have < n.count).map((n) => ({ name: n.name, n: n.count - n.have })), ...(b.work < b.workNeed ? [{ name: "Arbeit", n: b.workNeed - b.work }] : [])], ["es fehlt noch"]);
		for (const b of await of<BedFields>("Bed")) {
			const stage = (k: number) => b.plants.filter((p) => p.stage === k).length, ripe = stage(2), dead = stage(3);
			await put("bed", b.bedId, bedWord(b.kind), b, w.garden ? counted(b.plants.map((p) => plantName(w.garden!, p))) : [], [...(b.plants.length ? [] : ["leer"]), ...(ripe ? [`${ripe} reif`] : []), ...(dead ? [`${dead} verwelkt`] : []), ...(b.weedy ? ["Unkraut wächst"] : [])]);
		}
		for (const f of await of<FieldFields>("Field")) { const crop = fieldView(w, f).crop; await put("field", f.fieldId, "Acker", f, crop ? [{ name: crop, n: 1 }] : [], [FIELD[f.stage]]); }
		for (const r of await of<RuinFields>("Ruin")) await put("ruin", r.buildId, r.name, r, [], ["verfallen"]);
		// the trees of a sort in a place together
		const groves = new Map<string, Item & { ripe: number }>();
		for (const t of await of<TreeFields>("Tree")) {
			const key = `${t.room}:${t.sort}`, g = groves.get(key) ?? { id: key, kind: "tree" as const, name: treeView(w, t).name, n: 0, ...(await at(t.room)), things: [], notes: [], ripe: 0 };
			g.n++; if (t.ripe) g.ripe++; groves.set(key, g);
		}
		for (const { ripe, ...g } of groves.values()) items.push({ ...g, notes: ripe ? [`${ripe} reif`] : [] });
	}
	const by = (a: string, b: string) => a.localeCompare(b, "de");
	return { items: items.sort((a, b) => by(a.island, b.island) || by(a.place, b.place) || KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind) || by(a.name, b.name) || (a.y ?? 0) - (b.y ?? 0) || (a.x ?? 0) - (b.x ?? 0) || by(a.id, b.id)) };
}
