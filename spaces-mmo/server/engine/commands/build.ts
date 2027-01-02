// Building (docs/siedeln.en.md, "Wie ein Bau entsteht", step 1): a player stakes out a site for a plan; everyone may
// deliver what it needs and work on it; when nothing is missing it becomes the building, in the same transaction.
//
// - The site, and later the building, stands on Plot entries, one per cell, written with the space's `unique` check on
//   room and cell: two never share a cell, however many stake out at once, and nobody walks onto them
//   (occupancy.ts blockedIn).
// - Whatever stands somewhere keeps a side one can walk to: nothing is placed that would close the last one (refusal).
// - Nothing may close a way: no exit, door or fire cell, nothing on a thing or a person, and with the footprint the
//   room's exits, its spawn and a place beside each fire must stay reachable.
// - Light is building land: a site needs a burning fire that covers its room, and takes `points` of that fire's light
//   (LightUse, one entry per fire, taken in the transaction). A full fire takes no more.
// - Delivered goods and work points are counted on the Site entry taken in the command's transaction, so twenty people
//   delivering at once finish it exactly once and nothing is lost or counted twice. What is not needed stays in the pack.
// - At most half of what a site gets may come from NPCs or automata.
// - A site without progress lapses at its world time (the sweep, buildSweep); work makes a figure rest a while (WorkRest).
import { hutsIn, needRank, rankOf, settlementIn } from "./settlement.ts";
import { giveYield, pondRefusal, settleHerd, yieldText } from "./animals.ts";
import { epochName, epochOf, islandOf, needEpoch } from "./epoch.ts";
import { isNear, lacksOf, wouldCount } from "./balance.ts";
import { blessed } from "./chapel.ts";
import { zoneRefusal } from "./townhall.ts";
import { satedFactor } from "./food.ts";
import { closeOrders, keptUntil, orderLine, ordersOfSite, payFor } from "./siteorder.ts";
import { FOREVER, NO_WAIT, StillHeld, takeExisting, type SpaceLike, type Taken, type Template } from "phi-spaces";
import { fieldsOf, type AccountFields, type SiteOrderFields, type BedFields, type BuildingFields, type EstateFields, type FreightFields, type FireBuilderFields, type IntentFields, type ItemFields, type LightUseFields, type MillLoadFields, type RoomFields, type RuinFields, type SceneryFields, type StoreLogFields, type SiteFields, type WorkRestFields } from "../../model.ts";
import { resolvePrototype, spawn } from "../prototypes.ts";
import { peek, readExisting } from "../../space.ts";
import { decayNowOf, patienceOf, worldNowOf } from "../clock.ts";
import type { Command } from "../cmdsets.ts";
import { byName, CommandError, exitsHere, inventory, msg, NotUnderstood, roomOf, type CommandCtx, itemsNamed } from "../context.ts";
import { coversOf, flameOf, isLit } from "../fire.ts";
import { blockedIn, cellKey, footprint, footprintCells, footprintsIn, inDoorway, occupiedIn, takeFootprint, writeFootprint } from "../occupancy.ts";
import { placeIn, relocate } from "./default.ts";
import { walkable, type PlanDef, type WorldDef } from "../world.ts";
import { setting, workRestMs } from "../../settings.ts";
import { chestOrder, fmtLoad, loadAt, loadOf, loadOfAll, packMax } from "../pack.ts";
import type { CourierFields } from "../courier.ts";
import { randomBytes, timeNow } from "../source.ts";
import { creditDeed, creditFor } from "../deeds.ts";
import { noteNature } from "./nature.ts";
import { villageLight } from "./village.ts";
import { baysOf, berth, SHIP_LENGTH } from "../liner.ts";
import { roadCellsIn, routeDeliver, routeNear, routeWork } from "./road.ts";
import { spendRested } from "./sleep.ts";
import { arrange, interiorOf, interiorSweep, isInterior, makeInterior, nearBuildings } from "./interior.ts";
import { COMMAND_LOCK_WAIT_MS, holdRoom, holdRoomOrRefuse } from "../room-lock.ts";
import { areaCells, besideArea, closing, distToArea, indexOf, reachIn, walkGrid } from "../../../shared/grid.ts";
import { gridScale, BESIDE, FIRE_CLEARANCE, SITE_REACH, EXIT_REACH, MOVE_BUILDING, MOVE_WINDOW, onRing } from "../../../shared/rules.ts";

export const ARTICLE = /^(?:eine?n?|einem|der|die|das|den|dem|a|an|the)\s+/i;
export type Rect = { x: number; y: number; w: number; h: number };
export const cells = (r: Rect) => { const out: Array<{ x: number; y: number }> = []; for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) out.push({ x, y }); return out; };
/** Chebyshev distance from a cell to a rectangle (0: inside, 1: beside it). */
export const distTo = (p: { x: number; y: number }, r: Rect) => Math.max(Math.max(r.x - p.x, 0, p.x - (r.x + r.w - 1)), Math.max(r.y - p.y, 0, p.y - (r.y + r.h - 1)));
/** Whether `r` is the building a menu entry was for (CommandCtx.at); without one any is. */
export const atCell = (c: CommandCtx, r: Rect) => !c.at || distTo(c.at, r) === 0;
export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
/** A person, for the rules of building and sowing: a player, or a settler (an NPC that plays like one, server/npc/settlers.ts). */
export const human = (c: CommandCtx) => !!c.account && (!!c.account.settler || (!c.account.npc && !c.actor.charId.startsWith("npc-")));
/** The plan a name means ("hütte", "eine Hütte"). */
export const planOf = (w: WorldDef, name: string): PlanDef | undefined => {
	const n = name.trim().toLowerCase().replace(ARTICLE, "");
	return w.building?.plans.find((p) => p.key === n || p.name.toLowerCase() === n || p.aliases.includes(n));
};
export const missing = (s: SiteFields) => [...s.needs.filter((n) => n.have < n.count).map((n) => `${n.count - n.have} ${n.name}`), ...(s.work < s.workNeed ? [`${s.workNeed - s.work} Arbeit`] : [])];

/** Why `rect` cannot be built on (null: it can). */
/** The cobbles of paths and plazas: nothing is built or dug on them (docs/siedeln.en.md "Bebauung"). */
export const PATH = ":";
/** `onPeople`: beds and fields are dug and sown under anyone's feet, who walks off them afterwards (default.ts moveTo). */
/** How far from an exit a plan `atExit` may lie: the cells right beside it stay free (isPassage). */

/** Why `rect` cannot be built on, or null. `own`: the object being moved there (versetze, builder.ts): its own cells
 *  are no obstacle. `locked`: the room's lock is held (room-lock.ts); the occupied cells, and with them whether a way
 *  stays open, are read inside the transaction, as the space holds them now (the decisive check after the search). */
export async function refusal(c: CommandCtx, room: RoomFields, rect: Rect, green = false, onPeople = false, own?: string, locked = false): Promise<string | null> {
	const height = room.ground.length, width = room.ground[0]?.length ?? 0;
	if (rect.x < 0 || rect.y < 0 || rect.x + rect.w > width || rect.y + rect.h > height) return "Dort ist der Raum zu Ende.";
	const zoned = await zoneRefusal(c, room.roomId, cells(rect), green);
	if (zoned) return zoned;
	const exits = (await exitsHere(c, room.roomId)).map((x) => x.f);
	const blocked = await blockedIn(c.space, c.world, room.roomId, locked ? c.txn : null);
	const mine = own ? (await footprintsIn(c.space, room.roomId, locked ? c.txn : null)).find((f) => f.of === own) : undefined;
	if (mine) for (const p of footprintCells(mine)) blocked.delete(cellKey(p));
	// the builder is no one in the way: it steps off the site it staked out (bau); beds and fields are dug under anyone's feet
	const people = await occupiedIn(c.space, room.roomId, c.actor.charId);
	const things = new Set((await c.space.readAll({ type: "Item", fields: { location: room.roomId } })).map((e) => cellKey(e.fields as never)));
	const fires = c.world.beacons.filter((b) => b.room === room.roomId), road = await roadCellsIn(c.space, room.roomId, c.txn);
	for (const p of cells(rect)) {
		const k = cellKey(p);
		if (road.has(k)) return "Dort führt eine Straße entlang; sie bleibt frei.";
		if (!walkable(c.world, room.ground, p.x, p.y)) return "Dort ist kein fester Boden.";
		if (room.ground[p.y]?.[p.x] === PATH) return "Das ist ein Weg; Wege und Plätze bleiben frei.";
		if (inDoorway(exits, p)) return "Dort ist ein Weg hinaus; davor bleibt Platz.";
		if (fires.some((b) => distToArea(p, b) <= FIRE_CLEARANCE)) return "So nah am Feuer baut man nicht.";
		if (blocked.has(k)) { const piece = (await c.space.readAll({ type: "Scenery", fields: { room: room.roomId } })).map((e) => fieldsOf<SceneryFields>(e)).find((s) => distTo(p, s) === 0); return piece && !piece.fixed ? `Dort steht ${piece.name}; erst abräumen (räume).` : "Dort steht schon etwas oder wird gebaut."; }
		if (!onPeople && people.has(k)) return "Dort steht jemand.";
		if (things.has(k)) return "Dort liegt etwas; räum es erst weg.";
	}
	// nothing may close a way: from the room's spawn every exit, every fire's side and the builder stay reachable
	const after = new Set([...blocked, ...cells(rect).map(cellKey)]);
	const start = room.spawn && !after.has(cellKey(room.spawn)) ? room.spawn : exits[0] ? { x: exits[0].x, y: exits[0].y } : { x: c.actor.x, y: c.actor.y };
	const grid = closing(walkGrid(c.world.tiles, room.ground), after), reach = reachIn(grid, start);
	const ok = (p: { x: number; y: number }) => { const i = indexOf(grid, p); return i >= 0 && reach[i] === 1; };
	if (!exits.every((x) => areaCells(x).some(ok)) || (room.spawn && !ok(room.spawn)) || !(ok(c.actor) || distTo(c.actor, rect) === 0)) return "Damit wäre ein Weg zugebaut.";
	if (!fires.every((b) => besideArea(b).some(ok))) return "Damit käme niemand mehr ans Feuer.";
	// nor may it wall in someone else who stands there: whoever could walk away before still can (one it lies under steps off it)
	const cut = [...people].filter(([k]) => { const [x, y] = k.split(",").map(Number) as [number, number]; return distTo({ x, y }, rect) > 0 && !ok({ x, y }); });
	// and every thing built, planted or dug keeps a free side one can walk to, the new one too: its owner has to get there
	if (!besideArea(rect).some(ok)) return "Dort käme man von keiner Seite heran.";
	const lost = (await footprintsIn(c.space, room.roomId, locked ? c.txn : null)).filter((f) => f.of !== own && !besideArea(f).some(ok));
	if (cut.length || lost.length) {
		const open = closing(walkGrid(c.world.tiles, room.ground), blocked), was = reachIn(open, start);
		const had = (p: { x: number; y: number }) => { const i = indexOf(open, p); return i >= 0 && was[i] === 1; };
		const shutIn = lost.find((f) => besideArea(f).some(had));
		if (shutIn) return `Damit wäre der letzte Zugang versperrt: ${await standsAs(c.space, shutIn.of)}.`;
		const shut = cut.find(([k]) => { const [x, y] = k.split(",").map(Number) as [number, number], i = indexOf(open, { x, y }); return i >= 0 && was[i] === 1; });
		if (shut) return `Damit wäre ${shut[1]} eingeschlossen.`;
	}
	return null;
}

/** What stands on a footprint, as one says whose way would be closed: "Salzgarten von Mira". */
async function standsAs(space: SpaceLike, of: string): Promise<string> {
	for (const [type, id, word] of [["Building", "buildId", "Bau"], ["Site", "buildId", "Baustelle"], ["Ruin", "buildId", "Ruine"], ["Bed", "bedId", "Beet"], ["Field", "fieldId", "Acker"], ["Tree", "treeId", "Baum"]] as const) {
		const e = await peek(space, { type, fields: { [id]: of } });
		if (e) { const f = e.fields as { name?: string; ownerName?: string }; return `${f.name ?? word}${f.ownerName ? ` von ${f.ownerName}` : ""}`; }
	}
	return "was dort steht";
}

/** The rectangles of `plan`'s size that cover the cell `at`, the one with its corner there first, then the least shifted: a large plan named at a
 *  cell near a tree or a road stands beside it instead of being refused. */
export function covering(at: { x: number; y: number }, plan: Pick<PlanDef, "w" | "h">): Rect[] {
	const out: Array<Rect & { d: number }> = [];
	for (let dy = 0; dy < plan.h; dy++) for (let dx = 0; dx < plan.w; dx++) out.push({ x: at.x - dx, y: at.y - dy, w: plan.w, h: plan.h, d: dx + dy });
	return out.sort((a, b) => a.d - b.d).map(({ d: _, ...r }) => r);
}

/** The rectangles beside the actor where `plan` could go, nearest sides first (below, right, left, above, corners). */
export function besides(c: CommandCtx, plan: Pick<PlanDef, "w" | "h">): Rect[] { return besidesOf(c.actor, plan); }
/** The rects of `plan`'s size right beside the cell `p`, in the order of `besides`. */
function besidesOf(p: { x: number; y: number }, plan: Pick<PlanDef, "w" | "h">): Rect[] {
	const { x, y } = p, out: Rect[] = [];
	for (let ry = y - plan.h; ry <= y + 1; ry++) for (let rx = x - plan.w; rx <= x + 1; rx++) {
		const r = { x: rx, y: ry, w: plan.w, h: plan.h };
		if (onRing(distTo(p, r))) out.push(r);
	}
	const side = (r: Rect) => (r.y === y + 1 ? 0 : r.x === x + 1 ? 1 : r.x + r.w === x ? 2 : 3) * 10 + Math.abs(r.x + r.w / 2 - 0.5 - x) + Math.abs(r.y + r.h / 2 - 0.5 - y);
	return out.sort((a, b) => side(a) - side(b));
}

/** The rectangles that cover the cell (x, y), the one with its corner there first, then those shifted by the fewest cells, so a cell
 *  beside a way or the water finds the room on the side that has some. */
export const around = (x: number, y: number, d: Pick<PlanDef, "w" | "h">): Rect[] => {
	const out: Rect[] = [];
	for (let dy = 0; dy < d.h; dy++) for (let dx = 0; dx < d.w; dx++) out.push({ x: x - dx, y: y - dy, w: d.w, h: d.h });
	return out.sort((a, b) => (x - a.x) + (y - a.y) - ((x - b.x) + (y - b.y)));
};
/** How far off (in cells of scale 1) a place may lie when none covers the cell meant, and how many places are looked at thoroughly. */
const PLACE_NEAR = 3, PLACE_TRIES = 24;
/** Where something dug or planted of `size` goes: over the cell `at` (without one right beside the actor), else the nearest place a few cells
 *  off; or why not, which is what speaks against the first place. What is taken or no ground is left out at a glance, the
 *  rest asked thoroughly (`refusal`). */
export async function findPlace(c: CommandCtx, room: RoomFields, size: Pick<PlanDef, "w" | "h">, at: { x: number; y: number } | null, green: boolean): Promise<{ rect: Rect } | { why: string }> {
	const from = at ?? { x: c.actor.x, y: c.actor.y }, first = at ? around(at.x, at.y, size) : besides(c, size), near = PLACE_NEAR * gridScale();
	const key = (r: Rect) => `${r.x},${r.y}`, had = new Set(first.map(key)), more: Rect[] = [];
	for (let y = from.y - size.h - near + 1; y <= from.y + near; y++) for (let x = from.x - size.w - near + 1; x <= from.x + near; x++) { const r = { x, y, w: size.w, h: size.h }; if (!had.has(key(r)) && distTo(from, r) >= 1) more.push(r); }
	const off = (r: Rect) => distTo(from, r) * 100 + Math.abs(r.x + r.w / 2 - 0.5 - from.x) + Math.abs(r.y + r.h / 2 - 0.5 - from.y);
	more.sort((a, b) => off(a) - off(b));
	const blocked = await blockedIn(c.space, c.world, room.roomId, null);
	const open = (r: Rect) => cells(r).every((p) => walkable(c.world, room.ground, p.x, p.y) && room.ground[p.y]?.[p.x] !== PATH && !blocked.has(cellKey(p)));
	let why = "", left = PLACE_TRIES;
	for (const r of [...first, ...more]) {
		const fits = open(r);
		if (!fits && why) continue;
		if (fits && left-- <= 0) break;
		const no = await refusal(c, room, r, green, true);
		if (!no) return { rect: r };
		why ||= no;
	}
	return { why };
}

/** A fire's own light (the setting light.base, else the world's), and what each epoch of its island above the first adds
 *  (light.epoch): a village carries its workshop and quarry even with few players. */
async function lightBase(c: CommandCtx, beaconId: string): Promise<{ base: number; epoch: number }> {
	const def = c.world.building, base: number = (await setting(c.space, "light.base").catch(() => undefined)) ?? def?.lightPoints ?? 0;
	const per: number = (await setting(c.space, "light.epoch").catch(() => undefined)) ?? def?.lightPerEpoch ?? 0;
	const room = c.world.beacons.find((b) => b.beaconId === beaconId)?.room ?? c.actor.room;
	const grown = await villageLight(c.space, c.world, islandOf(c.world, room) ?? "", c.txn); // the village's full stocks
	return { base, epoch: (per ? per * ((await epochOf(c.space, islandOf(c.world, room), c.txn)) - 1) : 0) + grown };
}
/** What a fire's light carries: more with each registered player who built here lately, so a busy island is not stuck and a
 *  deserted one holds no place; more with each epoch of the island. */
async function lightOf(c: CommandCtx, beaconId: string): Promise<number> {
	const more = c.world.building?.lightGrowth, { base, epoch } = await lightBase(c, beaconId);
	const bonus = (await c.space.readAll({ type: "Building", fields: { beaconId } }, { txn: c.txn })).reduce((n, e) => n + (planOf(c.world, String(e.fields.plan))?.lightBonus ?? 0), 0) + epoch; // a lighthouse, the epoch
	if (!more) return base + bonus;
	const now = await decayNowOf(c.space, c.txn), active = (await c.space.readAll({ type: "FireBuilder", fields: { beaconId } }, { txn: c.txn })).filter((e) => fieldsOf<FireBuilderFields>(e).atWorldMs + more.activeMs > now).length;
	return Math.min(Math.max(more.max, base), base + active * more.perPlayer) + bonus;
}
/** The actor counts as building at this fire. Figures fill the light, they do not widen it. */
export async function noteBuilder(c: CommandCtx, beaconId: string): Promise<void> {
	if (!c.world.building?.lightGrowth || !c.account || c.account.guest || c.account.settler) return;
	const key = { beaconId, accountId: c.account.accountId };
	await c.space.takeIfExists({ type: "FireBuilder", fields: key }, NO_WAIT, { txn: c.txn });
	await c.space.write({ type: "FireBuilder", fields: { ...key, atWorldMs: await decayNowOf(c.space, c.txn) } satisfies FireBuilderFields as never }, c.txn, FOREVER);
}

/** Why a jetty cannot go on `rect` (null: it can): it lies on water only, one of its cells beside the land (where one
 *  stands to fish, row and load), free of other things built and of the large ship's berth in a bay. */
/** `txn`: the room's lock is held there; the occupied cells are read inside it (refusal `locked`). */
async function waterRefusal(c: Pick<CommandCtx, "space" | "world">, room: RoomFields, rect: Rect, txn: string | null = null): Promise<string | null> {
	const height = room.ground.length, width = room.ground[0]?.length ?? 0;
	if (rect.x < 0 || rect.y < 0 || rect.x + rect.w > width || rect.y + rect.h > height) return "Dort ist der Raum zu Ende.";
	const wet = (p: { x: number; y: number }) => room.ground[p.y]?.[p.x] !== undefined && !walkable(c.world, room.ground, p.x, p.y);
	if (!cells(rect).every(wet)) return "Ein Steg reicht ins Wasser: er liegt ganz auf dem Wasser, mit einem Ende am Ufer.";
	if (!cells(rect).some((p) => [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => walkable(c.world, room.ground, p.x + dx!, p.y + dy!)))) return "Ein Steg beginnt am Ufer.";
	const blocked = await blockedIn(c.space, c.world, room.roomId, txn);
	if (cells(rect).some((p) => blocked.has(cellKey(p)))) return "Dort liegt schon ein Steg oder wird gebaut.";
	const island = c.world.rooms.find((r) => r.roomId === room.roomId)?.island;
	const bay = island && baysOf(c.world.allRooms ?? c.world.rooms).get(island)?.roomId === room.roomId && room.spawn ? berth(room.ground, room.spawn) : null;
	if (bay) {
		const ship = { x: bay.x - 1, y: bay.y - 1, w: (bay.along === "x" ? SHIP_LENGTH : 1) + 2, h: (bay.along === "y" ? SHIP_LENGTH : 1) + 2 };
		if (cells(rect).some((p) => distTo(p, ship) === 0)) return "Dort legt das große Schiff an.";
	}
	return null;
}
/** A jetty of old on the beach is moved onto the water beside it (once: where the water lets it), as `bau steg` places one
 *  now: two cells out from the shore, the one end at the land; the nearest such place within two cells, the ones that
 *  stick out (touch the land at one cell only) first. Its plot moves with it. False when there is no place. */
async function jettyToWater(space: SpaceLike, w: WorldDef, txn: string, type: "Building" | "Site", b: { buildId: string; room: string } & Rect): Promise<boolean> {
	if (!(await holdRoom(space, txn, b.room))) return false; // the room's lock first; held: the next sweep
	const roomE = (await space.readAll({ type: "Room", fields: { roomId: b.room } }, { txn }))[0];
	if (!roomE) return false;
	const room = fieldsOf<RoomFields>(roomE), g = room.ground;
	const land = (x: number, y: number) => walkable(w, g, x, y);
	if (!cells(b).some((p) => land(p.x, p.y))) return false; // on the water already
	const long = Math.max(b.w, b.h), short = Math.min(b.w, b.h), tries: Rect[] = [];
	for (const s of [{ w: long, h: short }, { w: short, h: long }]) for (let y = b.y - MOVE_WINDOW - s.h; y <= b.y + b.h + MOVE_WINDOW; y++) for (let x = b.x - MOVE_WINDOW - s.w; x <= b.x + b.w + MOVE_WINDOW; x++) {
		const r = { x, y, ...s };
		if (cells(r).every((p) => distTo(p, b) > MOVE_BUILDING)) continue;
		tries.push(r);
	}
	const touch = (r: Rect) => cells(r).filter((p) => [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => land(p.x + dx!, p.y + dy!))).length;
	const far = (r: Rect) => Math.min(...cells(r).map((p) => distTo(p, b)));
	tries.sort((p, q) => touch(p) - touch(q) || far(p) - far(q));
	for (const r of tries) {
		if (await waterRefusal({ space, world: w }, room, r, txn)) continue;
		const e = await space.takeIfExists({ type, fields: { buildId: b.buildId } }, NO_WAIT, { txn });
		if (!e) return false;
		await freeCells(space, txn, b.room, b.buildId);
		await writeFootprint(space, txn, footprint(b.room, b.buildId, r), true);
		await space.write({ type, fields: { ...e.fields, x: r.x, y: r.y, w: r.w, h: r.h } as never }, txn, FOREVER);
		return true;
	}
	return false;
}
/** The rects for a jetty beside the actor: both ways round, the ones that point away from the actor (it stands at their end) first. */
function jettyTries(c: CommandCtx, plan: Pick<PlanDef, "w" | "h">, at?: { x: number; y: number }): Rect[] {
	const long = Math.max(plan.w, plan.h), short = Math.min(plan.w, plan.h), shapes = [{ w: long, h: short }, { w: short, h: long }];
	// a cell named ("bau steg 20 4", the menu's cell): a jetty from that corner first, then one that covers it, then one
	// right beside it, so the shore one stands on names the jetty in the water before it
	if (at) {
		const over = (s: { w: number; h: number }) => { const out: Rect[] = []; for (let dy = 0; dy < s.h; dy++) for (let dx = 0; dx < s.w; dx++) if (dx || dy) out.push({ x: at.x - dx, y: at.y - dy, ...s }); return out; };
		return [...shapes.map((s) => ({ ...at, ...s })), ...shapes.flatMap(over), ...shapes.flatMap((s) => besidesOf(at, s))];
	}
	const all = shapes.flatMap((s) => besides(c, s));
	const end = (r: Rect) => { const along = r.w >= r.h; return along ? (c.actor.y >= r.y && c.actor.y < r.y + r.h ? 0 : 1) : (c.actor.x >= r.x && c.actor.x < r.x + r.w ? 0 : 1); };
	return all.sort((a, b) => end(a) - end(b));
}

/** Whether a cell beside the rect is water. */
export const touchesWater = (w: WorldDef, room: RoomFields, r: Rect) => cells({ x: r.x - 1, y: r.y - 1, w: r.w + 2, h: r.h + 2 }).some((p) => room.ground[p.y]?.[p.x] !== undefined && !walkable(w, room.ground, p.x, p.y));

/** Another command holds the fire's light use right now. */
const BUSY_LIGHT = "Gerade baut jemand anderes im Licht dieses Feuers; bitte gleich noch einmal.";
/** How much of a fire's light the actor may use: a settler leaves part of it free for the people who come (world
 *  settlers.reserve). */
const shareOf = (c: CommandCtx) => (c.account?.settler ? 1 - (c.world.settlers?.reserve ?? 0.25) : 1);
/** A burning fire that covers the room and has light left for `points`, as the space stands (nothing taken: the light
 *  use is taken after the room's lock, by useLight); the reason otherwise. */
export async function lightFor(c: CommandCtx, points: number): Promise<{ beaconId: string } | string> {
	const now = await worldNowOf(c.space, c.txn), share = shareOf(c);
	// a lighthouse widens its fire to the rooms around it (fire.ts coversOf): its light is shared there too
	const cover = await coversOf(c.space, c.world, c.txn);
	const fires = c.world.beacons.filter((b) => cover.get(b.beaconId)?.includes(c.actor.room)).sort((a, b) => Number(b.room === c.actor.room) - Number(a.room === c.actor.room));
	if (!fires.length) return "Hier hält kein Feuer den Nebel fern; gebaut wird nur im Licht.";
	let lit: (typeof fires)[number] | null = null;
	for (const b of fires) {
		if (!isLit(await flameOf(c.space, b.beaconId), now)) continue;
		if (!points) return { beaconId: b.beaconId }; // what takes no light finds room in any (a jetty)
		lit ??= b;
		const e = await peek(c.space, { type: "LightUse", fields: { beaconId: b.beaconId } });
		if ((e ? fieldsOf<LightUseFields>(e).used : 0) + points <= (await lightOf(c, b.beaconId)) * share) return { beaconId: b.beaconId };
	}
	return lit ? `Das Licht des Feuers reicht für keinen weiteren Bau.${await moreLight(c, lit.beaconId)}` : "Das Feuer, das hier Licht gibt, ist aus; gebaut wird nur im Licht.";
}
/** What would give the fire more light, as it stands here: more people building at it, a lighthouse (only where the island's
 *  epoch allows one), another fire of the island; a building that goes frees its light. */
async function moreLight(c: CommandCtx, beaconId: string): Promise<string> {
	const def = c.world.building, more = def?.lightGrowth, island = islandOf(c.world, c.actor.room), out: string[] = [];
	if (more) {
		const now = await decayNowOf(c.space, c.txn);
		const active = (await c.space.readAll({ type: "FireBuilder", fields: { beaconId } }, { txn: c.txn })).filter((e) => fieldsOf<FireBuilderFields>(e).atWorldMs + more.activeMs > now).length;
		const { base } = await lightBase(c, beaconId);
		if (base + active * more.perPlayer < more.max) out.push(` Es wird heller mit jedem, der hier mitbaut (bis ${more.max} Punkte).`);
	}
	const per: number = (await setting(c.space, "light.epoch").catch(() => undefined)) ?? def?.lightPerEpoch ?? 0;
	if (per && (await epochOf(c.space, island, c.txn)) < (c.world.epochs?.names.length ?? 1)) out.push(` Mit jeder Epoche der Insel trägt es ${per} Punkte mehr.`);
	const tower = def?.plans.find((p) => p.lightBonus);
	if (tower?.dative) {
		const need = tower.epoch ?? 1;
		out.push(need <= (await epochOf(c.space, island, c.txn)) ? ` Mit ${tower.dative} hätte es mehr Licht.` : ` Mit ${tower.dative} hätte es mehr Licht, aber der Bauplan öffnet sich erst, wenn die Insel ${c.world.epochs?.a?.[need - 1] ?? epochName(c.world, need)} ist.`);
	}
	if (c.world.beacons.some((b) => b.beaconId !== beaconId && islandOf(c.world, b.room) === island)) out.push(" Im Licht eines anderen Feuers der Insel ist vielleicht noch Platz.");
	out.push(" Verfällt ein Bau oder wird er abgerissen, wird sein Licht wieder frei.");
	return out.join("");
}
/** Takes `points` of the fire's light for what is placed, after the room's lock (room-lock.ts: the light use after the
 *  room's lock, as every command and job that gives light back holds them): waits for another holder up to
 *  COMMAND_LOCK_WAIT_MS, then refused; refused too when the light no longer suffices (another took it since lightFor).
 *  The first use of a fire is written with the unique check, so two first sites cannot both write one. */
export async function useLight(c: CommandCtx, beaconId: string, points: number): Promise<void> {
	if (!points) return;
	const e = await takeExisting(c.space, { type: "LightUse", fields: { beaconId } }, COMMAND_LOCK_WAIT_MS, { txn: c.txn }).catch((x) => { throw x instanceof StillHeld ? new CommandError(BUSY_LIGHT) : x; });
	const used = e ? fieldsOf<LightUseFields>(e).used : 0;
	if (used + points > (await lightOf(c, beaconId)) * shareOf(c)) throw new CommandError(`Das Licht des Feuers reicht für keinen weiteren Bau.${await moreLight(c, beaconId)}`);
	try { await c.space.write({ type: "LightUse", fields: { beaconId, used: Math.max(0, used + points) } as never }, c.txn, FOREVER, e ? {} : { unique: ["beaconId"] }); }
	catch (x) { if (/unique entry already exists/.test((x as Error).message)) throw new CommandError(BUSY_LIGHT); throw x; }
}

/** How far from a site one still delivers and works on it: two cells, so a crowd fits (a hut of 2×2 has 12 cells beside
 *  it, 32 within two; one figure per cell). Chest, repair and demolition stay beside the building. */

/** The entry of `type` (a site, a bed) within `reach` of the actor whose cells (Plot `of`) carry `idKey`, taken in the
 *  transaction; `named` picks among several. One another command holds right now is not read (it is taken in that
 *  transaction), but its cells are: it is waited for through them. Null: none within reach (`far`: one in the room). */
export async function takeNear<F extends Rect>(c: CommandCtx, type: string, idKey: keyof F & string, reach: number, named: (f: F) => boolean = () => true): Promise<{ f: F } | { far: boolean }> {
	const all = (await c.space.readAll({ type, fields: { room: c.actor.room } })).map((e) => fieldsOf<F>(e));
	// the nearest first: what the figure stands at, not what lies two steps behind it
	const near = all.filter((f) => distTo(c.actor, f) <= reach && named(f) && atCell(c, f)).sort((a, b) => distTo(c.actor, a) - distTo(c.actor, b));
	if (near.length) {
		const e = await c.space.take({ type, fields: { [idKey]: near[0]![idKey] as never } }, 5_000, { txn: c.txn });
		if (!e) throw new CommandError("Das ist gerade nicht greifbar; bitte noch einmal.");
		return { f: fieldsOf<F>(e) };
	}
	// what is held by another transaction now: its footprint is there (only a holder of the room's lock takes that), the
	// object is not to be read
	const prints = await footprintsIn(c.space, c.actor.room);
	const held = new Set(prints.filter((p) => distTo(c.actor, p) <= reach && !all.some((f) => String(f[idKey]) === p.of)).map((p) => p.of));
	for (const id of held) {
		const e = await c.space.takeIfExists({ type, fields: { [idKey]: id } }, 5_000, { txn: c.txn });
		if (!e) continue; // cells of something else, or it is gone meanwhile
		const f = fieldsOf<F>(e);
		if (named(f) && atCell(c, f)) return { f };
		await c.space.write({ type: e.type, types: e.types.slice(1), fields: e.fields as never }, c.txn, FOREVER);
	}
	return { far: all.length > 0 };
}

/** The site within SITE_REACH of the actor (by plan name when given), taken in the transaction. */
/** Whether a site lies within reach of the actor (nothing taken). */
async function siteNear(c: CommandCtx): Promise<boolean> {
	return (await c.space.readAll({ type: "Site", fields: { room: c.actor.room } }, { txn: c.txn })).some((e) => distTo(c.actor, fieldsOf<SiteFields>(e)) <= SITE_REACH);
}
export async function siteHere(c: CommandCtx, name: string): Promise<{ s: SiteFields }> {
	const r = await takeNear<SiteFields>(c, "Site", "buildId", SITE_REACH, (s) => !name || planOf(c.world, name)?.key === s.plan || s.name.toLowerCase() === name.toLowerCase());
	if ("f" in r) return { s: r.f };
	throw new NotUnderstood(r.far ? "Geh näher an die Baustelle heran (höchstens zwei Schritte entfernt)." : "Hier ist keine Baustelle. „bau <plan>“ steckt eine ab.");
}

const WORLD_DAY = 24 * 3600_000;
/** How long a plan stands after building or repair: the admin's setting when it has one. */
async function keepOf(c: CommandCtx, plan: PlanDef | undefined): Promise<number> {
	if (plan?.keepSetting) return (await setting(c.space, plan.keepSetting)) * WORLD_DAY;
	return plan?.keepWorldMs ?? 7 * WORLD_DAY;
}

/** Writes the site back, or, when nothing is missing, the building in its place. */
export async function settle(c: CommandCtx, s: SiteFields): Promise<void> {
	const now = await worldNowOf(c.space, c.txn), kept = await decayNowOf(c.space, c.txn);
	if (s.needs.every((n) => n.have >= n.count) && s.work >= s.workNeed) {
		const plan = planOf(c.world, s.plan);
		const b: BuildingFields = { buildId: s.buildId, plan: s.plan, name: s.name, room: s.room, x: s.x, y: s.y, w: s.w, h: s.h, owner: s.owner, ownerName: s.ownerName, accountId: s.accountId, beaconId: s.beaconId, points: s.points, by: s.by, untilWorldMs: kept + (await keepOf(c, plan)), builtAt: now };
		// what the island lacks is worth more, what serves nobody counts nothing (balance.ts)
		const island = islandOf(c.world, s.room), people = !s.accountId.startsWith("npc-");
		const extra = island && people && (await lacksOf(c.space, c.world, island, await epochOf(c.space, island, c.txn))).some((l) => l.key === s.plan) ? c.world.epochs!.balance!.points : 0;
		if (isNear(c.world, s.plan, s.accountId)) b.near = true;
		if (extra) b.extra = extra;
		await c.space.write({ type: "Building", fields: b as never }, c.txn, FOREVER);
		await makeInterior(c.space, c.txn, c.world, b); // its inside, when its plan has one (interior.ts)
		await closeOrders(c.space, c.txn, s, kept + (c.world.building?.estateWorldMs ?? 30 * 24 * 3600_000));
		const helpers = Object.entries(s.by).sort((a, b) => b[1] - a[1]).map(([n, k]) => `${n} (${k})`).join(", ");
		await msg(c, "*", "world", `Die ${s.name} von ${s.ownerName} steht! Mitgebaut: ${helpers}.`);
		if (extra) {
			await creditFor(c.space, c.txn, s.accountId, s.ownerName, "insel", extra);
			await msg(c, "*", "world", `Genau das hat ${island} gefehlt: ein Punkt extra für die Insel und für ${s.ownerName}.`);
		}
		return;
	}
	await c.space.write({ type: "Site", fields: { ...s, untilWorldMs: kept + (c.world.building?.siteWorldMs ?? 2 * 24 * 3600_000) } as never }, c.txn, FOREVER);
}
/** Counts a contribution of `n` for the actor; NPCs and automata may give at most half of what the site needs. */
function credit(c: CommandCtx, s: SiteFields, n: number): number {
	const total = s.needs.reduce((a, x) => a + x.count, 0) + s.workNeed;
	if (!human(c)) n = Math.max(0, Math.min(n, Math.floor(total / 2) - s.other));
	if (!n) throw new CommandError("Diese Baustelle bauen Menschen; Helfer haben ihren Teil schon getan.");
	if (human(c)) s.human += n; else s.other += n;
	s.by = { ...s.by, [c.actor.name]: (s.by[c.actor.name] ?? 0) + n };
	return n;
}

/** "baue" is also the word for crafting (trade.ts): a plan's name after it comes here. */
export const bau: Command = {
	key: "bau", aliases: ["build", "errichte"],
	help: "bau <plan> – neben dir eine Baustelle abstecken (bau allein: die Baupläne; bau <plan> <x> <y>: an einer Stelle)",
	async func(c, arg) {
		const def = c.world.building;
		if (!def?.plans.length) throw new CommandError("In dieser Welt wird nicht gebaut.");
		if (!arg.trim()) {
			const epoch = await epochOf(c.space, islandOf(c.world, c.actor.room), c.txn);
			const list = [...def.plans].sort((a, b) => a.name.localeCompare(b.name, "de")).map((p) => `${p.name}${(p.epoch ?? 1) > epoch ? ` (erst ab ${epochName(c.world, p.epoch!)})` : ""} (${p.w}×${p.h}): ${p.needs.map((n) => `${n.count} ${c.world.prototypes.find((x) => x.key === n.proto)?.name ?? n.proto}`).join(", ")}, ${p.work} Arbeit`);
			return msg(c, c.actor.charId, "info", `Baupläne: ${list.join("; ")}. „bau <plan>“ steckt neben dir eine Baustelle ab; liefern und arbeiten können alle.`);
		}
		const m = /^(\S+)(?:\s+(\d+)\s+(\d+))?$/.exec(arg.trim().replace(ARTICLE, ""));
		const plan = m && planOf(c.world, m[1]!);
		if (!plan) throw new NotUnderstood(`Einen Bauplan „${arg.slice(0, 20)}“ gibt es nicht. „bau“ zeigt die Pläne.`);
		if (!c.account || c.account.guest) throw new CommandError("Gäste können liefern und mitarbeiten, aber nichts besitzen; registriere dich, um selbst zu bauen.");
		if (!human(c)) throw new CommandError("Baustellen stecken nur Menschen ab.");
		await needEpoch(c, plan.epoch, `Der Bauplan „${plan.name}“`);
		await needRank(c, "siedler", "Bauen");
		const open = (await c.space.readAll({ type: "Site", fields: { accountId: c.account.accountId } }, { txn: c.txn })).map((e) => fieldsOf<SiteFields>(e));
		if (open.length >= def.maxSites) {
			const where = open.map((s) => `${s.name} in ${c.world.rooms.find((r) => r.roomId === s.room)?.name ?? s.room} (${s.x} ${s.y})`).join(", ");
			throw new CommandError(`Du hast schon eine offene Baustelle: ${where}; bau sie erst fertig.`);
		}
		// small things and animal houses do not count; how many count grows with the island's epoch (the operator's settings)
		const free = new Set(def.uncounted ?? []);
		if (!free.has(plan.key)) {
			const epoch = await epochOf(c.space, islandOf(c.world, c.actor.room), c.txn);
			const max = (await setting(c.space, `build.max${Math.min(4, Math.max(1, epoch))}`).catch(() => undefined)) ?? def.maxBuildings;
			const held = open.filter((s) => !free.has(s.plan)).length + (await c.space.readAll({ type: "Building", fields: { accountId: c.account.accountId } }, { txn: c.txn })).filter((e) => !free.has(String(e.fields.plan))).length;
			if (held >= max) throw new CommandError(`Mehr als ${max} Bauten hat hier niemand (${epochName(c.world, epoch)}); Steg, Regentonne, Vogelscheuche, Signalfeuer, Leuchtturm, Teiche und Häuser für Tiere zählen nicht mit.`);
		}
		const herds = c.world.animals;
		if (herds?.ponds?.includes(plan.key)) { const no = await pondRefusal(c, herds); if (no) throw new CommandError(no); }
		else if (herds?.houses[plan.key]) {
			const maxHouses = (await setting(c.space, "animals.houses").catch(() => undefined)) ?? herds.maxHouses ?? Infinity;
			const mine = [...(await c.space.readAll({ type: "Building", fields: { accountId: c.account.accountId } })), ...(await c.space.readAll({ type: "Site", fields: { accountId: c.account.accountId } }))];
			if (mine.filter((e) => herds.houses[String(e.fields.plan)] && !herds.ponds?.includes(String(e.fields.plan))).length >= maxHouses) throw new CommandError(`Mehr als ${maxHouses} Ställe, Gehege und Bienenstöcke hält niemand im Blick.`);
		}
		if (plan.onePerRoom && ((await c.space.count({ type: "Building", fields: { room: c.actor.room, plan: plan.key } })) || (await c.space.count({ type: "Site", fields: { room: c.actor.room, plan: plan.key } })))) throw new CommandError(`Ein Raum hat höchstens einen Bau „${plan.name}“, und hier steht er schon (oder seine Baustelle).`);
		const light = await lightFor(c, plan.points);
		if (typeof light === "string") throw new CommandError(light);
		// a fire carries one lighthouse: a second would add its light again for a few points
		if (plan.lightBonus && ((await c.space.count({ type: "Building", fields: { beaconId: light.beaconId, plan: plan.key } })) || (await c.space.count({ type: "Site", fields: { beaconId: light.beaconId, plan: plan.key } })))) throw new CommandError(`Ein Feuer trägt höchstens einen Bau „${plan.name}“, und dieses hat ihn schon (oder seine Baustelle).`);
		await noteBuilder(c, light.beaconId);
		const room = await roomOf(c);
		const at = m[2] !== undefined ? { x: Number(m[2]), y: Number(m[3]) } : undefined;
		const tries = plan.water ? jettyTries(c, plan, at) : at ? covering(at, plan) : besides(c, plan);
		let rect: Rect | null = null, why = "";
		const exits = plan.atExit ? await exitsHere(c) : [];
		for (const r of tries) { const no = plan.water ? await waterRefusal(c, room, r) : (await refusal(c, room, r, !!plan.green, !!plan.green)) ?? (plan.shore && !touchesWater(c.world, room, r) ? "Das muss ans Wasser grenzen." : plan.atExit && !exits.some((x) => distTo(x.f, r) <= EXIT_REACH) ? "Das gehört neben einen Ausgang." : null); if (!no) { rect = r; break; } why ||= no; }
		if (!rect) throw new CommandError(`Hier passt ${plan.dative?.startsWith("einem ") ? "kein" : "keine"} ${plan.name} hin: ${why}`);
		// the search ran without the room's lock; with it the chosen place is checked again as the space holds it now
		await holdRoomOrRefuse(c, room.roomId);
		const again = plan.water ? await waterRefusal(c, room, rect, c.txn) : await refusal(c, room, rect, !!plan.green, !!plan.green, undefined, true);
		if (again) throw new CommandError(`Hier passt ${plan.dative?.startsWith("einem ") ? "kein" : "keine"} ${plan.name} hin: ${again}`);
		const buildId = randomBytes(6).toString("hex"), now = await worldNowOf(c.space, c.txn);
		await writeFootprint(c.space, c.txn, footprint(room.roomId, buildId, rect));
		await useLight(c, light.beaconId, plan.points);
		const s: SiteFields = { buildId, plan: plan.key, name: plan.name, room: room.roomId, ...rect, owner: c.actor.charId, ownerName: c.actor.name, accountId: c.account.accountId,
			needs: plan.needs.map((n) => ({ proto: n.proto, name: c.world.prototypes.find((x) => x.key === n.proto)?.name ?? n.proto, count: n.count, have: 0 })), work: 0, workNeed: plan.work, human: 0, other: 0, beaconId: light.beaconId, points: plan.points, by: {},
			untilWorldMs: (await decayNowOf(c.space, c.txn)) + def.siteWorldMs, at: now };
		await c.space.write({ type: "Site", fields: s as never }, c.txn, FOREVER);
		// standing on it, the builder steps off onto the nearest free cell beside it
		if (distTo(c.actor, rect) === 0) { const off = await placeIn(c, room, c.actor, { avoid: cells(rect).map(cellKey), exits: false }); await relocate(c, { room: room.roomId, ...off }, { spot: false }); }
		await msg(c, "*", "info", `${c.actor.name} steckt eine Baustelle ab: ${plan.name}. Es fehlen ${missing(s).join(", ")} – liefern („liefere <ding>“) und mitarbeiten („arbeite“) können alle.`);
		if (isNear(c.world, plan.key, s.accountId) && !(await wouldCount(c.space, c.world, { ...s, near: true, builtAt: now }))) await msg(c, c.actor.charId, "info", plan.key === "regentonne" ? "Ein Tipp: Hier versorgt die Tonne kein Beet und keinen Acker, die nicht schon eine andere versorgt. Sie zählt dann nicht für den Bestand der Insel. Näher an einem Beet ohne Tonne zählt sie." : "Ein Tipp: Hier bewacht sie kein Beet und keinen Acker, die nicht schon eine andere bewacht. Sie zählt dann nicht für den Bestand der Insel. Näher an einem Beet ohne Vogelscheuche zählt sie.");
	},
};

const liefere: Command = {
	key: "liefere", aliases: ["deliver"],
	help: "liefere [n] <ding> [an straße] – an die Baustelle oder Straßenbaustelle neben dir (bis zwei Schritte) liefern, was sie braucht (zu viel bleibt bei dir)",
	async func(c, arg) {
		const m = /^(?:(\d+)\s+)?(.+?)(?:\s+(?:an|zur|zu|to|für|fuer)\s+(?:die\s+|der\s+)?(.+))?$/i.exec(arg.trim());
		if (!m) throw new NotUnderstood("Was lieferst du? Zum Beispiel: liefere 3 treibholz");
		await needRank(c, "helfer", "Liefern");
		const hits = itemsNamed(c.world, await inventory(c), m[2]!.replace(ARTICLE, ""));
		if (!hits.length) throw new NotUnderstood(`Du trägst nichts, was „${m[2]!.slice(0, 30)}“ heißt.`);
		const proto = hits[0]!.f.proto;
		// no site in reach, or the road named: a road being built beside the actor takes it (road.ts)
		const toRoad = !!m[3] && /^(?:straße|strasse|road)$/i.test(m[3]);
		const road = toRoad || !(await siteNear(c)) ? await routeNear(c) : null;
		if (road) return routeDeliver(c, road, m[2]!, m[1] ? Number(m[1]) : null);
		const { s } = await siteHere(c, m[3] && !/^baustelle$/i.test(m[3]) ? m[3] : "");
		const need = s.needs.find((n) => n.proto === proto);
		if (!need) throw new CommandError(`Die ${s.name} braucht kein ${hits[0]!.f.name}. Es fehlen ${missing(s).join(", ") || "nur noch Hände"}.`);
		const open = need.count - need.have;
		if (open <= 0) throw new CommandError(`${need.name} hat die Baustelle genug. Es fehlen ${missing(s).join(", ")}.`);
		const mine = (await inventory(c)).filter((i) => i.f.proto === proto);
		let n = Math.min(m[1] ? Number(m[1]) : open, open, mine.length);
		if (n <= 0) throw new CommandError(`Du hast kein ${need.name}.`);
		n = credit(c, s, n);
		for (const it of mine.slice(0, n)) if (!(await c.space.takeIfExists({ type: "Item", fields: { itemId: it.f.itemId, location: c.actor.charId } }, NO_WAIT, { txn: c.txn }))) throw new CommandError(`${it.f.name} ist gerade nicht greifbar; bitte noch einmal.`);
		need.have += n;
		// the owner pays nobody for its own share: its order stays for the others (and its wage goes back when the site stands)
		const wage = s.owner === c.actor.charId ? 0 : await payFor(c, s.buildId, proto, n);
		await msg(c, c.actor.charId, "info", `Du lieferst ${plural(n, `Stück ${need.name}`, `Stück ${need.name}`)} an die ${s.name}.${wage ? ` Lohn: ${plural(wage, "Münze", "Münzen")}.` : ""}${mine.length > n && m[1] && Number(m[1]) > n ? " Den Rest braucht sie nicht; er bleibt bei dir." : ""}${missing(s).length ? ` Es fehlen noch ${missing(s).join(", ")}.` : ""}`);
		await settle(c, s);
	},
};

/** Throws while the actor is tired from the last work. */
export async function rested(c: CommandCtx) {
	const now = await worldNowOf(c.space, c.txn);
	const rest = await peek(c.space, { type: "WorkRest", fields: { charId: c.actor.charId } });
	const until = rest ? fieldsOf<WorkRestFields>(rest).untilWorldMs : 0;
	if (until > now) throw new CommandError(`Du bist noch müde von der letzten Arbeit; in etwa ${Math.max(1, Math.round((until - now) / 60_000))} Minuten wieder.`);
	return { now, rest };
}
/** The actor worked: it rests for a while, unless it slept and has rested works left (sleep.ts). */
export async function tire(c: CommandCtx, now: number, rest: Awaited<ReturnType<typeof rested>>["rest"]): Promise<void> {
	if (rest) await c.space.takeIfExists({ id: rest.id }, NO_WAIT, { txn: c.txn });
	if (await spendRested(c)) return;
	const ms = (await workRestMs(c.space)) / ((await blessed(c, now)) ? 2 : 1) / (await satedFactor(c, now));
	await c.space.write({ type: "WorkRest", fields: { charId: c.actor.charId, untilWorldMs: now + ms } satisfies WorkRestFields as never }, c.txn, FOREVER);
}

const arbeite: Command = {
	key: "arbeite", aliases: ["work"],
	help: "arbeite [an der straße] – an der Baustelle oder Straße neben dir (bis zwei Schritte) mitarbeiten (danach ruhst du eine Weile)",
	async func(c, arg) {
		await needRank(c, "helfer", "Mitarbeiten");
		const toRoad = /^(?:an\s+der\s+)?(?:straße|strasse|road)$/i.test(arg.trim());
		const road = toRoad || !(await siteNear(c)) ? await routeNear(c) : null;
		if (road) return routeWork(c, road);
		const { now, rest } = await rested(c);
		const { s } = await siteHere(c, arg.replace(/^(?:an|auf)\s+(?:der\s+)?/i, "").replace(/^baustelle$/i, ""));
		if (s.work >= s.workNeed) throw new CommandError(`An der ${s.name} ist die Arbeit getan; es fehlen nur noch ${missing(s).join(", ")}.`);
		credit(c, s, 1);
		s.work += 1;
		await tire(c, now, rest);
		const wage = s.owner === c.actor.charId ? 0 : await payFor(c, s.buildId, "", 1);
		await msg(c, "*", "emote", `${c.actor.name} arbeitet an der ${s.name} (${s.work}/${s.workNeed}).`);
		if (wage) await msg(c, c.actor.charId, "info", `Lohn: ${plural(wage, "Münze", "Münzen")}.`);
		await settle(c, s);
	},
};

const baustelle: Command = {
	key: "baustelle", aliases: ["baustellen", "site", "sites"],
	help: "baustelle [x y] – was hier gebaut wird und was noch fehlt (mit x y: nur das auf dieser Zelle)",
	async func(c, arg) {
		const at = /^(\d+)\s+(\d+)$/.exec(arg.trim());
		const here = <F extends Rect>(all: F[]) => (at ? all.filter((r) => distTo({ x: Number(at[1]), y: Number(at[2]) }, r) === 0) : all);
		const sites = here((await c.space.readAll({ type: "Site", fields: { room: c.actor.room } })).map((e) => fieldsOf<SiteFields>(e)));
		const built = here((await c.space.readAll({ type: "Building", fields: { room: c.actor.room } })).map((e) => fieldsOf<BuildingFields>(e)));
		const ruins = here((await c.space.readAll({ type: "Ruin", fields: { room: c.actor.room } })).map((e) => fieldsOf<RuinFields>(e)));
		if (!sites.length && !built.length && !ruins.length) return msg(c, c.actor.charId, "info", "Hier wird nichts gebaut. „bau“ zeigt die Baupläne.");
		// a building's term is on the second clock (decayNowOf, as `repariere` and the sweep count it), not the world's
		const kept = await decayNowOf(c.space, c.txn);
		const wages = new Map<string, string>();
		for (const s of sites) { const o = await ordersOfSite(c.space, s.buildId); if (o.length) wages.set(s.buildId, ` Lohn: ${o.map(orderLine).join("; ")}.`); }
		const lines = [...sites.map((s) => `${s.accountId === c.account?.accountId ? `Deine Baustelle ${s.name}` : `Baustelle ${s.name} von ${s.ownerName}`}: es fehlen ${missing(s).join(", ")}.${wages.get(s.buildId) ?? ""}`), ...built.map((b) => `${b.name} von ${b.ownerName}: hält noch ${days(b.untilWorldMs - kept)} („repariere“ bessert sie aus).`), ...ruins.map((r) => `Ruine einer ${r.name} von ${r.ownerName}.`)];
		await msg(c, c.actor.charId, "look", lines.join("\n"));
	},
};

/** A building beside the actor (by plan name when given; only one's own with `own`), taken in the transaction. */
export async function buildingHere(c: CommandCtx, name: string, o: { own: boolean; /** inside: beside the furnishing for it */ use?: "cook" | "chest" | "sleep" | "water" }): Promise<BuildingFields> {
	const n = name.trim().replace(ARTICLE, "");
	const near = (await nearBuildings(c, o.use)).filter((b) => (!n || planOf(c.world, n)?.key === b.plan || b.name.toLowerCase() === n.toLowerCase()));
	const mine = near.filter((b) => b.accountId === c.account?.accountId);
	const b = (o.own ? mine : [...mine, ...near])[0];
	if (!b) throw new NotUnderstood(o.own ? (near.length ? "Das ist nicht dein Bau." : "Geh direkt neben deinen Bau.") : "Geh direkt neben den Bau.");
	const e = await c.space.take({ type: "Building", fields: { buildId: b.buildId } }, 5_000, { txn: c.txn });
	if (!e) throw new CommandError("Der Bau ist gerade nicht greifbar; bitte noch einmal.");
	return fieldsOf<BuildingFields>(e);
}
/** One line in the world's log when a building goes, with why: an operator can tell later what took it. */
export const logGone = (b: { buildId: string; plan: string; ownerName?: string; room: string; x: number; y: number }, why: string) => console.error(`[world] building gone: ${b.buildId} ${b.plan} of ${b.ownerName ?? "?"} in ${b.room} at ${b.x},${b.y}: ${why}`);
export const putBack = (c: CommandCtx, b: BuildingFields) => c.space.write({ type: "Building", fields: b as never }, c.txn, FOREVER);
/** Moves a thing (taken in the transaction) to `location`. */
async function moveItem(space: SpaceLike, txn: string | null, itemId: string, from: string, to: string): Promise<boolean> {
	const e = await space.takeIfExists({ type: "Item", fields: { itemId, location: from } }, NO_WAIT, txn ? { txn } : {});
	if (!e) return false;
	await space.write({ type: e.type, types: e.types.slice(1), fields: { ...e.fields, location: to, x: -1, y: -1 } as never }, txn, FOREVER);
	return true;
}
/** "3 holz", "alle muscheln", "tang": how many (null: all) and what. */
export const amount = (arg: string): { n: number | null; name: string } => {
	const m = /^(?:(\d+|alle?|all)\s+)?(.+)$/i.exec(arg.trim().replace(/\s+(?:in|aus|from|into)\s+(?:die\s+|der\s+)?(?:truhe|kiste|chest|lager|lagerhaus|warehouse)$/i, ""));
	if (!m) return { n: 1, name: "" };
	return { n: !m[1] ? 1 : /^\d+$/.test(m[1]) ? Number(m[1]) : null, name: m[2]!.replace(ARTICLE, "") };
};
export const days = (ms: number) => { const d = Math.round(ms / (24 * 3600_000)); return d >= 1 ? `etwa ${d} ${d === 1 ? "Tag" : "Tage"}` : `etwa ${Math.max(1, Math.round(ms / 3600_000))} Stunden`; };

/** A dog or cat left at a building lies in it like the chest's content, but is not part of it (animals.ts). */
const keeperProto = (c: CommandCtx, proto: unknown) => !!c.world.wild?.keepers?.some((k) => k.proto === proto);
/** What lies in a building's chest (its things, without a dog or cat on guard). */
const chestOf = async (c: CommandCtx, buildId: string) => (await c.space.readAll({ type: "Item", fields: { location: buildId } })).filter((e) => !keeperProto(c, e.fields.proto));


/** The chest beside the actor: one's own first, else a warehouse (it need not be one's own: `storeRight` decides). */
/** Beside a building without a chest (a scarecrow, a coop): which plans have one. */
function noChest(c: CommandCtx, b: BuildingFields): CommandError {
	const have = (c.world.building?.plans ?? []).filter((p) => p.chest && !p.store).map((p) => p.name);
	return new CommandError(have.length ? `Die ${b.name} hat keine Truhe (eine haben: ${have.join(", ")}).` : `Die ${b.name} hat keine Truhe.`);
}
async function chestHere(c: CommandCtx): Promise<BuildingFields> {
	const near = await nearBuildings(c, "chest");
	const own = near.find((b) => b.accountId === c.account?.accountId && planOf(c.world, b.plan)?.chest && !planOf(c.world, b.plan)?.store);
	const store = near.find((b) => planOf(c.world, b.plan)?.store);
	if (!near.length && isInterior(c.actor.room)) throw new NotUnderstood("Geh zur Truhe; an ihr legt man ab und nimmt heraus.");
	return own || !store ? buildingHere(c, own?.plan ?? "", { own: true, use: "chest" }) : buildingHere(c, store.plan, { own: false, use: "chest" });
}
/** Who may use a warehouse and how much they may still take today. Without a settlement it is its owner's chest; in one,
 *  the ranks count, also in an open one: an open settlement lets strangers in, not empty the store. */
async function storeRight(c: CommandCtx, b: BuildingFields): Promise<{ left: number; quota: number | null }> {
	const d = c.world.building?.store, s = await settlementIn(c.space, c.actor.room, c.txn);
	if (!d || !s) {
		if (b.accountId === c.account?.accountId) return { left: Infinity, quota: null };
		throw new CommandError(`Dieses Lagerhaus gehört ${b.ownerName}; allen dient es erst in einer Siedlung.`);
	}
	const rank = rankOf(s, await hutsIn(c.space, c.world, s.room, c.txn), c.account);
	if (s.closed && rank === "fremder") throw new CommandError(`${s.name} ist geschlossen: an das Lager dürfen nur Helfer und Siedler.`);
	const now = await worldNowOf(c.space, c.txn), lines = (await c.space.readAll({ type: "StoreLog", fields: { buildId: b.buildId, accountId: c.account?.accountId ?? "", kind: "aus" } })).map((e) => fieldsOf<StoreLogFields>(e));
	const taken = lines.filter((l) => l.worldMs > now - WORLD_DAY).reduce((n, l) => n + l.count, 0);
	return { left: Math.max(0, d.quota[rank] - taken), quota: d.quota[rank] };
}
const logStore = async (c: CommandCtx, b: BuildingFields, kind: StoreLogFields["kind"], itemName: string, count: number) => {
	const line: StoreLogFields = { logId: randomBytes(6).toString("hex"), buildId: b.buildId, accountId: c.account?.accountId ?? "", name: c.actor.name, kind, itemName, count, worldMs: await worldNowOf(c.space, c.txn), at: timeNow() };
	await c.space.write({ type: "StoreLog", fields: line as never }, c.txn, c.world.building?.store?.logKeepMs ?? WORLD_DAY);
};

const lager: Command = {
	key: "lager", aliases: ["warehouse", "depot"],
	help: "lager [log] – was im Lagerhaus neben dir liegt und was du heute noch nehmen darfst; log: wer zuletzt ein- und ausgelagert hat",
	async func(c, arg) {
		const near = (await c.space.readAll({ type: "Building", fields: { room: c.actor.room } })).map((e) => fieldsOf<BuildingFields>(e));
		const b = near.find((x) => planOf(c.world, x.plan)?.store && distTo(c.actor, x) <= BESIDE);
		if (!b) throw new NotUnderstood("Geh direkt neben ein Lagerhaus.");
		const right = await storeRight(c, b);
		if (/^(?:log|protokoll|buch)$/i.test(arg.trim())) {
			const lines = (await c.space.readAll({ type: "StoreLog", fields: { buildId: b.buildId } })).map((e) => fieldsOf<StoreLogFields>(e)).sort((x, y) => y.worldMs - x.worldMs || y.at - x.at);
			const show = lines.slice(0, c.world.building?.store?.logShow ?? 10).map((l) => `  ${l.name} ${l.kind === "aus" ? "nimmt" : "legt ein"}: ${l.count} ${l.itemName}`);
			return msg(c, c.actor.charId, "look", show.length ? ["Das Lagerbuch:", ...show].join("\n") : "Das Lagerbuch ist leer.");
		}
		if (arg.trim()) throw new NotUnderstood("„lager“ zeigt das Lager, „lager log“ das Lagerbuch. Einlagern: verstaue <ding>, nehmen: entnimm <ding>.");
		const count = new Map<string, number>();
		const inside = (await chestOf(c, b.buildId)).map((e) => fieldsOf<ItemFields>(e));
		for (const i of inside) count.set(i.name, (count.get(i.name) ?? 0) + 1);
		const cap = capOf(c, b);
		await msg(c, c.actor.charId, "look", `${inside.length ? `Im Lager (${heldText(c, inside, cap)}): ${[...count].map(([n, k]) => `${k} ${n}`).join(", ")}.` : cap === Infinity ? "Das Lager ist leer." : `Das Lager ist leer (Platz für ${cap}).`}${right.quota === null ? "" : ` Du darfst heute noch ${right.left} von ${right.quota} Dingen nehmen.`}`);
	},
};

const truhe: Command = {
	key: "truhe", aliases: ["kiste", "chest"],
	help: "truhe – was in der Truhe deines Baus (oder im Lagerhaus) neben dir liegt; hineinlegen von überall: verstaue [n|alle] <ding> [in <truhe>]; herausnehmen nur daneben: entnimm [n|alle] <ding>",
	async func(c) {
		const b = await chestHere(c);
		await putBack(c, b);
		if (planOf(c.world, b.plan)?.store) return lager.func(c, "");
		if (!planOf(c.world, b.plan)?.chest) throw noChest(c, b);
		const cap = capOf(c, b);
		const items = (await chestOf(c, b.buildId)).map((e) => fieldsOf<ItemFields>(e));
		const count = new Map<string, number>(); for (const i of items) count.set(i.name, (count.get(i.name) ?? 0) + 1);
		await msg(c, c.actor.charId, "look", items.length ? `In der Truhe (${heldText(c, items, cap)}): ${[...count].map(([n, k]) => `${k} ${n}`).join(", ")}.` : cap === Infinity ? "Die Truhe ist leer." : `Die Truhe ist leer (Platz für ${cap}).`);
	},
};
/** A chest of one's own, wherever it stands: here (this region's space) or in another region. */
export type OwnChest = { b: BuildingFields; region: string | null; space: SpaceLike };
/** One's chests in every region (a warehouse is not one's chest), in the order the lists number them (chestOrder). */
export async function ownChests(c: CommandCtx): Promise<OwnChest[]> {
	if (!c.account) return [];
	const chestPlan = (b: BuildingFields) => !!planOf(c.world, b.plan)?.chest && !planOf(c.world, b.plan)?.store;
	const read = async (space: SpaceLike, region: string | null, txn: string | null) => (await space.readAll({ type: "Building", fields: { accountId: c.account!.accountId } }, txn ? { txn } : {})).map((e) => fieldsOf<BuildingFields>(e)).filter(chestPlan).map((b) => ({ b, region, space }));
	const all = [...await read(c.space, null, c.txn)];
	for (const [region, space] of c.elsewhere ?? []) all.push(...await read(space, region, null).catch(() => []));
	const roomName = (r: string) => (c.world.allRooms ?? c.world.rooms).find((x) => x.roomId === r)?.name ?? r;
	return all.sort((x, y) => chestOrder({ ...x.b, roomName: roomName(x.b.room) }, { ...y.b, roomName: roomName(y.b.room) }));
}
const chestLabel = (c: CommandCtx, b: BuildingFields) => `${b.name} (${(c.world.allRooms ?? c.world.rooms).find((x) => x.roomId === b.room)?.name ?? b.room})`;
/** The chest `target` names ("2", "hütte", "die hütte in den dünen", "kupferhafen"); none named: the one beside, else
 *  the only one. */
async function chestNamed(c: CommandCtx, target: string): Promise<OwnChest> {
	const mine = await ownChests(c);
	if (!mine.length) throw new CommandError("Du hast keine Truhe: eine Hütte hat eine („bau hütte“).");
	const t = target.trim().toLowerCase().replace(ARTICLE, "").replace(/^(?:meine[nm]?|my)\s+/, "");
	const generic = !t || /^(?:truhe|kiste|chest)$/.test(t);
	if (generic) {
		// inside one's hut: its chest
		const beside = mine.find((x) => x.region === null && (x.b.room === c.actor.room ? distTo(c.actor, x.b) <= BESIDE : c.actor.room === interiorOf(x.b.buildId)));
		if (beside) return beside;
		if (mine.length === 1) return mine[0]!;
		throw new CommandError(`In welche Truhe? ${mine.map((x, i) => `${i + 1} ${chestLabel(c, x.b)}`).join(", ")}. Sag zum Beispiel „verstaue 3 muscheln in 2“.`);
	}
	const nr = /^(?:(?:truhe|kiste|chest|nr\.?)\s*)?(\d+)$/.exec(t);
	if (nr) { const x = mine[Number(nr[1]) - 1]; if (!x) throw new CommandError(`Eine Truhe ${nr[1]} hast du nicht (1 bis ${mine.length}).`); return x; }
	// the words name the building, its place or both
	const words = t.split(/\s+/).filter((w) => w.length > 2 && !/^(?:in|im|am|an|auf|bei|der|die|das|den|dem|des|von|truhe|kiste)$/.test(w));
	const names = (x: OwnChest) => [x.b.name, ...(planOf(c.world, x.b.plan)?.aliases ?? []), (c.world.allRooms ?? c.world.rooms).find((r) => r.roomId === x.b.room)?.name ?? x.b.room].join(" ").toLowerCase();
	const fits = mine.filter((x) => words.length && words.every((w) => names(x).includes(w)));
	if (fits.length === 1) return fits[0]!;
	if (fits.length > 1) {
		const beside = fits.find((x) => x.region === null && x.b.room === c.actor.room && distTo(c.actor, x.b) <= BESIDE);
		if (beside) return beside;
		throw new CommandError(`Das passt auf mehrere Truhen: ${fits.map((x) => `${mine.indexOf(x) + 1} ${chestLabel(c, x.b)}`).join(", ")}. Sag die Nummer, etwa „verstaue 3 muscheln in ${mine.indexOf(fits[0]!) + 1}“.`);
	}
	throw new CommandError(`Eine Truhe „${target.trim().slice(0, 30)}“ hast du nicht. Deine Truhen: ${mine.map((x, i) => `${i + 1} ${chestLabel(c, x.b)}`).join(", ")}.`);
}
/** What a chest of one's own holds, for the market to take from wherever one stands ("markt biete 10 muscheln aus truhe
 *  2 für 15"): the chest as `chestNamed` finds it; one in another region's space is out of this board's reach. */
export async function chestForSale(c: CommandCtx, target: string): Promise<{ b: BuildingFields; items: Array<{ e: Taken; f: ItemFields }> }> {
	const chest = await chestNamed(c, target);
	if (chest.region !== null) throw new CommandError(`Die Truhe deiner ${chestLabel(c, chest.b)} steht in einer anderen Gegend; was darin liegt, hängst du an ein Marktbrett dort.`);
	return { b: chest.b, items: (await chestOf(c, chest.b.buildId)).map((e) => ({ e, f: fieldsOf<ItemFields>(e) })) };
}
/** What some things weigh in a chest (a world without loads counts them). */
const heldIn = (c: CommandCtx, items: Array<Pick<ItemFields, "proto">>) => c.world.pack ? loadOfAll(c.world, items) : items.length;
const weight = (c: CommandCtx, proto: string) => c.world.pack ? loadOf(c.world, proto) : 1;
/** How much a chest holds: without limit where the world has loads (only the pack has one, pack.ts), else its plan's
 *  `chest` things. */
const capOf = (c: CommandCtx, b: BuildingFields) => c.world.pack ? Infinity : planOf(c.world, b.plan)?.chest ?? 0;
/** "(Last 12)" or "(12/20)" for a chest's or store's heading; "" for an empty one without limit. */
const heldText = (c: CommandCtx, items: Array<Pick<ItemFields, "proto">>, cap: number) => cap === Infinity ? `Last ${fmtLoad(heldIn(c, items))}` : `${heldIn(c, items)}/${cap}`;
/** "3 muscheln in die hütte am anleger": what, and the chest's words (none: the one beside or the only one). */
const storeArg = (arg: string): { what: string; target: string } => {
	const m = /^(.+?)\s+(?:in|ins|nach|into|to)\s+(.+)$/i.exec(arg.trim());
	return m ? { what: m[1]!, target: m[2]! } : { what: arg, target: "" };
};

/** At most this many things move in one command (coins paid with them included): each move takes the thing and writes
 *  it anew, which costs a world's thing about 700 bytes of the commit, and a commit carries at most maxCommitBytes
 *  (192 KiB; 500 driftwood in one went round and round, 2026-11-08). More follows as the same command again. */
export const MOVES_PER_COMMAND = 100;
/** The rest of a command that moved MOVES_PER_COMMAND things: the character's next intent, written with this one. */
export const goOn = (c: CommandCtx, line: string) => c.space.write({ type: "Intent", fields: { intentId: randomBytes(8).toString("hex"), charId: c.actor.charId, line, at: timeNow(), ...(c.lang ? { lang: c.lang } : {}) } satisfies IntentFields as never }, c.txn, 30_000);
const restOf = (n: number | null, left: number) => (n === null ? "alle" : String(left));
const goingOn = " Den Rest legst du gleich nach.";

const verstaue: Command = {
	key: "verstaue", aliases: ["einlagern", "store"],
	help: "verstaue [n|alle] <ding> [in <truhe>] – etwas in eine deiner Truhen legen, von überall (neben dir: diese; „in 2“ oder „in die hütte am anleger“: eine andere; neben einem Lagerhaus: ins Lager)",
	async func(c, arg) {
		const { what, target } = storeArg(arg);
		const { n, name } = amount(what);
		const hits = itemsNamed(c.world, await inventory(c), name);
		if (!hits.length) throw new NotUnderstood(`Du trägst nichts, was „${name.slice(0, 30)}“ heißt.`);
		// a dog or cat is no thing for a chest: in it, neither „truhe“ nor „entnimm“ would see it (chestOf), it guards instead
		const kp = c.world.wild?.keepers?.find((k) => k.proto === hits[0]!.f.proto);
		if (kp) throw new CommandError(`${kp.name} kommt nicht in die Truhe; neben deinem Bau lässt „einstallen ${kp.key}“ ${kp.acc} dort wachen.`);
		// beside a warehouse and no chest named: into the store, as before
		const near = (await c.space.readAll({ type: "Building", fields: { room: c.actor.room } })).map((e) => fieldsOf<BuildingFields>(e)).filter((b) => distTo(c.actor, b) <= BESIDE);
		const ownBeside = near.some((b) => b.accountId === c.account?.accountId && planOf(c.world, b.plan)?.chest && !planOf(c.world, b.plan)?.store);
		const storeBeside = near.find((b) => planOf(c.world, b.plan)?.store);
		const proto = hits[0]!.f.proto, all = (await inventory(c)).filter((i) => i.f.proto === proto), each = weight(c, proto);
		if (storeBeside && !ownBeside && (!target || /^(?:das\s+)?(?:lager|lagerhaus|warehouse)$/i.test(target.trim()))) {
			const b = await buildingHere(c, storeBeside.plan, { own: false });
			await storeRight(c, b);
			const cap = capOf(c, b);
			const room = cap === Infinity ? Infinity : cap - heldIn(c, (await chestOf(c, b.buildId)).map((e) => fieldsOf<ItemFields>(e)));
			const fit = Math.min(n ?? all.length, all.length, each ? Math.floor(room / each + 1e-9) : all.length), k = Math.min(fit, MOVES_PER_COMMAND);
			if (k <= 0) throw new CommandError(`Das Lager ist voll (${cap}).`);
			let moved = 0;
			for (const it of all.slice(0, k)) if (await moveItem(c.space, c.txn, it.f.itemId, c.actor.charId, b.buildId)) moved++;
			await putBack(c, b);
			await logStore(c, b, "ein", hits[0]!.f.name, moved);
			const later = k < fit && moved === k;
			if (later) await goOn(c, `verstaue ${restOf(n, fit - k)} ${name}${target ? ` in ${target}` : ""}`);
			return msg(c, c.actor.charId, "info", `Du legst ${moved} ${hits[0]!.f.name} in das Lager.${later ? goingOn : fit < Math.min(n ?? all.length, all.length) ? " Mehr passt nicht hinein." : ""}`);
		}
		const chest = await chestNamed(c, target);
		const cap = capOf(c, chest.b);
		let room = Infinity;
		if (cap !== Infinity) {
			const keepers = new Set((c.world.wild?.keepers ?? []).map((k) => k.proto));
			const inside = (await chest.space.readAll({ type: "Item", fields: { location: chest.b.buildId } }, chest.region === null ? { txn: c.txn } : {})).map((e) => fieldsOf<ItemFields>(e)).filter((i) => !keepers.has(i.proto));
			// what is on its way there by courier counts as in it
			const coming = chest.region === null ? 0 : (await c.space.readAll({ type: "Courier", fields: { buildId: chest.b.buildId } }, { txn: c.txn })).reduce((m, e) => m + Number(e.fields.count), 0);
			room = cap - heldIn(c, inside) - coming;
		}
		const fit = Math.min(n ?? all.length, all.length, each ? Math.floor(room / each + 1e-9) : all.length), k = Math.min(fit, MOVES_PER_COMMAND);
		const where = `die Truhe deiner ${chestLabel(c, chest.b)}`;
		if (k <= 0) throw new CommandError(`Die Truhe deiner ${chestLabel(c, chest.b)} ist voll (${cap}).`);
		const beside = chest.region === null && chest.b.room === c.actor.room && distTo(c.actor, chest.b) <= BESIDE;
		let moved = 0;
		if (chest.region === null) {
			for (const it of all.slice(0, k)) if (await moveItem(c.space, c.txn, it.f.itemId, c.actor.charId, chest.b.buildId)) moved++;
			if (moved) await arrange(c.space, c.txn, c.world, chest.b, proto);
		} else {
			// another region: a courier carries them (courier.ts); until then they lie with it, out of anyone's reach
			const courierId = `cou-${randomBytes(6).toString("hex")}`;
			for (const it of all.slice(0, k)) if (await moveItem(c.space, c.txn, it.f.itemId, c.actor.charId, courierId)) moved++;
			const f: CourierFields = { courierId, to: chest.region, buildId: chest.b.buildId, accountId: chest.b.accountId, ownerName: chest.b.ownerName, room: chest.b.room, name: chest.b.name, proto, count: moved, at: timeNow() };
			await c.space.write({ type: "Courier", fields: f as never }, c.txn, FOREVER);
		}
		const later = k < fit && moved === k;
		if (later) await goOn(c, `verstaue ${restOf(n, fit - k)} ${name}${target ? ` in ${target}` : ""}`);
		const more = later ? goingOn : fit < Math.min(n ?? all.length, all.length) ? " Mehr passt nicht hinein." : "";
		await msg(c, c.actor.charId, "info", beside ? `Du legst ${moved} ${hits[0]!.f.name} in die Truhe.${more}` : chest.region === null ? `Du legst ${moved} ${hits[0]!.f.name} in ${where}.${more}` : `Ein Bote bringt ${moved} ${hits[0]!.f.name} in ${where}.${more}`);
	},
};
const entnimm: Command = {
	key: "entnimm", aliases: ["hole", "retrieve"],
	help: "entnimm [n|alle] <ding> – etwas aus der Truhe deines Baus oder aus dem Lagerhaus neben dir nehmen (im Lager: Tagesmenge und Steuer der Siedlung)",
	async func(c, arg) {
		// „entnimm 5 käse aus der truhe“ (also mistyped „true“): the place is the chest beside one anyway
		const { n, name } = amount(arg.replace(/\s+aus\s+(?:der\s+|dem\s+)?(?:truhe|true|kiste|lager)\b.*$/i, ""));
		const b = await chestHere(c);
		const shared = !!planOf(c.world, b.plan)?.store, left = shared ? (await storeRight(c, b)).left : Infinity;
		if (left <= 0) throw new CommandError("Für heute hast du aus dem Lager genommen, was dir zusteht.");
		const inside = (await chestOf(c, b.buildId)).map((e) => ({ e, f: fieldsOf<ItemFields>(e) }));
		const hits = itemsNamed(c.world, inside, name);
		if (!hits.length) throw new NotUnderstood(`In der Truhe ist nichts, was „${name.slice(0, 30)}“ heißt.`);
		const proto = hits[0]!.f.proto, all = inside.filter((i) => i.f.proto === proto);
		let moved = 0;
		const want = Math.min(n ?? all.length, all.length);
		// a town hall's tax: coins for each thing, into the store; the coins themselves go free
		const tax = shared && proto !== c.world.currency ? (await settlementIn(c.space, c.actor.room, c.txn))?.tax ?? 0 : 0;
		const coins = tax ? (await inventory(c)).filter((i) => i.f.proto === c.world.currency) : [];
		const payable = tax ? Math.floor(coins.length / tax) : Infinity;
		if (!payable) throw new CommandError(`Das Lager nimmt ${tax} Münzen Steuer je Stück; so viele hast du nicht.`);
		// as much as the pack still takes (pack.ts)
		const each = c.world.pack ? loadOf(c.world, proto) : 0, free = each ? (await packMax(c.space, c.world, c.actor.charId, c.txn)) - (await loadAt(c.space, c.world, c.actor.charId, c.txn)) : Infinity;
		const fits = each ? Math.max(0, Math.floor(free / each + 1e-9)) : Infinity;
		if (!fits) throw new CommandError(`Das trägst du nicht mehr: dein Gepäck ist voll (${fmtLoad(await loadAt(c.space, c.world, c.actor.charId, c.txn))} von ${fmtLoad(await packMax(c.space, c.world, c.actor.charId, c.txn))} Last).`);
		const take = Math.min(want, left, payable, fits), k = Math.min(take, Math.max(1, Math.floor(MOVES_PER_COMMAND / (1 + tax))));
		for (const it of all.slice(0, k)) if (await moveItem(c.space, c.txn, it.f.itemId, b.buildId, c.actor.charId)) moved++;
		for (const coin of coins.slice(0, moved * tax)) if (!(await moveItem(c.space, c.txn, coin.f.itemId, c.actor.charId, b.buildId))) throw new CommandError("Die Münzen sind gerade nicht greifbar; bitte noch einmal.");
		await putBack(c, b);
		if (moved) await arrange(c.space, c.txn, c.world, b, proto);
		if (shared) await logStore(c, b, "aus", hits[0]!.f.name, moved);
		const later = k < take && moved === k;
		if (later) await goOn(c, `entnimm ${restOf(n, take - k)} ${name}`);
		await msg(c, c.actor.charId, "info", `Du nimmst ${moved} ${hits[0]!.f.name} aus ${shared ? "dem Lager" : "der Truhe"}.${tax ? ` ${moved * tax} Münzen Steuer bleiben im Lager.` : ""}${later ? " Den Rest nimmst du gleich nach." : want > take ? (fits < Math.min(left, payable) ? " Mehr trägst du nicht." : payable < left ? " Für mehr reichen deine Münzen nicht." : " Mehr steht dir heute nicht zu.") : ""}`);
	},
};

const repariere: Command = {
	key: "repariere", aliases: ["repair", "ausbessern"],
	help: "repariere – einen Bau neben dir ausbessern (kostet etwas Material; jeder darf helfen)",
	async func(c, arg) {
		const b = await buildingHere(c, arg, { own: false });
		const plan = planOf(c.world, b.plan);
		const cost = plan?.repair ?? [];
		const inv = await inventory(c);
		for (const r of cost) if (inv.filter((i) => i.f.proto === r.proto).length < r.count) throw new CommandError(`Zum Ausbessern brauchst du ${r.count} ${c.world.prototypes.find((p) => p.key === r.proto)?.name ?? r.proto}.`);
		for (const r of cost) for (const it of inv.filter((i) => i.f.proto === r.proto).slice(0, r.count)) await c.space.takeIfExists({ type: "Item", fields: { itemId: it.f.itemId, location: c.actor.charId } }, NO_WAIT, { txn: c.txn });
		const kept = await decayNowOf(c.space, c.txn), until = kept + (await keepOf(c, plan));
		await putBack(c, { ...b, untilWorldMs: until });
		// someone else's building: a service to the community (one's own serves oneself)
		if (b.accountId !== c.account?.accountId) await creditDeed(c, "bau");
		await msg(c, "*", "emote", `${c.actor.name} bessert die ${b.name} von ${b.ownerName} aus; sie hält wieder ${days(until - kept)}.`);
	},
};

/** Gives back `count` of each prototype into the actor's pack. */
export async function giveBack(c: CommandCtx, what: Array<{ proto: string; count: number }>): Promise<string[]> {
	const out: string[] = [];
	for (const w of what) {
		if (w.count <= 0) continue;
		const p = await resolvePrototype(c.space, w.proto);
		if (!p) continue;
		for (let i = 0; i < w.count; i++) await spawn(c.space, c.txn, c.world, p, { location: c.actor.charId, x: -1, y: -1 });
		out.push(`${w.count} ${p.name}`);
	}
	await noteNature(c, what.filter((w) => w.count > 0).map((w) => w.proto));
	return out;
}
/** Gives a fire back the light a site or building took. */
export async function releaseLight(space: SpaceLike, txn: string, beaconId: string, points: number): Promise<void> {
	const light = await space.takeIfExists({ type: "LightUse", fields: { beaconId } }, 5_000, { txn });
	if (light) await space.write({ type: "LightUse", fields: { beaconId, used: Math.max(0, fieldsOf<LightUseFields>(light).used - points) } as never }, txn, FOREVER);
}

const abriss: Command = {
	key: "abriss", aliases: ["reisse", "reiße", "demolish"],
	help: "abriss – deinen Bau oder deine Baustelle neben dir abreißen (reisse … ab): die Fläche wird frei, ein Teil des Materials kommt zurück; eine Ruine neben dir räumt jeder ab",
	async func(c, arg) {
		// the room's lock before the site, ruin or building it takes (room-lock.ts): its cells come free
		await holdRoomOrRefuse(c, c.actor.room);
		const name = arg.replace(/\s+ab$/i, "").replace(/^(?:die|den|das|meine?n?)\s+/i, "").replace(/^baustelle$/i, "");
		const site = (await c.space.readAll({ type: "Site", fields: { room: c.actor.room } })).map((e) => fieldsOf<SiteFields>(e)).find((s) => distTo(c.actor, s) <= BESIDE && s.accountId === c.account?.accountId);
		if (site && (!name || /baustelle/i.test(arg) || planOf(c.world, name)?.key === site.plan)) {
			if (!(await c.space.takeIfExists({ type: "Site", fields: { buildId: site.buildId } }, 5_000, { txn: c.txn }))) throw new CommandError("Die Baustelle ist gerade nicht greifbar; bitte noch einmal.");
			const back = await giveBack(c, site.needs.map((n) => ({ proto: n.proto, count: n.have })));
			await closeOrders(c.space, c.txn, site, await keptUntil(c));
			await freeCells(c.space, c.txn, site.room, site.buildId);
			await releaseLight(c.space, c.txn, site.beaconId, site.points ?? 1);
			await msg(c, "*", "info", `${c.actor.name} gibt die Baustelle ${site.name} auf.${back.length ? ` Zurück an ${c.actor.name}: ${back.join(", ")}.` : ""}`);
			return;
		}
		// a ruin beside one: anyone may clear it (its light went back already); what lay in its chest stays the owner's estate
		const ruinName = name.replace(/^ruine?\s*(?:(?:der|des|einer|eines|von|of the|of)\s+)?/i, "");
		const ownNear = (await c.space.readAll({ type: "Building", fields: { room: c.actor.room } })).some((e) => { const b = fieldsOf<BuildingFields>(e); return b.accountId === c.account?.accountId && distTo(c.actor, b) <= BESIDE; });
		const ruins = (await c.space.readAll({ type: "Ruin", fields: { room: c.actor.room } })).map((e) => fieldsOf<RuinFields>(e)).filter((r) => distTo(c.actor, r) <= BESIDE && (!ruinName || planOf(c.world, ruinName)?.key === r.plan || r.name.toLowerCase() === ruinName.toLowerCase()));
		const ruin = /^ruine?\b/i.test(name) || !ownNear ? (ruins.find((r) => r.accountId === c.account?.accountId) ?? ruins[0]) : undefined;
		if (ruin) {
			if (!c.account || c.account.guest) throw new CommandError("Ruinen räumen nur registrierte Spieler.");
			if (!(await c.space.takeIfExists({ type: "Ruin", fields: { buildId: ruin.buildId } }, 5_000, { txn: c.txn }))) throw new CommandError("Die Ruine ist gerade nicht greifbar; bitte noch einmal.");
			await freeCells(c.space, c.txn, ruin.room, ruin.buildId);
			const estate = await c.space.readIfExists({ type: "Estate", fields: { estateId: `est-${ruin.buildId}` } }, NO_WAIT, { txn: c.txn });
			await msg(c, "*", "info", `${c.actor.name} räumt die Ruine ab (${ruin.name} von ${ruin.ownerName}); die Fläche ist frei.${estate ? ` Der Nachlass wartet hier weiter auf ${ruin.ownerName} („nachlass“).` : ""}`);
			return;
		}
		const b = await buildingHere(c, name, { own: true });
		const plan = planOf(c.world, b.plan);
		// what a settlement laid in is not the owner's to carry off
		if (plan?.store && (await settlementIn(c.space, c.actor.room, c.txn)) && (await chestOf(c, b.buildId)).length) throw new CommandError("Im Lager liegt noch, was der Siedlung gehört. Erst wenn es leer ist, kann es weg.");
		// half of the material comes back; what lay in the chest goes into the pack
		const back = await giveBack(c, (plan?.needs ?? []).map((n) => ({ proto: n.proto, count: Math.floor(n.count / 2) })));
		// what the animals in it gave until now
		const pen = b.herd && c.world.animals?.houses[b.plan] ? await settleHerd(c.space, c.txn, c.world, b, await worldNowOf(c.space, c.txn)) : null;
		const gave = pen?.k ? await giveYield(c, pen.k, Math.floor(pen.b.herd?.goods ?? 0)) : [];
		let kept = 0;
		// with the young born in this very moment (settleHerd)
		const inside = await c.space.readAll({ type: "Item", fields: { location: b.buildId } }, pen ? { txn: c.txn } : {});
		// more than one transaction moves stays where it lies: an estate of that very place, nothing changes hands
		const waits = inside.length > SWEEP_PART ? inside.length : 0;
		if (waits) await c.space.write({ type: "Estate", fields: estateOf(b, b.buildId, await keptUntil(c)) as never }, c.txn, FOREVER);
		else for (const it of inside) if (await moveItem(c.space, c.txn, String(it.fields.itemId), b.buildId, c.actor.charId)) kept++;
		await freeCells(c.space, c.txn, b.room, b.buildId);
		await releaseLight(c.space, c.txn, b.beaconId, b.points ?? 1);
		const stopped = await stopLoads(c.space, c.txn, b.buildId, await worldNowOf(c.space, c.txn));
		if (gave.length) await msg(c, c.actor.charId, "info", yieldText(c.world.animals!, b.plan, gave));
		logGone(b, `torn down by ${c.actor.name}`);
		await msg(c, "*", "info", `${c.actor.name} reißt die ${b.name} ab; die Fläche ist frei.${back.length ? ` Zurück: ${back.join(", ")}.` : ""}${waits ? ` Was in der Truhe lag, wartet hier auf ${c.actor.name} („nachlass“): ${waits} Dinge.` : kept ? ` Aus der Truhe: ${kept} Dinge.` : ""}${stopped ? " Das Korn, das noch nicht gemahlen war, holen die, die es brachten, hier ab („abholen“)." : ""}`);
	},
};

const nachlass: Command = {
	key: "nachlass", aliases: ["estate"],
	help: "nachlass – hier abholen, was auf dich wartet: die Truhe eines verfallenen oder abgewählten Baus, liegengebliebene Fracht, ein Festpreis",
	async func(c) {
		const mine = (await c.space.readAll({ type: "Estate", fields: { room: c.actor.room } })).filter((e) => e.fields.accountId === c.account?.accountId);
		if (!mine.length) throw new CommandError("Hier liegt kein Nachlass von dir.");
		let got = 0, left = 0, later = false;
		// as much as the pack still takes (pack.ts): the rest waits in the estate
		let free = c.world.pack ? (await packMax(c.space, c.world, c.actor.charId, c.txn)) - (await loadAt(c.space, c.world, c.actor.charId, c.txn)) : Infinity;
		for (const e of mine) {
			const est = await c.space.takeIfExists({ id: e.id }, NO_WAIT, { txn: c.txn });
			if (!est) continue;
			let rest = 0;
			for (const it of await c.space.readAll({ type: "Item", fields: { location: String(est.fields.estateId) } })) {
				const each = c.world.pack ? loadOf(c.world, String(it.fields.proto)) : 0;
				if (each > free + 1e-9) { rest++; continue; }
				// coins weigh nothing: what is more than a transaction moves comes with the next one
				if (got >= MOVES_PER_COMMAND) { rest++; later = true; continue; }
				if (await moveItem(c.space, c.txn, String(it.fields.itemId), String(est.fields.estateId), c.actor.charId)) { got++; free -= each; }
			}
			if (rest) { left += rest; await c.space.write({ type: "Estate", fields: est.fields as never }, c.txn, FOREVER); }
		}
		if (later) await goOn(c, "nachlass");
		await msg(c, c.actor.charId, "info", got ? `Du holst deinen Nachlass ab: ${got} Dinge.${left && !later ? ` ${left} Dinge bleiben hier, mehr trägst du nicht.` : ""}` : left ? `Das trägst du nicht mehr: ${left} Dinge warten hier weiter im Nachlass.` : "Der Nachlass war leer.");
	},
};

export const BUILD_COMMANDS: Command[] = [bau, liefere, arbeite, baustelle, truhe, lager, verstaue, entnimm, repariere, abriss, nachlass];

/** The sweep's part (engine/sweep.ts), each in a transaction of its own: sites whose world time is up lapse with their
 *  cells and give their light back; a building nobody kept becomes a ruin (its light goes back, what lay in its chest
 *  waits as an estate for its owner); a ruin whose time is up goes with its cells; an estate nobody fetched goes with its
 *  things; rests that are over go. */
/** How many things one transaction of the sweep moves at most: a thing that changes its place takes about a kilobyte, and a
 *  transaction holds 192 KiB. What holds more goes in parts, each a transaction of its own. */
export const SWEEP_PART = 60;
/** Who gets the things of a place that lapses: an estate (written with each part), the open at a building's place, or nobody. */
type Lapse = { estate: EstateFields } | { open: BuildingFields } | null;
async function lapseThings(space: SpaceLike, txn: string, from: string, things: Taken[], to: Lapse): Promise<void> {
	if (to && "estate" in to) {
		// an earlier part's estate goes on with this one; held (its owner fetches right now): an error, the next sweep
		const key = { type: "Estate", fields: { estateId: to.estate.estateId } };
		if (await space.readIfExists(key, NO_WAIT, { txn })) await space.takeIfExists(key, NO_WAIT, { txn });
		await space.write({ type: "Estate", fields: to.estate as never }, txn, FOREVER);
		for (const it of things) await moveItem(space, txn, String(it.fields.itemId), from, to.estate.estateId);
	} else for (const it of things) {
		const t = await space.takeIfExists({ id: it.id }, NO_WAIT, { txn });
		if (t && to) await space.write({ type: t.type, types: t.types.slice(1), fields: { ...t.fields, location: to.open.room, x: to.open.x, y: to.open.y } as never }, txn, FOREVER);
	}
}
/** Moves what lies at `from` until a last part is left, which goes with `holder` itself in the caller's transaction. While
 *  a part goes, `holder` is held in its transaction, so nobody changes it meanwhile, and it must still be what the sweep
 *  saw (`until`): a house its owner mends between two parts stays, and what went waits in the estate. False: the caller
 *  leaves it for the next sweep. */
async function lapseAhead(space: SpaceLike, inTxn: (run: (txn: string) => Promise<boolean>) => Promise<void>, from: string, holder: Template, until: number, to: Lapse): Promise<boolean> {
	for (;;) {
		const inside = await space.readAll({ type: "Item", fields: { location: from } });
		if (inside.length <= SWEEP_PART) return true;
		let went = false;
		await inTxn(async (txn) => {
			const e = await space.takeIfExists(holder, NO_WAIT, { txn });
			if (e?.fields.untilWorldMs !== until) return false;
			await space.write({ type: e.type, types: e.types.slice(1), fields: e.fields }, txn, FOREVER);
			await lapseThings(space, txn, from, inside.slice(0, SWEEP_PART), to);
			return (went = true);
		});
		if (!went) return false;
	}
}
/** The spaces whose jetties of old were looked at since the start (buildSweep). */
const jettiesMoved = new WeakSet<SpaceLike>();
/** The plants of a bed with those that lie outside it on its free places, row by row; null when all lie in it (or none is free). */
export function plantsInBed(b: Pick<BedFields, "x" | "y" | "w" | "h" | "plants">): BedFields["plants"] | null {
	const g = gridScale(), isIn = (p: { x: number; y: number }) => p.x >= b.x && p.y >= b.y && p.x < b.x + b.w && p.y < b.y + b.h;
	const out = b.plants.filter((p) => !isIn(p)).sort((p, q) => p.y - q.y || p.x - q.x), taken = new Set(b.plants.filter(isIn).map(cellKey));
	const free: Array<{ x: number; y: number }> = [];
	for (let y = b.y; y < b.y + b.h; y += g) for (let x = b.x; x < b.x + b.w; x += g) if (!taken.has(cellKey({ x, y }))) free.push({ x, y });
	return out.length && free.length >= out.length ? b.plants.map((p) => (isIn(p) ? p : { ...p, ...free[out.indexOf(p)]! })) : null;
}
export async function buildSweep(space: SpaceLike, w?: WorldDef): Promise<void> {
	const now = await decayNowOf(space), life = await worldNowOf(space);
	const inTxn = async (run: (txn: string) => Promise<boolean>) => {
		const txn = (await space.createTransaction(10_000)).id;
		try { if (await run(txn)) await space.commit(txn); else await space.abort(txn); }
		catch (err) { await space.abort(txn).catch(() => {}); throw err; }
	};
	// the single road cells of old (and their sites) go: a road is planned from room to room now (road.ts); the cells and
	// the fire's light are freed, nothing is left behind
	const oldRoad = w?.cart?.road && !planOf(w, w.cart.road) ? w.cart.road : null;
	// the jetties of old on the beach go onto the water (where there is no place they stay; tried once a run)
	const water = new Set((w?.building?.plans ?? []).filter((p) => p.water).map((p) => p.key));
	if (w && water.size && !jettiesMoved.has(space)) {
		jettiesMoved.add(space);
		for (const type of ["Building", "Site"] as const) for (const e of await space.readAll({ type })) {
			const b = fieldsOf<BuildingFields>(e);
			if (water.has(b.plan)) await inTxn((txn) => jettyToWater(space, w, txn, type, b));
		}
	}
	for (const e of await space.readAll({ type: "Site" })) {
		const s = fieldsOf<SiteFields>(e);
		if (s.untilWorldMs > now && s.plan !== oldRoad) continue;
		await inTxn(async (txn) => {
			if (!(await holdRoom(space, txn, s.room)) || !(await space.takeIfExists({ type: "Site", fields: { buildId: s.buildId } }, NO_WAIT, { txn }))) return false;
			await closeOrders(space, txn, s, now + (w?.building?.estateWorldMs ?? 30 * 24 * 3600_000));
			await freeCells(space, txn, s.room, s.buildId);
			await releaseLight(space, txn, s.beaconId, s.points ?? 1);
			return true;
		});
	}
	// a bed whose plants a growing room left behind (until 2027-01-02): each on a free place in it again
	for (const e of await space.readAll({ type: "Bed" })) if (plantsInBed(fieldsOf<BedFields>(e))) await inTxn(async (txn) => {
		const t = await space.takeIfExists({ id: e.id }, NO_WAIT, { txn }), plants = t && plantsInBed(fieldsOf<BedFields>(t));
		if (!t || !plants) return false;
		await space.write({ type: t.type, types: t.types.slice(1), fields: { ...t.fields, plants } as never }, txn, FOREVER);
		return true;
	});
	// an order whose site is gone (from before a site took its orders along): its coins wait for whoever hung it out. A site held by a command
	// just now is there (readExisting waits for it; held longer: the next sweep)
	for (const e of await space.readAll({ type: "SiteOrder" })) {
		const o = fieldsOf<SiteOrderFields>(e);
		if (await readExisting(space, { type: "Site", fields: { buildId: o.buildId } }).catch((x) => { if (x instanceof StillHeld) return true; throw x; })) continue;
		const owner = (await space.readAll({ type: "Account" })).map((a) => fieldsOf<AccountFields>(a)).find((a) => a.name === o.ownerName)?.accountId ?? (await space.readAll({ type: "Building" })).map((b) => fieldsOf<BuildingFields>(b)).find((b) => b.ownerName === o.ownerName)?.accountId;
		if (!owner) continue; // nobody of this name here: the coins stay where they are
		const figure = (await space.readAll({ type: "Character", fields: { accountId: owner } }))[0];
		await inTxn(async (txn) => (await closeOrders(space, txn, { buildId: o.buildId, owner: String(figure?.fields.charId ?? ""), ownerName: o.ownerName, accountId: owner, room: o.room, name: o.siteName }, now + (w?.building?.estateWorldMs ?? 30 * 24 * 3600_000)), true));
	}
	for (const e of await space.readAll({ type: "Building" })) {
		const b = fieldsOf<BuildingFields>(e);
		if (b.plan === oldRoad) {
			await inTxn(async (txn) => {
				if (!(await holdRoom(space, txn, b.room)) || !(await space.takeIfExists({ type: "Building", fields: { buildId: b.buildId } }, NO_WAIT, { txn }))) return false;
				logGone(b, "a road of the old kind");
				await freeCells(space, txn, b.room, b.buildId);
				await releaseLight(space, txn, b.beaconId, b.points ?? 1);
				return true;
			});
			continue;
		}
		if (b.untilWorldMs > now) continue;
		// shutters in its chest are used up and hold it a while longer (BuildingDef.shutters)
		const shut = w?.building?.shutters;
		let held = false;
		if (shut) await inTxn(async (txn) => {
			const s = (await space.readAll({ type: "Item", fields: { location: b.buildId, proto: shut.proto } }, { txn }))[0];
			if (!s || !(await space.takeIfExists({ id: s.id }, NO_WAIT, { txn }))) return false;
			const e = await space.takeIfExists({ type: "Building", fields: { buildId: b.buildId } }, NO_WAIT, { txn });
			if (!e) return false;
			const plan = planOf(w!, b.plan), keep = plan?.keepSetting ? (await setting(space, plan.keepSetting)) * WORLD_DAY : (plan?.keepWorldMs ?? 7 * WORLD_DAY);
			await space.write({ type: e.type, types: e.types.slice(1), fields: { ...e.fields, untilWorldMs: now + Math.round(keep * shut.share) } as never }, txn, FOREVER);
			return (held = true);
		});
		if (held) continue;
		// what a settlement laid into its warehouse is not its owner's (as with `abriss` and a vote): when the warehouse
		// falls it lies in the open at its place, for whoever of the settlement comes by
		const est: EstateFields = { estateId: `est-${b.buildId}`, accountId: b.accountId, ownerName: b.ownerName, room: b.room, name: b.name, untilWorldMs: now + (w?.building?.estateWorldMs ?? 30 * 24 * 3600_000) };
		const to: Lapse = w && planOf(w, b.plan)?.store && (await settlementIn(space, b.room)) ? { open: b } : { estate: est };
		if (!(await lapseAhead(space, inTxn, b.buildId, { type: "Building", fields: { buildId: b.buildId } }, b.untilWorldMs, to))) continue;
		await inTxn(async (txn) => {
			// held, or mended since the sweep read it: it stays
			if ((await space.takeIfExists({ type: "Building", fields: { buildId: b.buildId } }, NO_WAIT, { txn }))?.fields.untilWorldMs !== b.untilWorldMs) return false;
			logGone(b, "fell to a ruin (its term ran out)");
			const ruin: RuinFields = { buildId: b.buildId, plan: b.plan, name: b.name, room: b.room, x: b.x, y: b.y, w: b.w, h: b.h, owner: b.owner, ownerName: b.ownerName, accountId: b.accountId, untilWorldMs: now + (w?.building?.ruinWorldMs ?? 10 * 24 * 3600_000) };
			await space.write({ type: "Ruin", fields: ruin as never }, txn, FOREVER);
			await releaseLight(space, txn, b.beaconId, b.points ?? 1);
			await stopLoads(space, txn, b.buildId, life);
			const inside = await space.readAll({ type: "Item", fields: { location: b.buildId } });
			if (inside.length) await lapseThings(space, txn, b.buildId, inside, to);
			return true;
		});
	}
	// the insides: made for buildings that stood before them, taken with buildings that are gone (interior.ts)
	await interiorSweep(space, w, inTxn);
	// freight the railway carried and nobody fetched, or whose station fell: the sender's estate on the spot
	for (const e of await space.readAll({ type: "Freight" })) {
		const f = fieldsOf<FreightFields>(e);
		if (f.untilWorldMs > life && (await space.readIfExists({ type: "Building", fields: { buildId: f.buildId } }, 1_000))) continue;
		const est: EstateFields = { estateId: `est-${f.freightId}`, accountId: f.accountId, ownerName: f.ownerName, room: f.room, name: "Fracht", untilWorldMs: now + (w?.building?.estateWorldMs ?? 30 * 24 * 3600_000) };
		if (!(await lapseAhead(space, inTxn, f.freightId, { type: "Freight", fields: { freightId: f.freightId } }, f.untilWorldMs, { estate: est }))) continue;
		await inTxn(async (txn) => {
			if (!(await space.takeIfExists({ type: "Freight", fields: { freightId: f.freightId } }, NO_WAIT, { txn }))) return false;
			await lapseThings(space, txn, f.freightId, await space.readAll({ type: "Item", fields: { location: f.freightId } }, { txn }), { estate: est });
			return true;
		});
	}
	for (const e of await space.readAll({ type: "Ruin" })) {
		const r = fieldsOf<RuinFields>(e);
		if (r.untilWorldMs > now) continue;
		await inTxn(async (txn) => {
			if (!(await holdRoom(space, txn, r.room)) || !(await space.takeIfExists({ type: "Ruin", fields: { buildId: r.buildId } }, NO_WAIT, { txn }))) return false;
			await freeCells(space, txn, r.room, r.buildId);
			return true;
		});
	}
	for (const e of await space.readAll({ type: "Estate" })) {
		const est = fieldsOf<EstateFields>(e);
		if (est.untilWorldMs > now) continue;
		if (!(await lapseAhead(space, inTxn, est.estateId, { type: "Estate", fields: { estateId: est.estateId } }, est.untilWorldMs, null))) continue;
		await inTxn(async (txn) => {
			if (!(await space.takeIfExists({ type: "Estate", fields: { estateId: est.estateId } }, NO_WAIT, { txn }))) return false; // written anew by its parts
			for (const it of await space.readAll({ type: "Item", fields: { location: est.estateId } })) await space.takeIfExists({ id: it.id }, NO_WAIT, { txn });
			return true;
		});
	}
	// a rest, a blessing, a beam's pause and a meal end on the life clock (their commands write them by it)
	for (const type of ["WorkRest", "Blessing", "BeamRest", "Sated"]) for (const e of await space.readAll({ type })) if (Number(e.fields.untilWorldMs) <= life) await space.takeIfExists({ id: e.id }, NO_WAIT);
	// the orders of a department store that stands no more (torn down, voted away, fallen)
	const shops = w?.shop ? new Set((await space.readAll({ type: "Building", fields: { plan: w.shop.plan } })).map((e) => String(e.fields.buildId))) : null;
	if (shops) for (const e of await space.readAll({ type: "ShopOrder" })) if (!shops.has(String(e.fields.buildId))) await space.takeIfExists({ id: e.id }, NO_WAIT);
	// flour (or grain back) nobody fetched
	for (const e of await space.readAll({ type: "MillLoad" })) if (Number(e.fields.untilWorldMs) <= now) await space.takeIfExists({ id: e.id }, NO_WAIT);
}
/** What a building leaves its owner, waiting at its place until `untilWorldMs`; what belongs to it lies at `estateId`. */
const estateOf = (b: BuildingFields, estateId: string, untilWorldMs: number): EstateFields => ({ estateId, accountId: b.accountId, ownerName: b.ownerName, room: b.room, name: b.name, untilWorldMs });
/** A building a town hall voted away, in the transaction of the count: the area and the light are free at once, and half of
 *  the material with what lay in the chest waits for the owner as an estate on the spot. */
export async function demolishByVote(space: SpaceLike, txn: string, w: WorldDef, b: BuildingFields, now: number): Promise<void> {
	await freeCells(space, txn, b.room, b.buildId);
	await releaseLight(space, txn, b.beaconId, b.points ?? 1);
	await stopLoads(space, txn, b.buildId, await worldNowOf(space));
	const inside = await space.readAll({ type: "Item", fields: { location: b.buildId } });
	// more than one transaction moves stays where it lies: an estate of that very place
	const stays = inside.length > SWEEP_PART, est = estateOf(b, stays ? b.buildId : `est-${b.buildId}`, now + (w.building?.estateWorldMs ?? 30 * 24 * 3600_000));
	await space.write({ type: "Estate", fields: est as never }, txn, FOREVER);
	if (!stays) for (const it of inside) await moveItem(space, txn, String(it.fields.itemId), b.buildId, est.estateId);
	for (const n of planOf(w, b.plan)?.needs ?? []) {
		const proto = await resolvePrototype(space, n.proto);
		if (proto) for (let i = 0; i < Math.floor(n.count / 2); i++) await spawn(space, txn, w, proto, { location: est.estateId, x: -1, y: -1 });
	}
}

/** A mill that falls stops grinding: its loads not yet ground give their grain back, ready now, at the mill's place
 *  (engine/commands/mill.ts). How many it stopped. */
export async function stopLoads(space: SpaceLike, txn: string, buildId: string, now: number): Promise<number> {
	let n = 0;
	for (const e of await space.readAll({ type: "MillLoad", fields: { buildId } })) {
		const l = fieldsOf<MillLoadFields>(e);
		if (l.readyWorldMs <= now || !(await space.takeIfExists({ type: "MillLoad", fields: { loadId: l.loadId } }, 5_000, { txn }))) continue;
		await space.write({ type: "MillLoad", fields: { ...l, to: l.from, readyWorldMs: now } as never }, txn, FOREVER);
		n++;
	}
	return n;
}
/** Takes the footprint of an object (a site, building, ruin, bed, field, tree, scenery), in a transaction that holds
 *  its room's lock (room-lock.ts). */
export async function freeCells(space: SpaceLike, txn: string, room: string, of: string): Promise<void> {
	await takeFootprint(space, txn, room, of);
}
