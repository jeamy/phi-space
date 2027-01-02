// The people of the archipelago (docs/welt.en.md): script NPCs that gather, keep fires, craft, trade and talk. They act
// only by typing the commands a player types (npc.act → an intent the world worker runs), so every exchange of theirs is
// a player's exchange, in one transaction, nothing lost or doubled (Phase 4). No model calls. A round looks at the world
// once, types at most one or two commands and rests a few game seconds; the world worker refuses what has become
// impossible meanwhile (someone was faster), and the next round looks again.
//
//   sammler     gathers what washes up in its home rooms and sells it at its market
//   huter       keeps its island's fire burning; gathers or buys wood for it
//   haendler    travels between the markets of its route; buys cheap, sells dear
//   handwerker  gathers and buys the inputs of its recipes, crafts, sells what it made
//   plauderer   walks about, tells what it knows: prices, fires, orders, stories, now and then on the harbour channel
//   bauhelfer   (settlers.ts) works and fetches for a wage at sites of its rooms; a sammler brings what such a site pays for
//   gaertnerin  looks for seeds in the wild flora of its rooms like anyone (once a world hour), sells them at its market
//               and buys flowers and vegetables there; its search orders hang on the board (world orders)
//
// All of them answer trade offers by their price list, tell people who speak to them what they buy and sell, and the
// traders and keepers offer people coins for what they want.
import { randomInt } from "node:crypto";
import { cellKey, claimedIn, freeCellNear } from "../engine/occupancy.ts";
import { clockOf } from "../engine/clockcache.ts";
import { counted, lotAsk, stockPrices } from "../engine/commands/trade.ts";
import { stem } from "../engine/context.ts";
import { flameOf } from "../engine/fire.ts";
import { baysOf, linerOf, shipComes } from "../engine/liner.ts";
import { trainIn } from "../engine/rail.ts";
import { regionOfRoom } from "../engine/regions.ts";
import { wayTo, type WorldDef } from "../engine/world.ts";
import { fieldsOf, type BuildingFields, type CharacterFields, type ItemFields, type ListingFields, type MsgFields, type OfferFields, type OrderFields, type WantedFields } from "../model.ts";
import { deliverer } from "./settlers.ts";
import { byPerson, humansIn, newHeard, self, type Npc, type Script } from "./scripts.ts";
import { SAY_MAX, sayParts } from "./say-parts.ts";
import { besideArea, distToArea, wanderBounds, type Area } from "../../shared/grid.ts";
import { BESIDE, FEED_FIRE, NPC_WANDER_X, NPC_WANDER_Y, onRing, REACH_POINT } from "../../shared/rules.ts";

/** One round of a trader or a worker: every look is several calls to the space (each a transaction), and players do not
 *  wait on a trader as they do on the keeper, so the rounds are not short. */
const round = (n: Npc) => n.pace(8_000, 200);
/** How long a round rests: at the pace above while a person is on the NPC's island (someone could see it), almost four
 *  times longer while nobody is: the island goes on, with a fraction of the calls to the space (every call costs the
 *  space time in proportion to all it holds, so idle islands must not keep it busy). */
export async function rest(n: Npc, room: string): Promise<number> {
	const island = (r: unknown) => n.world.rooms.find((x) => x.roomId === r)?.island;
	const live = new Set((await n.space.readAll({ type: "Session" })).map((e) => String(e.fields.charId)).filter((id) => !id.startsWith("npc-")));
	if (live.size && (await n.space.readAll({ type: "Character" })).some((e) => live.has(String(e.fields.charId)) && island(e.fields.room) === island(room))) return round(n);
	return n.pace(30_000, 800);
}
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const pick = <T>(xs: T[]): T | undefined => xs[randomInt(0, Math.max(1, xs.length))];

/** What the NPC sees this round: itself, its pack and what lies in its room. */
export type Look = { me: CharacterFields; pack: ItemFields[]; ground: ItemFields[]; /** its own lots on market boards, by proto: they are its stock too */ listed?: Record<string, number> };
export async function look(n: Npc): Promise<Look | null> {
	const me = await self(n);
	// a figure aboard the large ship does nothing until it lands (engine/commands/passage.ts)
	if (!me || me.aboard) return null;
	const pack = (await n.space.readAll({ type: "Item", fields: { location: me.charId } })).map((e) => fieldsOf<ItemFields>(e));
	const ground = (await n.space.readAll({ type: "Item", fields: { location: me.room } })).map((e) => fieldsOf<ItemFields>(e));
	const listed: Record<string, number> = {};
	for (const x of (await n.space.readAll({ type: "Listing", fields: { seller: me.charId } })).map((e) => fieldsOf<ListingFields>(e))) {
		const p = protoOf(n.world, x.itemName);
		if (p) listed[p] = (listed[p] ?? 0) + (x.count ?? 1);
	}
	return { me, pack, ground, listed };
}

/** Its prices `[buy, sell]` for `proto`: by its price list, and with what it carries (`l`) by its stock (stockPrices: less
 *  when it holds much, more when it runs short; it keeps as a rule what it starts with, else 2). */
const pricesOf = (n: Npc, proto: string, l?: Look): [number, number] => {
	const base = n.def.prices?.[proto] ?? [0, 0];
	if (!l) return [base[0], base[1]];
	const keep = n.def.carry?.find((c) => c.proto === proto)?.count ?? 2;
	return stockPrices(base, l.pack.filter((i) => i.proto === proto).length + (l.listed?.[proto] ?? 0), keep);
};
const buyPrice = (n: Npc, proto: string, l?: Look) => (proto === n.world.currency ? 1 : pricesOf(n, proto, l)[0]);
/** What it pays for a lot of `count` of `proto` at once: each piece at the price its stock would have with the ones
 *  before it in hand (stockPrices), so a big lot gets less per piece, as a full shelf of the department store does. */
const lotBid = (n: Npc, proto: string, l: Look, count: number): number => {
	if (proto === n.world.currency) return count;
	const base = n.def.prices?.[proto] ?? [0, 0], keep = n.def.carry?.find((c) => c.proto === proto)?.count ?? 2;
	const stock = l.pack.filter((i) => i.proto === proto).length + (l.listed?.[proto] ?? 0);
	let sum = 0;
	for (let i = 0; i < count; i++) sum += stockPrices(base, stock + i, keep)[0];
	return sum;
};
const sellPrice = (n: Npc, proto: string, l?: Look) => (proto === n.world.currency ? 1 : pricesOf(n, proto, l)[1]);
const coinsOf = (n: Npc, l: Look) => l.pack.filter((i) => i.proto === n.world.currency);
const protoName = (w: WorldDef, proto: string) => w.prototypes.find((p) => p.key === proto)?.name ?? proto;
/** The prototype a player means by a name ("münze", "holz", "Treibholz", also another form: "münzen", "muscheln"). */
const protoOf = (w: WorldDef, name: string) => {
	const n = name.trim().toLowerCase();
	const all = (p: WorldDef["prototypes"][number]) => [p.key, p.name.toLowerCase(), ...p.aliases];
	return (w.prototypes.find((p) => p.name.toLowerCase() === n) ?? w.prototypes.find((p) => all(p).includes(n)) ?? w.prototypes.find((p) => all(p).some((s) => stem(s) === stem(n))))?.key;
};
const roomName = (w: WorldDef, roomId: string) => w.rooms.find((r) => r.roomId === roomId)?.name ?? roomId;
const islandOf = (w: WorldDef, roomId: string) => w.rooms.find((r) => r.roomId === roomId)?.island ?? w.title;


/** One step of the way to `room`: true when the NPC is there already. */
export async function travel(n: Npc, l: Look, room: string): Promise<boolean> {
	if (l.me.room === room) return true;
	if ((await byShip(n, l, room)) || (await byTrain(n, l, room))) return false;
	const exit = wayTo(n.world, l.me.room, room);
	if (exit) await n.act(`go ${exit}`);
	return !exit;
}

/** Rooms the large ship must save on foot (with the ferries) before a figure pays for it, and the coins it keeps beyond the fare. */
const SHIP_SAVES = 2, SHIP_PURSE = 3;

/** The large ship on a way to another island: standing in its island's bay while the ship lies there, with the fare and a
 *  purse to spare, it boards for the bay of the target's island when that saves SHIP_SAVES rooms. It never waits for the
 *  ship: the ferries go any time. True when it did something. */
async function byShip(n: Npc, l: Look, room: string): Promise<boolean> {
	const d = n.world.liner, island = (r: string) => n.world.rooms.find((x) => x.roomId === r)?.island;
	if (!d || island(l.me.room) === island(room) || coinsOf(n, l).length < d.fare + SHIP_PURSE) return false;
	const bays = baysOf(n.world.rooms), to = island(room), bay = to ? bays.get(to) : undefined;
	if (!bay || bays.get(island(l.me.room) ?? "")?.roomId !== l.me.room) return false;
	const tried = boarding.get(n);
	if (tried && tried.room !== l.me.room) boarding.delete(n);
	if (tried?.room === l.me.room && tried.times >= 2) return false;
	const t = linerOf(n.world), here = t?.stops.findIndex((x) => x.room === l.me.room) ?? -1;
	// the ship takes it only where and while it lies in this bay
	if (!t || here < 0 || shipComes(t, (await clockOf(n.space).now()) ?? 0, here) || hops(n.world, bay.roomId, room) + SHIP_SAVES > hops(n.world, l.me.room, room)) return false;
	boarding.set(n, { room: l.me.room, times: (boarding.get(n)?.times ?? 0) + 1 });
	await n.act(`einschiffen ${to}`);
	return true;
}

/** Rooms on foot from which a figure rather takes the train. */
const TRAIN_FROM = 2;

/** Rooms on the shortest way over the exits, or Infinity. */
function hops(w: WorldDef, from: string, to: string): number {
	let at = from, k = 0;
	while (at !== to) {
		const name = wayTo(w, at, to), e = name ? w.exits.find((x) => x.room === at && x.name === name) : undefined;
		if (!e || ++k > w.rooms.length) return Infinity;
		at = e.destination;
	}
	return k;
}

/** The island railway on a long way: with a station here and one in `room`, the fare in its pack and at least TRAIN_FROM
 *  rooms to walk, it steps beside the station and rides. True when it did something. */
async function byTrain(n: Npc, l: Look, room: string): Promise<boolean> {
	const d = n.world.rail, island = (r: string) => n.world.rooms.find((x) => x.roomId === r)?.island;
	const tried = boarding.get(n);
	if (tried && tried.room !== l.me.room) boarding.delete(n);
	// a ride refused twice in this room (a station that fell, a full platform): it walks from here
	if (!d || (tried?.room === l.me.room && tried.times >= 2) || island(l.me.room) !== island(room) || coinsOf(n, l).length < d.fare || hops(n.world, l.me.room, room) < TRAIN_FROM) return false;
	// it never waits for the train: on foot instead
	if (trainIn((await clockOf(n.space).now()) ?? 0, d.everyWorldMs)) return false;
	const station = (r: string) => n.space.readAll({ type: "Building", fields: { plan: d.plan, room: r } }).then((xs) => xs.map((e) => fieldsOf<BuildingFields>(e))[0]);
	const here = await station(l.me.room);
	if (!here || !(await station(room))) return false;
	if (await stepBeside(n, l, here, BESIDE)) return true;
	boarding.set(n, { room: l.me.room, times: (boarding.get(n)?.times ?? 0) + 1 });
	await n.act(`zug ${n.world.rooms.find((x) => x.roomId === room)?.name ?? room}`);
	return true;
}
/** Where a figure last typed `zug` or `einschiffen` and how often: one that is still there did not ride. */
const boarding = new WeakMap<Npc, { room: string; times: number }>();

type Rect = { x: number; y: number; w: number; h: number };
/** Cells from `p` to the nearest cell of `r` (0 inside it). */
export const distTo = (p: { x: number; y: number }, r: Rect) => Math.max(Math.max(r.x - p.x, 0, p.x - (r.x + r.w - 1)), Math.max(r.y - p.y, 0, p.y - (r.y + r.h - 1)));

/** In its room, walks to a free cell right beside `r` (a building, a site, a bed): false when it stands within `reach`
 *  of it already (or finds no free cell). */
export async function stepBeside(n: Npc, l: Look, r: Rect, reach: number): Promise<boolean> {
	if (distTo(l.me, r) <= reach && distTo(l.me, r) > 0) return false;
	const ground = n.world.rooms.find((x) => x.roomId === l.me.room)?.ground ?? [];
	const busy = new Set([...(await n.space.readAll({ type: "Character", fields: { room: l.me.room } })).map((e) => `${e.fields.x},${e.fields.y}`), ...(await claimedIn(n.space, l.me.room)).keys()]);
	for (let y = r.y - 1; y <= r.y + r.h; y++) for (let x = r.x - 1; x <= r.x + r.w; x++) {
		if (!onRing(distTo({ x, y }, r)) || busy.has(`${x},${y}`) || !",.:".includes(ground[y]?.[x] ?? "~")) continue;
		await n.act(`move ${x} ${y}`);
		return true;
	}
	return false;
}

/** Picks up the nearest thing of `protos` lying here (walks to it first): true when it did something. A thing under a building or a bed
 *  (a flood or a newer world laid it there) is picked up from beside it; one out of reach from everywhere is left alone, for the walk to
 *  it is refused again and again, and the keeper who tries lets its fire go out (big, 2027-01-02). */
export async function gather(n: Npc, l: Look, protos: string[]): Promise<boolean> {
	const d = (i: ItemFields) => Math.max(Math.abs(i.x - l.me.x), Math.abs(i.y - l.me.y));
	const things = l.ground.filter((i) => protos.includes(i.proto)).sort((a, b) => d(a) - d(b));
	if (!things.length) return false;
	if (d(things[0]!) <= REACH_POINT) { await n.act(`get ${things[0]!.name}`); return true; }
	const claimed = await claimedIn(n.space, l.me.room);
	let busy: Set<string> | undefined;
	for (const t of things) {
		let to: { x: number; y: number } | null = t;
		if (claimed.has(cellKey(t))) {
			busy ??= new Set([...claimed.keys(), ...(await n.space.readAll({ type: "Character", fields: { room: l.me.room } })).map((e) => `${e.fields.x},${e.fields.y}`)]);
			to = freeCellNear(n.world, n.world.rooms.find((r) => r.roomId === l.me.room)?.ground ?? [], t, busy, REACH_POINT);
		}
		if (to) { await n.act(`move ${to.x} ${to.y}`); return true; }
	}
	return false;
}

/** At a market: puts one carried thing it sells on the board (at most three of its own hang there). */
async function sell(n: Npc, l: Look, except: string[] = []): Promise<boolean> {
	if (!n.world.market.rooms.includes(l.me.room)) return false;
	const listings = (await n.space.readAll({ type: "Listing", fields: { room: l.me.room } })).map((e) => fieldsOf<ListingFields>(e));
	if (listings.filter((x) => x.seller === l.me.charId).length >= 3) return false;
	const item = l.pack.find((i) => i.proto !== n.world.currency && sellPrice(n, i.proto, l) > 0 && !except.includes(i.proto));
	if (!item) return false;
	await n.act(`market biete ${item.name} für ${sellPrice(n, item.proto, l)}`);
	return true;
}

/** At a market: buys the first thing on the board it pays at least the price for (and has the coins), unless it holds
 *  four of it already. */
async function buy(n: Npc, l: Look, only?: string[]): Promise<boolean> {
	if (!n.world.market.rooms.includes(l.me.room)) return false;
	const listings = (await n.space.readAll({ type: "Listing", fields: { room: l.me.room } })).map((e) => fieldsOf<ListingFields>(e)).sort((a, b) => a.at - b.at || a.listingId.localeCompare(b.listingId));
	const coins = coinsOf(n, l).length;
	const i = listings.findIndex((x) => {
		const p = protoOf(n.world, x.itemName);
		return !!p && x.seller !== l.me.charId && (!only || only.includes(p)) && x.price <= lotBid(n, p, l, x.count ?? 1) && x.price <= coins && l.pack.filter((it) => it.proto === p).length < 4;
	});
	if (i < 0) return false;
	await n.act(`market kaufe ${i + 1}`);
	return true;
}

/** At a market: answers the board's wanted notices of what it sells. One that pays at least its price (for as many as
 *  sought) it delivers if it carries them (a lot of its own on the board it takes back first), taking its price only (the rest goes back to the one who seeks), and otherwise
 *  answers once that it has none now; one that pays less it answers once with its price, so the one who seeks knows.
 *  True when it did something. */
export async function answerWanted(n: Npc, l: Look): Promise<boolean> {
	if (!n.world.market.rooms.includes(l.me.room)) return false;
	const sought = (await n.space.readAll({ type: "Wanted", fields: { room: l.me.room } })).map((e) => fieldsOf<WantedFields>(e)).sort((a, b) => a.at - b.at || a.wantedId.localeCompare(b.wantedId));
	for (const [i, w] of sought.entries()) {
		if (w.buyer === l.me.charId) continue;
		const each = w.proto === n.world.currency ? 0 : sellPrice(n, w.proto, l);
		if (!each) continue;
		const count = w.count ?? 1, ask = lotAsk(n.world, w.proto, pricesOf(n, w.proto, l), count);
		if (w.price >= ask) {
			const carried = l.pack.filter((it) => it.proto === w.proto).length;
			// what it offers on this board counts too: it takes its own lot back (the next round delivers), rather than
			// saying it has none while the board shows it selling one
			if (carried < count) {
				const board = (await n.space.readAll({ type: "Listing", fields: { room: l.me.room } })).map((e) => fieldsOf<ListingFields>(e)).sort((a, b) => a.at - b.at || a.listingId.localeCompare(b.listingId));
				const own = board.findIndex((x) => x.seller === l.me.charId && protoOf(n.world, x.itemName) === w.proto && carried + (x.count ?? 1) >= count);
				if (own >= 0) { await n.act(`market zurück ${own + 1}`); return true; }
			}
			// it would, but has too few: says so once, and delivers when its stock is back (trade.ts restock)
			if (carried < count) {
				if (w.replies?.some((r) => r.charId === l.me.charId && r.ask === 0)) continue;
				await n.act(`market antworte ${i + 1} keins`);
				return true;
			}
			await n.act(`market liefere ${i + 1} für ${ask}`);
			return true;
		}
		if (w.replies?.some((r) => r.charId === l.me.charId)) continue;
		await n.act(`market antworte ${i + 1} ab ${ask}`);
		return true;
	}
	return false;
}

/** Answers the oldest trade offer made to it by its price list: what it gets is worth what it would pay, what it gives
 *  what it asks; coins count one. A gift it takes with thanks. */
async function answerOffers(n: Npc, l: Look): Promise<boolean> {
	const o = (await n.space.readAll({ type: "Offer", fields: { to: l.me.charId } })).map((e) => fieldsOf<OfferFields>(e)).sort((a, b) => a.at - b.at)[0];
	if (!o) return false;
	const gets = (await Promise.all(o.give.map((id) => n.space.readIfExists({ type: "Item", fields: { itemId: id } }, 1_000)))).filter((e) => !!e).map((e) => fieldsOf<ItemFields>(e!));
	if (!o.want.length) {
		await n.act(`accept ${o.fromName}`);
		await n.act(`say Danke, ${o.fromName}! Das kann ich gut brauchen.`);
		return true;
	}
	const kinds = new Map<string, number>();
	for (const i of gets) kinds.set(i.proto, (kinds.get(i.proto) ?? 0) + 1);
	const worth = [...kinds].reduce((s, [p, k]) => s + lotBid(n, p, l, k), 0);
	let asked = 0, missing = "", notMine = "";
	for (const w of o.want) {
		const p = protoOf(n.world, w.name);
		const price = p ? sellPrice(n, p, l) : 0;
		if (!p || (p !== n.world.currency && !price)) { notMine ||= w.name; continue; }
		if (l.pack.filter((i) => i.proto === p).length < w.count) missing ||= protoName(n.world, p);
		asked += p === n.world.currency ? w.count : lotAsk(n.world, p, pricesOf(n, p, l), w.count);
	}
	if (notMine) { await n.act(`decline ${o.fromName}`); await n.act(`say ${o.fromName}, ${notMine} gebe ich nicht her.`); return true; }
	if (missing) { await n.act(`decline ${o.fromName}`); await n.act(`say ${o.fromName}, ${missing} habe ich gerade nicht.`); return true; }
	if (worth >= asked && worth > 0) {
		await n.act(`accept ${o.fromName}`);
		await n.act(`say Abgemacht, ${o.fromName}.`);
		return true;
	}
	await n.act(`decline ${o.fromName}`);
	// coins asked for things given: what they are worth to it; things asked for coins or things: what it asks, and what is offered
	const coinsAsked = o.want.every((x) => protoOf(n.world, x.name) === n.world.currency);
	const fair = !gets.length ? "Davon halte ich nichts"
		: coinsAsked ? `Für ${counted(gets.map((i) => i.name))} gebe ich höchstens ${plural(worth, "Münze", "Münzen")}`
		: `Für ${counted(o.want)} verlange ich ${plural(asked, "Münze", "Münzen")}, du bietest ${gets.every((i) => i.proto === n.world.currency) ? plural(worth, "Münze", "Münzen") : `${counted(gets.map((i) => i.name))}, mir höchstens ${plural(worth, "Münze", "Münzen")} wert`}`;
	await n.act(`say ${o.fromName}, das ist mir zu wenig. ${fair}.`);
	return true;
}

/** What it buys and sells, said to someone who asked. */
function tradeTalk(n: Npc, to: string, l?: Look): string {
	// today's prices: by its stock (pricesOf); a price it no longer pays for a glut it leaves out
	const prices = Object.keys(n.def.prices ?? {}).map((p) => [p, pricesOf(n, p, l)] as const);
	const buys = prices.filter(([, [b]]) => b > 0).map(([p, [b]]) => `${protoName(n.world, p)} (bis ${b})`);
	const sells = prices.filter(([, [, s]]) => s > 0).map(([p, [, s]]) => `${protoName(n.world, p)} (${s})`);
	// animals by the lot: each one more a coin less (lotAsk), said once after the list
	const lots = prices.some(([p, [, s]]) => s > 1 && lotAsk(n.world, p, n.def.prices?.[p], 2) < 2 * s);
	if (!buys.length && !sells.length) return `${to}, ${pick(n.def.lines ?? []) ?? "schön, dich zu sehen."}`;
	return [`${to},`, buys.length ? `ich kaufe ${buys.join(", ")}` : "", buys.length && sells.length ? "und" : "", sells.length ? `verkaufe ${sells.join(", ")}${lots ? " (bei Tieren kostet jedes weitere eine Münze weniger)" : ""}` : "", `– in Münzen, je nach Vorrat. Biete mir etwas an: offer <ding> an ${n.def.name} für <n> münze.`].filter(Boolean).join(" ");
}

/** The common part of every round: offers first, then whoever spoke to it. True when it did something. */
export function social(): (n: Npc, l: Look) => Promise<boolean> {
	const heard = newHeard();
	const greeted = new Map<string, number>();
	return async (n, l) => {
		if (await answerOffers(n, l)) return true;
		const said = (await heard(n, l.me)).filter(byPerson);
		const named = said.find((m: MsgFields) => m.text.toLowerCase().includes(n.def.name.toLowerCase()));
		if (named) {
			const text = n.def.script === "plauderer" ? `${named.from}, ${pick(n.def.lines ?? []) ?? "ja?"}` : tradeTalk(n, named.from, l);
			for (const part of sayParts(text, SAY_MAX, `${named.from},`)) await n.act(`say ${part}`);
			return true;
		}
		const wnow = await n.now();
		const hello = said.find((m) => /\b(hallo|hi|moin|servus|hello|hey)\b/i.test(m.text) && wnow - (greeted.get(m.from) ?? -Infinity) > 10 * 60_000);
		if (hello && randomInt(0, 3) === 0) { greeted.set(hello.from, wnow); await n.act(`say Moin, ${hello.from}.`); return true; }
		return false;
	};
}

/** Offers a person here coins for something it buys and they carry (once per person and thing every ten game
 *  minutes, and only while no offer of its own waits). */
function pitcher(): (n: Npc, l: Look, protos?: string[]) => Promise<boolean> {
	const pitched = new Map<string, number>();
	return async (n, l, protos) => {
		if ((await n.space.count({ type: "Offer", fields: { from: l.me.charId } })) > 0) return false;
		const people = await humansIn(n, l.me.room);
		if (!people.length) return false;
		const coins = coinsOf(n, l).length, wnow = await n.now();
		for (const ch of (await n.space.readAll({ type: "Character", fields: { room: l.me.room } })).map((e) => fieldsOf<CharacterFields>(e)).filter((c) => people.includes(c.name))) {
			const theirs = (await n.space.readAll({ type: "Item", fields: { location: ch.charId } })).map((e) => fieldsOf<ItemFields>(e));
			const want = theirs.find((i) => (!protos || protos.includes(i.proto)) && buyPrice(n, i.proto, l) > 0 && i.proto !== n.world.currency && buyPrice(n, i.proto, l) <= coins && wnow - (pitched.get(`${ch.charId}:${i.proto}`) ?? -Infinity) > 10 * 60_000);
			if (!want) continue;
			pitched.set(`${ch.charId}:${want.proto}`, wnow);
			const price = buyPrice(n, want.proto, l);
			await n.act(`offer ${price} münze an ${ch.name} für ${want.name.toLowerCase()}`);
			await n.act(`say ${ch.name}, für dein ${want.name} zahle ich ${plural(price, "Münze", "Münzen")}. „accept ${n.def.name}“, wenn du einverstanden bist.`);
			return true;
		}
		return false;
	};
}

/** Now and then a line of its own, while people are there to hear it. */
function chatter(everyMs: number): (n: Npc, l: Look) => Promise<boolean> {
	let last: number | null = null;
	return async (n, l) => {
		const wnow = await n.now();
		last ??= wnow - randomInt(0, everyMs);
		if (wnow - last < everyMs || !n.def.lines?.length) return false;
		last = wnow;
		if (!(await humansIn(n, l.me.room)).length) return false;
		await n.act(`say ${pick(n.def.lines)!}`);
		return true;
	};
}

function sammler(): Script {
	const talk = social(), say = chatter(3 * 60_000), carry = deliverer();
	let home = 0;
	return async (n) => {
		const l = await look(n);
		if (!l) { await n.sleep(1000); return; }
		const goods = Object.entries(n.def.prices ?? {}).filter(([, [, s]]) => s > 0).map(([p]) => p);
		const homes = n.def.home ?? [l.me.room];
		const carried = l.pack.filter((i) => goods.includes(i.proto));
		const done = (await talk(n, l)) || (await say(n, l)) || (await carry(n, l, homes));
		if (!done) {
			const toSell = carried.length >= 3 || (carried.length && !l.ground.some((i) => goods.includes(i.proto)) && !homes.includes(l.me.room));
			if (toSell && n.def.market) {
				// at the market: one thing on the board per round; when nothing more goes up, back to the beaches
				if ((await travel(n, l, n.def.market)) && !(await sell(n, l))) { home = (home + 1) % homes.length; await travel(n, l, homes[home]!); }
			}
			else if (!homes.includes(l.me.room)) await travel(n, l, homes[home]!);
			else if (!(await gather(n, l, goods))) {
				if (carried.length && n.def.market) await travel(n, l, n.def.market);
				else { home = (home + 1) % homes.length; await travel(n, l, homes[home]!); }
			}
		}
		await n.sleep(await rest(n, l.me.room));
	};
}

function huter(): Script {
	const talk = social(), say = chatter(4 * 60_000), offer = pitcher();
	let home = 0;
	return async (n) => {
		const l = await look(n);
		if (!l) { await n.sleep(1000); return; }
		const beacon = n.world.beacons.find((b) => b.beaconId === n.def.beacon);
		if (!beacon) { await n.sleep(n.pace(60_000)); return; }
		const fuels = Object.keys(n.world.fire.fuel);
		const fuel = l.pack.filter((i) => fuels.includes(i.proto));
		const f = await flameOf(n.space, beacon.beaconId), now = (await clockOf(n.space).now()) ?? 0; // world time
		const piece = Math.min(...Object.values(n.world.fire.fuel)) * clockOf(n.space).patience(); // in world milliseconds
		const weak = !f || f.until - now < piece * 3;
		const homes = n.def.home ?? [beacon.room];
		let acted = (await talk(n, l));
		if (!acted && weak && fuel.length) {
			if (await travel(n, l, beacon.room)) {
				if (distToArea(l.me, beacon) <= FEED_FIRE) await n.act(`put ${fuel[0]!.name} in ${beacon.aliases[0] ?? "feuer"}`);
				else await nextTo(n, l, beacon);
			}
			acted = true;
		}
		if (!acted && fuel.length < 3) {
			acted = (homes.includes(l.me.room) && (await gather(n, l, fuels))) || (await buy(n, l, fuels)) || (await offer(n, l, fuels));
			if (!acted && fuel.length < 1 && homes.length > 1) { home = (home + 1) % homes.length; acted = !(await travel(n, l, homes[home]!)); }
		}
		if (!acted) acted = (await offer(n, l, fuels)) || (await say(n, l));
		if (!acted && l.me.room !== beacon.room) await travel(n, l, beacon.room);
		await n.sleep(await rest(n, l.me.room));
	};
}

/** Walks to a free cell next to `at` (a fire): the first one no one stands on. */
export async function nextTo(n: Npc, l: Look, at: Area): Promise<void> {
	const ground = n.world.rooms.find((r) => r.roomId === l.me.room)?.ground ?? [];
	const busy = new Set((await n.space.readAll({ type: "Character", fields: { room: l.me.room } })).map((e) => `${e.fields.x},${e.fields.y}`));
	for (const { x, y } of besideArea(at, true)) {
		if (busy.has(`${x},${y}`) || !",.:".includes(ground[y]?.[x] ?? "~")) continue;
		await n.act(`move ${x} ${y}`);
		return;
	}
}

/** The rounds a trader on its way stays where people are. */
const LINGER = 3;

/** The stop of its route a trader heads for when a process takes it up (at its start, or as it comes into this process's
 *  region): the stop it stands at, else the nearest stop of the region it is in, since it came here on the way to one;
 *  without regions the nearest stop. Each region's npc process plays it while it stands there, so the stop cannot be a
 *  count kept in one process: the other would send it back. */
export function stopFor(w: WorldDef, route: string[], room: string): number {
	if (route.includes(room)) return route.indexOf(room);
	const here = regionOfRoom(w, room), mine = route.map((r, i) => ({ r, i })).filter((x) => regionOfRoom(w, x.r) === here);
	return (mine.length ? mine : route.map((r, i) => ({ r, i }))).sort((a, b) => hops(w, room, a.r) - hops(w, room, b.r))[0]?.i ?? 0;
}

function haendler(): Script {
	const talk = social(), say = chatter(3 * 60_000), offer = pitcher();
	let at: number | null = null, rounds = 0, stay = { room: "", rounds: 0 };
	return async (n) => {
		const l = await look(n);
		// gone to another region: the process there plays it; when it comes back, it is taken up anew
		if (!l) { at = null; await n.sleep(1000); return; }
		const route = n.def.route ?? [l.me.room];
		if (at === null) { at = stopFor(n.world, route, l.me.room); rounds = 0; }
		const target = route[at % route.length]!;
		if (l.me.room !== target) {
			// on its way it stays a few rounds where people are (and again after it answered), so one can speak to it
			// before it walks on: one round is soon over, and its leaving is easily missed
			if (stay.room !== l.me.room) stay = { room: l.me.room, rounds: 0 };
			if (await talk(n, l)) stay.rounds = 0;
			else if (!((await humansIn(n, l.me.room)).length && stay.rounds++ < LINGER)) await travel(n, l, target);
			await n.sleep(await rest(n, l.me.room));
			return;
		}
		// at a market of its route: buys below its price, asks more than it paid; after a while it moves on
		const acted = (await talk(n, l)) || (await answerWanted(n, l)) || (await buy(n, l)) || (await sell(n, l)) || (await offer(n, l)) || (await say(n, l));
		rounds++;
		if (route.length > 1 && (rounds > 12 || (!acted && rounds > 4))) { at++; rounds = 0; }
		await n.sleep(await rest(n, l.me.room));
	};
}

function handwerker(): Script {
	const talk = social(), say = chatter(3 * 60_000), offer = pitcher();
	return async (n) => {
		const l = await look(n);
		if (!l) { await n.sleep(1000); return; }
		const recipes = n.world.recipes.filter((r) => n.def.crafts?.includes(r.key));
		const has = (proto: string, count: number) => l.pack.filter((i) => i.proto === proto).length >= count;
		const can = recipes.find((r) => r.needs.every((x) => has(x.proto, x.count)) && (!r.tool || has(r.tool, 1)));
		const inputs = [...new Set(recipes.flatMap((r) => r.needs.map((x) => x.proto)))];
		const products = l.pack.filter((i) => recipes.some((r) => r.makes === i.proto) && sellPrice(n, i.proto) > 0);
		const homes = n.def.home ?? [l.me.room];
		let acted = await talk(n, l);
		// a tool it needs and lacks comes first: it makes one when it can
		const toolless = recipes.find((r) => r.tool && !has(r.tool, 1));
		const toolRecipe = toolless && recipes.find((r) => r.makes === toolless.tool && r.needs.every((x) => has(x.proto, x.count)));
		if (!acted && (toolRecipe || can)) { await n.act(`craft ${(toolRecipe ?? can)!.key}`); acted = true; }
		// its last tool it keeps
		const keep = recipes.flatMap((r) => (r.tool && !has(r.tool, 2) ? [r.tool] : []));
		if (!acted && n.def.market === l.me.room) acted = await answerWanted(n, l);
		if (!acted && products.length >= 2 && n.def.market) { if (await travel(n, l, n.def.market)) acted = await sell(n, l, keep); else acted = true; }
		if (!acted) acted = (await buy(n, l, inputs)) || (await offer(n, l, inputs));
		if (!acted && homes.includes(l.me.room)) acted = await gather(n, l, inputs);
		if (!acted && !homes.includes(l.me.room) && !(products.length && n.def.market === l.me.room)) acted = !(await travel(n, l, homes[0]!));
		if (!acted) await say(n, l);
		await n.sleep(await rest(n, l.me.room));
	};
}

function gaertnerin(): Script {
	const talk = social(), say = chatter(3 * 60_000), offer = pitcher();
	let home = 0;
	return async (n) => {
		const l = await look(n);
		if (!l) { await n.sleep(1000); return; }
		const homes = n.def.home ?? [l.me.room];
		let acted = (await talk(n, l)) || (l.me.room === n.def.market && ((await answerWanted(n, l)) || (await buy(n, l)) || (await sell(n, l))));
		if (!acted) {
			// it looks where it is when its rest is over (the garden's sweep removes the rest), then moves on to the next room
			const resting = !!(await n.space.readIfExists({ type: "SeedRest", fields: { charId: l.me.charId } }, 1_000));
			if (!resting && homes.includes(l.me.room)) { await n.act("sammle samen"); home = (homes.indexOf(l.me.room) + 1) % homes.length; acted = true; }
			else if (!resting) acted = !(await travel(n, l, homes[home]!));
			else if (n.def.market && l.me.room !== n.def.market) acted = !(await travel(n, l, n.def.market));
		}
		if (!acted) acted = await offer(n, l);
		if (!acted) await say(n, l);
		await n.sleep(await rest(n, l.me.room));
	};
}

function plauderer(): Script {
	const talk = social(), say = chatter(2 * 60_000);
	let lastGossip: number | null = null, home = 0;
	return async (n) => {
		const l = await look(n);
		if (!l) { await n.sleep(1000); return; }
		const wnow = await n.now();
		lastGossip ??= wnow - randomInt(0, 8 * 60_000);
		let acted = (await talk(n, l)) || (await say(n, l));
		if (!acted && wnow - lastGossip > 8 * 60_000) {
			lastGossip = wnow;
			const g = await gossip(n);
			if (g) { await n.act(randomInt(0, 2) && (await humansIn(n, l.me.room)).length ? `say ${g}` : `kanal ${n.world.channels[0] ?? "hafen"} ${g}`); acted = true; }
		}
		if (!acted) {
			const homes = n.def.home ?? [l.me.room];
			if (!homes.includes(l.me.room)) await travel(n, l, homes[home]!);
			else if (randomInt(0, 6) === 0 && homes.length > 1) { home = (home + 1) % homes.length; await travel(n, l, homes[home]!); }
			else if (randomInt(0, 3) === 0) {
				const ground = n.world.rooms.find((r) => r.roomId === l.me.room)?.ground ?? [];
				const { maxX, maxY } = wanderBounds(ground);
				const x = Math.min(maxX, Math.max(1, l.me.x + randomInt(-NPC_WANDER_X, NPC_WANDER_X + 1))), y = Math.min(maxY, Math.max(1, l.me.y + randomInt(-NPC_WANDER_Y, NPC_WANDER_Y + 1)));
				if (",.".includes(ground[y]?.[x] ?? "~")) await n.act(`move ${x} ${y}`);
			}
		}
		await n.sleep(await rest(n, l.me.room));
	};
}

/** Something true about the world, told like news: a price on a board, a fire that is out, an order that pays well. */
async function gossip(n: Npc): Promise<string | null> {
	const w = n.world;
	const told: string[] = [];
	const listing = pick((await n.space.readAll({ type: "Listing" })).map((e) => fieldsOf<ListingFields>(e)));
	if (listing) told.push(`Am Marktbrett in ${roomName(w, listing.room)} gibt es ${(listing.count ?? 1) > 1 ? `${listing.count}× ` : ""}${listing.itemName} für ${plural(listing.price, "Münze", "Münzen")}.`);
	for (const b of w.beacons) {
		const f = await flameOf(n.space, b.beaconId);
		if (!f || f.until <= ((await clockOf(n.space).now()) ?? 0)) told.push(`Das ${b.name} auf ${islandOf(w, b.room)} ist aus – dort steigt der Nebel.`);
	}
	const order = pick((await n.space.readAll({ type: "Order" })).map((e) => fieldsOf<OrderFields>(e)).filter((o) => !o.takenBy));
	if (order) told.push(`An der Tafel in ${roomName(w, order.room)}: ${order.text} ${plural(order.reward.count, "Münze", "Münzen")} Lohn.`);
	return pick(told) ?? null;
}

export const ECONOMY: Record<string, () => Script> = { sammler, huter, haendler, handwerker, plauderer, gaertnerin };
