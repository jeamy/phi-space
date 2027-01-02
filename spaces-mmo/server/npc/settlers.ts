// The settlers (docs/siedeln.en.md "Wenige Spieler: die Welt packt mit an"): script figures that play like people where too
// few people play. Each lives on one fire's island (its rooms are its `home`, it takes no ferry) and plays through the
// commands a player types: it gathers driftwood, kelp and shells, twists rope, stakes out a hut and a rain barrel,
// builds them and a scarecrow, helps at the sites of others, digs a bed or two, looks for seeds, plants, waters, weeds and
// harvests, sells what it does not need at its island's market and buys what its site lacks, repairs what it built, joins
// the rooms of its island by road once it is a village, and feeds its fire when it burns low. No model calls: its account is an NPC's.
//
// - How many play: the setting settlers.min, spread over the regions by how many settlers live there, less the people
//   online in the region; the settlers of a region go online in a fixed order and leave in the reverse one, so the
//   same ones stay when the number shrinks. One that leaves keeps what it built (it decays like anyone's).
// - Light: a settler stakes out only while its fire keeps `settlers.reserve` of its light free (build.ts lightFor), so
//   people who come still find building land.
// - One command a round, then a rest at the pace of economy.ts (slower while no person is on the island).
import { randomInt } from "node:crypto";
import { claimedIn } from "../engine/occupancy.ts";
import { PATH } from "../engine/commands/build.ts";
import { roadLinks, roadPath } from "../engine/commands/cart.ts";
import { epochOf } from "../engine/commands/epoch.ts";
import { enoughHuts, settlementIn } from "../engine/commands/settlement.ts";
import { regionWorld } from "../engine/regions.ts";
import { flameOf } from "../engine/fire.ts";
import { clockOf } from "../engine/clockcache.ts";
import { setting } from "../settings.ts";
import type { NpcDef, WorldDef } from "../engine/world.ts";
import { fieldsOf, type BedFields, type CartFields, type BuildingFields, type CharacterFields, type ListingFields, type RouteFields, type SiteFields, type ShowFields, type SiteOrderFields, type WorkRestFields } from "../model.ts";
import { peek } from "../space.ts";
import { crops, flowers } from "../engine/commands/festival.ts";
import { distTo, gather, look, nextTo, rest, social, stepBeside, travel, type Look } from "./economy.ts";
import type { Npc, Script } from "./scripts.ts";
import { distToArea } from "../../shared/grid.ts";
import { BESIDE, FEED_FIRE, SITE_REACH, SETTLER_CLEARANCE, bedCapacity } from "../../shared/rules.ts";

type Rect = { x: number; y: number; w: number; h: number };
const count = (l: Look, proto: string) => l.pack.filter((i) => i.proto === proto).length;
const nameOf = (w: WorldDef, proto: string) => w.prototypes.find((p) => p.key === proto)?.name ?? proto;
/** What lies on the beaches and what a hut, a barrel and a spade are made of. */
const RAW = ["treibholz", "tang", "muschel"];
/** What a settler builds, one after the other: with two beds five points towards its island's epoch each. A scarecrow,
 *  not a coop: it guards the settler's own beds, and a coop would stand empty (hens come from one trader far away). */
const PLANS = ["huette", "regentonne", "vogelscheuche"];
/** What a settler asks for a thing on the market board: a coin more than the best trader of its island pays for it (two
 *  where none buys it), so nothing dear for what it is holds one of its three places on the board. */
export function askingPrice(w: WorldDef, room: string, proto: string): number {
	const rooms = w.allRooms ?? w.rooms, island = rooms.find((r) => r.roomId === room)?.island;
	const here = (r?: string) => !!r && rooms.find((x) => x.roomId === r)?.island === island;
	const best = Math.max(0, ...w.npcs.filter((n) => n.prices && (here(n.room) || here(n.market) || (n.home ?? []).some(here))).map((n) => n.prices![proto]?.[0] ?? 0));
	return best > 0 ? best + 1 : 2;
}
/** Things to sell from which it sends them to the market by cart, when a road goes there. */
const CART_FROM = 6;
/** How much of each raw thing it carries at most: enough for a site, and one kind never crowds out the others. */
const RAW_MAX = 8;

/** The settlers of the region this process plays (all without regions), in their fixed order. */
const regionSettlers = (() => {
	let cached: NpcDef[] | null = null;
	return (w: WorldDef): NpcDef[] => {
		if (cached) return cached;
		const region = process.env.SPACES_MMO_REGION;
		const rooms = new Set((region && w.regions?.length ? regionWorld(w, region).rooms : w.rooms).map((r) => r.roomId));
		return (cached = w.npcs.filter((n) => n.settler && rooms.has(n.room)));
	};
})();

/** Whether this settler should play now: its place in the region's order is below the region's share of settlers.min,
 *  less the people online here. */
export async function wanted(n: Npc): Promise<boolean> {
	const all = n.world.npcs.filter((x) => x.settler).length, mine = regionSettlers(n.world);
	const rank = mine.findIndex((x) => x.npcId === n.def.npcId);
	if (rank < 0 || !all) return false;
	const people = (await n.space.readAll({ type: "Session" })).filter((e) => !String(e.fields.charId).startsWith("npc-")).length;
	const target = Math.round(((await setting(n.space, "settlers.min")) * mine.length) / all) - people;
	return rank < target;
}

/** Walks to a free cell beside `r` (a site, a building, a bed): false when it stands there already. */
async function besideOf(n: Npc, l: Look, r: Rect & { room: string }, reach: number): Promise<boolean> {
	if (!(await travel(n, l, r.room))) return true;
	return stepBeside(n, l, r, reach);
}

/** How many figures take the paid work of one site at a time: people find something to earn too. */
const CREW = 2;
/** Works for a wage at the first site of `sites` that has a place free: it goes there and stays, also while it rests after a piece of
 *  work, until the work is done. (Before, a settler went there in every third round and off again in the next, and hardly any work was
 *  ever taken: big, 2027-01-02.) Who stands there already comes first, in the order of their ids, so that three who arrive at once sort it
 *  out. Three times at work and nothing counted (a closed settlement, the helpers' half done): it leaves that site for a while. */
function hired(): (n: Npc, l: Look, sites: SiteFields[], tired: boolean) => Promise<boolean> {
	const seen = new Map<string, { mine: number; miss: number; until: number }>();
	let turn = 0;
	return async (n, l, sites, tired) => {
		turn++;
		const me = l.me, open = sites.filter((s) => s.work < s.workNeed && s.accountId !== me.charId && (seen.get(s.buildId)?.until ?? 0) <= turn);
		// who does not play just now only stands about there
		const playing = open.length ? new Set((await n.space.readAll({ type: "Session" })).map((e) => String(e.fields.charId))) : new Set<string>();
		for (const s of open) {
			const at = (c: { room: string; x: number; y: number }) => c.room === s.room && distTo(c, s) <= SITE_REACH;
			const there = (await n.space.readAll({ type: "Character", fields: { room: s.room } })).map((e) => fieldsOf<CharacterFields>(e)).filter((c) => c.charId !== me.charId && playing.has(c.charId) && at(c) && n.world.npcs.some((x) => `npc-${x.npcId}` === c.charId && (x.script === "siedler" || x.script === "bauhelfer")));
			if ((at(me) ? there.filter((c) => c.charId < me.charId) : there).length >= CREW) continue;
			if (await besideOf(n, l, s, SITE_REACH)) return true;
			if (tired) return true; // it rests where it works
			const was = seen.get(s.buildId), mine = s.by[me.name] ?? 0, miss = was?.mine === mine ? was.miss + 1 : 0;
			if (miss >= 3) { seen.set(s.buildId, { mine, miss: 0, until: turn + 60 }); continue; }
			seen.set(s.buildId, { mine, miss, until: 0 });
			await n.act("arbeite");
			return true;
		}
		return false;
	};
}

const onPath = (w: WorldDef, r: Rect & { room: string }) => {
	const ground = w.rooms.find((x) => x.roomId === r.room)?.ground ?? [];
	for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) if (ground[y]?.[x] === PATH) return true;
	return false;
};
/** A free place of w×h in the room: on grass (else sand), off paths, doors and fires, nothing on it, cells to walk round
 *  it. Picked at random, so settlers spread over the room. */
async function freeGround(n: Npc, room: string, w: number, h: number): Promise<{ x: number; y: number } | null> {
	const ground = n.world.rooms.find((r) => r.roomId === room)?.ground ?? [];
	const busy = new Set([...(await claimedIn(n.space, room)).keys(), ...[...(await n.space.readAll({ type: "Item", fields: { location: room } })), ...(await n.space.readAll({ type: "Character", fields: { room } }))].map((e) => `${e.fields.x},${e.fields.y}`)]);
	const near = [...n.world.exits.filter((e) => e.room === room), ...n.world.beacons.filter((b) => b.room === room)];
	const fits = (x0: number, y0: number, tile: string) => {
		for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) if (ground[y]?.[x] !== tile || busy.has(`${x},${y}`) || near.some((e) => distToArea({ x, y }, e) <= SETTLER_CLEARANCE)) return false;
		return true;
	};
	for (const tile of [",", "."]) {
		const all: Array<{ x: number; y: number }> = [];
		for (let y = 1; y < ground.length - h; y++) for (let x = 1; x < (ground[0]?.length ?? 0) - w; x++) if (fits(x, y, tile)) all.push({ x, y });
		if (all.length) return all[randomInt(0, all.length)]!;
	}
	return null;
}

export function siedler(): Script {
	// a plan that failed (no light, no room) is not tried again for a while: round counts
	const backoff = new Map<string, number>(), job = hired();
	let round = 0, homeAt = 0;
	const may = (what: string) => (backoff.get(what) ?? 0) <= round;
	const later = (what: string, rounds: number) => backoff.set(what, round + rounds);
	return async (n) => {
		round++;
		if (!(await wanted(n))) {
			if (n.isOnline()) { await n.act("emote macht für heute Schluss."); await n.setOnline(false); }
			await n.sleep(n.pace(10 * 60_000, 20_000));
			return;
		}
		if (!n.isOnline()) await n.setOnline(true);
		const l = await look(n);
		if (!l) { await n.sleep(1000); return; }
		const w = n.world, me = l.me, homes = n.def.home ?? [n.def.room];
		if (!homes.includes(me.room)) { await travel(n, l, n.def.room); await n.sleep(await rest(n, me.room)); return; }
		await act(n, l, w, homes);
		await n.sleep(await rest(n, me.room));
	};

	/** One step: the first thing that needs doing. */
	async function act(n: Npc, l: Look, w: WorldDef, homes: string[]): Promise<void> {
		const me = l.me, now = (await clockOf(n.space).now()) ?? 0;
		const g = w.garden;
		// the fire first: when it burns low, wood carried goes into it
		const fire = w.beacons.find((b) => b.beaconId === n.def.beacon);
		const fuels = Object.keys(w.fire.fuel), fuel = l.pack.filter((i) => fuels.includes(i.proto));
		if (fire && fuel.length) {
			const f = await flameOf(n.space, fire.beaconId), piece = Math.min(...Object.values(w.fire.fuel)) * clockOf(n.space).patience();
			if (!f || f.until - now < piece * 2) {
				if (!(await travel(n, l, fire.room))) return;
				if (distToArea(me, fire) <= FEED_FIRE) await n.act(`put ${fuel[0]!.name} in ${fire.aliases[0] ?? "feuer"}`);
				else await nextTo(n, l, fire);
				return;
			}
		}
		if (await festive(n, l, w, homes)) return;
		// a figure eats like anyone: sated it rests less
		const meal = l.pack.find((i) => w.food?.foods[i.proto]);
		if (meal && may("essen")) { later("essen", 40); await n.act(`iss ${meal.name}`); return; }
		const rested = await peek(n.space, { type: "WorkRest", fields: { charId: me.charId } }).then((e) => (e ? fieldsOf<WorkRestFields>(e).untilWorldMs : 0)).catch(() => 0);
		const tired = rested > now;
		const sites = homes.length ? (await n.space.readAll({ type: "Site" })).map((e) => fieldsOf<SiteFields>(e)).filter((s) => homes.includes(s.room)) : [];
		const own = sites.find((s) => s.accountId === me.charId);
		// what it staked out on a path before the paths were closed to building goes: it builds again elsewhere
		const astray = [own, ...(await n.space.readAll({ type: "Building", fields: { accountId: me.charId } })).map((e) => fieldsOf<BuildingFields>(e))].find((r) => r && onPath(w, r));
		if (astray) { if (!(await besideOf(n, l, astray, BESIDE))) await n.act(`abriss ${astray === own ? "baustelle" : astray.name}`); return; }
		// its own site: deliver what it carries of what is missing, then work; what is missing it gathers below
		if (own && (await atSite(n, l, own, tired))) return;
		// what is paid for at the sites of others: there it stays until the work is done
		const wages = sites.length ? (await n.space.readAll({ type: "SiteOrder" })).map((e) => fieldsOf<SiteOrderFields>(e)).filter((o) => !o.proto) : [];
		if (await job(n, l, sites.filter((s) => s !== own && wages.some((o) => o.buildId === s.buildId)), tired)) return;
		// the sites of others on its island: bring what they need, lend a hand now and then, and when it has come for that
		for (const s of sites.filter((x) => x !== own)) if (await atSite(n, l, s, tired || (round % 3 !== 0 && !(s.room === me.room && distTo(me, s) <= SITE_REACH)))) return;

		const buildings = (await n.space.readAll({ type: "Building" })).map((e) => fieldsOf<BuildingFields>(e)).filter((b) => b.accountId === me.charId);
		// repairs: what it built and that will not stand two more days
		for (const b of buildings) {
			const cost = w.building?.plans.find((p) => p.key === b.plan)?.repair ?? [];
			if (b.untilWorldMs - ((await clockOf(n.space).decayNow()) ?? 0) > 2 * 24 * 3600_000 || !cost.every((r) => count(l, r.proto) >= r.count)) continue;
			if (!(await besideOf(n, l, b, BESIDE))) await n.act(`repariere ${b.name}`);
			return;
		}
		// the beds: harvest, weed, water, plant
		const beds = g ? (await n.space.readAll({ type: "Bed" })).map((e) => fieldsOf<BedFields>(e)).filter((b) => b.accountId === me.charId) : [];
		for (const b of beds) if (await tend(n, l, b, buildings, now)) return;

		// a plan of its own when it has none going: the hut, then the rain barrel (the server refuses without light)
		const has = (plan: string) => buildings.some((b) => b.plan === plan);
		if (!own) for (const plan of PLANS) {
			if (has(plan) || !may(plan) || !w.building?.plans.some((p) => p.key === plan)) continue;
			if (!homes.includes(me.room) || !w.beacons.some((b) => b.covers.includes(me.room))) continue;
			const def = w.building.plans.find((p) => p.key === plan)!, at = await freeGround(n, me.room, def.w, def.h);
			later(plan, 20); // seen again in twenty rounds: built, staked or refused
			if (at) { await n.act(`bau ${def.name.toLowerCase()} ${at.x} ${at.y}`); return; }
			continue;
		}
		if (!own && PLANS.every(has) && (await road(n, l, w, homes))) return;
		// three huts of two owners in its room and no settlement yet: it founds one, named after the place
		if (has("huette") && w.settlement && may("siedlung")) {
			later("siedlung", 40);
			const hut = buildings.find((b) => b.plan === "huette")!;
			const huts = (await n.space.readAll({ type: "Building", fields: { room: hut.room, plan: w.settlement.plan } })).map((e) => fieldsOf<BuildingFields>(e));
			if (me.room === hut.room && enoughHuts(w, huts) && !(await settlementIn(n.space, hut.room))) { await n.act(`siedlung gründen ${w.rooms.find((r) => r.roomId === hut.room)?.name ?? me.name}`); return; }
		}
		// a spade and up to its beds
		if (g && beds.length < (w.settlers?.maxBeds ?? 1) && has("huette")) {
			if (!count(l, g.spade)) { if (await craft(n, l, w, g.spade)) return; }
			else if (may("beet")) {
				later("beet", 15);
				const at = await freeGround(n, me.room, g.bed.w, g.bed.h);
				if (at) { await n.act(`umgraben ${at.x} ${at.y}`); return; }
			}
		}
		// rope from kelp when it has kelp to spare
		if (count(l, "tang") >= 3 && count(l, "tangseil") < 2) { await n.act("craft tangseil"); return; }
		// what it does not need goes to the market of its island, when it has one; what it lacks for a site it buys there
		const roadNeeds = w.cart?.route ? [{ proto: w.cart.route.stone }, { proto: w.cart.route.woodProto }] : [];
		const heap = l.pack.filter((i) => !RAW.includes(i.proto) && !roadNeeds.some((x) => x.proto === i.proto) && i.proto !== "tangseil" && i.proto !== g?.spade && i.proto !== g?.can && i.proto !== w.cart?.proto && i.proto !== w.currency && n.world.prototypes.find((p) => p.key === i.proto)?.typeclass !== "Seed");
		if (await haul(n, l, w, homes, heap)) return;
		if (await trade(n, l, w, homes, heap, own)) return;
		// the hut's chest takes what piles up
		const hut = buildings.find((b) => b.plan === "huette");
		if (hut && heap.length > 6 && may("chest")) { later("chest", 10); if (!(await besideOf(n, l, hut, BESIDE))) await n.act(`verstaue alle ${heap[0]!.name}`); return; }
		// gather: what lies on the beaches of its rooms, moving on to the next room when nothing is left here
		// and what a site of its island lacks beyond that, stone for a road
		const building = (await n.space.readAll({ type: "Route" })).map((e) => fieldsOf<RouteFields>(e)).filter((r) => r.state === "build" && r.rooms.some((x) => homes.includes(x)));
		const short = [...sites, ...building].flatMap((s) => s.needs.filter((x) => x.have < x.count && !RAW.includes(x.proto)).map((x) => x.proto));
		if (await gather(n, l, [...RAW.filter((p) => count(l, p) < RAW_MAX), ...short])) return;
		homeAt = (homeAt + 1) % homes.length;
		if (homes.length > 1 && round % 4 === 0) await travel(n, l, homes[homeAt]!);
	}

	/** A village joins its rooms by road (engine/commands/road.ts): it helps build a road of its home that is being built
	 *  (delivers what it carries of what is missing, else works), and plans one to the first room of its home no road
	 *  joins yet. It never votes: the settlers who are people decide. False when there is nothing to do. */
	async function road(n: Npc, l: Look, w: WorldDef, homes: string[]): Promise<boolean> {
		const def = w.cart?.route;
		if (!def || !may("road")) return false;
		if ((await epochOf(n.space, w.rooms.find((r) => r.roomId === l.me.room)?.island)) < def.epoch) { later("road", 30); return false; }
		const routes = (await n.space.readAll({ type: "Route" })).map((e) => fieldsOf<RouteFields>(e)).filter((r) => r.rooms.every((x) => homes.includes(x)));
		const open = routes.find((r) => r.state === "build");
		if (open) {
			const give = open.needs.find((x) => x.have < x.count && count(l, x.proto) > 0);
			if (!give && open.work >= open.workNeed) return false; // what it lacks it gathers below
			const cell = open.cells.find((c) => c.room === l.me.room) ?? open.cells[0]!;
			if (await besideOf(n, l, { room: cell.room, x: cell.x, y: cell.y, w: 1, h: 1 }, SITE_REACH)) return true;
			later("road", 2);
			await n.act(give ? `liefere ${give.name} an die straße` : "arbeite an der straße");
			return true;
		}
		const pair = (a: string, b: string) => [a, b].sort().join("|");
		const exit = routes.some((r) => r.state === "vote") ? undefined : w.exits.find((e) => homes.includes(e.room) && homes.includes(e.destination) && !routes.some((r) => r.pair === pair(e.room, e.destination)));
		if (!exit) { later("road", 30); return false; }
		if (!(await travel(n, l, exit.room))) return true;
		later("road", 20); // refused (something in the way, too young an island): tried again later
		await n.act(`straße plane ${w.rooms.find((r) => r.roomId === exit.destination)?.name ?? exit.destination}`);
		return true;
	}

	/** A cart to the market: with CART_FROM things to sell and a road from here to its island's market, it sets its cart down,
	 *  loads the heap, sends the cart off and goes on with its day; a cart that has arrived with cargo it walks to, unloads
	 *  and, empty at the market, takes along again. One command a round. False when there is nothing to do. */
	async function haul(n: Npc, l: Look, w: WorldDef, homes: string[], heap: Look["pack"]): Promise<boolean> {
		const d = w.cart, market = homes.find((r) => w.market.rooms.includes(r));
		if (!d || !market) return false;
		const mine = (await n.space.readAll({ type: "Cart" })).map((e) => fieldsOf<CartFields>(e)).find((c) => c.accountId === l.me.charId);
		const at = (c: CartFields) => ({ x: c.x, y: c.y, w: 1, h: 1 });
		if (mine?.path.length) return false; // under way: its day goes on
		if (mine) {
			const cargo = await n.space.count({ type: "Item", fields: { location: mine.cartId } });
			const loading = mine.room === l.me.room && mine.room !== market && cargo < d.capacity && heap.length > 0 && may("karren");
			if (!cargo && !loading) {
				// empty where it stands: it takes it along (at the market after unloading, or a load it gave up on)
				if (!(await travel(n, l, mine.room))) return true;
				if (!(await besideOf(n, l, { ...at(mine), room: mine.room }, BESIDE))) await n.act("karren nimm");
				return true;
			}
			if (mine.room !== l.me.room) { await travel(n, l, mine.room); return true; }
			if (await besideOf(n, l, { ...at(mine), room: mine.room }, BESIDE)) return true;
			if (mine.room === market) { await n.act("karren entlade"); later("karren", 30); return true; }
			if (loading) { await n.act(`karren lade ${heap[0]!.name}`); return true; }
			// a road that fell since it set the cart down: it takes the load back
			if (!roadPath(await roadLinks(n.space, w), mine.room, market)) { await n.act("karren entlade"); later("karren", 20); return true; }
			await n.act(`karren fahre ${market}`);
			return true;
		}
		// the unsold rest comes home in the pack: no new load for a while after one went
		if (heap.length < CART_FROM || l.me.room === market || !may("karren") || !l.pack.some((i) => i.proto === d.proto)) return false;
		if (!roadPath(await roadLinks(n.space, w), l.me.room, market)) { later("karren", 20); return false; }
		await n.act("karren stelle");
		return true;
	}

	/** At the island's market: one thing it does not need on the board, or the first thing its site lacks off it. */
	async function trade(n: Npc, l: Look, w: WorldDef, homes: string[], heap: Look["pack"], site: SiteFields | undefined): Promise<boolean> {
		const market = homes.find((r) => w.market.rooms.includes(r));
		if (!market || !may("market")) return false;
		const coins = count(l, w.currency), lacks = site?.needs.filter((x) => x.have < x.count && !count(l, x.proto)).map((x) => x.name) ?? [];
		if (heap.length < 2 && !(coins && lacks.length)) return false;
		if (!(await travel(n, l, market))) return true;
		later("market", 12);
		const board = (await n.space.readAll({ type: "Listing", fields: { room: market } })).map((e) => fieldsOf<ListingFields>(e)).sort((a, b) => a.at - b.at || a.listingId.localeCompare(b.listingId));
		const i = board.findIndex((x) => x.seller !== l.me.charId && x.price <= coins && lacks.includes(x.itemName));
		if (i >= 0) { await n.act(`market kaufe ${i + 1}`); return true; }
		if (heap.length >= 2 && board.filter((x) => x.seller === l.me.charId).length < 3) { await n.act(`market biete ${heap[0]!.name} für ${askingPrice(w, market, heap[0]!.proto)}`); return true; }
		return false;
	}

	/** At a site (its own or another's): deliver what it carries of what is missing, or work (`noWork`: not this round). */
	async function atSite(n: Npc, l: Look, s: SiteFields, noWork: boolean): Promise<boolean> {
		const give = s.needs.find((x) => x.have < x.count && count(l, x.proto) > 0);
		const work = !noWork && s.work < s.workNeed;
		if (!give && !work) {
			// its own: make what is missing from what it has (rope from kelp), else gather below
			if (s.accountId === l.me.charId) { const rope = s.needs.find((x) => x.proto === "tangseil" && x.have < x.count); if (rope && count(l, "tang") >= 3) { await n.act("craft tangseil"); return true; } }
			return false;
		}
		if (await besideOf(n, l, s, SITE_REACH)) return true;
		await n.act(give ? `liefere ${give.name}` : "arbeite");
		return true;
	}

	/** Makes a thing by its recipe, or gathers what it needs: false when it neither can nor finds anything. */
	async function craft(n: Npc, l: Look, w: WorldDef, proto: string): Promise<boolean> {
		const r = w.recipes.find((x) => x.makes === proto);
		if (!r) return false;
		const lack = r.needs.find((x) => count(l, x.proto) < x.count);
		if (!lack) { await n.act(`craft ${r.key}`); return true; }
		if (lack.proto === "tangseil" && count(l, "tang") >= 3) { await n.act("craft tangseil"); return true; }
		return gather(n, l, [lack.proto, ...(lack.proto === "tangseil" ? ["tang"] : [])]);
	}

	/** A festival at home: it shows what it carries; a park at home it tends now and then. True when it did something. */
	async function festive(n: Npc, l: Look, w: WorldDef, homes: string[]): Promise<boolean> {
		const d = w.festival;
		if (!d) return false;
		const parks = (await n.space.readAll({ type: "Building", fields: { plan: d.plan } })).map((e) => fieldsOf<BuildingFields>(e)).filter((b) => homes.includes(b.room));
		for (const park of parks) {
			const room = park.room, show = await peek(n.space, { type: "Show", fields: { room } }).then((e) => e && fieldsOf<ShowFields>(e)).catch(() => null);
			const flower = l.pack.find((i) => flowers(w).includes(i.proto));
			if (show && may(`fest-${show.showId}`)) {
				const thing = show.kind === "blumen" ? flower : l.pack.find((i) => crops(w).includes(i.proto));
				if (thing) {
					if (!(await travel(n, l, room))) return true;
					if (!(await besideOf(n, l, park, BESIDE))) { await n.act(`zeige ${thing.name}`); if (show.kind === "blumen") later(`fest-${show.showId}`, 100_000); }
					return true;
				}
			}
			if (flower && may("pflege")) {
				if (!(await travel(n, l, room))) return true;
				if (!(await besideOf(n, l, park, BESIDE))) { await n.act("pflege"); later("pflege", 60); }
				return true;
			}
		}
		return false;
	}

	/** Tends a bed of its own: harvest, weed, water (a can from its barrel), plant a seed it carries, look for seeds. */
	async function tend(n: Npc, l: Look, b: BedFields, buildings: BuildingFields[], now: number): Promise<boolean> {
		const g = n.world.garden!;
		const near = async (line: string) => { if (!(await besideOf(n, l, b, BESIDE))) await n.act(line); return true; };
		if (b.plants.some((p) => p.stage === 2)) return near("ernte");
		if (b.weedy || b.plants.some((p) => p.stage === 3)) return near("jäte");
		const growing = b.plants.some((p) => p.stage < 2);
		if (growing && now - b.wateredWorldMs > g.thirstWorldMs * 0.6 * clockOf(n.space).patience()) {
			if (count(l, g.can)) return near("gieße");
			const barrel = buildings.find((x) => x.plan === g.barrel);
			if (barrel && may("schoepfe")) { later("schoepfe", 6); if (!(await besideOf(n, l, barrel, BESIDE))) await n.act("schöpfe"); return true; }
		}
		const seed = l.pack.find((i) => g.sorts.some((s) => s.seed === i.proto && (b.kind !== "zier" || s.kind === "zier")));
		if (b.plants.length < bedCapacity(b)) {
			if (seed) return near(`pflanze ${seed.name}`);
			if (may("samen")) { later("samen", 8); await n.act("sammle samen"); return true; }
		}
		return false;
	}
}

/** Sites of the NPC's rooms that pay for something. Half of a site at most comes from NPCs (build.ts credit): a site that
 *  has had that is left out, and a site refused otherwise (a closed settlement) is tried again only after a while. */
async function paidJobs(n: Npc, homes: string[], tried: Map<string, number>, turn: number): Promise<Array<{ o: SiteOrderFields; s: SiteFields }>> {
	const orders = (await n.space.readAll({ type: "SiteOrder" })).map((e) => fieldsOf<SiteOrderFields>(e)).filter((o) => homes.includes(o.room) && (tried.get(o.orderId) ?? 0) <= turn);
	if (!orders.length) return [];
	const sites = new Map((await n.space.readAll({ type: "Site" })).map((e) => fieldsOf<SiteFields>(e)).map((s) => [s.buildId, s]));
	const open = (s: SiteFields) => s.other < Math.floor((s.needs.reduce((a, x) => a + x.count, 0) + s.workNeed) / 2);
	return orders.flatMap((o) => { const s = sites.get(o.buildId); return s && open(s) ? [{ o, s }] : []; });
}

/** One step towards a site that pays for what the NPC carries: false when there is none. */
export function deliverer(): (n: Npc, l: Look, homes: string[]) => Promise<boolean> {
	const tried = new Map<string, number>();
	let turn = 0;
	return async (n, l, homes) => {
		turn++;
		const job = (await paidJobs(n, homes, tried, turn)).find(({ o }) => o.proto && count(l, o.proto));
		if (!job) return false;
		if (await besideOf(n, l, job.s, BESIDE)) return true;
		tried.set(job.o.orderId, turn + 10);
		await n.act(`liefere ${Math.min(job.o.left, count(l, job.o.proto))} ${job.o.name}`);
		return true;
	};
}

/** The day labourer: waits in its rooms until a site of its island pays for work or goods, works there (the rest after work holds for
 *  it too), and gathers what is ordered and lies about. Nothing happens without a wage. */
function bauhelfer(): Script {
	const carry = deliverer(), job = hired();
	let home = 0;
	return async (n) => {
		const l = await look(n);
		if (!l) { await n.sleep(1000); return; }
		const homes = n.def.home ?? [n.def.room], islands = new Set(n.world.rooms.filter((r) => homes.includes(r.roomId)).map((r) => r.island)), reach = n.world.rooms.filter((r) => homes.includes(r.roomId) || (r.island && islands.has(r.island))).map((r) => r.roomId);
		const jobs = await paidJobs(n, reach, new Map(), 0);
		if (!(await carry(n, l, reach))) {
			const now = (await clockOf(n.space).now()) ?? 0;
			const rest0 = (await n.space.readAll({ type: "WorkRest", fields: { charId: l.me.charId } })).map((e) => fieldsOf<WorkRestFields>(e))[0];
			if (await job(n, l, jobs.filter(({ o }) => !o.proto).map(({ s }) => s), !!rest0 && rest0.untilWorldMs > now)) { /* at work */ }
			else if (jobs.some(({ o }) => o.proto)) {
				if (!(await gather(n, l, jobs.map(({ o }) => o.proto)))) { home = (home + 1) % homes.length; await travel(n, l, homes[home]!); }
			}
			else if (!homes.includes(l.me.room)) await travel(n, l, homes[home]!);
		}
		await n.sleep(await rest(n, l.me.room));
	};
}

/** How many buildings bring one more villager (docs/siedeln.en.md "Wenige Spieler"). */
const PER_VILLAGER = 5;
/** The room of a settlement in the NPC's rooms that has enough buildings for it, if any. */
async function villageOf(n: Npc, homes: string[]): Promise<string | undefined> {
	for (const e of await n.space.readAll({ type: "Settlement" })) {
		const room = String(e.fields.room);
		if (homes.includes(room) && (await n.space.count({ type: "Building", fields: { room } })) >= PER_VILLAGER * (n.def.villager ?? 1)) return room;
	}
	return undefined;
}

/** The villager: dozes until its settlement has grown enough, then lives on its square: it puts wood on the fire when it
 *  burns low, waters the community beds and chats. It owns nothing and builds nothing. */
function dorfbewohner(): Script {
	const talk = social();
	let round = 0;
	return async (n) => {
		round++;
		const homes = n.def.home ?? [n.def.room], room = await villageOf(n, homes);
		if (!room) {
			if (n.isOnline()) { await n.act("emote zieht sich zurück."); await n.setOnline(false); }
			await n.sleep(n.pace(60_000, 5_000));
			return;
		}
		if (!n.isOnline()) { await n.setOnline(true); await n.act("emote zieht ins Dorf."); }
		const l = await look(n);
		if (!l) { await n.sleep(1000); return; }
		if (!(await talk(n, l)) && !(await chores(n, l, room)) && round % 6 === 0) await n.act(`say ${n.def.lines?.[round % (n.def.lines.length || 1)] ?? "Schön, wie das Dorf wächst."}`);
		await n.sleep(await rest(n, l.me.room));
	};
	async function chores(n: Npc, l: Look, room: string): Promise<boolean> {
		const w = n.world, now = (await clockOf(n.space).now()) ?? 0, fire = w.beacons.find((b) => b.beaconId === n.def.beacon);
		const fuels = Object.keys(w.fire.fuel), fuel = l.pack.find((i) => fuels.includes(i.proto));
		if (fire) {
			const f = await flameOf(n.space, fire.beaconId), piece = Math.min(...Object.values(w.fire.fuel)) * clockOf(n.space).patience();
			if (!f || f.until - now < piece * 2) {
				if (!fuel) { if (await gather(n, l, fuels)) return true; }
				else {
					if (!(await travel(n, l, fire.room))) return true;
					if (distToArea(l.me, fire) <= FEED_FIRE) await n.act(`put ${fuel.name} in ${fire.aliases[0] ?? "feuer"}`);
					else await nextTo(n, l, fire);
					return true;
				}
			}
		}
		if (!(await travel(n, l, room))) return true;
		const g = w.garden;
		if (!g) return false;
		const dry = (await n.space.readAll({ type: "Bed", fields: { room, kind: "gemein" } })).map((e) => fieldsOf<BedFields>(e)).find((b) => b.plants.some((p) => p.stage < 2) && now - b.wateredWorldMs > g.thirstWorldMs * 0.6 * clockOf(n.space).patience());
		if (!dry) return false;
		if (count(l, g.can)) { if (!(await besideOf(n, l, dry, BESIDE))) await n.act("gieße"); return true; }
		// a can from a barrel of the village; an empty one leaves the bed for the next round
		const barrel = (await n.space.readAll({ type: "Building", fields: { room, plan: g.barrel } })).map((e) => fieldsOf<BuildingFields>(e))[0];
		if (!barrel) return false;
		if (!(await besideOf(n, l, barrel, BESIDE))) await n.act("schöpfe");
		return true;
	}
}

export const SETTLER_SCRIPTS: Record<string, () => Script> = { siedler, bauhelfer, dorfbewohner };
