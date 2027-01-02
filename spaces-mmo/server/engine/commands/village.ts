// Large orders and the village's stock (docs/handel-plan-2026-12-29.en.md step 2): goals a village reaches together.
//
// - At each market board one large order hangs for some days („Für eine Hochzeit: 10 Kuchen“). Anyone brings part of it and is
//   paid at once per piece; when it is complete, all who gave are thanked by name and in their reputation, the more the more
//   they gave. One that is not filled ends without harm. Then the board rests a while.
// - The stock of an island is filled with food as a gift. Full, it brings a village festival: for some days everyone on the
//   island rests half as long after work, and the village grows: every fire of the island gives a little more light to
//   build in, for good. The next stock is larger. It never goes down, and an unfilled one costs nothing.
import { FOREVER, NO_WAIT, type SpaceLike } from "phi-spaces";
import { basePrice } from "../../../shared/tradeship.ts";
import { fieldsOf, type FeastFields, type FeastRestFields, type GiftFields, type VillageStockFields } from "../../model.ts";
import { peek } from "../../space.ts";
import { decayNowOf, patienceOf, worldNowOf } from "../clock.ts";
import type { Command } from "../cmdsets.ts";
import { CommandError, inventory, itemsNamed, msg, NotUnderstood, type CommandCtx } from "../context.ts";
import { creditFor } from "../deeds.ts";
import { resolvePrototype, spawn } from "../prototypes.ts";
import { randomBytes, randomInt, timeNow } from "../source.ts";
import type { WorldDef } from "../world.ts";
import { amount, days, human, plural } from "./build.ts";
import { sellable } from "./depot.ts";
import { epochOf, islandOf } from "./epoch.ts";
import { consume } from "./trade.ts";

const coinsWord = (n: number) => plural(n, "Münze", "Münzen");
const nameOf = (w: WorldDef, proto: string) => w.prototypes.find((p) => p.key === proto)?.name ?? proto;
const villageOf = (c: CommandCtx) => { const d = c.world.village; if (!d) throw new CommandError("In dieser Welt gibt es das nicht."); return d; };
function member(c: CommandCtx): string {
	if (!c.account || c.account.guest) throw new CommandError("Gäste können nicht tauschen oder handeln; registriere dich dafür.");
	if (!human(c)) throw new CommandError("Das machen die Menschen des Dorfs.");
	return c.account.accountId;
}
/** Adds `n` to the actor's part. */
const giveTo = (by: GiftFields[], accountId: string, name: string, n: number): GiftFields[] => by.some((g) => g.accountId === accountId) ? by.map((g) => (g.accountId === accountId ? { ...g, name, n: g.n + n } : g)) : [...by, { accountId, name, n }];
/** Who gave, the most first. */
export const byWorth = (by: readonly GiftFields[]): GiftFields[] => [...by].sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));
const thanks = (by: GiftFields[]) => byWorth(by).slice(0, 5).map((g) => g.name).join(", ");
/** So many filled rounds of a stock are kept with their givers, and so many givers of each. */
const PAST_ROUNDS = 5, PAST_GIVERS = 30;
/** A gift to the stock, what it was noted with its worth. */
const noted = (by: GiftFields[], accountId: string, name: string, worth: number, proto: string, n: number): GiftFields[] => giveTo(by, accountId, name, worth).map((g) => g.accountId !== accountId ? g
	: { ...g, ...(!g.gave && g.n > worth ? { more: true as const } : {}), gave: { ...g.gave, [proto]: (g.gave?.[proto] ?? 0) + n } });
/** A line of the world to every room of an island. */
async function tellIsland(space: SpaceLike, txn: string, w: WorldDef, island: string, room: string, text: string, leaseMs: number): Promise<void> {
	for (const r of w.rooms) if (r.roomId === room || (island && r.island === island)) await space.write({ type: "Msg", fields: { room: r.roomId, to: "*", kind: "world", text, from: "", at: timeNow() } as never }, txn, leaseMs);
}

const feastLine = (f: FeastFields) => `${f.text} Es fehlen noch ${f.count - f.have} von ${f.count} ${f.name}; je Stück ${coinsWord(f.pay)}.`;
const bestellung: Command = {
	key: "bestellung", aliases: ["bestellungen", "großbestellung", "grossbestellung", "feast"],
	help: "bestellung – die große Bestellung am Marktbrett, die alle gemeinsam erfüllen, z. B. Kuchen für eine Hochzeit (bestellung liefere [n|alle]: deinen Teil bringen, bezahlt wird sofort je Stück)",
	async func(c, arg) {
		const d = villageOf(c), w = c.world;
		if (!w.market.rooms.includes(c.actor.room)) throw new CommandError("Große Bestellungen hängen an den Märkten.");
		const [word = "", ...rest] = arg.trim().split(/\s+/), e = await peek(c.space, { type: "Feast", fields: { room: c.actor.room } }, { txn: c.txn });
		if (!e) throw new CommandError("Gerade hängt hier keine große Bestellung; in ein, zwei Tagen kommt wieder eine.");
		if (!word) { const f = fieldsOf<FeastFields>(e), left = f.untilWorldMs - (await decayNowOf(c.space, c.txn)); return msg(c, c.actor.charId, "info", `${feastLine(f)} Sie hängt noch ${days(left)}. „bestellung liefere alle“ bringt, was du davon trägst.${f.by.length ? ` Geholfen haben: ${thanks(f.by)}.` : ""}`); }
		if (!/^(?:liefere|liefern|bringe|deliver)$/i.test(word)) throw new NotUnderstood("So geht es: bestellung, bestellung liefere [n|alle].");
		const accountId = member(c), t = await c.space.takeIfExists({ type: "Feast", fields: { feastId: String(e.fields.feastId) } }, 5_000, { txn: c.txn });
		if (!t) throw new CommandError("Gerade liefert jemand anderes; bitte noch einmal.");
		const f = fieldsOf<FeastFields>(t), said = /^(\d+|alles?|all)?/i.exec(rest[0] ?? "")?.[1];
		const mine = (await inventory(c)).filter((i) => i.f.proto === f.proto && sellable(w, i.f));
		if (!mine.length) throw new CommandError(`${f.name} trägst du nicht bei dir.`);
		const asked = said && /^\d+$/.test(said) ? Number(said) : said ? mine.length : 1;
		if (asked < 1 || asked > mine.length) throw new CommandError(`Davon trägst du nur ${mine.length}.`);
		// each thing and coin is an entry of this one transaction (depot.ts)
		const n = Math.min(asked, f.count - f.have, d.maxPieces, Math.max(1, Math.floor(d.maxPay / f.pay)));
		for (const i of mine.slice(0, n)) await consume(c, i.f, c.actor.charId);
		const coin = await resolvePrototype(c.space, w.currency);
		if (coin) for (let i = 0; i < n * f.pay; i++) await spawn(c.space, c.txn, w, coin, { location: c.actor.charId, x: -1, y: -1 });
		const next: FeastFields = { ...f, have: f.have + n, by: giveTo(f.by, accountId, c.actor.name, n) };
		await msg(c, "*", "info", `$you() $conj(lieferst|liefert) ${n}× ${f.name} für die Bestellung und $conj(bekommst|bekommt) ${coinsWord(n * f.pay)}.`, { templ: true });
		if (next.have < next.count) {
			await c.space.write({ type: "Feast", fields: next as never }, c.txn, FOREVER);
			return msg(c, c.actor.charId, "info", `Es fehlen noch ${next.count - next.have}.${n < asked ? " Liefere einfach weiter." : ""}`);
		}
		for (const g of next.by) await creditFor(c.space, c.txn, g.accountId, g.name, "fest", Math.max(5, Math.min(20, Math.round((20 * g.n) / next.count))));
		await c.space.write({ type: "FeastRest", fields: { room: f.room, untilWorldMs: (await decayNowOf(c.space, c.txn)) + d.restMs } satisfies FeastRestFields as never }, c.txn, FOREVER);
		await tellIsland(c.space, c.txn, w, islandOf(w, f.room) ?? "", f.room, `Die große Bestellung ist erfüllt: ${f.count}× ${f.name}! ${f.done} Danke an ${thanks(next.by)}.`, c.msgLeaseMs);
	},
};

/** What the next stock takes, in worth, at a level of the village. */
export const stockGoal = (w: WorldDef, level: number) => w.village!.goal * (Math.min(level, w.village!.maxGoal - 1) + 1);
const freshStock = (island: string): VillageStockFields => ({ island, points: 0, level: 0, festUntilWorldMs: 0, by: [] });
/** Light points the village's growth adds to each fire of its island (build.ts lightOf). */
export async function villageLight(space: SpaceLike, w: WorldDef, island: string, txn: string | null): Promise<number> {
	if (!w.village) return 0;
	const e = await peek(space, { type: "VillageStock", fields: { island } }, txn ? { txn } : {});
	return e ? Math.min(fieldsOf<VillageStockFields>(e).level, w.village.maxLight) * w.village.light : 0;
}
/** Whether the island of `room` celebrates its full stock (chapel.ts blessed). */
export async function celebrates(space: SpaceLike, w: WorldDef, room: string, now: number): Promise<boolean> {
	if (!w.village) return false;
	const e = await peek(space, { type: "VillageStock", fields: { island: islandOf(w, room) ?? "" } });
	return !!e && fieldsOf<VillageStockFields>(e).festUntilWorldMs > now;
}

const vorrat: Command = {
	key: "vorrat", aliases: ["dorfvorrat", "larder"],
	help: "vorrat – der Vorrat des Dorfs am Markt: wie voll er ist (vorrat gib [n|alle] <ding>: Lebensmittel spenden); ist er voll, feiert die ganze Insel, und an ihren Feuern ist Platz für mehr Bauten",
	async func(c, arg) {
		const d = villageOf(c), w = c.world;
		if (!w.market.rooms.includes(c.actor.room)) throw new CommandError("Der Dorfvorrat liegt an den Märkten.");
		const island = islandOf(w, c.actor.room) ?? "", takes = (proto: string) => (d.takes.includes(proto) || !!w.food?.foods[proto]) && basePrice(w, proto) > 0;
		const [word = "", ...rest] = arg.trim().split(/\s+/), now = await worldNowOf(c.space, c.txn);
		if (!word) {
			const e = await peek(c.space, { type: "VillageStock", fields: { island } }, { txn: c.txn }), v = e ? fieldsOf<VillageStockFields>(e) : freshStock(island), goal = stockGoal(w, v.level);
			return msg(c, c.actor.charId, "info", [
				`Der Dorfvorrat (${island}) ist zu ${Math.floor((100 * v.points) / goal)} % gefüllt (${v.points} von ${goal}).${v.level ? ` Er war schon ${v.level}× voll.` : ""}`,
				...(v.festUntilWorldMs > now ? ["Das Dorf feiert: Nach der Arbeit ruhst du nur halb so lange."] : []),
				"Ist er voll, feiert die ganze Insel, und an ihren Feuern ist Platz für mehr Bauten. „vorrat gib 5 brot“ spendet Lebensmittel.",
				...(v.by.length ? [`Gegeben haben: ${byWorth(v.by).slice(0, 10).map((g) => `${g.name} (${g.n})`).join(", ")}.`] : []),
			].join("\n"));
		}
		if (!/^(?:gib|geben|spende|spenden|give)$/i.test(word)) throw new NotUnderstood("So geht es: vorrat, vorrat gib [n|alle] <ding>.");
		const accountId = member(c), { n: asked, name } = amount(rest.join(" ")), inv = await inventory(c), hit = name ? itemsNamed(w, inv.filter((i) => takes(i.f.proto)), name)[0] ?? itemsNamed(w, inv, name)[0] : undefined;
		if (!hit) throw new NotUnderstood(name ? `Du trägst nichts, was „${name.slice(0, 30)}“ heißt.` : "Was gibst du? Zum Beispiel: vorrat gib 5 brot");
		if (!takes(hit.f.proto)) throw new CommandError(`${nameOf(w, hit.f.proto)} gehört nicht in den Dorfvorrat; gebraucht werden Lebensmittel.`);
		const mine = inv.filter((i) => i.f.proto === hit.f.proto && sellable(w, i.f));
		if (!mine.length || (asked ?? 1) < 1 || (asked ?? 0) > mine.length) throw new CommandError(`Davon trägst du nur ${mine.length}.`);
		const n = Math.min(asked ?? mine.length, d.maxPieces), worth = n * basePrice(w, hit.f.proto);
		const t = await c.space.takeIfExists({ type: "VillageStock", fields: { island } }, 5_000, { txn: c.txn });
		// the first gift of an island writes it: `unique`, so two first ones do not both
		const v = t ? fieldsOf<VillageStockFields>(t) : freshStock(island);
		for (const i of mine.slice(0, n)) await consume(c, i.f, c.actor.charId);
		const before = v.by.find((g) => g.accountId === accountId)?.n ?? 0, by = noted(v.by, accountId, c.actor.name, worth, hit.f.proto, n), points = v.points + worth, goal = stockGoal(w, v.level);
		const credit = Math.floor((before + worth) / 10) - Math.floor(before / 10);
		if (credit) await creditFor(c.space, c.txn, accountId, c.actor.name, "vorrat", credit);
		await msg(c, "*", "info", `$you() $conj(gibst|gibt) ${n}× ${nameOf(w, hit.f.proto)} in den Dorfvorrat.`, { templ: true });
		// a great gift fills more than one
		let level = v.level, over = points;
		while (over >= stockGoal(w, level)) { over -= stockGoal(w, level); level++; }
		const full = level > v.level;
		const next: VillageStockFields = full ? { island, points: over, level, festUntilWorldMs: now + d.festMs * (await patienceOf(c.space, c.txn)), by: [], past: [...(v.past ?? []), { level, at: timeNow(), by: byWorth(by).slice(0, PAST_GIVERS) }].slice(-PAST_ROUNDS) } : { ...v, points, by };
		try { await c.space.write({ type: "VillageStock", fields: next as never }, c.txn, FOREVER, t ? {} : { unique: ["island"] }); }
		catch (x) { if (/unique entry already exists/.test((x as Error).message)) throw new CommandError("Gerade gibt jemand anderes etwas; bitte noch einmal."); throw x; }
		if (!full) return msg(c, c.actor.charId, "info", `Der Dorfvorrat ist jetzt zu ${Math.floor((100 * points) / goal)} % gefüllt.`);
		await tellIsland(c.space, c.txn, w, island, c.actor.room, `Der Dorfvorrat ist voll, und die ganze Insel feiert ein Dorffest! ${days(d.festMs)} lang ruht jeder nach der Arbeit nur halb so lange.${v.level < d.maxLight ? " An allen Feuern der Insel ist jetzt Platz für mehr Bauten." : ""} Danke an ${thanks(by)}.`, c.msgLeaseMs);
	},
};
export const VILLAGE_COMMANDS: Command[] = [bestellung, vorrat];

/** The boards' large orders (in "orders"): one past its time ends, and a board without one gets the next when its rest is over. */
export async function feastTick(space: SpaceLike, w: WorldDef): Promise<number> {
	const d = w.village;
	if (!d) return 0;
	const kept = await decayNowOf(space);
	let done = 0;
	for (const room of w.market.rooms) {
		if (!w.rooms.some((r) => r.roomId === room)) continue; // a market of another region
		const e = await peek(space, { type: "Feast", fields: { room } }), rest = await peek(space, { type: "FeastRest", fields: { room } });
		if (e ? fieldsOf<FeastFields>(e).untilWorldMs > kept : rest && fieldsOf<FeastRestFields>(rest).untilWorldMs > kept) continue;
		const epoch = await epochOf(space, islandOf(w, room)), kinds = d.feasts.filter((k) => (k.epoch ?? 1) <= epoch);
		if (!e && !kinds.length) continue;
		const txn = (await space.createTransaction(10_000)).id;
		try {
			const old = e ?? rest;
			if (old && !(await space.takeIfExists({ type: e ? "Feast" : "FeastRest", id: old.id }, NO_WAIT, { txn }))) { await space.abort(txn); continue; } // a delivery right now, or another worker
			if (e) await space.write({ type: "FeastRest", fields: { room, untilWorldMs: kept + d.restMs } satisfies FeastRestFields as never }, txn, FOREVER);
			else {
				const k = kinds[randomInt(0, kinds.length)]!;
				const f: FeastFields = { feastId: `fest-${randomBytes(6).toString("hex")}`, room, text: k.text, done: k.done, proto: k.proto, name: nameOf(w, k.proto), count: k.count, have: 0, pay: Math.floor(basePrice(w, k.proto) * d.payFactor), by: [], untilWorldMs: kept + d.feastMs };
				await space.write({ type: "Feast", fields: f as never }, txn, FOREVER, { unique: ["room"] });
			}
			await space.commit(txn);
			done++;
		} catch (err) { await space.abort(txn).catch(() => {}); if (/unique entry already exists/.test((err as Error).message)) continue; throw err; }
	}
	return done;
}
