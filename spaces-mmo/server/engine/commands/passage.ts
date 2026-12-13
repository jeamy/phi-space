// The passengers of the large ship (engine/liner.ts): `einschiffen` takes the fare and the figure goes aboard; the ship sails
// on its loop, and the figure lands when it reaches the island, by an intent the tick sends (`ausschiffen`), so it goes
// through the same commands as everything else, across regions with the handover. Aboard (docs/schiff-plan-2026-12-07.en.md
// step 3) a figure can work: a crew member (`anheuern`) owes its tasks for the passage, and any figure aboard scrubs the
// deck, splices rope or keeps the lookout, and buys from the galley.
import { NO_WAIT, FOREVER, type SpaceLike } from "phi-spaces";
import { fieldsOf, type CharacterFields, type PassageFields, type IntentFields, type ShipDebtFields, type ShipOrder } from "../../model.ts";
import type { Command } from "../cmdsets.ts";
import { CommandError, inventory, msg, NotUnderstood, roomOf, type CommandCtx } from "../context.ts";
import { handOff } from "../handover.ts";
import { regionOfRoom } from "../regions.ts";
import { worldNowOf } from "../clock.ts";
import { releaseSpot } from "../occupancy.ts";
import { dropOffers, placeIn, relocate } from "./default.ts";
import { countTrip } from "../travel.ts";
import { linerOf, nextStop, type Timetable } from "../liner.ts";
import { randomBytes, randomInt, timeNow } from "../source.ts";
import { wake, wokeText } from "./sleep.ts";
import { giveBack, rested, tire } from "./build.ts";
import { consume } from "./trade.ts";
import { creditDeed } from "../deeds.ts";
import { peek } from "../../space.ts";

const mins = (ms: number) => Math.max(1, Math.ceil(ms / 60_000));

/** Goes aboard: the figure is hidden from the room and walks no more until the ship has reached `p.to`. */
export async function board(c: CommandCtx, p: { to: string; island: string; spot: { x: number; y: number }; arriveWorldMs: number; from?: string; /** signed on as crew (anheuern): the tasks it owes */ crew?: number }): Promise<void> {
	await countTrip(c, "ship");
	const now = await worldNowOf(c.space, c.txn);
	await msg(c, "*", "info", `$you() $conj(gehst|geht) an Bord, nach ${p.island}.`, { templ: true });
	const e = await c.space.take({ type: "Character", fields: { charId: c.actor.charId } }, 5_000, { txn: c.txn });
	if (!e) throw new CommandError("Deine Figur ist gerade nicht greifbar; bitte noch einmal.");
	const ch = fieldsOf<CharacterFields>(e);
	await c.space.write({ type: "Character", fields: { ...ch, aboard: { to: p.to, island: p.island, spot: p.spot, arriveWorldMs: p.arriveWorldMs, ...(p.from ? { from: p.from } : {}), ...(p.crew ? { crew: { owed: p.crew } } : {}) }, ...(c.step ? { ack: c.step } : {}) } as never }, c.txn, FOREVER);
	await releaseSpot(c.space, c.txn, c.actor.charId);
	await c.space.write({ type: "Passage", fields: { charId: c.actor.charId, to: p.to, arriveWorldMs: p.arriveWorldMs } satisfies PassageFields as never }, c.txn, FOREVER);
	await msg(c, c.actor.charId, "info", `Das Schiff legt ab. Du fährst nach ${p.island}, Ankunft in etwa ${mins(p.arriveWorldMs - now)} Weltminuten.`);
	if (p.crew) await msg(c, c.actor.charId, "info", `Du hast angeheuert: ${tasks(p.crew)} an Bord (schrubbe, spleiße, ausguck), dann kostet die Fahrt nichts.`);
}

const tasks = (n: number) => (n === 1 ? "eine Aufgabe" : `${n} Aufgaben`);

/** What the figure owes the shipping line (ShipDebt), 0 without a debt. */
export async function shipDebt(c: CommandCtx): Promise<number> {
	const e = await peek(c.space, { type: "ShipDebt", fields: { charId: c.actor.charId } });
	return e ? fieldsOf<ShipDebtFields>(e).coins : 0;
}

/** What an aboard figure may do: look around, talk, read, eat, fish over the rail, sleep in a bunk (docs/schiff-plan-2026-12-07.en.md
 *  step 1); the rest waits for the landing. */
const ABOARD = new Set(["look", "inventory", "who", "time", "reputation", "help", "fahrplan", "ausschiffen", "say", "emote", "epoche", "wetter", "iss", "wirf", "schlafe", "schrubbe", "spleiße", "ausguck", "kombüse", "tafel"]);
export const mayAboard = (key: string) => ABOARD.has(key);
/** Whom what the actor does is told to: the room, or aboard the actor alone (it stands in the bay it boarded in, hidden there). */
export const doneTo = (c: Pick<CommandCtx, "actor">) => (c.actor.aboard ? c.actor.charId : "*");

/** The refusal text of a figure aboard. */
export async function aboardText(c: CommandCtx): Promise<string> {
	const a = c.actor.aboard!;
	return `Du bist an Bord und fährst nach ${a.island}, Ankunft in etwa ${mins(a.arriveWorldMs - (await worldNowOf(c.space, c.txn)))} Weltminuten.`;
}

/** A passenger leaves at the next stop on the way instead (`ausschiffen nächster`): its destination becomes that stop. */
async function toNextStop(c: CommandCtx, a: NonNullable<CharacterFields["aboard"]>, now: number): Promise<NonNullable<CharacterFields["aboard"]>> {
	const t = linerOf(c.world);
	if (!t) throw new CommandError("In dieser Welt gibt es keinen Fahrplan.");
	const next = nextStop(t, now, a.from, a.to);
	if (!next) throw new CommandError(`Der nächste Halt ist schon dein Ziel: ${a.island}, in etwa ${mins(a.arriveWorldMs - now)} Weltminuten.`);
	const bay = (c.world.allRooms ?? c.world.rooms).find((r) => r.roomId === next.stop.room);
	const to = { ...a, to: next.stop.room, island: next.stop.island, spot: bay?.spawn ?? a.spot, arriveWorldMs: now + next.inMs };
	if (next.inMs > 0) {
		const e = await c.space.take({ type: "Character", fields: { charId: c.actor.charId } }, 5_000, { txn: c.txn });
		if (!e) throw new CommandError("Deine Figur ist gerade nicht greifbar; bitte noch einmal.");
		await c.space.write({ type: "Character", fields: { ...fieldsOf<CharacterFields>(e), aboard: to } as never }, c.txn, FOREVER);
		await c.space.takeIfExists({ type: "Passage", fields: { charId: c.actor.charId } }, NO_WAIT, { txn: c.txn });
		await c.space.write({ type: "Passage", fields: { charId: c.actor.charId, to: to.to, arriveWorldMs: to.arriveWorldMs } satisfies PassageFields as never }, c.txn, FOREVER);
		await msg(c, c.actor.charId, "info", `Du steigst beim nächsten Halt aus: ${to.island}, in etwa ${mins(next.inMs)} Weltminuten.`);
	}
	return to;
}

const ausschiffen: Command = {
	key: "ausschiffen", aliases: ["disembark", "landen", "aussteigen"],
	help: "ausschiffen – an Bord des großen Schiffs: von Bord gehen, sobald es die Insel erreicht hat (das geschieht von selbst); „ausschiffen nächster“ steigt schon beim nächsten Halt auf der Fahrt aus",
	async func(c, arg) {
		let a = c.actor.aboard;
		if (!a) throw new CommandError("Du bist nicht an Bord eines Schiffs.");
		const now = await worldNowOf(c.space, c.txn);
		// the next stop on the way: the destination moves there; lying there now, the figure lands at once
		if (/^(n(ä|ae|a)chste[rnm]?|next|halt|hier)\b/i.test(arg.trim())) { a = await toNextStop(c, a, now); if (now < a.arriveWorldMs) return; }
		if (now < a.arriveWorldMs) throw new CommandError(await aboardText(c));
		// asleep in a bunk: the landing wakes it (sleep.ts); the rested works go along to another region (handover.ts FIGURE_STATES)
		const woke = await wake(c.space, c.txn, c.actor.charId);
		if (woke) await msg(c, c.actor.charId, "info", wokeText(woke));
		// an order of the board for this island goes to its harbour master (step 3b), so its pay may meet the fare below
		if (c.actor.shipOrder?.island === a.island) await deliver(c, c.actor.shipOrder, false);
		// a crew member with tasks owed pays the fare after all, or owes it (step 3)
		if (a.crew && a.crew.owed > 0) await unworked(c);
		// the figure is free again: no longer aboard, the passage entry gone, then to the bay (across regions by the handover)
		const e = await c.space.take({ type: "Character", fields: { charId: c.actor.charId } }, 5_000, { txn: c.txn });
		if (!e) throw new CommandError("Deine Figur ist gerade nicht greifbar; bitte noch einmal.");
		const { aboard: _was, ...ch } = fieldsOf<CharacterFields>(e);
		await c.space.write({ type: "Character", fields: ch as never }, c.txn, FOREVER);
		await c.space.takeIfExists({ type: "Passage", fields: { charId: c.actor.charId } }, NO_WAIT, { txn: c.txn });
		const toRegion = c.world.region && !c.world.rooms.some((r) => r.roomId === a.to) ? regionOfRoom({ ...c.world, rooms: c.world.allRooms ?? c.world.rooms }, a.to) : null;
		if (toRegion) { await dropOffers(c); return handOff(c, c.world.region!, toRegion, { room: a.to, ...a.spot }); }
		const dest = await roomOf(c, a.to), cell = await placeIn(c, dest, a.spot);
		await relocate(c, { room: dest.roomId, x: cell.x, y: cell.y }, { spot: false });
		await msg(c, "*", "info", `$you() $conj(kommst|kommt) in ${a.island} an.`, { templ: true, room: dest.roomId });
	},
};

/** A crew member lands with tasks owed: the shipping line takes the fare from its bag, or writes what it owes. */
async function unworked(c: CommandCtx): Promise<void> {
	const fare = c.world.liner?.fare ?? 0;
	if (!fare) return;
	const purse = (await inventory(c)).filter((i) => i.f.proto === c.world.currency);
	if (purse.length >= fare) {
		for (const m of purse.slice(0, fare)) await consume(c, m.f, c.actor.charId);
		return msg(c, c.actor.charId, "info", `Für die Heuer hast du an Bord nicht gearbeitet: Die Reederei nimmt dir die ${fare} Münzen für die Fahrt ab.`);
	}
	const held = await c.space.takeIfExists({ type: "ShipDebt", fields: { charId: c.actor.charId } }, NO_WAIT, { txn: c.txn });
	const coins = (held ? fieldsOf<ShipDebtFields>(held).coins : 0) + fare;
	await c.space.write({ type: "ShipDebt", fields: { charId: c.actor.charId, coins } satisfies ShipDebtFields as never }, c.txn, FOREVER);
	await msg(c, c.actor.charId, "info", `Für die Heuer hast du an Bord nicht gearbeitet und kannst die Fahrt nicht zahlen: Du schuldest der Reederei ${coins} Münzen. „einschiffen“ zahlt sie beim nächsten Mal mit, anheuern darfst du bis dahin nicht.`);
}

const aboardOnly = (c: CommandCtx) => { if (!c.actor.aboard) throw new CommandError("Das geht nur an Bord des großen Schiffs."); };

/** A task aboard is done: a deed for the reputation, and a crew member owes one task less. */
async function didTask(c: CommandCtx): Promise<void> {
	await creditDeed(c, "schiff");
	const a = c.actor.aboard;
	if (!a?.crew || a.crew.owed <= 0) return;
	const e = await c.space.take({ type: "Character", fields: { charId: c.actor.charId } }, 5_000, { txn: c.txn });
	if (!e) throw new CommandError("Deine Figur ist gerade nicht greifbar; bitte noch einmal.");
	const ch = fieldsOf<CharacterFields>(e), owed = a.crew.owed - 1;
	await c.space.write({ type: "Character", fields: { ...ch, aboard: { ...ch.aboard!, crew: { owed } } } as never }, c.txn, FOREVER);
	await msg(c, c.actor.charId, "info", owed > 0 ? `Für die Heuer noch ${tasks(owed)}.` : "Deine Heuer ist abgearbeitet: Die Fahrt kostet dich nichts.");
}

const schrubbe: Command = {
	key: "schrubbe", aliases: ["schrubben", "scrub"],
	help: "schrubbe – an Bord des großen Schiffs das Deck schrubben: eine Aufgabe für die Heuer und ein Dienst für deinen Ruf; danach ruhst du eine Weile",
	async func(c) {
		aboardOnly(c);
		const { now, rest } = await rested(c);
		await tire(c, now, rest);
		await msg(c, c.actor.charId, "info", "Du schrubbst das Deck, bis die Planken glänzen.");
		await didTask(c);
	},
};

const spleisse: Command = {
	key: "spleiße", aliases: ["spleisse", "spleißen", "spleissen", "splice"],
	help: "spleiße – an Bord des großen Schiffs ein Tangseil aus deiner Tasche in die Takelage spleißen: eine Aufgabe für die Heuer und ein Dienst für deinen Ruf",
	async func(c) {
		aboardOnly(c);
		const rope = c.world.liner?.crew?.rope;
		const it = rope ? (await inventory(c)).find((i) => i.f.proto === rope) : undefined;
		if (!it) throw new CommandError(`Zum Spleißen brauchst du ${c.world.prototypes.find((p) => p.key === rope)?.name ?? "ein Seil"}.`);
		const { now, rest } = await rested(c);
		await consume(c, it.f, c.actor.charId);
		await tire(c, now, rest);
		await msg(c, c.actor.charId, "info", `Du spleißt ${it.f.name} in die Takelage.`);
		await didTask(c);
	},
};

const ausguck: Command = {
	key: "ausguck", aliases: ["lookout", "ausschau"],
	help: "ausguck – an Bord des großen Schiffs Ausschau halten: meist nur Wasser und Möwen, manchmal treibt etwas, das der Bootsmann für dich herausfischt; eine Aufgabe für die Heuer",
	async func(c) {
		aboardOnly(c);
		const draws = c.world.liner?.lookout ?? [];
		const { now, rest } = await rested(c);
		let r = randomInt(0, Math.max(1, draws.reduce((n, x) => n + x.weight, 0)));
		const got = draws.find((x) => (r -= x.weight) < 0)?.proto ?? null;
		if (got) await giveBack(c, [{ proto: got, count: 1 }]);
		await tire(c, now, rest);
		await msg(c, c.actor.charId, "info", got ? `Vom Ausguck siehst du ${c.world.prototypes.find((p) => p.key === got)?.name ?? got} treiben; der Bootsmann fischt es für dich heraus.` : "Vom Ausguck siehst du nur Wasser, Wind und Möwen.");
		await didTask(c);
	},
};

const kombuese: Command = {
	key: "kombüse", aliases: ["kombuese", "galley", "smutje"],
	help: "kombüse – an Bord des großen Schiffs: was der Smutje verkauft; „kombüse <ding>“ kauft es, „kombüse koche“ kocht einen Fisch aus deiner Tasche zur Fischsuppe",
	async func(c, arg) {
		aboardOnly(c);
		const g = c.world.liner?.galley;
		if (!g) throw new CommandError("Dieses Schiff hat keine Kombüse.");
		const name = (k: string) => c.world.prototypes.find((p) => p.key === k)?.name ?? k;
		const coins = (n: number) => `${n} ${n === 1 ? "Münze" : "Münzen"}`;
		const pay = async (price: number) => {
			const purse = (await inventory(c)).filter((i) => i.f.proto === c.world.currency);
			if (purse.length < price) throw new CommandError(`Das kostet ${coins(price)}.`);
			for (const m of purse.slice(0, price)) await consume(c, m.f, c.actor.charId);
		};
		const word = arg.trim().toLowerCase();
		if (!word) return msg(c, c.actor.charId, "info", `Der Smutje hat: ${g.sells.map((s) => `${name(s.proto)} (${coins(s.price)})`).join(", ")}. „kombüse ${name(g.sells[0]!.proto).toLowerCase()}“ kauft, „kombüse koche“ macht aus ${name(g.cook.from)} ${name(g.cook.to)} für ${coins(g.cook.price)}.`);
		if (/^(koche|kochen|cook)\b/.test(word)) {
			const it = (await inventory(c)).find((i) => i.f.proto === g.cook.from);
			if (!it) throw new CommandError(`Zum Kochen brauchst du ${name(g.cook.from)}.`);
			await pay(g.cook.price);
			await consume(c, it.f, c.actor.charId);
			await giveBack(c, [{ proto: g.cook.to, count: 1 }]);
			return msg(c, c.actor.charId, "info", `Der Smutje kocht dir aus ${it.f.name} ${name(g.cook.to)}.`);
		}
		const sell = g.sells.find((s) => { const p = c.world.prototypes.find((x) => x.key === s.proto); return [s.proto, p?.name ?? "", ...(p?.aliases ?? [])].some((n) => n.toLowerCase() === word); });
		if (!sell) throw new NotUnderstood(`Der Smutje hat: ${g.sells.map((s) => name(s.proto)).join(", ")}.`);
		await pay(sell.price);
		await giveBack(c, [{ proto: sell.proto, count: 1 }]);
		await msg(c, c.actor.charId, "info", `Du kaufst beim Smutje ${name(sell.proto)} für ${coins(sell.price)}.`);
	},
};

const coinsText = (n: number) => `${n} ${n === 1 ? "Münze" : "Münzen"}`;
const protoName = (c: CommandCtx, k: string) => c.world.prototypes.find((p) => p.key === k)?.name ?? k;
const orderText = (c: CommandCtx, o: ShipOrder) => `${o.count} × ${protoName(c, o.proto)} nach ${o.island} für ${coinsText(o.pay)}`;

/** The board of the loop the ship sails at `now`: `orders` orders, the wants and the islands of the loop each taken in
 *  turn, so every loop shows others and every region reads the same board from the world time alone. */
export function boardAt(w: CommandCtx["world"], t: Timetable, now: number): ShipOrder[] {
	const b = w.liner?.board;
	if (!b?.wants.length) return [];
	const base = Math.floor(now / t.cycleMs) * b.orders;
	return Array.from({ length: Math.min(b.orders, t.stops.length) }, (_, i) => {
		const want = b.wants[(base + i) % b.wants.length]!;
		return { island: t.stops[(base + i) % t.stops.length]!.island, proto: want.proto, name: w.prototypes.find((p) => p.key === want.proto)?.name ?? want.proto, count: want.count, pay: want.pay };
	});
}

/** Writes the figure's order (or takes it away). */
async function setOrder(c: CommandCtx, o: ShipOrder | null): Promise<void> {
	const e = await c.space.take({ type: "Character", fields: { charId: c.actor.charId } }, 5_000, { txn: c.txn });
	if (!e) throw new CommandError("Deine Figur ist gerade nicht greifbar; bitte noch einmal.");
	const { shipOrder: _was, ...ch } = fieldsOf<CharacterFields>(e);
	await c.space.write({ type: "Character", fields: (o ? { ...ch, shipOrder: o } : ch) as never }, c.txn, FOREVER);
}

/** The order goes to the harbour master of its island: the things out of the bag, the pay and a deed in; without all of
 *  them it stays (`asked`: the figure asked for it in the bay, so a missing thing is refused). */
async function deliver(c: CommandCtx, o: ShipOrder, asked: boolean): Promise<void> {
	const have = (await inventory(c)).filter((i) => i.f.proto === o.proto);
	if (have.length < o.count) {
		const text = `Für deinen Auftrag fehlen dir noch ${o.count - have.length} × ${protoName(c, o.proto)}; der Hafenmeister von ${o.island} wartet darauf.`;
		if (asked) throw new CommandError(text);
		return msg(c, c.actor.charId, "info", text);
	}
	for (const it of have.slice(0, o.count)) await consume(c, it.f, c.actor.charId);
	await giveBack(c, [{ proto: c.world.currency, count: o.pay }]);
	await setOrder(c, null);
	await creditDeed(c, "schiff");
	await msg(c, c.actor.charId, "info", `Der Hafenmeister von ${o.island} nimmt ${o.count} × ${protoName(c, o.proto)} ab und zahlt dir ${coinsText(o.pay)}.`);
}

const tafel: Command = {
	key: "tafel", aliases: ["schiffstafel", "noticeboard"],
	help: "tafel – an Bord des großen Schiffs: die Aufträge der Hafenmeister; „tafel <nummer>“ nimmt einen an, „tafel ab“ gibt ihn zurück. Du lieferst bei der Landung auf der Insel ab oder mit „tafel“ in ihrer Bucht",
	async func(c, arg) {
		const word = arg.trim().toLowerCase(), mine = c.actor.shipOrder, t = linerOf(c.world);
		if (/^(ab|weg|zurück|zurueck|lass|drop)(\s|$)/.test(word)) {
			if (!mine) throw new CommandError("Du hast keinen Auftrag von der Tafel.");
			await setOrder(c, null);
			return msg(c, c.actor.charId, "info", `Du gibst den Auftrag zurück: ${orderText(c, mine)}.`);
		}
		if (!c.actor.aboard) {
			// on land: in the bay of its island the order is delivered; elsewhere the figure is told what it carries
			const bay = t?.stops.find((s) => s.room === c.actor.room);
			if (mine && bay?.island === mine.island) return deliver(c, mine, true);
			if (mine) return msg(c, c.actor.charId, "info", `Dein Auftrag: ${orderText(c, mine)}. Du lieferst bei der Landung auf ${mine.island} ab oder mit „tafel“ in der Bucht dort.`);
			throw new CommandError("Die Tafel mit den Aufträgen hängt an Bord des großen Schiffs.");
		}
		if (!t || !c.world.liner?.board) throw new CommandError("Auf diesem Schiff hängt keine Tafel.");
		const board = boardAt(c.world, t, await worldNowOf(c.space, c.txn));
		const list = board.map((o, i) => `${i + 1}. ${o.island} sucht ${o.count} × ${protoName(c, o.proto)} für ${coinsText(o.pay)}`).join("; ");
		if (!word) return msg(c, c.actor.charId, "info", `An der Tafel hängen die Aufträge der Hafenmeister: ${list}.${mine ? ` Dein Auftrag: ${orderText(c, mine)} („tafel ab“ gibt ihn zurück).` : " „tafel 1“ nimmt einen an."}`);
		const n = /^\d+$/.test(word) ? Number(word) : NaN, o = board[n - 1];
		if (!o) throw new NotUnderstood(`An der Tafel hängen: ${list}.`);
		if (mine) throw new CommandError(`Du hast schon einen Auftrag: ${orderText(c, mine)}. „tafel ab“ gibt ihn zurück.`);
		await setOrder(c, o);
		await msg(c, c.actor.charId, "info", `Du nimmst den Auftrag: ${orderText(c, o)}. Du lieferst bei der Landung auf ${o.island} ab oder mit „tafel“ in der Bucht dort.`);
	},
};

export const PASSAGE_COMMANDS: Command[] = [ausschiffen, schrubbe, spleisse, ausguck, kombuese, tafel];

/** The landings whose time has come, as intents of the figures (in the job of the garden). How many were sent. */
export async function passageTick(space: SpaceLike, _leaseMs: number): Promise<number> {
	const passages = await space.readAll({ type: "Passage" });
	if (!passages.length) return 0;
	const now = await worldNowOf(space);
	let sent = 0;
	for (const e of passages) {
		const p = fieldsOf<PassageFields>(e);
		if (p.arriveWorldMs > now || (await space.count({ type: "Intent", fields: { charId: p.charId } }))) continue;
		await space.write({ type: "Intent", fields: { intentId: randomBytes(8).toString("hex"), charId: p.charId, line: "ausschiffen", at: timeNow() } satisfies IntentFields as never }, null, 30_000);
		sent++;
	}
	return sent;
}
