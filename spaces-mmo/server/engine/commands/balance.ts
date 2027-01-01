// An island in balance (docs/naturliste-2026-12-31.en.md "Balance on the islands"; world.epochs.balance): what stands stays as it counts. Of what people
// build from now on, a scarecrow or rain barrel (`near`) counts to the island's stock only while it serves a bed or field that no older one of its plan
// serves; and a plan the island lacks is worth a point more (`extra`), for the island and as reputation for who built it.
import type { SpaceLike } from "phi-spaces";
import { fieldsOf, type BedFields, type BuildingFields, type FieldFields } from "../../model.ts";
import type { IslandView } from "../../../shared/frames.ts";
import { decayNowOf } from "../clock.ts";
import type { WorldDef } from "../world.ts";
import { epochName, epochOf, islandOf, islandPoints, thresholds } from "./epoch.ts";

type Area = { room: string; x: number; y: number; w?: number; h?: number };
/** Cells between two rectangles (0: touching or overlapping), diagonal steps counting one. */
const gap = (a: Area, b: Area) => Math.max(0, b.x - (a.x + (a.w ?? 1) - 1), a.x - (b.x + (b.w ?? 1) - 1), b.y - (a.y + (a.h ?? 1) - 1), a.y - (b.y + (b.h ?? 1) - 1));
type Held = Pick<BuildingFields, "buildId" | "plan" | "room" | "x" | "y" | "w" | "h" | "points" | "builtAt" | "near" | "extra">;
/** What each standing building counts to its island's stock; `areas`: the beds and fields that stand. */
export function weighed(w: WorldDef, buildings: Held[], areas: Area[]): Map<string, number> {
	const reach = w.epochs?.balance?.reach ?? {}, out = new Map<string, number>(), served = new Map<string, Set<Area>>();
	const serves = (b: Held) => areas.filter((a) => a.room === b.room && gap(a, b) <= reach[b.plan]!);
	// who counts in any case serves first, then the older before the younger
	for (const b of [...buildings].sort((x, y) => Number(!!x.near) - Number(!!y.near) || x.builtAt - y.builtAt || x.buildId.localeCompare(y.buildId))) {
		const points = (b.points ?? 1) + (b.extra ?? 0);
		if (reach[b.plan] === undefined) { out.set(b.buildId, points); continue; }
		const has = served.get(b.plan) ?? new Set<Area>(), mine = serves(b), fresh = mine.filter((a) => !has.has(a));
		served.set(b.plan, has);
		for (const a of mine) has.add(a);
		out.set(b.buildId, !b.near || fresh.length ? points : 0);
	}
	return out;
}
/** The beds and fields standing at `now`. */
export const areasOf = (beds: BedFields[], fields: FieldFields[], now: number): Area[] => [...beds, ...fields].filter((a) => a.untilWorldMs > now);

/** The plans `island` lacks at `epoch`, the most useful first. */
export async function lacksOf(space: SpaceLike, w: WorldDef, island: string, epoch: number): Promise<IslandView["lacks"]> {
	const d = w.epochs?.balance;
	if (!d) return [];
	const now = await decayNowOf(space), has = new Set((await space.readAll({ type: "Building" })).map((e) => fieldsOf<BuildingFields>(e)).filter((b) => b.untilWorldMs > now && islandOf(w, b.room) === island).map((b) => b.plan));
	return d.wants.flatMap((key) => { const p = w.building?.plans.find((x) => x.key === key); return p && !has.has(key) && (p.epoch ?? 1) <= epoch ? [{ key, name: p.name }] : []; }).slice(0, d.show);
}
/** Whether what is staked out at `b` would count, as the room stands now. */
export async function wouldCount(space: SpaceLike, w: WorldDef, b: Held): Promise<boolean> {
	if (!b.near) return true;
	const now = await decayNowOf(space), fields = { room: b.room };
	const standing = (await space.readAll({ type: "Building", fields })).map((e) => fieldsOf<BuildingFields>(e)).filter((x) => x.untilWorldMs > now);
	const areas = areasOf((await space.readAll({ type: "Bed", fields })).map((e) => fieldsOf<BedFields>(e)), (await space.readAll({ type: "Field", fields })).map((e) => fieldsOf<FieldFields>(e)), now);
	return (weighed(w, [...standing, b], areas).get(b.buildId) ?? 0) > 0;
}
/** Whether a building of `plan` by `accountId` is weighed: people's; what the islanders (NPCs) build counts as ever. */
export const isNear = (w: WorldDef, plan: string, accountId: string) => w.epochs?.balance?.reach[plan] !== undefined && !accountId.startsWith("npc-");

/** The island of `room` as the page shows it; null where there is none. */
export async function islandView(space: SpaceLike, w: WorldDef, room: string): Promise<IslandView | null> {
	const island = islandOf(w, room);
	if (!island || !w.epochs) return null;
	const epoch = await epochOf(space, island), limits = await thresholds(space), points = (await islandPoints(space, w, await decayNowOf(space))).get(island)?.points ?? 0;
	return { island, stage: epochName(w, epoch), points, ...(epoch < w.epochs.names.length ? { next: { stage: epochName(w, epoch + 1), points: limits[epoch - 1] ?? 0 } } : {}), lacks: await lacksOf(space, w, island, epoch) };
}
