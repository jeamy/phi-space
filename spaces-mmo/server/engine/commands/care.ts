// Care for hire (docs/handel-plan-2026-12-29.en.md step 3): one who will be away posts `pflegeauftrag biete 7 tage für 6` at a
// market board. The wage for all days lies in the contract from then on. Whoever takes it walks to the owner's beds and
// houses and types one line there, `pflegeauftrag arbeite`: everything of the owner's in that room is looked after at once, with
// feed from the owner's chests, and what it gives goes into them. A day is paid when nothing of the owner's in the region
// is dry or hungry any more, once a day. When nobody comes, a helper of the world does the days left (careTick): the wage
// then leaves the world. What was not earned goes back to the owner.
//
// - What a visit does is one function (careRoom) for a player's command and for the helper, so both do the same.
// - Nothing of the owner's is lost: a bred flower is left standing for its owner, the last pair of a herd stays, without a
//   chest nothing is harvested, and without feed the owner is told instead of the worker being blamed.
import { FOREVER, NO_WAIT, type SpaceLike } from "phi-spaces";
import { fieldsOf, type BedFields, type BuildingFields, type CareFields, type EstateFields, type ItemFields } from "../../model.ts";
import { decayNowOf, patienceOf, worldNowOf } from "../clock.ts";
import type { Command } from "../cmdsets.ts";
import { CommandError, inventory, msg, NotUnderstood, stem, toPlayer, type CommandCtx } from "../context.ts";
import { creditFor } from "../deeds.ts";
import { fogOf } from "../fire.ts";
import { resolvePrototype, spawn } from "../prototypes.ts";
import { randomBytes, randomInt, timeNow } from "../source.ts";
import type { AnimalKindDef, CareDef, WorldDef } from "../world.ts";
import { feedDays, settleHerd } from "./animals.ts";
import { goOn, human, planOf, plural } from "./build.ts";
import { growNow, nextDue, sortOf, stageMs, thirstOf } from "./garden.ts";
import { move } from "./trade.ts";

const DAY = 86_400_000;
const coinsWord = (n: number) => plural(n, "Münze", "Münzen");
const daysWord = (n: number) => plural(n, "Tag", "Tage");
const nameOf = (w: WorldDef, proto: string) => w.prototypes.find((p) => p.key === proto)?.name ?? proto;
const roomName = (w: WorldDef, room: string) => (w.allRooms ?? w.rooms).find((r) => r.roomId === room)?.name ?? room;
/** Feed given to one house and things written to the chest in one visit at most: a room is one transaction. */
const FEED_MAX = 40, FEED_ROOM = 120, TO_CHEST = 60;

type Goods = { beds: BedFields[]; houses: BuildingFields[]; guards: BuildingFields[]; chests: BuildingFields[]; outside: Map<string, string> };
/** What the contract is about in this region: the owner's beds, coops and pens with animals, buildings with a guard, and its
 *  chests; `outside`: for a bed inside a building (a greenhouse) the room the building stands in. */
async function goodsOf(space: SpaceLike, w: WorldDef, k: Pick<CareFields, "accountId" | "beds" | "herds" | "guards">, txn: string | null): Promise<Goods> {
	const o = txn ? { txn } : {};
	const all = (await space.readAll({ type: "Building", fields: { accountId: k.accountId } }, o)).map((e) => fieldsOf<BuildingFields>(e));
	const beds = k.beds ? (await space.readAll({ type: "Bed", fields: { accountId: k.accountId } }, o)).map((e) => fieldsOf<BedFields>(e)).filter((b) => b.kind !== "gemein") : [];
	const chests = all.filter((b) => { const p = planOf(w, b.plan); return !!p?.chest && !p.store; }).sort((a, b) => a.builtAt - b.builtAt || a.buildId.localeCompare(b.buildId));
	return { beds, chests, houses: k.herds ? all.filter((b) => !!w.animals?.houses[b.plan] && !!b.herd) : [], guards: k.guards ? all.filter((b) => !!b.keeper) : [], outside: new Map(all.map((b) => [b.buildId, b.room])) };
}
const roomOfBed = (g: Goods, b: BedFields) => (b.of ? g.outside.get(b.of) ?? b.room : b.room);
const itemsAt = async (space: SpaceLike, location: string, txn: string) => (await space.readAll({ type: "Item", fields: { location } }, { txn })).map((e) => fieldsOf<ItemFields>(e));
/** Whether a bed wants water: something grows in it and half its thirst is over. */
const dry = (w: WorldDef, b: BedFields, now: number, patient: number) => b.plants.some((p) => p.stage < 2) && now - b.wateredWorldMs > (thirstOf(w.garden!, b) * patient) / 2;

/** Looks after what the owner has in `room`, in `txn`. `did`: what was done, for the message; `lacks`: what was missing in
 *  the owner's chests; `any`: something of the contract stands here. Slaughtering counts down `k.slaughter`. */
export async function careRoom(space: SpaceLike, txn: string, w: WorldDef, k: CareFields, room: string): Promise<{ did: string[]; lacks: string[]; any: boolean }> {
	const now = await worldNowOf(space, txn), kept = await decayNowOf(space, txn), patient = await patienceOf(space, txn);
	const g = await goodsOf(space, w, k, txn), did: string[] = [], lacks = new Set<string>();
	const store = g.chests.find((b) => b.room === room) ?? g.chests[0];
	let laid = 0, fed = 0;
	/** Lays things into the owner's chest, up to what one visit may write. */
	const lay = async (proto: string, n: number): Promise<number> => {
		const p = store && n > 0 ? await resolvePrototype(space, proto) : null, m = p ? Math.min(n, TO_CHEST - laid) : 0;
		for (let i = 0; i < m; i++) await spawn(space, txn, w, p!, { location: store!.buildId, x: -1, y: -1 });
		laid += m;
		return m;
	};
	/** Takes feed for one animal's `days` out of the owner's chests, in the order the animal likes; the days it lasts. */
	const feed = async (kinds: string[], days: number): Promise<number> => {
		let got = 0, taken = 0;
		for (const chest of g.chests) {
			const items = await itemsAt(space, chest.buildId, txn);
			for (const proto of kinds) for (const it of items.filter((i) => i.proto === proto && !i.variety)) {
				if (got >= days || taken >= FEED_MAX || fed >= FEED_ROOM) return got;
				if (await space.takeIfExists({ type: "Item", fields: { itemId: it.itemId, location: chest.buildId } }, NO_WAIT, { txn })) { got += feedDays(w.animals!, proto); taken++; fed++; }
			}
		}
		return got;
	};
	const beds = g.beds.filter((b) => roomOfBed(g, b) === room), houses = g.houses.filter((b) => b.room === room), guards = g.guards.filter((b) => b.room === room);
	let watered = 0, weeded = 0, picked = 0;
	for (const b0 of beds) {
		const t = await space.takeIfExists({ type: "Bed", fields: { bedId: b0.bedId } }, NO_WAIT, { txn });
		if (!t) continue; // someone is at it right now
		const b = fieldsOf<BedFields>(t), garden = w.garden!, wilted = b.plants.filter((p) => p.stage === 3).length;
		if (b.weedy || wilted) {
			b.weedy = false;
			b.plants = b.plants.filter((p) => p.stage !== 3);
			weeded++;
			if (w.compost && wilted) await lay(w.compost.waste, wilted);
		}
		const factor = growNow(await fogOf(space, b.room), b);
		for (const p of b.plants) {
			const sort = p.stage === 2 ? sortOf(garden, p.sort) : undefined;
			if (!sort) continue;
			// a bred sort is its breeder's: it is kept fresh for the owner
			if (p.variety) { p.dueWorldMs = Math.max(p.dueWorldMs, now + sort.ripeWorldMs * patient); continue; }
			const more = b.dung ? 1 : 0;
			if (!store || laid + sort.yields.count * (garden.perPlant ?? 1) + more > TO_CHEST) continue;
			await lay(sort.yields.proto, sort.yields.count * (garden.perPlant ?? 1) + more);
			if (b.dung) { b.dung--; if (!b.dung) delete b.dung; }
			picked++;
			// one of its seeds goes back into the ground, so the bed keeps growing
			p.stage = 0;
			p.dueWorldMs = now + stageMs(garden, sort, 0, factor, patient);
		}
		if (b.plants.some((p) => p.stage < 2)) { b.wateredWorldMs = Math.max(b.wateredWorldMs, now); watered++; }
		b.dueWorldMs = nextDue(b.plants);
		b.untilWorldMs = kept + garden.bed.keepWorldMs;
		await space.write({ type: "Bed", fields: b as never }, txn, FOREVER);
	}
	if (watered) did.push(`${plural(watered, "Beet", "Beete")} gegossen`);
	if (weeded) did.push(`${plural(weeded, "Beet", "Beete")} gejätet`);
	if (picked) did.push(`${plural(picked, "Pflanze", "Pflanzen")} geerntet und nachgesät`);
	if (beds.length && !store) lacks.add("eine Truhe für die Ernte");
	const ahead = now + w.care!.aheadMs * patient;
	for (const h0 of houses) {
		const t = await space.takeIfExists({ type: "Building", fields: { buildId: h0.buildId } }, NO_WAIT, { txn });
		if (!t) continue;
		const h = await settleHerd(space, txn, w, fieldsOf<BuildingFields>(t), now), b = { ...h.b }, kind = h.k, d = w.animals!;
		if (kind && h.n && b.herd) {
			const per = (d.feedWorldMs * patient) / h.n, from = Math.max(now, b.herd.fedUntilWorldMs), need = Math.ceil((ahead - from) / per);
			if (need > 0) {
				const got = await feed(kind.feed, need);
				if (got) { b.herd = { ...b.herd, fedUntilWorldMs: from + got * per }; did.push(`${kind.plural} gefüttert`); }
				else lacks.add(`Futter für ${kind.plural}`);
			}
			// all a house gives or none of it: what a full visit cannot lay stays for the next, with what comes along with it (leather, wax)
			const whole = Math.floor(b.herd.goods), fits = laid + whole + (kind.also ? Math.ceil(whole / kind.also.per) : 0) <= TO_CHEST, n = fits ? await lay(kind.yields, whole) : 0;
			if (n) { b.herd = { ...b.herd, goods: b.herd.goods - n }; did.push(`${n} ${nameOf(w, kind.yields)} eingesammelt`); if (kind.also) await lay(kind.also.proto, Math.floor(n / kind.also.per) + (randomInt(0, kind.also.per) < n % kind.also.per ? 1 : 0)); }
			const killed = k.slaughter?.kind === kind.key ? await slaughter(b, kind, h.n) : 0;
			if (killed) did.push(`${killed} ${killed === 1 ? kind.name : kind.plural} geschlachtet`);
		}
		await space.write({ type: "Building", fields: b as never }, txn, FOREVER);
	}
	/** Slaughters what the contract still asks for of this house: the last pair stays, a knife of the owner's chest wears. */
	async function slaughter(b: BuildingFields, kind: AnimalKindDef, n: number): Promise<number> {
		const bt = w.animals!.butcher, want = Math.min(k.slaughter!.count, n - (bt?.keep ?? 2));
		if (!bt || want < 1 || !store || !kind.slaughter?.length) return 0;
		let knife: { it: ItemFields; at: string } | null = null;
		for (const chest of g.chests) { const items = await itemsAt(space, chest.buildId, txn); for (const tool of bt.tools) { const it = items.find((i) => i.proto === tool); if (it && !knife) knife = { it, at: chest.buildId }; } }
		if (!knife) { lacks.add(`ein ${nameOf(w, bt.tools.at(-1)!)} zum Schlachten`); return 0; }
		const per = kind.slaughter.reduce((s, x) => s + x.count, 0), animals = (await itemsAt(space, b.buildId, txn)).filter((i) => i.proto === kind.proto);
		let done = 0, wear = knife.it.wear ?? 1;
		for (const a of animals) {
			if (done >= want || wear < 1 || laid + per > TO_CHEST) break;
			if (!(await space.takeIfExists({ type: "Item", fields: { itemId: a.itemId, location: b.buildId } }, NO_WAIT, { txn }))) continue;
			for (const x of kind.slaughter) await lay(x.proto, x.count);
			done++; wear--;
		}
		if (done) {
			const e = await space.takeIfExists({ type: "Item", fields: { itemId: knife.it.itemId, location: knife.at } }, NO_WAIT, { txn });
			if (e && wear > 0) await space.write({ type: e.type, types: e.types.slice(1), fields: { ...e.fields, wear } as never }, txn, FOREVER);
			k.slaughter = { ...k.slaughter!, count: k.slaughter!.count - done };
			if (!k.slaughter.count) delete k.slaughter;
		}
		return done;
	}
	for (const g0 of guards) {
		const t = await space.takeIfExists({ type: "Building", fields: { buildId: g0.buildId } }, NO_WAIT, { txn });
		if (!t) continue;
		const b = fieldsOf<BuildingFields>(t), kp = w.wild?.keepers?.find((x) => x.key === b.keeper?.kind), per = (w.animals?.feedWorldMs ?? DAY) * patient;
		if (kp && b.keeper && w.animals) {
			const from = Math.max(now, b.keeper.fedUntilWorldMs), need = Math.ceil((ahead - from) / per);
			if (need > 0) {
				const got = await feed(kp.feed, need);
				if (got) { b.keeper = { ...b.keeper, fedUntilWorldMs: from + got * per }; did.push(`${kp.acc} gefüttert`); }
				else lacks.add(`Futter für ${kp.acc}`);
			}
		}
		await space.write({ type: "Building", fields: b as never }, txn, FOREVER);
	}
	return { did, lacks: [...lacks], any: beds.length + houses.length + guards.length > 0 };
}

/** The rooms of the region where something of the contract is still dry or hungry. What is hungry with no feed for it in
 *  the owner's chests is not the worker's fault and does not count. */
export async function careOpen(space: SpaceLike, w: WorldDef, k: CareFields, txn: string | null): Promise<string[]> {
	const now = await worldNowOf(space, txn), patient = await patienceOf(space, txn), g = await goodsOf(space, w, k, txn), out = new Set<string>();
	const larder = new Set<string>();
	if (g.houses.length + g.guards.length) for (const chest of g.chests) for (const e of await space.readAll({ type: "Item", fields: { location: chest.buildId } }, txn ? { txn } : {})) if (!e.fields.variety) larder.add(String(e.fields.proto)); // a bred flower is no feed (feed)
	for (const b of g.beds) if (dry(w, b, now, patient)) out.add(roomOfBed(g, b));
	const soon = now + (w.care!.aheadMs / 4) * patient;
	for (const b of g.houses) { const kind = w.animals!.kinds.find((x) => x.key === b.herd!.kind); if (kind && b.herd!.fedUntilWorldMs < soon && kind.feed.some((p) => larder.has(p)) && (await space.count({ type: "Item", fields: { location: b.buildId, proto: kind.proto } }, txn))) out.add(b.room); }
	for (const b of g.guards) { const kp = w.wild?.keepers?.find((x) => x.key === b.keeper!.kind); if (kp && b.keeper!.fedUntilWorldMs < soon && kp.feed.some((p) => larder.has(p))) out.add(b.room); }
	return [...out].sort();
}
/** Every room of the region with something of the contract. */
async function careRooms(space: SpaceLike, w: WorldDef, k: CareFields): Promise<string[]> {
	const g = await goodsOf(space, w, k, null);
	return [...new Set([...g.beds.map((b) => roomOfBed(g, b)), ...g.houses.map((b) => b.room), ...g.guards.map((b) => b.room)])].sort();
}

/** What is left of the wage goes back to the owner: into its pack, or as an estate while it is in another region. */
async function refund(space: SpaceLike, txn: string, w: WorldDef, k: CareFields, kept: number): Promise<number> {
	const coins = await itemsAt(space, k.careId, txn);
	if (!coins.length) return 0;
	const here = (await space.count({ type: "Character", fields: { charId: k.owner } }, txn)) > 0, to = here ? k.owner : `est-${k.careId}`;
	let n = 0;
	for (const it of coins) {
		const e = await space.takeIfExists({ type: "Item", fields: { itemId: it.itemId, location: k.careId } }, NO_WAIT, { txn });
		if (!e) continue;
		await space.write({ type: e.type, types: e.types.slice(1), fields: { ...e.fields, location: to, x: -1, y: -1 } as never }, txn, FOREVER);
		n++;
	}
	if (n && !here) await space.write({ type: "Estate", fields: { estateId: to, accountId: k.accountId, ownerName: k.ownerName, room: k.room, name: "Pflegeauftrag", untilWorldMs: kept + (w.building?.estateWorldMs ?? 30 * DAY) } satisfies EstateFields as never }, txn, FOREVER);
	return n;
}
const tell = (space: SpaceLike, txn: string, k: CareFields, to: string, text: string) => toPlayer(space, { room: k.room, to, kind: "info", text, from: "Pflegeauftrag", fromId: "care", at: timeNow() }, txn);

/** What a contract covers, as the board says it. */
function whatOf(w: WorldDef, k: Pick<CareFields, "beds" | "herds" | "guards" | "slaughter">): string {
	const kind = w.animals?.kinds.find((x) => x.key === k.slaughter?.kind);
	return [...(k.beds ? ["Beete"] : []), ...(k.herds ? ["Tiere"] : []), ...(k.guards ? ["Hund und Katze"] : []), ...(k.slaughter ? [`schlachten: ${k.slaughter.count} ${k.slaughter.count === 1 ? kind?.name : kind?.plural}`] : [])].join(", ");
}
const lineOf = (k: CareFields) => `${k.ownerName}: ${k.what}; noch ${daysWord(k.left)} zu je ${coinsWord(k.pay)}`;
const all = async (c: CommandCtx) => (await c.space.readAll({ type: "Care" }, { txn: c.txn })).map((e) => fieldsOf<CareFields>(e)).sort((a, b) => a.at - b.at || a.careId.localeCompare(b.careId));
const takeCare = async (c: CommandCtx, careId: string): Promise<CareFields> => {
	const e = await c.space.takeIfExists({ type: "Care", fields: { careId } }, 5_000, { txn: c.txn });
	if (!e) throw new CommandError("Dieser Pflegeauftrag ist gerade nicht greifbar; bitte noch einmal.");
	return fieldsOf<CareFields>(e);
};
const putCare = (space: SpaceLike, txn: string, k: CareFields) => space.write({ type: "Care", fields: k as never }, txn, FOREVER);

/** `7 tage für 6 [nur beete|nur tiere|nur hund] [schlachte 2 hühner] [sofort]` */
async function offer(c: CommandCtx, d: CareDef, arg: string): Promise<void> {
	const w = c.world, usage = "So geht es: pflegeauftrag biete 7 tage für 6, dazu wenn du willst „nur beete“, „nur tiere“ oder „nur hund“, „schlachte 2 hühner“ und „sofort“.";
	if (!c.account || c.account.guest) throw new CommandError("Gäste vergeben keine Pflegeaufträge; registriere dich dafür.");
	if (!human(c)) throw new CommandError("Pflegeaufträge vergeben nur Menschen.");
	const m = /^(\d+)\s*(?:tage?n?|days?)\s+(?:für|fuer|for|zu|je)\s+(?:je\s+)?(\d+)(?:\s*(?:münzen?|muenzen?|coins?))?(.*)$/i.exec(arg.trim());
	if (!m) throw new NotUnderstood(usage);
	const days = Number(m[1]), pay = Number(m[2]);
	let rest = m[3]!.trim();
	if (days < 1 || days > d.maxDays) throw new CommandError(`Ein Pflegeauftrag geht über 1 bis ${d.maxDays} Tage.`);
	if (pay < 1 || days * pay > d.maxCoins) throw new CommandError(`Der Lohn ist mindestens eine Münze am Tag und zusammen höchstens ${coinsWord(d.maxCoins)}.`);
	const now = /(?:^|\s)(?:sofort|now)\b/i.test(rest);
	rest = rest.replace(/(?:^|\s)(?:sofort|now)\b/gi, " ").trim();
	const cut = /(?:^|\s)(?:und\s+)?(?:schlachte|schlachten|slaughter)\s+(\d+)\s+(\S+)/i.exec(rest);
	let slaughter: CareFields["slaughter"];
	if (cut) {
		const said = stem(cut[2]!), kind = w.animals?.kinds.find((x) => [x.key, x.name, x.plural, ...(w.prototypes.find((p) => p.key === x.proto)?.aliases ?? [])].some((n) => stem(n) === said));
		if (!kind?.slaughter?.length || Number(cut[1]) < 1) throw new CommandError(`„${cut[2]!.slice(0, 30)}“ wird nicht geschlachtet.`);
		slaughter = { kind: kind.key, count: Math.min(20, Number(cut[1])) };
		rest = rest.replace(cut[0], " ").trim();
	}
	const only = /^(?:nur|only)\s+(?:(beete?|beds?)|(tiere?|animals?)|(hund|katze|wachen?|dog|cat))$/i.exec(rest);
	if (rest && !only) throw new NotUnderstood(usage);
	const what = { beds: !only || !!only[1], herds: !only || !!only[2] || !!slaughter, guards: !only || !!only[2] || !!only[3], ...(slaughter ? { slaughter } : {}) };
	if ((await all(c)).some((k) => k.accountId === c.account!.accountId)) throw new CommandError("Du hast in dieser Gegend schon einen Pflegeauftrag; „pflegeauftrag ab“ beendet ihn.");
	const g = await goodsOf(c.space, w, { accountId: c.account.accountId, ...what }, c.txn);
	const covers = { ...what, beds: what.beds && g.beds.length > 0, herds: what.herds && g.houses.length > 0, guards: what.guards && g.guards.length > 0 };
	if (!covers.beds && !covers.herds && !covers.guards) throw new CommandError("In dieser Gegend hast du nichts, was gepflegt werden könnte.");
	const purse = (await inventory(c)).filter((i) => i.f.proto === w.currency);
	if (purse.length < days * pay) throw new CommandError(`Dafür brauchst du ${coinsWord(days * pay)}; sie liegen beim Auftrag und werden Tag für Tag ausgezahlt.`);
	const kept = await decayNowOf(c.space, c.txn);
	const k: CareFields = { careId: `care-${randomBytes(6).toString("hex")}`, room: c.actor.room, owner: c.actor.charId, ownerName: c.actor.name, accountId: c.account.accountId, ...covers, what: whatOf(w, covers), days, left: days, pay, lastDay: 0, dueWorldMs: kept + (now ? 0 : d.waitMs), untilWorldMs: kept + (days + d.graceDays) * DAY, at: timeNow() };
	for (const i of purse.slice(0, days * pay)) await move(c, i.f, c.actor.charId, k.careId);
	await putCare(c.space, c.txn, k);
	await msg(c, "*", "info", `${c.actor.name} sucht Pflege für ${daysWord(days)} zu je ${coinsWord(pay)}: ${k.what}.`);
	const hint = pay >= d.helperPay ? `Findet sich niemand, übernimmt ${d.helper} den Auftrag${now ? " gleich" : ""}.` : `${d.helper} springt erst ab ${coinsWord(d.helperPay)} am Tag ein.`;
	await msg(c, c.actor.charId, "info", `Futter kommt aus deinen Truhen, Ernte und Erträge gehen hinein${g.chests.length ? "" : "; du hast hier aber noch keine Truhe"}. ${hint}`);
}

/** A day is done when nothing is dry or hungry any more: its wage is paid, once a day. */
async function settleDay(space: SpaceLike, txn: string, w: WorldDef, k: CareFields, kept: number): Promise<{ paid: number; ended: boolean; back: number }> {
	const coins = (await itemsAt(space, k.careId, txn)).slice(0, k.pay);
	let paid = 0;
	for (const it of coins) {
		const e = await space.takeIfExists({ type: "Item", fields: { itemId: it.itemId, location: k.careId } }, NO_WAIT, { txn });
		if (!e) continue;
		if (k.worker) await space.write({ type: e.type, types: e.types.slice(1), fields: { ...e.fields, location: k.worker, x: -1, y: -1 } as never }, txn, FOREVER);
		paid++;
	}
	k.left--;
	k.lastDay = kept;
	k.dueWorldMs = kept + w.care!.missMs;
	if (k.worker && k.workerAccount) {
		await creditFor(space, txn, k.workerAccount, k.workerName ?? "", "pflege", 2);
		await creditFor(space, txn, k.accountId, k.ownerName, "lohn", 2);
	}
	const ended = k.left <= 0;
	return { paid, ended, back: ended ? await refund(space, txn, w, k, kept) : 0 };
}
const dayText = (k: CareFields, did: string[], lacks: string[]) => `${k.workerName} hat heute nach deinem Hof gesehen (Tag ${k.days - k.left} von ${k.days})${did.length ? `: ${did.join(", ")}` : ""}.${lacks.length ? ` Es fehlte: ${lacks.join(", ")}.` : ""}${k.left <= 0 ? " Damit ist der Pflegeauftrag erfüllt." : ""}`;

async function work(c: CommandCtx): Promise<void> {
	const w = c.world, d = w.care!, mine = (await all(c)).filter((k) => k.worker === c.actor.charId);
	if (!mine.length) throw new CommandError("Du hast in dieser Gegend keinen Pflegeauftrag übernommen. An den Märkten hängen sie aus („pflegeauftrag“).");
	const kept = await decayNowOf(c.space, c.txn), lines: string[] = [];
	let any = false, busy = false;
	for (const m of mine) {
		// one yard a command: each is as much as a transaction holds
		if (busy) { lines.push(`Für ${m.ownerName} tippe „pflegeauftrag arbeite“ noch einmal.`); continue; }
		const k = await takeCare(c, m.careId), r = await careRoom(c.space, c.txn, w, k, c.actor.room);
		if (!r.any) { await putCare(c.space, c.txn, k); continue; }
		any = true;
		busy = r.did.length > 0;
		if (r.did.length) await msg(c, "*", "emote", `${c.actor.name} sieht nach dem Hof von ${k.ownerName}: ${r.did.join(", ")}.`);
		if (r.lacks.length) lines.push(`Bei ${k.ownerName} fehlt: ${r.lacks.join(", ")}. Das ist nicht deine Schuld; ${k.ownerName} erfährt es.`);
		const open = await careOpen(c.space, w, k, c.txn);
		if (open.length) lines.push(`Für ${k.ownerName} ist noch etwas zu tun: ${open.map((x) => roomName(w, x)).join(", ")}.`);
		else if (k.lastDay && kept - k.lastDay < d.dayMs) lines.push(`Bei ${k.ownerName} ist für heute alles getan; der nächste Lohn kommt morgen.`);
		else {
			// the work and the wage are both as much as a transaction holds: the wage is the character's next command
			k.seen = { at: kept, did: r.did, lacks: r.lacks };
			await goOn(c, "pflegeauftrag lohn");
		}
		await putCare(c.space, c.txn, k);
	}
	if (!any) throw new CommandError(`Hier steht nichts, was du pflegst. Geh zu: ${(await Promise.all(mine.map(async (k) => `${k.ownerName} (${(await careRooms(c.space, w, k)).map((x) => roomName(w, x)).join(", ")})`))).join("; ")}.`);
	if (lines.length) await msg(c, c.actor.charId, "info", lines.join("\n"));
}
/** `lohn`: pays the days whose work the visit before finished; `arbeite` sends it. */
async function wages(c: CommandCtx): Promise<void> {
	const w = c.world, kept = await decayNowOf(c.space, c.txn);
	const m = (await all(c)).find((k) => k.worker === c.actor.charId && k.seen);
	if (!m) throw new CommandError("Erst die Arbeit: „pflegeauftrag arbeite“ auf dem Hof, den du pflegst.");
	const k = await takeCare(c, m.careId), seen = k.seen;
	if (k.worker !== c.actor.charId || !seen) throw new CommandError("Dieser Pflegeauftrag ist gerade nicht greifbar; bitte noch einmal.");
	delete k.seen;
	const s = await settleDay(c.space, c.txn, w, k, kept);
	await tell(c.space, c.txn, k, k.owner, dayText(k, seen.did, seen.lacks));
	if (!s.ended) await putCare(c.space, c.txn, k);
	await msg(c, c.actor.charId, "info", `Der Tag bei ${k.ownerName} ist geschafft: Du bekommst ${coinsWord(s.paid)}.${s.ended ? " Der Pflegeauftrag ist erfüllt, danke!" : ` Es bleiben ${daysWord(k.left)}.`}`);
}

const USAGE = "So geht es: pflegeauftrag, pflegeauftrag biete <n> tage für <n>, pflegeauftrag nimm <nr>, pflegeauftrag arbeite, pflegeauftrag aufgeben, pflegeauftrag ab.";
const pflegeauftrag: Command = {
	key: "pflegeauftrag", aliases: ["pflegeaufträge", "pflegeauftraege", "betreuung", "care"],
	help: "pflegeauftrag – jemanden bezahlen, der deine Beete gießt und deine Tiere füttert, oder das für andere tun (am Markt: pflegeauftrag biete <n> tage für <n> [nur beete|nur tiere|nur hund] [schlachte <n> <tier>] [sofort]; pflegeauftrag nimm <nr>; beim Hof: pflegeauftrag arbeite; pflegeauftrag aufgeben; pflegeauftrag ab: deinen beenden)",
	async func(c, arg) {
		const d = c.world.care, w = c.world;
		if (!d || !w.garden) throw new CommandError("In dieser Welt gibt es keine Pflegeaufträge.");
		const [word = "", ...rest] = arg.trim().split(/\s+/), tail = rest.join(" "), board = w.market.rooms.includes(c.actor.room);
		const here = (await all(c)).filter((k) => !k.worker && !k.helper && k.room === c.actor.room);
		if (!word) {
			const own = (await all(c)).filter((k) => k.accountId === c.account?.accountId), taken = (await all(c)).filter((k) => k.worker === c.actor.charId), lines: string[] = [];
			if (board) lines.push(...(here.length ? ["Gesucht wird Pflege („pflegeauftrag nimm <nr>“):", ...here.map((k, i) => `  ${i + 1}. ${lineOf(k)}`)] : ["Gerade sucht hier niemand Pflege."]));
			for (const k of own) lines.push(`Dein Auftrag: ${k.what}; noch ${daysWord(k.left)}, ${k.workerName ? `es kümmert sich ${k.workerName}` : "noch hat ihn niemand übernommen"}.`);
			for (const k of taken) lines.push(`Du pflegst für ${k.ownerName}: ${k.what}; noch ${daysWord(k.left)}. Orte: ${(await careRooms(c.space, w, k)).map((x) => roomName(w, x)).join(", ")} („pflegeauftrag arbeite“ dort).`);
			if (!board && !own.length && !taken.length) lines.push("Pflegeaufträge hängen an den Märkten. „pflegeauftrag biete 7 tage für 6“ vergibt dort einen.");
			return msg(c, c.actor.charId, "info", lines.join("\n"));
		}
		if (/^(?:arbeite|arbeiten|versorge|work)$/i.test(word)) return work(c);
		if (/^(?:lohn|wage)$/i.test(word)) return wages(c);
		if (/^(?:biete|suche|vergib|offer)$/i.test(word)) {
			if (!board) throw new CommandError("Pflegeaufträge vergibst du an einem Markt.");
			return offer(c, d, tail);
		}
		if (/^(?:nimm|take)$/i.test(word)) {
			if (!c.account || c.account.guest) throw new CommandError("Gäste übernehmen keine Pflegeaufträge; registriere dich dafür.");
			const k0 = here[Number(rest[0]) - 1];
			if (!k0) throw new CommandError("Diese Nummer hängt hier nicht. „pflegeauftrag“ zeigt, was aushängt.");
			if (k0.accountId === c.account.accountId) throw new CommandError("Das ist dein eigener Pflegeauftrag.");
			if ((await all(c)).filter((k) => k.worker === c.actor.charId).length >= d.maxTaken) throw new CommandError(`Mehr als ${d.maxTaken} Höfe pflegt niemand zugleich.`);
			const k = await takeCare(c, k0.careId);
			if (k.worker || k.helper) throw new CommandError("Zu spät – den hat gerade jemand übernommen.");
			k.worker = c.actor.charId; k.workerName = c.actor.name; k.workerAccount = c.account.accountId;
			k.dueWorldMs = (await decayNowOf(c.space, c.txn)) + d.missMs;
			await putCare(c.space, c.txn, k);
			await tell(c.space, c.txn, k, k.owner, `${c.actor.name} übernimmt deinen Pflegeauftrag.`);
			return msg(c, c.actor.charId, "info", `Du pflegst ab jetzt den Hof von ${k.ownerName}: ${k.what}. Geh einmal am Tag hin und tippe dort „pflegeauftrag arbeite“: ${(await careRooms(c.space, w, k)).map((x) => roomName(w, x)).join(", ")}. Futter liegt in den Truhen, den Lohn (${coinsWord(k.pay)}) gibt es für jeden Tag.`);
		}
		if (/^(?:aufgeben|abandon)$/i.test(word)) {
			const k0 = (await all(c)).filter((k) => k.worker === c.actor.charId)[Math.max(0, (Number(rest[0]) || 1) - 1)];
			if (!k0) throw new CommandError("Du hast in dieser Gegend keinen Pflegeauftrag übernommen.");
			const k = await takeCare(c, k0.careId);
			await reopen(c.space, c.txn, k, (await decayNowOf(c.space, c.txn)) + d.waitMs);
			await tell(c.space, c.txn, k, k.owner, `${c.actor.name} gibt deinen Pflegeauftrag zurück; er hängt wieder aus.`);
			return msg(c, c.actor.charId, "info", `Du gibst den Pflegeauftrag von ${k.ownerName} zurück.`);
		}
		if (/^(?:ab|beenden|zurück|zurueck|cancel)$/i.test(word)) {
			const k0 = (await all(c)).find((k) => k.accountId === c.account?.accountId);
			if (!k0) throw new CommandError("Du hast in dieser Gegend keinen Pflegeauftrag.");
			const k = await takeCare(c, k0.careId), back = await refund(c.space, c.txn, w, k, await decayNowOf(c.space, c.txn));
			if (k.worker) await tell(c.space, c.txn, k, k.worker, `${k.ownerName} ist wieder da und beendet den Pflegeauftrag. Danke für deine Hilfe!`);
			return msg(c, c.actor.charId, "info", `Dein Pflegeauftrag ist beendet; du bekommst ${coinsWord(back)} zurück.`);
		}
		throw new NotUnderstood(USAGE);
	},
};
export const CARE_COMMANDS: Command[] = [pflegeauftrag];

async function reopen(space: SpaceLike, txn: string, k: CareFields, due: number): Promise<void> {
	delete k.worker; delete k.workerName; delete k.workerAccount; delete k.seen;
	k.dueWorldMs = due;
	await putCare(space, txn, k);
}

/** The contracts' recurring job (in "garden"): one whose worker did not come hangs out again, one nobody took goes to the
 *  helper when its wage is enough, the helper does its day, and one past its time ends with the rest paid back. */
export async function careTick(space: SpaceLike, w: WorldDef): Promise<number> {
	const d = w.care;
	if (!d || !w.garden) return 0;
	const kept = await decayNowOf(space);
	let done = 0;
	const within = async (careId: string, fn: (txn: string, k: CareFields) => Promise<boolean>): Promise<void> => {
		const txn = (await space.createTransaction(10_000)).id;
		try {
			const e = await space.takeIfExists({ type: "Care", fields: { careId } }, NO_WAIT, { txn });
			if (!e || !(await fn(txn, fieldsOf<CareFields>(e)))) { await space.abort(txn); return; }
			await space.commit(txn);
			done++;
		} catch (err) { await space.abort(txn).catch(() => {}); throw err; }
	};
	for (const e of await space.readAll({ type: "Care" })) {
		const k0 = fieldsOf<CareFields>(e);
		if (k0.untilWorldMs <= kept) {
			await within(k0.careId, async (txn, k) => {
				const back = await refund(space, txn, w, k, kept);
				await tell(space, txn, k, k.owner, `Dein Pflegeauftrag ist abgelaufen; ${coinsWord(back)} bekommst du zurück.`);
				return true;
			});
		} else if (k0.worker && k0.dueWorldMs <= kept) {
			await within(k0.careId, async (txn, k) => {
				if (!k.worker || k.dueWorldMs > kept) return false;
				await tell(space, txn, k, k.worker, `Du warst lange nicht auf dem Hof von ${k.ownerName}; der Pflegeauftrag hängt wieder aus.`);
				await reopen(space, txn, k, kept);
				return true;
			});
		} else if (!k0.worker && !k0.helper && k0.pay >= d.helperPay && k0.dueWorldMs <= kept) {
			await within(k0.careId, async (txn, k) => {
				if (k.worker || k.helper) return false;
				k.helper = true; k.workerName = d.helper;
				await putCare(space, txn, k);
				await tell(space, txn, k, k.owner, `${d.helper} übernimmt deinen Pflegeauftrag.`);
				return true;
			});
		} else if (k0.helper && (!k0.lastDay || kept - k0.lastDay >= DAY)) {
			// a room a transaction, then the day
			const did: string[] = [], lacks = new Set<string>();
			for (const room of await careRooms(space, w, k0)) await within(k0.careId, async (txn, k) => {
				const r = await careRoom(space, txn, w, k, room);
				did.push(...r.did); r.lacks.forEach((x) => lacks.add(x));
				await putCare(space, txn, k);
				return true;
			});
			await within(k0.careId, async (txn, k) => {
				if (!k.helper || (k.lastDay && kept - k.lastDay < DAY)) return false; // another worker of the world paid it
				const s = await settleDay(space, txn, w, k, kept);
				await tell(space, txn, k, k.owner, dayText(k, did, [...lacks]));
				if (!s.ended) await putCare(space, txn, k);
				return true;
			});
		}
	}
	return done;
}
