// The winter store and the trade ship (docs/handel-plan-2026-12-29.en.md): somebody always buys. At every market board stands
// the winter store: `winterlager verkaufe` takes any ware in any number for a small sure price, `winterlager kaufe` sells
// every ware it deals in for a good deal more than the ship pays, so nobody earns by carrying from one to the other. The
// trade ship calls at each market on its own weekday (shared/tradeship.ts) and pays the full price, more for what it seeks.
// Both pay with coins the world makes and take what is bought for good; what holds the coins back is the falling price: from
// a number of pieces a week on (per account, market and ware: a WeekSale entry, gone by its lease) they pay less.
import { NO_WAIT, FOREVER, type SpaceLike } from "phi-spaces";
import { basePrice, dayOf, nextCall, payFor, wantsAt, WEEKDAYS } from "../../../shared/tradeship.ts";
import { fieldsOf, type ItemFields, type WeekSaleFields } from "../../model.ts";
import type { Command } from "../cmdsets.ts";
import { CommandError, inventory, itemsNamed, msg, NotUnderstood, type CommandCtx } from "../context.ts";
import { resolvePrototype, spawn } from "../prototypes.ts";
import { timeNow } from "../source.ts";
import type { WorldDef } from "../world.ts";
import { ARTICLE } from "./build.ts";
import { consume, protoNamed } from "./trade.ts";

/** How long the count of a week's sales is kept (real time): past the week it counts for. */
const TALLY_MS = 8 * 86_400_000;
const coinsWord = (n: number) => `${n} Münze${n === 1 ? "" : "n"}`;
const protoName = (w: WorldDef, proto: string) => w.prototypes.find((p) => p.key === proto)?.name ?? proto;
const roomName = (w: WorldDef, room: string) => (w.allRooms ?? w.rooms).find((r) => r.roomId === room)?.name ?? room;
const lot = (n: number, name: string) => (n > 1 ? `${n}× ${name}` : name);

function depotHere(c: CommandCtx) {
	const d = c.world.depot;
	if (!d) throw new CommandError("In dieser Welt gibt es kein Winterlager.");
	if (!c.world.market.rooms.includes(c.actor.room)) throw new CommandError("Das Winterlager steht an jedem Markt, neben dem Marktbrett.");
	return d;
}
function noGuest(c: CommandCtx): string {
	if (!c.account || c.account.guest) throw new CommandError("Gäste können nicht tauschen oder handeln; registriere dich dafür.");
	return c.account.accountId;
}
type Rate = { where: "lager" | "schiff"; share: (proto: string) => number; full: number; late: number; maxPay: number; maxPieces: number };

/** What of the pack a buyer takes: a ware with a price, no worn tool, nothing of a bred sort (it is one of its kind). */
export const sellable = (w: WorldDef, f: ItemFields) => {
	const wear = w.prototypes.find((p) => p.key === f.proto)?.wear;
	return f.proto !== w.currency && basePrice(w, f.proto) > 0 && !f.variety && (f.wear === undefined || wear === undefined || f.wear >= wear);
};
const weekKey = (c: CommandCtx, accountId: string, r: Rate, proto: string) => ({ accountId, room: c.actor.room, where: r.where, proto, week: dayOf(timeNow()).week });
const soldOf = (es: Array<{ fields: unknown }>) => es.reduce((n, e) => n + Number((e.fields as WeekSaleFields).count), 0);

/** Sells `[n|alle] <ding>` from the pack at the rate `r`: the things go for good, the coins come, in one transaction. One
 *  sale takes at most `maxPieces` and pays at most `maxPay` coins (each is an entry); the rest stays in the pack for the next. */
async function sell(c: CommandCtx, r: Rate, arg: string, usage: string): Promise<{ n: number; name: string; pay: number }> {
	const accountId = noGuest(c), w = c.world;
	const m = /^(?:(\d+|alles?|all)\s*[x×]?\s+)?(.+)$/i.exec(arg.trim().replace(ARTICLE, ""));
	if (!m) throw new NotUnderstood(usage);
	const inv = await inventory(c), hit = itemsNamed(w, inv, m[2]!)[0];
	if (!hit) throw new NotUnderstood(`Du trägst nichts, was „${m[2]!.slice(0, 30)}“ heißt.`);
	const proto = hit.f.proto, name = protoName(w, proto), base = basePrice(w, proto);
	if (proto === w.currency) throw new CommandError("Münzen gegen Münzen zu tauschen ergibt nichts.");
	if (!base) throw new CommandError(`${name} kauft hier niemand an.`);
	const all = inv.filter((i) => i.f.proto === proto), good = all.filter((i) => sellable(w, i.f));
	if (!good.length) throw new CommandError(`${name} wird nur unbenutzt und als gewöhnliche Sorte angekauft.`);
	const asked = m[1] === undefined ? 1 : /^\d+$/.test(m[1]) ? Number(m[1]) : good.length;
	if (asked < 1) throw new NotUnderstood(usage);
	if (asked > good.length) throw new CommandError(`Davon trägst du nur ${good.length}.`);
	const key = weekKey(c, accountId, r, proto);
	let had = 0;
	for (const e of await c.space.readAll({ type: "WeekSale", fields: key }, { txn: c.txn })) {
		const t = await c.space.takeIfExists({ type: "WeekSale", id: e.id }, NO_WAIT, { txn: c.txn });
		if (!t) throw new CommandError("Du verkaufst hier gerade schon etwas; bitte noch einmal.");
		had += fieldsOf<WeekSaleFields>(t).count;
	}
	const pay = (n: number) => payFor(base, r.share(proto), r.full, r.late, had, n);
	let n = Math.min(asked, r.maxPieces);
	while (n > 1 && pay(n) > r.maxPay) n--;
	const coins = pay(n);
	if (coins < 1) throw new CommandError(`Für so wenig ${name} gibt es keine ganze Münze; bring mehr davon.`);
	for (const i of good.slice(0, n)) await consume(c, i.f, c.actor.charId);
	const p = await resolvePrototype(c.space, w.currency);
	if (!p) throw new CommandError("Der Lohn ist verschwunden.");
	for (let i = 0; i < coins; i++) await spawn(c.space, c.txn, w, p, { location: c.actor.charId, x: -1, y: -1 });
	await c.space.write({ type: "WeekSale", fields: { ...key, count: had + n } satisfies WeekSaleFields as never }, c.txn, TALLY_MS);
	if (n < asked) await msg(c, c.actor.charId, "info", `Auf einmal gehen höchstens ${r.maxPieces} Stück und ${coinsWord(r.maxPay)}: ${lot(asked - n, name)} trägst du noch, verkaufe einfach weiter.`);
	return { n, name, pay: coins };
}
/** What one carries that is bought here, with what all of it would bring now: "10× Muschel 10 Münzen". */
async function offers(c: CommandCtx, r: Rate): Promise<string[]> {
	const m = new Map<string, number>();
	for (const i of await inventory(c)) if (sellable(c.world, i.f)) m.set(i.f.proto, (m.get(i.f.proto) ?? 0) + 1);
	const out: string[] = [];
	for (const [proto, n] of m) {
		const had = c.account ? soldOf(await c.space.readAll({ type: "WeekSale", fields: weekKey(c, c.account.accountId, r, proto) }, { txn: c.txn })) : 0;
		const pay = payFor(basePrice(c.world, proto), r.share(proto), r.full, r.late, had, n);
		if (pay > 0) out.push(`${lot(n, protoName(c.world, proto))}: ${coinsWord(pay)}`);
	}
	return out;
}

const DEPOT_USAGE = "So geht es: winterlager, winterlager verkaufe [n|alle] <ding>, winterlager kaufe [n] <ding>, winterlager preis <ding>.";
const winterlager: Command = {
	key: "winterlager", aliases: ["winterstore"],
	help: "winterlager – am Markt: Es kauft jede Ware in jeder Menge zu einem festen kleinen Preis und verkauft sie teurer (winterlager verkaufe [n|alle] <ding>; winterlager kaufe [n] <ding>; winterlager preis <ding>)",
	async func(c, arg) {
		const d = depotHere(c), w = c.world, [word = "", ...rest] = arg.trim().split(/\s+/), tail = rest.join(" ");
		const rate: Rate = { where: "lager", share: () => d.buyShare, full: d.fullPieces, late: d.lateShare, maxPay: d.maxPay, maxPieces: d.maxPieces };
		if (!word) {
			const mine = await offers(c, rate);
			return msg(c, c.actor.charId, "info", [
				"Das Winterlager kauft jede Ware, so viel du bringst, und verkauft dir, was du brauchst.",
				mine.length ? `Für das, was du trägst, zahlt es: ${mine.join("; ")}.` : "Du trägst gerade nichts, was es kauft.",
				"„winterlager verkaufe alle muscheln“, „winterlager kaufe 3 brot“, „winterlager preis schaf“. Das Handelsschiff zahlt mehr („handelsschiff“).",
			].join("\n"));
		}
		if (/^(?:verkaufe|verkaufen|sell)$/i.test(word)) {
			const s = await sell(c, rate, tail, DEPOT_USAGE);
			return msg(c, "*", "info", `$you() $conj(verkaufst|verkauft) ${lot(s.n, s.name)} für ${coinsWord(s.pay)} ans Winterlager.`, { templ: true });
		}
		if (/^(?:kaufe|kaufen|buy|preis|preise|price)$/i.test(word)) {
			const buys = /^(?:kaufe|kaufen|buy)$/i.test(word), m = /^(?:(\d+)\s*[x×]?\s+)?(.+)$/i.exec(tail.replace(ARTICLE, ""));
			if (!m) throw new NotUnderstood(DEPOT_USAGE);
			const p = protoNamed(w, m[2]!), base = p ? basePrice(w, p.key) : 0;
			if (!p || !base) throw new CommandError(`${p?.name ?? `„${m[2]!.slice(0, 30)}“`} führt das Winterlager nicht.`);
			const each = Math.ceil(base * d.sellFactor), n = Number(m[1] ?? 1);
			if (!buys) {
				// what it pays for one, or for as few as bring a whole coin
				const pay = (k: number) => payFor(base, d.buyShare, d.fullPieces, d.lateShare, 0, k);
				let k = 1;
				while (k < 10 && pay(k) < 1) k++;
				return msg(c, c.actor.charId, "info", `${p.name} im Winterlager: Kaufen kostet ${coinsWord(each)} das Stück. Verkaufst du selbst welche, bekommst du für ${k} Stück ${coinsWord(pay(k))}.`);
			}
			noGuest(c);
			if (n < 1 || n > d.maxBuy) throw new CommandError(`Auf einmal gibt es 1 bis ${d.maxBuy} Stück.`);
			const price = each * n;
			if (n > 1 && price > d.maxSpend) throw new CommandError(`Auf einmal geht das bis ${coinsWord(d.maxSpend)}; nimm weniger Stück.`);
			const purse = (await inventory(c)).filter((i) => i.f.proto === w.currency);
			if (purse.length < price) throw new CommandError(`Dafür brauchst du ${coinsWord(price)}.`);
			const made = await resolvePrototype(c.space, p.key);
			if (!made) throw new CommandError(`${p.name} ist gerade nicht da.`);
			for (const i of purse.slice(0, price)) await consume(c, i.f, c.actor.charId);
			for (let i = 0; i < n; i++) await spawn(c.space, c.txn, w, made, { location: c.actor.charId, x: -1, y: -1 });
			return msg(c, "*", "info", `$you() $conj(kaufst|kauft) ${lot(n, p.name)} für ${coinsWord(price)} im Winterlager.`, { templ: true });
		}
		throw new NotUnderstood(DEPOT_USAGE);
	},
};

const when = (inDays: number, weekday: number) => (inDays === 0 ? "heute" : inDays === 1 ? "morgen" : `am ${WEEKDAYS[weekday]}`);
const SHIP_USAGE = "So geht es: handelsschiff, handelsschiff verkaufe [n|alle] <ding>.";
const handelsschiff: Command = {
	key: "handelsschiff", aliases: ["tradeship"],
	help: "handelsschiff – wann das Handelsschiff an welchem Markt liegt und was es sucht; liegt es hier, kauft es alle Waren zum vollen Preis, Gesuchtes teurer (handelsschiff verkaufe [n|alle] <ding>)",
	async func(c, arg) {
		const d = c.world.tradeShip;
		if (!d) throw new CommandError("In dieser Welt fährt kein Handelsschiff.");
		const now = timeNow(), here = nextCall(d, c.actor.room, now), wants = here ? wantsAt(d, c.actor.room, here.week) : [];
		const rate: Rate = { where: "schiff", share: (p) => (wants.includes(p) ? d.wantedFactor : 1), full: d.fullPieces, late: d.lateShare, maxPay: d.maxPay, maxPieces: d.maxPieces };
		const [word = "", ...rest] = arg.trim().split(/\s+/);
		if (!word) {
			const lines = d.calls.map((x) => ({ x, n: nextCall(d, x.room, now)! })).sort((a, b) => a.n.inDays - b.n.inDays).map(({ x, n }) => `  ${WEEKDAYS[x.weekday]}: ${roomName(c.world, x.room)}, sucht ${wantsAt(d, x.room, n.week).map((p) => protoName(c.world, p)).join(", ")}`);
			const mine = here?.inDays === 0 ? await offers(c, rate) : [];
			return msg(c, c.actor.charId, "info", [
				here ? (here.inDays === 0 ? "Das Handelsschiff liegt heute hier und kauft alle Waren („handelsschiff verkaufe alle muscheln“)." : `Das Handelsschiff kommt ${when(here.inDays, here.weekday)} hierher.`) : "Hierher kommt das Handelsschiff nicht; es legt an den Märkten an.",
				...(mine.length ? [`Für das, was du trägst, zahlt es: ${mine.join("; ")}.`] : []),
				"Seine Fahrt, und wofür es mehr zahlt:", ...lines,
			].join("\n"));
		}
		if (!/^(?:verkaufe|verkaufen|sell)$/i.test(word)) throw new NotUnderstood(SHIP_USAGE);
		if (!here) throw new CommandError("Hierher kommt das Handelsschiff nicht; es legt an den Märkten an.");
		if (here.inDays) throw new CommandError(`Das Handelsschiff kommt erst ${when(here.inDays, here.weekday)} hierher. Das Winterlager kauft jeden Tag.`);
		const s = await sell(c, rate, rest.join(" "), SHIP_USAGE);
		return msg(c, "*", "info", `$you() $conj(verkaufst|verkauft) ${lot(s.n, s.name)} für ${coinsWord(s.pay)} ans Handelsschiff.`, { templ: true });
	},
};

export const DEPOT_COMMANDS: Command[] = [winterlager, handelsschiff];

/** The ship's arrival is told once a call in every room of the island it calls at (job "market"). */
export async function shipCallTick(space: SpaceLike, w: WorldDef, leaseMs: number): Promise<number> {
	const d = w.tradeShip;
	if (!d) return 0;
	const now = timeNow(), { day, weekday, week } = dayOf(now);
	let told = 0;
	for (const x of d.calls) {
		const market = w.rooms.find((r) => r.roomId === x.room);
		if (x.weekday !== weekday || !market) continue; // another day, or a market of another region
		if (await space.count({ type: "ShipCall", fields: { room: x.room, day } })) continue;
		const txn = (await space.createTransaction(10_000)).id;
		try {
			await space.write({ type: "ShipCall", fields: { room: x.room, day } as never }, txn, 2 * 86_400_000);
			const text = `Das Handelsschiff liegt heute am Markt: ${market.name}. Es kauft alle Waren und zahlt mehr für ${wantsAt(d, x.room, week).map((p) => protoName(w, p)).join(", ")}.`;
			for (const r of w.rooms) if (r.roomId === x.room || (market.island && r.island === market.island)) await space.write({ type: "Msg", fields: { room: r.roomId, to: "*", kind: "world", text, from: "", at: now } as never }, txn, leaseMs);
			await space.commit(txn);
			told++;
		} catch (err) { await space.abort(txn).catch(() => {}); throw err; }
	}
	return told;
}
