// Fishing, step 7 (docs/siedeln.en.md "Boats and fishing"): beside a jetty, anyone's, `wirf netz` brings a catch, now and then a
// find, and costs the rest that work costs; the net holds. A smokehouse turns fish into smoked fish by a recipe.
import { fieldsOf, type BuildingFields, type ItemFields } from "../../model.ts";
import { NO_WAIT } from "phi-spaces";
import type { Command } from "../cmdsets.ts";
import { CommandError, inventory, itemsNamed, msg, NotUnderstood, roomOf, type CommandCtx } from "../context.ts";
import { handOff } from "../handover.ts";
import { baysOf, linerOf, shipComes, shipState } from "../liner.ts";
import { board, shipDebt } from "./passage.ts";
import { regionOfRoom } from "../regions.ts";
import { amount, distTo, giveBack, planOf, rested, tire, type Rect } from "./build.ts";
import { worldNowOf } from "../clock.ts";
import { consume, move } from "./trade.ts";
import { dropOffers, placeIn, relocate } from "./default.ts";
import { countTrip } from "../travel.ts";
import { randomInt } from "../source.ts";
import { walkable, type WorldDef } from "../world.ts";
import { besideArea, distToArea } from "../../../shared/grid.ts";
import { BESIDE } from "../../../shared/rules.ts";

const weighted = (xs: Array<{ proto: string; weight: number }>) => { let r = randomInt(0, xs.reduce((n, x) => n + x.weight, 0)); return xs.find((x) => (r -= x.weight) < 0)!; };

/** Where boats lie and nets are cast: a jetty somebody built, or one of the world's own at a landing (scenery that stays), which is everybody's. */
type Quay = Rect & { room: string; public?: true };
async function quaysOf(c: CommandCtx, plan: string, room?: string): Promise<Quay[]> {
	const built = (await c.space.readAll({ type: "Building", fields: { plan, ...(room ? { room } : {}) } })).map((e) => { const b = fieldsOf<BuildingFields>(e); return { room: b.room, x: b.x, y: b.y, w: b.w, h: b.h }; });
	return [...built, ...(c.world.scenery ?? []).filter((s) => s.model === "steg" && s.fixed && (!room || s.room === room)).map((s) => ({ room: s.room, x: s.x, y: s.y, w: s.w, h: s.h, public: true as const }))];
}
const atQuay = async (c: CommandCtx, plan: string) => (await quaysOf(c, plan, c.actor.room)).some((q) => distTo(c.actor, q) <= BESIDE);
/** Where one steps ashore: beside a built jetty its shore, at the world's own the end farthest from the way out. */
function landingAt(w: WorldDef, ground: string[], q: Quay): { x: number; y: number } {
	if (!q.public) return shoreOf(w, ground, q) ?? { x: q.x, y: q.y + 1 };
	const exits = w.exits.filter((x) => x.room === q.room), far = (p: { x: number; y: number }) => exits.reduce((n, e) => Math.min(n, distToArea(p, e)), Infinity);
	return besideArea(q).filter((p) => walkable(w, ground, p.x, p.y)).reduce<{ x: number; y: number } | null>((best, p) => (best && far(best) >= far(p) ? best : p), null) ?? { x: q.x, y: q.y };
}

const wirf: Command = {
	key: "wirf", aliases: ["fische", "fish"],
	help: "wirf netz – an einem Steg neben dir, oder an Bord des großen Schiffs über die Reling, das Netz auswerfen: Fisch, manchmal ein Fund; danach ruhst du eine Weile",
	async func(c, arg) {
		const d = c.world.fishing;
		if (!d) throw new CommandError("In dieser Welt wird nicht gefischt.");
		if (arg.trim() && !/^(?:(?:das\s+)?netz|net)$/i.test(arg.trim())) throw new NotUnderstood("So geht es: wirf netz");
		// aboard the large ship the rail is the jetty
		const near = !!c.actor.aboard || (await atQuay(c, d.plan));
		if (!near) throw new CommandError(`Das Netz wirft man direkt neben ${planOf(c.world, d.plan)?.dative ?? "einem Steg"} aus.`);
		if (!(await inventory(c)).some((i) => i.f.proto === d.net)) throw new CommandError("Dafür brauchst du ein Netz.");
		const { now, rest } = await rested(c);
		const got = weighted(d.catch);
		await giveBack(c, [{ proto: got.proto, count: 1 }]);
		await tire(c, now, rest);
		const caught = c.world.prototypes.find((p) => p.key === got.proto)?.name ?? got.proto;
		// aboard told to the passenger alone (passage.ts doneTo)
		if (c.actor.aboard) await msg(c, c.actor.charId, "info", `Du ziehst ${caught} über die Reling aus dem Wasser.`);
		else await msg(c, "*", "info", `$you() $conj(ziehst|zieht) ${caught} aus dem Wasser.`, { templ: true });
	},
};

const rudere: Command = {
	key: "rudere", aliases: ["rudern", "row"],
	help: "rudere <ort> – mit einem Ruderboot vom Steg neben dir zu einem Steg dieser Insel („rudere hier“: zum anderen Steg in diesem Ort); „rudere“ allein zeigt, wohin",
	async func(c, arg) {
		const d = c.world.boat, plan = c.world.fishing?.plan;
		if (!d || !plan) throw new CommandError("In dieser Welt gibt es keine Boote.");
		if (!(await inventory(c)).some((i) => i.f.proto === d.proto)) throw new CommandError("Dafür brauchst du ein Ruderboot.");
		const island = c.world.rooms.find((r) => r.roomId === c.actor.room)?.island;
		const jetties = await quaysOf(c, plan);
		// the jetties of this place in their order, and the one the boat lies at: „hier“ goes on to the next
		const local = jetties.filter((b) => b.room === c.actor.room).sort((a, b) => a.x - b.x || a.y - b.y), from = local.findIndex((b) => distTo(c.actor, b) <= BESIDE);
		if (from < 0) throw new CommandError(`Abgelegt wird direkt neben ${planOf(c.world, plan)?.dative ?? "einem Steg"}.`);
		const there = c.world.rooms.filter((r) => r.island === island && r.roomId !== c.actor.room && jetties.some((b) => b.room === r.roomId));
		const word = arg.trim().toLowerCase();
		if (!word) {
			// where one gets to, else why not and where a jetty would open a way
			const shores = c.world.rooms.filter((r) => r.island === island && !r.goal && r.roomId !== c.actor.room && !there.includes(r) && r.ground.some((row) => row.includes("~")));
			return msg(c, c.actor.charId, "info", [
				...(there.length ? [`Stege gibt es in: ${there.map((r) => r.name).join(", ")}.`] : ["Ein Ruderboot fährt von Steg zu Steg, und in den anderen Orten dieser Insel steht noch keiner."]),
				...(local.length > 1 ? ["Zum anderen Steg in diesem Ort: „rudere hier“."] : []),
				...(!there.length && shores.length ? [`Am Wasser liegen: ${shores.map((r) => r.name).join(", ")}. Baut dort jemand einen Steg („bau steg“), kannst du hinrudern.`] : []),
			].join("\n"));
		}
		const home = c.world.rooms.find((r) => r.roomId === c.actor.room), here = word === "hier" || word === "here" || word === home?.name.toLowerCase();
		if (here && local.length < 2) throw new CommandError("In diesem Ort gibt es keinen anderen Steg.");
		const to = here ? home : there.find((r) => r.name.toLowerCase() === word || r.roomId === word);
		if (!to) throw new NotUnderstood(`Dorthin führt kein Steg.${there.length ? ` Stege gibt es in: ${there.map((r) => r.name).join(", ")}.` : ""}`);
		const jetty = here ? local[(from + 1) % local.length]! : jetties.find((b) => b.room === to.roomId)!, dest = await roomOf(c, to.roomId), at = await placeIn(c, dest, landingAt(c.world, dest.ground, jetty));
		await countTrip(c, "row");
		await msg(c, "*", "info", here ? "$you() $conj(ruderst|rudert) zum nächsten Steg." : `$you() $conj(ruderst|rudert) nach ${to.name}.`, { templ: true });
		await relocate(c, { room: dest.roomId, x: at.x, y: at.y }, { spot: false });
		await msg(c, "*", "info", `$you() $conj(legst|legt) am Steg an.`, { templ: true, room: dest.roomId });
	},
};

const schaufle: Command = {
	key: "schaufle", aliases: ["schaufeln", "shovel"],
	help: "schaufle – am Strand mit dem Spaten Sand graben (danach ruhst du eine Weile)",
	async func(c) {
		const d = c.world.sand;
		if (!d) throw new CommandError("In dieser Welt gibt es keinen Sand.");
		const room = await roomOf(c);
		if (room.ground[c.actor.y]?.[c.actor.x] !== d.tile) throw new CommandError("Sand gräbt man am Strand.");
		if (!(await inventory(c)).some((i) => i.f.proto === d.tool)) throw new CommandError("Dafür brauchst du einen Spaten.");
		const { now, rest } = await rested(c);
		await giveBack(c, [{ proto: d.makes, count: d.count }]);
		await tire(c, now, rest);
		await msg(c, "*", "info", `$you() $conj(gräbst|gräbt) ${d.count} Sand aus dem Strand.`, { templ: true });
	},
};

const segle: Command = {
	key: "segle", aliases: ["segeln", "sail"],
	help: "segle <insel> – mit einem Segelboot vom Steg neben dir zu einer anderen Insel (danach ruhst du eine Weile); „segle“ allein zeigt, wohin",
	async func(c, arg) {
		const d = c.world.boat, plan = c.world.fishing?.plan;
		if (!d?.sail || !plan) throw new CommandError("In dieser Welt gibt es keine Segelboote.");
		if (!(await inventory(c)).some((i) => i.f.proto === d.sail)) throw new CommandError("Dafür brauchst du ein Segelboot.");
		const here = await atQuay(c, plan);
		if (!here) throw new CommandError(`Abgelegt wird direkt neben ${planOf(c.world, plan)?.dative ?? "einem Steg"}.`);
		const rooms = c.world.allRooms ?? c.world.rooms, mine = rooms.find((r) => r.roomId === c.actor.room)?.island;
		const islands = [...new Set(rooms.flatMap((r) => (r.island && !r.goal && r.island !== mine ? [r.island] : [])))];
		const word = arg.trim().toLowerCase(), to = islands.find((i) => i.toLowerCase() === word);
		if (!to) { if (word) throw new NotUnderstood(`Eine Insel „${arg.trim().slice(0, 30)}“ kennt niemand. Es gibt: ${islands.join(", ")}.`); return msg(c, c.actor.charId, "info", `Du kannst segeln nach: ${islands.join(", ")}.`); }
		// the first room of the island that has a spawn: a bay; the world's bays are written first
		const bay = rooms.find((r) => r.island === to && r.spawn)!, at = bay.spawn!;
		await countTrip(c, "sail");
		await msg(c, "*", "info", `$you() $conj(setzt|setzt) Segel nach ${to}.`, { templ: true });
		await tire(c, ...(await restOf(c)));
		const toRegion = c.world.region && !c.world.rooms.some((r) => r.roomId === bay.roomId) ? regionOfRoom({ ...c.world, rooms }, bay.roomId) : null;
		if (toRegion) { await dropOffers(c); return handOff(c, c.world.region!, toRegion, { room: bay.roomId, ...at }); }
		const dest = await roomOf(c, bay.roomId), cell = await placeIn(c, dest, at);
		await relocate(c, { room: dest.roomId, x: cell.x, y: cell.y }, { spot: false });
		await msg(c, "*", "info", `$you() $conj(legst|legt) in ${to} an.`, { templ: true, room: dest.roomId });
	},
};
// A boat's hatch: things lie in the boat (their location is its itemId) and go wherever it goes, across regions with the
// handover (handover.ts carries them first). Loaded and unloaded beside a jetty; the sailing boat holds more.
const luke: Command = {
	key: "luke", aliases: ["laderaum", "hatch"],
	help: "luke – was in der Luke deines Boots liegt; am Steg „luke lade [n|alle] <ding>“ und „luke entlade [n|alle] <ding>“ (oder „luke entlade alle“)",
	async func(c, arg) {
		const hatch = c.world.boat?.hatch, plan = c.world.fishing?.plan;
		if (!hatch || !plan) throw new CommandError("In dieser Welt haben Boote keine Luke.");
		const pack = await inventory(c);
		// the larger hatch first: a sailing boat before a rowing boat
		const boat = pack.filter((i) => hatch[i.f.proto]).sort((a, b) => hatch[b.f.proto]! - hatch[a.f.proto]!)[0];
		if (!boat) throw new CommandError("Dafür brauchst du ein Boot.");
		const cap = hatch[boat.f.proto]!, held = (await c.space.readAll({ type: "Item", fields: { location: boat.f.itemId } }, c.txn ? { txn: c.txn } : {})).map((e) => ({ e, f: fieldsOf<ItemFields>(e) }));
		const [word = "", ...rest] = arg.trim().split(/\s+/), what = rest.join(" ");
		if (!word) {
			const names = new Map<string, number>();
			for (const i of held) names.set(i.f.name, (names.get(i.f.name) ?? 0) + 1);
			return msg(c, c.actor.charId, "info", `In der Luke von ${boat.f.name} (${held.length}/${cap}): ${held.length ? [...names].map(([n, k]) => (k > 1 ? `${k}× ${n}` : n)).join(", ") : "nichts"}.`);
		}
		const load = /^(?:lade|laden|load)$/i.test(word);
		if (load && !what) throw new NotUnderstood("Was soll in die Luke? luke lade [n|alle] <ding>");
		if (!load && !/^(?:entlade|entladen|unload)$/i.test(word)) throw new NotUnderstood("So geht es: luke, luke lade <ding>, luke entlade <ding>.");
		const atJetty = await atQuay(c, plan);
		if (!atJetty) throw new CommandError(`Be- und entladen wird direkt neben ${planOf(c.world, plan)?.dative ?? "einem Steg"}.`);
		// „alle“ alone: everything (unloading, also without a word); else as with a chest: [n|alle] <ding>
		const everything = /^(?:alle?|all)$/i.test(what) || (!load && !what), { n, name } = everything ? { n: null, name: "" } : amount(what);
		const from = load ? pack.filter((i) => !hatch[i.f.proto]) : held;
		const hits = everything ? from : (() => { const h = itemsNamed(c.world, from, name); return h.length ? from.filter((i) => i.f.proto === h[0]!.f.proto) : []; })();
		if (!hits.length) throw new NotUnderstood(load ? `Du trägst nichts, was „${name.slice(0, 30)}“ heißt (ein Boot passt in keine Luke).` : `In der Luke ist nichts, was „${name.slice(0, 30)}“ heißt.`);
		const k = Math.min(n ?? hits.length, hits.length, load ? cap - held.length : hits.length);
		if (k <= 0) throw new CommandError(`Die Luke ist voll (${cap}).`);
		for (const i of hits.slice(0, k)) await move(c, i.f, load ? c.actor.charId : boat.f.itemId, load ? boat.f.itemId : c.actor.charId);
		const kinds = [...new Set(hits.slice(0, k).map((i) => i.f.name))].join(", ");
		await msg(c, c.actor.charId, "info", load ? `Du lädst ${k}× ${kinds} in die Luke von ${boat.f.name}.${(n ?? hits.length) > k ? " Mehr passt nicht hinein." : ""}` : `Du holst ${k}× ${kinds} aus der Luke von ${boat.f.name}.`);
	},
};
const restOf = async (c: CommandCtx) => { const { now, rest } = await rested(c); return [now, rest] as const; };


/** Whole world minutes, at least one, for what the ship's times say. */
const mins = (ms: number) => Math.max(1, Math.ceil(ms / 60_000));

const fahrplan: Command = {
	key: "fahrplan", aliases: ["timetable", "schiff"],
	help: "fahrplan – wo das große Schiff gerade fährt, wann es in dieser Bucht liegt und in welcher Reihenfolge es die Inseln anläuft; „einschiffen <insel>“ fährt mit",
	async func(c) {
		const d = c.world.liner, t = linerOf(c.world);
		if (!d || !t) throw new CommandError("In dieser Welt gibt es keinen Fahrplan.");
		const now = await worldNowOf(c.space, c.txn), s = shipState(t, now), here = t.stops.findIndex((x) => x.room === c.actor.room);
		const where = s.lies !== null ? `Das große Schiff liegt in ${t.stops[s.lies]!.island}, noch etwa ${mins(s.leftMs)} Weltminuten.` : `Das große Schiff fährt von ${t.stops[s.from]!.island} nach ${t.stops[s.to]!.island} und kommt in etwa ${mins(s.leftMs)} Weltminuten an.`;
		const mine = here < 0 ? "" : s.lies === here ? " Hier legt es gerade an: „einschiffen <insel>“ fährt mit." : ` Hier liegt es in etwa ${mins(shipComes(t, now, here))} Weltminuten.`;
		await msg(c, c.actor.charId, "info", `${where}${mine} Es läuft an: ${t.stops.map((x) => x.island).join(" → ")} und wieder von vorn, die Fahrt kostet ${d.fare} Münzen; die Fähren fahren jederzeit.`);
	},
};

/** Goes aboard the large ship lying in this bay for `arg`'s island: as a passenger for the fare (and a debt to the shipping
 *  line with it), or as crew (anheuern) for its tasks. */
async function goAboard(c: CommandCtx, arg: string, crew: boolean): Promise<void> {
		const d = c.world.liner, t = linerOf(c.world);
		if (!d || !t) throw new CommandError("In dieser Welt gibt es keinen Fahrplan.");
		const here = t.stops.findIndex((x) => x.room === c.actor.room), word = arg.trim().toLowerCase();
		if (here < 0) throw new CommandError("Das Schiff legt nur in den Buchten an.");
		const now = await worldNowOf(c.space, c.txn), wait = shipComes(t, now, here);
		if (wait) throw new CommandError(`Das Schiff liegt nicht hier; es kommt erst in etwa ${mins(wait)} Weltminuten.`);
		const to = t.stops.findIndex((x, i) => i !== here && x.island.toLowerCase() === word);
		if (to < 0) throw new NotUnderstood(`Das Schiff fährt nach: ${t.stops.filter((_, i) => i !== here).map((x) => x.island).join(", ")}.`);
		// what it owes the shipping line from a passage it did not work: anheuern waits for it, einschiffen pays it with the fare
		const debt = await shipDebt(c);
		if (crew && debt) throw new CommandError(`Du schuldest der Reederei noch ${debt} Münzen; anheuern darfst du erst wieder, wenn sie bezahlt sind („einschiffen“ zahlt sie mit).`);
		const due = crew ? 0 : d.fare + debt;
		const purse = (await inventory(c)).filter((i) => i.f.proto === c.world.currency);
		if (purse.length < due) throw new CommandError(debt ? `Die Fahrt kostet ${d.fare} Münzen, dazu deine Schuld bei der Reederei: ${due} Münzen.` : `Die Fahrt kostet ${d.fare} Münzen.`);
		for (const m of purse.slice(0, due)) await consume(c, m.f, c.actor.charId);
		if (debt) await c.space.takeIfExists({ type: "ShipDebt", fields: { charId: c.actor.charId } }, NO_WAIT, { txn: c.txn });
		const stop = t.stops[to]!, rooms = c.world.allRooms ?? c.world.rooms, bay = rooms.find((r) => r.roomId === stop.room)!;
		// the passenger stays aboard until the ship lies at the island: it is the time of the loop, not a jump
		await board(c, { to: stop.room, island: stop.island, spot: bay.spawn!, arriveWorldMs: now + shipComes(t, now, to), from: c.actor.room, ...(crew ? { crew: Math.max(1, d.crew?.tasks ?? 1) } : {}) });
}

const einschiffen: Command = {
	key: "einschiffen", aliases: ["board"],
	help: "einschiffen <insel> – in der Bucht auf das große Schiff gehen, solange es hier liegt (fahrplan); du fährst mit, bis es die Insel erreicht",
	func: (c, arg) => goAboard(c, arg, false),
};

const anheuern: Command = {
	key: "anheuern", aliases: ["heuer", "sign"],
	help: "anheuern <insel> – in der Bucht auf dem großen Schiff anheuern, solange es hier liegt: Du fährst ohne Fahrgeld mit und erledigst dafür an Bord eine Aufgabe (schrubbe, spleiße, ausguck); sonst kostet die Fahrt bei der Landung doch",
	func: (c, arg) => goAboard(c, arg, true),
};

export const FISHING_COMMANDS: Command[] = [wirf, rudere, segle, luke, fahrplan, einschiffen, anheuern, schaufle];

/** The land beside a jetty that lies on the water (where one steps ashore): its first walkable neighbour; null for a jetty on land. */
function shoreOf(w: WorldDef, ground: string[], r: { x: number; y: number; w: number; h: number }): { x: number; y: number } | null {
	if (walkable(w, ground, r.x, r.y)) return null;
	for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) for (const [dx, dy] of [[0, 1], [1, 0], [-1, 0], [0, -1]] as const) if (walkable(w, ground, x + dx, y + dy)) return { x: x + dx, y: y + dy };
	return null;
}
