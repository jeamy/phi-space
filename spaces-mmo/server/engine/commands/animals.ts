// Animals on the farm (docs/siedeln.en.md "Tiere auf dem Hof", step 3 part 3): hens in a coop, sheep and goats in a pen.
//
// - An animal is a thing (bought from Gesa, carried, traded); `einstallen` puts it into its owner's coop or pen, where it
//   lies like a chest's content (location: the buildId). Demolition gives it back, a ruin keeps it for the owner's
//   estate (build.ts), without code of its own.
// - The house carries its herd (BuildingFields.herd): the kind, how long it is fed, and the yields and young counted
//   on lazily, like the rain barrel's water: whenever a command takes the house, herdNow brings it up to now. No tick
//   writes for animals.
// - Fed animals give their yield (an egg a day, wool every other day, milk a day), up to a few per animal waiting; hungry
//   ones give nothing until fed again, and lose nothing. Two fed ones of a kind now and then get a young one, until the
//   house is full. Anyone may feed (`füttere`), only the owner puts in, takes out and collects.
import { FOREVER, NO_WAIT, type SpaceLike } from "phi-spaces";
import { fieldsOf, type BuildingFields, type HerdFields, type ItemFields } from "../../model.ts";
import { patienceOf, realRateOf, worldNowOf } from "../clock.ts";
import type { Command } from "../cmdsets.ts";
import { CommandError, inventory, itemsNamed, msg, NotUnderstood, pluralOf, stem, type CommandCtx } from "../context.ts";
import { resolvePrototype, spawn } from "../prototypes.ts";
import type { AnimalKindDef, AnimalsDef, KeeperDef, WorldDef } from "../world.ts";
import { ARTICLE, atCell, distTo, giveBack, planOf, putBack, takeNear } from "./build.ts";
import { nearBuildings } from "./interior.ts";
import { protoName } from "./garden.ts";
import { needEpoch } from "./epoch.ts";
import { randomInt } from "../source.ts";
import { creditDeed } from "../deeds.ts";
import { consume, move } from "./trade.ts";
import { BESIDE } from "../../../shared/rules.ts";

// from two days on in days ("satt noch 5 Tage")
const hours = (ms: number) => { const h = Math.round(ms / 3600_000); return h >= 48 ? `${Math.round(h / 24)} Tage` : h >= 1 ? `${h} ${h === 1 ? "Stunde" : "Stunden"}` : `${Math.max(1, Math.round(ms / 60_000))} Minuten`; };
/** A span of world time `ms` told by `per` (1: in world time, the patience: on the second clock) and, where that reads
 *  otherwise, in real time at the life rate `rate` too ("satt noch 3 Tage (echt 3 Stunden)"); null: the clock stands. */
const span = (ms: number, per: number, rate: number | null) => { const shown = hours(ms / per), real = rate === null ? shown : hours(ms / rate); return real === shown ? shown : `${shown} (echt ${real})`; };
const few = (k: AnimalKindDef, n: number) => `${n} ${n === 1 ? k.name : k.plural}`;
function animalsOf(c: CommandCtx): AnimalsDef {
	if (!c.world.animals) throw new CommandError("In dieser Welt hält niemand Tiere.");
	return c.world.animals;
}
const houseNames = (c: CommandCtx, d: AnimalsDef) => Object.keys(d.houses).map((p) => planOf(c.world, p)?.name ?? p).join(" oder ");
// "der Stall" for every house (coop or pen), so the sentences need no article per plan

/** The herd brought up to `now`: what the fed time since `atWorldMs` gave, and the young born (at most up to `max`). */
export function herdNow(k: AnimalKindDef, d: AnimalsDef, h: HerdFields, n: number, max: number, now: number): HerdFields & { born: number } {
	const dt = Math.max(0, Math.min(now, h.fedUntilWorldMs) - h.atWorldMs);
	// the limit is for what comes to it: what lies there already stays when an animal is taken out or slaughtered
	const goods = Math.max(h.goods, Math.min(n * d.nestMax, h.goods + (dt * n) / k.everyWorldMs));
	let bred = n >= 2 && n < max ? h.bred + dt / k.breedWorldMs : 0;
	const born = Math.max(0, Math.min(Math.floor(bred), max - n));
	bred -= born;
	if (n + born >= max) bred = 0;
	return { ...h, goods, bred, atWorldMs: Math.max(h.atWorldMs, now), born };
}

/** How many days one piece of feed keeps an animal (strong feed more than one: AnimalsDef.long). */
export const feedDays = (d: AnimalsDef, proto: string): number => d.long?.[proto] ?? 1;

/** What one calls a house in a sentence: every one is a "Stall" but a pond. */
const homeOf = (d: AnimalsDef, plan: string) => (d.ponds?.includes(plan) ? "Teich" : "Stall");
/** One of a kind as an object ("einen Karpfen"). */
const accOf = (k: AnimalKindDef) => k.acc ?? oneOf(k);

type House = { b: BuildingFields; k: AnimalKindDef | undefined; n: number; max: number; now: number; /** young ones growing up in it (they give nothing yet) */ small: number };
/** A coop or pen `b` (taken in `txn`) with its herd brought up to `now`: young born meanwhile are put in it, as the kind's
 *  young one where it has one (a chick, a piglet, growing up on the second clock), else grown. Shared by
 *  the commands and by the fox (wild.ts), which must settle what the herd gave before it takes one. */
export async function settleHerd(space: SpaceLike, txn: string, w: WorldDef, b: BuildingFields, now: number): Promise<House & { born: number }> {
	const d = w.animals!, max = d.houses[b.plan] ?? 0;
	const inside = (await space.readAll({ type: "Item", fields: { location: b.buildId } })).map((e) => fieldsOf<ItemFields>(e));
	const k = d.kinds.find((x) => x.key === b.herd?.kind) ?? d.kinds.find((x) => inside.some((i) => i.proto === x.proto || i.proto === x.young));
	const n = k ? inside.filter((i) => i.proto === k.proto).length : 0, small = k?.young ? inside.filter((i) => i.proto === k.young).length : 0;
	if (!k || !b.herd) return { b, k, n, max, now, born: 0, small };
	const h = herdNow(k, d, b.herd, n, max - small, now);
	if (h.born) {
		const p = await resolvePrototype(space, k.young ?? k.proto);
		if (p) for (let i = 0; i < h.born; i++) await spawn(space, txn, w, p, { location: b.buildId, x: -1, y: -1 });
	}
	const { born, ...herd } = h;
	return { b: { ...b, herd }, k, n: k.young ? n : n + born, max, now, born, small: k.young ? small + born : small };
}
/** The coop or pen beside the actor, taken in the transaction (one another command holds is waited for through its
 *  cells) and its herd brought up to now. */
async function houseHere(c: CommandCtx, d: AnimalsDef, prefer?: (b: BuildingFields) => boolean): Promise<House> {
	// beside several houses (a coop and a hive): the one the command is for first, else the nearest
	const fit = prefer && (await c.space.readAll({ type: "Building", fields: { room: c.actor.room } })).some((e) => { const f = fieldsOf<BuildingFields>(e); return !!d.houses[f.plan] && distTo(c.actor, f) <= BESIDE && atCell(c, f) && prefer(f); });
	const r = await takeNear<BuildingFields>(c, "Building", "buildId", BESIDE, (b) => !!d.houses[b.plan] && (!fit || prefer!(b)));
	if (!("f" in r)) throw new NotUnderstood(`Geh direkt neben einen Stall (${houseNames(c, d)}).`);
	const { born, ...h } = await settleHerd(c.space, c.txn, c.world, r.f, await worldNowOf(c.space, c.txn));
	// a young one by its name, the same in the plural (Küken, Ferkel)
	if (born && h.k) await msg(c, "*", "emote", `Im ${homeOf(d, h.b.plan)} von ${h.b.ownerName} ${d.ponds?.includes(h.b.plan) ? `${born === 1 ? "ist ein junger Fisch" : `sind ${born} junge Fische`}` : h.k.young ? (born === 1 ? `ist ein ${protoName(c, h.k.young)}` : `sind ${born} ${protoName(c, h.k.young)}`) : born === 1 ? `ist ${h.k.born ?? `ein junges ${h.k.name}`}` : `sind ${born} junge ${h.k.plural}`} dazugekommen.`);
	return h;
}
const mine = (c: CommandCtx, b: BuildingFields) => b.accountId === c.account?.accountId;
const fedText = (h: HerdFields | undefined, now: number, per: number, rate: number | null) => !h || h.fedUntilWorldMs <= now ? "hungrig („füttere“)" : `satt noch ${span(h.fedUntilWorldMs - now, per, rate)}`;

const stall: Command = {
	key: "stall", aliases: ["ställe", "staelle", "gehege", "coop", "pen"],
	help: "stall – die Tiere im Hühnerstall, Gehege oder Bienenstock neben dir: wie viele, ob sie satt sind, was bereitliegt",
	async func(c) {
		const d = animalsOf(c);
		const h0 = await houseHere(c, d, (h) => !!h.herd), { b, k, n, max, now } = h0;
		await putBack(c, b);
		const { small } = h0, rate = await realRateOf(c.space, c.txn);
		if (k && small && !n) return msg(c, c.actor.charId, "info", `${b.name} von ${b.ownerName}: ${small} ${small === 1 ? "Jungtier" : "Jungtiere"} (${protoName(c, k.young!)}), die heranwachsen (Platz für ${max}), ${fedText(b.herd, now, await patienceOf(c.space, c.txn), rate)}.`);
		if (!k || !n) return msg(c, c.actor.charId, "info", `${b.name} von ${b.ownerName}: leer (Platz für ${max}). ${mine(c, b) ? "„einstallen <tier>“ bringt ein Tier hinein; Tiere verkauft Gesa am Markt von Kupferhafen." : ""}`.trim());
		const ready = Math.floor(b.herd?.goods ?? 0), pond = !!d.ponds?.includes(b.plan), y = protoName(c, k.yields), most = n * d.nestMax;
		// what lies ready comes on top of the animals, and no more than `most` of it gathers
		const waits = `${ready} ${ready === 1 ? y : pluralOf(y, c.world)} kannst du ${pond ? "angeln („angle“)" : "einsammeln („einsammeln“)"}${pond ? "; deine Zuchtfische bleiben im Teich" : ""}. ${ready >= most ? `Mehr als ${most} sammeln sich nicht an.` : `Höchstens ${most} sammeln sich an.`}`;
		await msg(c, c.actor.charId, "info", `${b.name} von ${b.ownerName}: ${few(k, n)}${small ? ` und ${small} ${small === 1 ? "Jungtier" : "Jungtiere"}` : ""} (Platz für ${max}), ${fedText(b.herd, now, await patienceOf(c.space, c.txn), rate)}. ${ready ? waits : `Noch kein ${pond ? "Fisch" : y} bereit.`} Sie fressen ${k.feed.map((p) => protoName(c, p)).join(", ")}.`);
	},
};

const einstallen: Command = {
	key: "einstallen", aliases: ["stalle", "einstellen", "einsetzen", "stable"],
	help: "einstallen <tier> – ein Tier, das du trägst, in deinen Hühnerstall, dein Gehege, deinen Bienenstock oder deinen Fischteich neben dir bringen; einen Hund oder eine Katze an einen deiner Bauten, wo sie wachen",
	async func(c, arg) {
		const d = animalsOf(c);
		const carried = (await inventory(c)).filter((i) => d.kinds.some((k) => k.proto === i.f.proto || k.young === i.f.proto) || keepers(c).some((k) => k.proto === i.f.proto));
		const hits = arg.trim() ? itemsNamed(c.world, carried, arg.replace(ARTICLE, "")) : carried;
		if (!hits.length) throw new NotUnderstood(carried.length ? `Du trägst kein Tier, das „${arg.slice(0, 30)}“ heißt.` : "Du trägst kein Tier. Hühner, Schafe, Ziegen, Hunde und Katzen verkauft Gesa am Markt von Kupferhafen.");
		const it = hits[0]!.f, kp = keepers(c).find((x) => x.proto === it.proto);
		if (kp) return keepAt(c, it, kp);
		const k = d.kinds.find((x) => x.proto === it.proto || x.young === it.proto)!, young = k.young === it.proto;
		// at the other pond: what lives there, and how fish get a pond
		if (d.ponds?.includes(k.plan) && d.pondFrom) {
			const near = (await c.space.readAll({ type: "Building", fields: { room: c.actor.room } })).map((e) => fieldsOf<BuildingFields>(e)).filter((b) => distTo(c.actor, b) <= BESIDE);
			if (near.some((b) => b.plan === d.pondFrom!.plan) && !near.some((b) => b.plan === k.plan)) throw new CommandError("In diesem Teich wohnen Frösche und Libellen; Fische fressen ihre Jungen. Mach aus deinem Teich einen Fischteich („fischteich“, 2 Stein) oder bau einen eigenen („bau fischteich“).");
		}
		const { b, k: has, n, max, now, small } = await houseHere(c, d, (h) => mine(c, h) && h.plan === k.plan && (!h.herd || h.herd.kind === k.key));
		if (!mine(c, b)) throw new CommandError(`Der ${homeOf(d, b.plan)} gehört ${b.ownerName}; einstallen darf nur der Besitzer.`);
		await needEpoch(c, k.epoch, k.plural);
		if (b.plan !== k.plan) throw new CommandError(`${k.plural} wohnen im ${planOf(c.world, k.plan)?.name ?? k.plan}, nicht im ${b.name}.`);
		if (has && n + small && has.key !== k.key) throw new CommandError(`Hier stehen schon ${has.plural}; eine Art je ${homeOf(d, b.plan)}.`);
		if (n + small >= max) throw new CommandError(`Der ${homeOf(d, b.plan)} ist voll (${max}).`);
		const e = await c.space.takeIfExists({ type: "Item", fields: { itemId: it.itemId, location: c.actor.charId } }, NO_WAIT, { txn: c.txn });
		if (!e) throw new CommandError(`${it.name} ist gerade nicht greifbar; bitte noch einmal.`);
		await c.space.write({ type: e.type, types: e.types.slice(1), fields: { ...e.fields, location: b.buildId, x: -1, y: -1 } as never }, c.txn, FOREVER);
		const herd: HerdFields = b.herd && (n || small) ? { ...b.herd, kind: k.key } : { kind: k.key, fedUntilWorldMs: now, atWorldMs: now, goods: 0, bred: 0 };
		await putBack(c, { ...b, herd });
		if (young) await msg(c, "*", "emote", `${c.actor.name} bringt ${it.name} in den Stall (${few(k, n)}, ${small + 1} ${small ? "Jungtiere" : "Jungtier"}); es wächst dort heran.`);
		else await msg(c, "*", "emote", `${c.actor.name} ${d.ponds?.includes(b.plan) ? "setzt" : "bringt"} ${accOf(k)} in den ${homeOf(d, b.plan)} (${few(k, n + 1)}${small ? `, ${small} ${small === 1 ? "Jungtier" : "Jungtiere"}` : ""}).`);
		if (herd.fedUntilWorldMs <= now) await msg(c, c.actor.charId, "info", `Sie sind hungrig: „füttere“ mit ${k.feed.map((p) => protoName(c, p)).join(", ")}.`);
	},
};

const ausstallen: Command = {
	key: "ausstallen", aliases: ["ausstellen", "unstall"],
	help: "ausstallen [tier] – ein Tier aus deinem Hühnerstall oder Gehege neben dir nehmen (auch: ausstallen hund)",
	async func(c, arg) {
		const d = animalsOf(c);
		const kn = keeperNamed(c, arg);
		if (kn) return keeperOut(c, kn.kp);
		const { b, k, n, small } = await houseHere(c, d, (h) => mine(c, h) && !!h.herd);
		if (!mine(c, b)) throw new CommandError(`Der ${homeOf(d, b.plan)} gehört ${b.ownerName}.`);
		if (!k || !(n + small)) throw new CommandError(`Im ${homeOf(d, b.plan)} ist kein Tier.`);
		// a grown one first; a young one when there is none (or when it is named)
		const wantsYoung = !!k.young && (!n || itemsNamed(c.world, [{ e: null as never, f: { name: protoName(c, k.young), aliases: c.world.prototypes.find((p) => p.key === k.young)?.aliases ?? [], proto: k.young } }], arg.replace(ARTICLE, "")).length > 0 && !!arg.trim());
		const one = (await c.space.readAll({ type: "Item", fields: { location: b.buildId, proto: wantsYoung ? k.young! : k.proto } }))[0];
		const e = one && (await c.space.takeIfExists({ id: one.id }, NO_WAIT, { txn: c.txn }));
		if (!e) throw new CommandError("Das Tier ist gerade nicht greifbar; bitte noch einmal.");
		await c.space.write({ type: e.type, types: e.types.slice(1), fields: { ...e.fields, location: c.actor.charId, x: -1, y: -1 } as never }, c.txn, FOREVER);
		// the last one out: the house is empty again (the map shows no animals, another kind may come in)
		// what still lay ready goes along with it
		let got: string[] = [];
		if (n + small === 1) { const { herd, ...empty } = b; await putBack(c, empty); got = await giveYield(c, k, Math.floor(herd?.goods ?? 0)); }
		else await putBack(c, b);
		await msg(c, "*", "emote", `${c.actor.name} nimmt ${wantsYoung ? String(e.fields.name) : accOf(k)} aus dem ${homeOf(d, b.plan)}.`);
		if (got.length) await msg(c, c.actor.charId, "info", yieldText(d, b.plan, got));
	},
};

// What "füttere" takes: a count or "alle", then the feed (both may be missing).
const FEED_LINE = /^(?:(\d+|alle?)(?:\s+|$))?(.*)$/i;
/** How many foods at most: a number that many, "alle" as many as fit, none one day's worth (`day` foods). */
const feedCount = (m1: string | undefined, day: number) => (m1 && /^\d+$/.test(m1) ? Number(m1) : m1 ? Infinity : day);
/** No feed named and the carried feed of more than one kind: the question which, with a line for each kind (in the
 *  order of the animal's list; one kind at a time, the menu offers one entry for each). */
function whichFeed(c: CommandCtx, feed: string[], carried: { f: ItemFields }[], line: (name: string) => string): string | null {
	const kinds = feed.filter((p) => carried.some((i) => i.f.proto === p));
	if (kinds.length < 2) return null;
	const counted = kinds.map((p) => `${carried.filter((i) => i.f.proto === p).length} ${protoName(c, p)}`).join(", ");
	return `Womit füttern? Du trägst ${counted}: ${kinds.map((p) => `„${line(protoName(c, p).toLowerCase())}“`).join(" oder ")}.`;
}

const fuettere: Command = {
	key: "füttere", aliases: ["fuettere", "füttern", "fuettern", "futter", "fodder"],
	help: "füttere [futter] – die Tiere im Stall oder Gehege neben dir für einen Tag füttern (jeder darf; ein Futter macht ein Tier einen Tag satt; trägst du mehrere Sorten, fragt es, welche); füttere 3 [futter] oder füttere alle [futter] füttert vor; füttere hund [futter], füttere katze [futter]",
	async func(c, arg) {
		const d = animalsOf(c);
		const kn = keeperNamed(c, arg);
		if (kn) return feedKeeper(c, kn.kp, kn.rest);
		// no coop or pen beside, but a dog or cat on guard: it is the one to feed
		const near = (await c.space.readAll({ type: "Building", fields: { room: c.actor.room } })).map((e) => fieldsOf<BuildingFields>(e)).filter((b) => distTo(c.actor, b) <= BESIDE && atCell(c, b));
		if (!near.some((b) => d.houses[b.plan]) && near.some((b) => b.keeper)) return feedKeeper(c, null, arg);
		const m = FEED_LINE.exec(arg.trim().replace(/^(?:die|den)\s+(?:tiere|hühner|huehner|schafe|ziegen)(?:\s+mit)?\s*/i, "").replace(/^mit\s+/i, ""))!;
		const { b, k, n, max, now } = await houseHere(c, d, (h) => !!h.herd);
		if (!k || !n || !b.herd) throw new CommandError(`${b.name} von ${b.ownerName} ist leer (Platz für ${max}), da ist nichts zu füttern. ${mine(c, b) ? "„einstallen <tier>“ bringt ein Tier hinein; Tiere verkauft Gesa am Markt von Kupferhafen." : ""}`.trim());
		const feed = (await inventory(c)).filter((i) => k.feed.includes(i.f.proto));
		// a named feed is looked for among what the animals eat first: beside a hive "strandnelke" is the flower, though the
		// seeds carry that alias, and "strandnelken" (its plural) is the flower, though it begins the seeds' name
		const word = m[2] ? m[2].replace(ARTICLE, "") : "";
		const fit = word ? itemsNamed(c.world, feed, word) : feed;
		if (word && !fit.length) {
			const eaten = k.feed.find((p) => stem(protoName(c, p)) === stem(word));
			if (eaten) throw new CommandError(`${protoName(c, eaten)} hast du nicht dabei. ${k.plural} fressen ${k.feed.map((p) => protoName(c, p)).join(", ")}.`);
			const named = itemsNamed(c.world, await inventory(c), word);
			if (named.length) throw new CommandError(`${named[0]!.f.name} mögen ${k.plural} nicht; sie fressen ${k.feed.map((p) => protoName(c, p)).join(", ")}.`);
		}
		const offer = word ? fit.filter((i) => i.f.proto === fit[0]!.f.proto) : feed;
		if (!offer.length) throw new CommandError(`Du hast kein Futter. ${k.plural} fressen ${k.feed.map((p) => protoName(c, p)).join(", ")}.`);
		// a food is a day of the second clock for one animal, a real day where that runs in real time, as for a dog: nobody has to
		// come by every hour because the world lives faster; fed ahead for people who are away
		const patient = await patienceOf(c.space, c.txn), per = (d.feedWorldMs * feedDays(d, offer[0]!.f.proto) * patient) / n, from = Math.max(now, b.herd.fedUntilWorldMs);
		const room = now + d.fedMaxWorldMs * patient - from;
		const rate = await realRateOf(c.space, c.txn);
		if (room < per) throw new CommandError(`Die ${k.plural} sind satt (noch ${span(from - now, patient, rate)}).`);
		const ask = m[2] ? null : whichFeed(c, k.feed, feed, (name) => `füttere ${name}`);
		if (ask) throw new CommandError(ask);
		// without a count one day for the house (a food for each animal), with one that many, "alle" as far ahead as it goes
		const want = Math.min(Math.floor(room / per), offer.length, feedCount(m[1], n));
		const used = new Map<string, number>();
		for (const it of offer.slice(0, want)) {
			if (!(await c.space.takeIfExists({ type: "Item", fields: { itemId: it.f.itemId, location: c.actor.charId } }, NO_WAIT, { txn: c.txn }))) continue;
			used.set(it.f.name, (used.get(it.f.name) ?? 0) + 1);
		}
		const count = [...used.values()].reduce((a, x) => a + x, 0);
		if (!count) throw new CommandError("Das Futter ist gerade nicht greifbar; bitte noch einmal.");
		const until = from + count * per;
		await putBack(c, { ...b, herd: { ...b.herd, fedUntilWorldMs: until } });
		if (!mine(c, b)) await creditDeed(c, "tiere");
		await msg(c, "*", "emote", `${c.actor.name} füttert die ${k.plural} von ${b.ownerName} mit ${[...used].map(([nm, x]) => `${x} ${nm}`).join(" und ")}; satt für etwa ${span(until - now, patient, rate)}.`);
	},
};

// The guards (docs/siedeln.en.md "Wild im Nebel", step 3 part 4): a dog or a cat left at a building of one's own lies in it
// as a thing, like a herd (abriss gives it back, a ruin keeps it for the estate); the building carries its kind and how
// long it is fed. Fed, it keeps its kinds of wild from the whole room (wild.ts guardsIn).
const keepers = (c: CommandCtx): KeeperDef[] => c.world.wild?.keepers ?? [];
const cap = (t: string) => t[0]!.toUpperCase() + t.slice(1);
/** The dog or cat an argument begins with ("hund", "den hund mit ei", "katze 2 milch") and the rest of it. */
function keeperNamed(c: CommandCtx, arg: string): { kp: KeeperDef; rest: string } | null {
	const m = /^(\S+)\s*(.*)$/.exec(arg.trim().replace(ARTICLE, ""));
	if (!m) return null;
	const word = m[1]!.toLowerCase();
	for (const kp of keepers(c)) {
		const p = c.world.prototypes.find((x) => x.key === kp.proto);
		if ([kp.key, kp.name, ...(p?.aliases ?? [])].some((a) => a.toLowerCase() === word)) return { kp, rest: m[2]!.replace(/^mit\s+/i, "") };
	}
	return null;
}
const keeperOf = (c: CommandCtx, b: BuildingFields) => keepers(c).find((k) => k.key === b.keeper?.kind);

async function keepAt(c: CommandCtx, it: ItemFields, kp: KeeperDef): Promise<void> {
	const r = await takeNear<BuildingFields>(c, "Building", "buildId", BESIDE, (b) => mine(c, b) && !b.keeper);
	if (!("f" in r)) throw new NotUnderstood(`Geh direkt neben einen Bau von dir, an dem noch niemand wacht; dort bleibt ${kp.acc}.`);
	const b = r.f, now = await worldNowOf(c.space, c.txn);
	const e = await c.space.takeIfExists({ type: "Item", fields: { itemId: it.itemId, location: c.actor.charId } }, NO_WAIT, { txn: c.txn });
	if (!e) throw new CommandError(`${it.name} ist gerade nicht greifbar; bitte noch einmal.`);
	await c.space.write({ type: e.type, types: e.types.slice(1), fields: { ...e.fields, location: b.buildId, x: -1, y: -1 } as never }, c.txn, FOREVER);
	await putBack(c, { ...b, keeper: { kind: kp.key, fedUntilWorldMs: now } });
	await msg(c, "*", "emote", `${c.actor.name} lässt ${kp.acc} am Bau (${b.name}) wachen.`);
	await msg(c, c.actor.charId, "info", `Hungrig wacht ${kp.the} nicht: „füttere ${kp.key}“ mit ${kp.feed.map((p) => protoName(c, p)).join(", ")}.`);
}

async function keeperOut(c: CommandCtx, kp: KeeperDef): Promise<void> {
	const r = await takeNear<BuildingFields>(c, "Building", "buildId", BESIDE, (b) => mine(c, b) && b.keeper?.kind === kp.key);
	if (!("f" in r)) throw new CommandError(`Neben dir wacht ${kp.none} von dir.`);
	const b = r.f;
	const one = (await c.space.readAll({ type: "Item", fields: { location: b.buildId, proto: kp.proto } }))[0];
	const e = one && (await c.space.takeIfExists({ id: one.id }, NO_WAIT, { txn: c.txn }));
	if (!e) throw new CommandError("Das Tier ist gerade nicht greifbar; bitte noch einmal.");
	await c.space.write({ type: e.type, types: e.types.slice(1), fields: { ...e.fields, location: c.actor.charId, x: -1, y: -1 } as never }, c.txn, FOREVER);
	const { keeper: _, ...rest } = b;
	await putBack(c, rest);
	await msg(c, "*", "emote", `${c.actor.name} nimmt ${kp.acc} wieder mit.`);
}

async function feedKeeper(c: CommandCtx, kp: KeeperDef | null, arg: string): Promise<void> {
	const d = animalsOf(c);
	const r = await takeNear<BuildingFields>(c, "Building", "buildId", BESIDE, (b) => !!b.keeper && (!kp || b.keeper.kind === kp.key));
	if (!("f" in r)) throw new NotUnderstood(kp ? `Neben dir wacht ${kp.none}.` : "Neben dir ist kein Tier zu füttern.");
	const b = r.f, k = keeperOf(c, b), now = await worldNowOf(c.space, c.txn);
	if (!k || !b.keeper) throw new CommandError("Neben dir ist kein Tier zu füttern.");
	const m = FEED_LINE.exec(arg.trim().replace(/^mit\s+/i, ""))!;
	const inv = await inventory(c);
	const named = m[2] ? itemsNamed(c.world, inv, m[2].replace(ARTICLE, "")) : inv.filter((i) => k.feed.includes(i.f.proto));
	if (m[2] && named.length && !k.feed.includes(named[0]!.f.proto)) throw new CommandError(`${cap(k.the)} mag ${named[0]!.f.name} nicht; ${k.the.startsWith("die ") ? "sie" : "er"} frisst ${k.feed.map((p) => protoName(c, p)).join(", ")}.`);
	const offer = m[2] ? named.filter((i) => i.f.proto === named[0]!.f.proto) : named;
	if (!offer.length) throw new CommandError(`Du hast kein Futter für ${k.acc}: ${k.feed.map((p) => protoName(c, p)).join(", ")}.`);
	const patient = await patienceOf(c.space, c.txn), feedMs = d.feedWorldMs * feedDays(d, offer[0]!.f.proto) * patient; // it keeps the beds for people who are away
	const from = Math.max(now, b.keeper.fedUntilWorldMs), room = now + d.fedMaxWorldMs * patient - from, rate = await realRateOf(c.space, c.txn);
	if (room < feedMs) throw new CommandError(`${cap(k.the)} ist satt (noch ${span(from - now, patient, rate)}).`);
	const ask = m[2] ? null : whichFeed(c, k.feed, named, (name) => `füttere ${k.key} ${name}`);
	if (ask) throw new CommandError(ask);
	const want = Math.min(Math.floor(room / feedMs), offer.length, feedCount(m[1], 1));
	let count = 0;
	for (const it of offer.slice(0, want)) if (await c.space.takeIfExists({ type: "Item", fields: { itemId: it.f.itemId, location: c.actor.charId } }, NO_WAIT, { txn: c.txn })) count++;
	if (!count) throw new CommandError("Das Futter ist gerade nicht greifbar; bitte noch einmal.");
	const until = from + count * feedMs;
	await putBack(c, { ...b, keeper: { ...b.keeper, fedUntilWorldMs: until } });
	if (!mine(c, b)) await creditDeed(c, "tiere"); // feeding another's guard is the same good turn as feeding its herd
	await msg(c, "*", "emote", `${c.actor.name} füttert ${k.acc} von ${b.ownerName} mit ${count} ${offer[0]!.f.name}; satt für etwa ${span(until - now, patient, rate)}.`);
}

const wache: Command = {
	key: "wache", aliases: ["wachen", "wächter", "waechter", "guards"],
	help: "wache – wer in diesem Raum Hof und Felder vor dem Wild bewacht (Hund, Katze, Gänse, Lamas) und ob sie satt sind",
	async func(c) {
		const wd = c.world.wild, now = await worldNowOf(c.space, c.txn), patient = await patienceOf(c.space, c.txn), rate = await realRateOf(c.space, c.txn);
		const all = (await c.space.readAll({ type: "Building", fields: { room: c.actor.room } })).map((e) => fieldsOf<BuildingFields>(e));
		const out: string[] = [];
		for (const b of all) {
			const kp = keeperOf(c, b);
			if (kp && b.keeper) out.push(`${kp.the} von ${b.ownerName} am Bau (${b.name}), ${b.keeper.fedUntilWorldMs > now ? `satt noch ${span(b.keeper.fedUntilWorldMs - now, patient, rate)}` : "hungrig"}`);
			const g = wd?.guards?.find((x) => x.by === b.herd?.kind), k = c.world.animals?.kinds.find((x) => x.key === g?.by);
			if (g && k && b.herd) out.push(`die ${k.plural} von ${b.ownerName}, ${b.herd.fedUntilWorldMs > now ? `satt noch ${span(b.herd.fedUntilWorldMs - now, patient, rate)}` : "hungrig"}`);
		}
		await msg(c, c.actor.charId, "info", out.length ? `Hier wachen: ${out.join("; ")}. Nur satt halten sie das Wild fern.` : "Hier wacht niemand. Hunde und Katzen verkauft Gesa am Markt von Kupferhafen („einstallen hund“ an einem deiner Bauten).");
	},
};

/** `whole` pieces of what a kind gives into the actor's pack, with what comes along (wax with honey); what it was. */
export async function giveYield(c: CommandCtx, k: AnimalKindDef, whole: number): Promise<string[]> {
	if (!whole) return [];
	const extra = k.also ? Math.floor(whole / k.also.per) + (randomInt(0, k.also.per) < whole % k.also.per ? 1 : 0) : 0;
	return giveBack(c, [{ proto: k.yields, count: whole }, ...(k.also && extra ? [{ proto: k.also.proto, count: extra }] : [])]);
}
export const yieldText = (d: AnimalsDef, plan: string, got: string[]) => (d.ponds?.includes(plan) ? `Du angelst ${got.join(", ")} aus dem Teich.` : `Du sammelst ${got.join(", ")} im Stall.`);
/** Collects what the herd beside the actor gave (the owner only); also reached from "sammle eier" (garden.ts). */
export async function collect(c: CommandCtx, arg = ""): Promise<void> {
	const d = animalsOf(c);
	// which house, when one stands beside several (a coop and a hive): its cell ("einsammeln 20 6", the menu) or what it
	// gives ("einsammeln eier", "sammle honig"); a house named so must be there, no neighbour stands in for it
	const t = arg.trim(), cell = /^(\d+)\s+(\d+)$/.exec(t), kinds = cell ? [] : yieldKinds(c, t);
	const named = (h: BuildingFields) => cell ? Number(cell[1]) >= h.x && Number(cell[1]) < h.x + h.w && Number(cell[2]) >= h.y && Number(cell[2]) < h.y + h.h : !kinds.length || kinds.includes(h.herd?.kind ?? "");
	if (cell || kinds.length) {
		const there = (await c.space.readAll({ type: "Building", fields: { room: c.actor.room } })).map((e) => fieldsOf<BuildingFields>(e)).some((h) => !!d.houses[h.plan] && distTo(c.actor, h) <= BESIDE && atCell(c, h) && mine(c, h) && !!h.herd && named(h));
		if (!there) throw new CommandError(cell ? "Dort steht neben dir kein Stall von dir mit Tieren." : `Neben dir ist kein Stall von dir, dessen Tiere ${t} geben.`);
	}
	const { b, k, n, now } = await houseHere(c, d, (h) => mine(c, h) && !!h.herd && named(h));
	if (!mine(c, b)) throw new CommandError(`Was die Tiere von ${b.ownerName} geben, sammelt ${b.ownerName}.`);
	const whole = Math.floor(b.herd?.goods ?? 0);
	if (!k || !b.herd || (!n && !whole)) throw new CommandError(`Im ${homeOf(d, b.plan)} ist kein Tier.`);
	if (!whole) {
		const next = b.herd.fedUntilWorldMs <= now ? "sie sind hungrig („füttere“)" : `das nächste in etwa ${hours(((1 - (b.herd.goods % 1)) * k.everyWorldMs) / n)}`;
		throw new CommandError(`Noch kein ${d.ponds?.includes(b.plan) ? "Fisch" : protoName(c, k.yields)} bereit; ${next}.`);
	}
	await putBack(c, { ...b, herd: { ...b.herd, goods: b.herd.goods - whole } });
	await msg(c, c.actor.charId, "info", yieldText(d, b.plan, await giveYield(c, k, whole)));
}

const einsammeln: Command = {
	key: "einsammeln", aliases: ["angle", "angeln", "melke", "melken", "schere", "scheren", "eier", "collect"],
	help: "einsammeln – Eier, Wolle, Milch oder Honig deiner Tiere im Stall, Gehege oder Bienenstock neben dir, Fische aus deinem Fischteich (auch: angle, sammle eier, sammle honig, melke, schere)",
	async func(c, arg) { await collect(c, arg); },
};

/** "ein Schwein", "eine Ziege", "eine Gans": the article of a kind by its name. */
const oneOf = (k: AnimalKindDef) => `${/e$|^Gans$|^Kuh$/.test(k.name) ? "eine" : "ein"} ${k.name}`;

/** Slaughters one animal of the owner's house beside the actor (docs/schlachten.en.md): it takes the world's tool (worn
 *  by one; it breaks at the end of its wear) and gives what the kind gives (AnimalKindDef.slaughter) into the pack. The
 *  last `keep` of a kind stay, so the herd goes on; bees, dogs and cats are not slaughtered. */
const schlachte: Command = {
	key: "schlachte", aliases: ["schlachten", "slaughter", "butcher"],
	help: "schlachte [tier] – ein Tier aus deinem Stall oder Gehege neben dir schlachten, an der Metzgerei auch eins, das du trägst (mit einem Messer; im Stall bleibt das letzte Paar): es gibt Fleisch und mehr für Herd und Räucherei",
	async func(c, arg) {
		const d = animalsOf(c);
		if (!d.butcher?.tools.length) throw new CommandError("In dieser Welt wird nicht geschlachtet.");
		if (keeperNamed(c, arg)) throw new CommandError("Hund und Katze wachen über den Hof; sie werden nicht geschlachtet.");
		const inv = await inventory(c), bt = d.butcher;
		// the best tool carried: the butcher's knife before the shell knife
		const tool = bt.tools.map((t) => inv.find((i) => i.f.proto === t)).find((i) => !!i);
		if (!tool) throw new CommandError(`Zum Schlachten brauchst du ${bt.tools.map((t) => protoName(c, t)).join(" oder ")} („craft ${protoName(c, bt.tools.at(-1)!).toLowerCase()}“).`);
		const said = arg.trim().toLowerCase().replace(ARTICLE, "").trim();
		// beside a butcher's shop and no coop or pen: an animal one carries (taken out of its house, bought); it is one's
		// own, so no pair has to stay
		const shopPlan = bt.shop?.plan;
		// (outside beside it, or inside at its block: interior.ts)
		const nearShop = !!shopPlan && (await nearBuildings(c, "cook")).some((b) => b.plan === shopPlan);
		const nearHouse = (await c.space.readAll({ type: "Building", fields: { room: c.actor.room } })).some((e) => { const f = fieldsOf<BuildingFields>(e); return !!d.houses[f.plan] && distTo(c.actor, f) <= BESIDE && atCell(c, f); });
		if (nearShop && !nearHouse) {
			const kinds = d.kinds.filter((x) => x.slaughter?.length);
			const named = (x: AnimalKindDef) => { const p = c.world.prototypes.find((y) => y.key === x.proto); return [x.key, x.name, x.plural, ...(p?.aliases ?? [])].some((a) => a.toLowerCase() === said); };
			const carried = inv.find((i) => kinds.some((x) => x.proto === i.f.proto && (!said || named(x))));
			if (!carried) throw new CommandError(said ? `Du trägst kein Tier, das „${said.slice(0, 30)}“ heißt und geschlachtet wird.` : `Du trägst kein Tier zum Schlachten. Hol eins aus deinem Stall („ausstallen“) oder schlachte direkt am Stall.`);
			const k = kinds.find((x) => x.proto === carried.f.proto)!;
			await consume(c, carried.f, c.actor.charId);
			await butchered(c, tool, k, bt.shop!.bonus, true);
			return;
		}
		const { b, k, n } = await houseHere(c, d, (h) => mine(c, h) && !!d.kinds.find((x) => x.key === h.herd?.kind)?.slaughter?.length);
		if (!mine(c, b)) throw new CommandError(`Die Tiere gehören ${b.ownerName}; schlachten darf nur, wem der Stall gehört.`);
		if (!k || !n) throw new CommandError("Im Stall ist kein Tier.");
		const p = c.world.prototypes.find((x) => x.key === k.proto);
		if (said && ![k.key, k.name, k.plural, ...(p?.aliases ?? [])].some((a) => a.toLowerCase() === said)) throw new CommandError(`Im Stall leben ${k.plural}.`);
		if (d.ponds?.includes(b.plan)) throw new CommandError("Fische schlachtet man nicht am Teich: „angle“ holt sie heraus.");
		if (!k.slaughter?.length) throw new CommandError(`${k.plural} werden nicht geschlachtet; sie geben, was sie sammeln.`);
		if (n <= d.butcher.keep) throw new CommandError(`${n === 1 ? `Es lebt nur ${oneOf(k)}` : `Es leben nur ${few(k, n)}`} im Stall; ${d.butcher.keep === 2 ? "das letzte Paar bleibt" : `${d.butcher.keep} bleiben`}, damit die Herde weiterlebt. Warte, bis ein Junges dazukommt.`);
		const one = (await c.space.readAll({ type: "Item", fields: { location: b.buildId, proto: k.proto } }))[0];
		const e = one && (await c.space.takeIfExists({ id: one.id }, NO_WAIT, { txn: c.txn }));
		if (!e) throw new CommandError("Das Tier ist gerade nicht greifbar; bitte noch einmal.");
		await putBack(c, b);
		// a butcher's shop in the room: more of the first thing (the meat), cut by one who knows how
		const shop = bt.shop && (await c.space.count({ type: "Building", fields: { room: c.actor.room, plan: bt.shop.plan } }, c.txn)) ? bt.shop.bonus : 0;
		await butchered(c, tool, k, shop, false);
	},
};

/** After the animal is taken: the knife wears, the yields (the first one `bonus` more) come into the pack, both are told. */
async function butchered(c: CommandCtx, tool: { f: ItemFields }, k: AnimalKindDef, bonus: number, atShop: boolean): Promise<void> {
	const left = (tool.f.wear ?? 1) - 1;
	if (left <= 0) await consume(c, tool.f, c.actor.charId);
	else await move(c, tool.f, c.actor.charId, c.actor.charId, { wear: left });
	const gives = k.slaughter!.map((x, i) => ({ proto: x.proto, count: x.count + (i === 0 ? bonus : 0) }));
	await giveBack(c, gives);
	const got = gives.map((x) => { const name = protoName(c, x.proto); return `${x.count} ${x.count === 1 ? name : pluralOf(name, c.world)}`; });
	await msg(c, "*", "emote", atShop ? `${c.actor.name} schlachtet in der Metzgerei ${accOf(k)}.` : `${c.actor.name} schlachtet im Stall ${accOf(k)}.`);
	await msg(c, c.actor.charId, "info", `Du bekommst ${got.join(", ")}.${bonus ? ` Die ${planOf(c.world, animalsOf(c).butcher!.shop!.plan)?.name ?? "Metzgerei"} im Ort zerlegt es gut.` : ""}${left <= 0 ? ` Dein ${tool.f.name} ist stumpf geworden und zerbrochen.` : ""}`);
}

/** Whether "sammle <arg>" means a yield of the animals ("sammle eier", "die wolle"). */
export const meansYield = (c: CommandCtx, arg: string) => yieldKinds(c, arg).length > 0;
/** The kinds of animal whose yield `arg` names ("eier": huhn, ente). */
const yieldKinds = (c: CommandCtx, arg: string) => {
	const n = arg.trim().toLowerCase().replace(ARTICLE, "");
	return !n ? [] : (c.world.animals?.kinds ?? []).filter((k) => { const p = c.world.prototypes.find((x) => x.key === k.yields); return !!p && [p.key, p.name, ...p.aliases].some((a) => a.toLowerCase() === n); }).map((k) => k.key);
};

/** How many ponds for fish an account may have, and that one more is none too many. */
export async function pondRefusal(c: CommandCtx, d: AnimalsDef): Promise<string | null> {
	const key = { accountId: c.account!.accountId }, all = [...(await c.space.readAll({ type: "Building", fields: key })), ...(await c.space.readAll({ type: "Site", fields: key }))];
	return all.filter((e) => d.ponds!.includes(String(e.fields.plan))).length >= (d.maxPonds ?? Infinity) ? `Mehr als ${d.maxPonds} Fischteiche hält niemand im Blick.` : null;
}
const fischteich: Command = {
	key: "fischteich", aliases: ["fishpond", "fish-pond"],
	help: "fischteich – aus deinem Teich neben dir einen Fischteich machen (2 Stein): danach setzt „einstallen setzkarpfen“ Fische ein; Frösche und Libellen ziehen mit der Zeit um",
	async func(c) {
		const d = animalsOf(c), from = d.pondFrom, to = planOf(c.world, d.ponds?.[0] ?? "");
		if (!from || !to) throw new CommandError("In dieser Welt gibt es keine Fischteiche.");
		const r = await takeNear<BuildingFields>(c, "Building", "buildId", BESIDE, (b) => mine(c, b) && b.plan === from.plan);
		if (!("f" in r)) throw new NotUnderstood("Geh direkt neben einen Teich, der dir gehört; oder bau einen Fischteich („bau fischteich“).");
		const no = await pondRefusal(c, d);
		if (no) throw new CommandError(no);
		const have = (await inventory(c)).filter((i) => i.f.proto === from.needs.proto).slice(0, from.needs.count);
		if (have.length < from.needs.count) throw new CommandError(`Dafür brauchst du ${from.needs.count} ${protoName(c, from.needs.proto)}.`);
		for (const i of have) await consume(c, i.f, c.actor.charId);
		await putBack(c, { ...r.f, plan: to.key, name: to.name });
		await msg(c, "*", "emote", `${c.actor.name} macht aus dem Teich einen Fischteich.`);
		await msg(c, c.actor.charId, "info", "Jetzt können Fische hinein: Setzkarpfen und Setzforellen verkauft Gesa am Markt von Kupferhafen. Frösche und Libellen suchen sich mit der Zeit einen anderen Teich.");
	},
};
export const ANIMAL_COMMANDS: Command[] = [fischteich, stall, einstallen, ausstallen, fuettere, einsammeln, wache, schlachte];
