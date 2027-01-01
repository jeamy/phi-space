// The commands every character has (Evennia's default command set, docs/phasen.en.md Phase 1). Each runs inside the
// transaction its intent is taken in: what it changes and what it says commit together, or not at all. An item changes
// hands by being taken (it is then held by this transaction, invisible to every other) and written anew.
import { grownPoint } from "../room-growth.ts";
import { DECK } from "../../../shared/liner.ts";
import { settlementIn } from "./settlement.ts";
import { cutText, FOREVER, NO_WAIT, type Taken } from "phi-spaces";
import { fieldsOf, type SceneryFields, type OfferFields, type BeaconFields, type ContributionFields, type CharacterFields, type ExitFields, type HelpEntryFields, type ItemFields, type RoomGrowthFields, type RoomFields, type SessionFields } from "../../model.ts";
import type { CmdSet, Command } from "../cmdsets.ts";
import { byName, check, CommandError, NotUnderstood, exitsHere, inventory, itemsHere, msg, pluralOf, reach, roomOf, stem, whereTo, type CommandCtx, itemsNamed } from "../context.ts";
import { worldNowOf } from "../clock.ts";
import { burnText, coversOf, feed, flameOf, fogOf } from "../fire.ts";
import { blockedIn, cellKey, claimedIn, claimSpot, freeCellNear, isPassage, occupiedIn, releaseSpot } from "../occupancy.ts";
import { findPath, sceneryText, walkable, wayTo, type WorldDef } from "../world.ts";
import { handOff } from "../handover.ts";
import { deedsOf, deedText } from "../deeds.ts";
import { refuseVeiled } from "./goal.ts";
import { regionOfRoom } from "../regions.ts";
import { DEFAULT_APPEARANCE, describeAppearance, parseAppearance } from "../appearance.ts";
import { REACH_POINT, FEED_FIRE, FREE_CELL_RADIUS, COMMAND_PATH, STEP_LENGTH } from "../../../shared/rules.ts";
import { areaCells, distToArea, inArea } from "../../../shared/grid.ts";

const MAX_SAY = 300;

/** Test hook: SPACES_MMO_FAULT_PAUSE=give:4000 waits that long inside `give`, between taking the item and writing it
 *  to the receiver, so a test can kill the world worker there. */
async function faultPause(where: string): Promise<void> {
	const [w, ms] = (process.env.SPACES_MMO_FAULT_PAUSE ?? "").split(":");
	if (w === where && Number(ms) > 0) await new Promise((r) => setTimeout(r, Number(ms)));
}

/** Characters with a live session (`room` null: all rooms). */
export async function online(c: Pick<CommandCtx, "space">, room: string | null): Promise<CharacterFields[]> {
	const live = new Set((await c.space.readAll({ type: "Session" })).map((s) => fieldsOf<SessionFields>(s).charId));
	return (await c.space.readAll({ type: "Character", fields: room ? { room } : {} })).map((e) => fieldsOf<CharacterFields>(e)).filter((ch) => live.has(ch.charId));
}

/** Moves the actor to `to` in its room: a cell another online character stands on is refused (`path`: the whole walk
 *  must get around them). An exit on the target cell (one of its area) is taken at once. Nothing is locked: the Spot written with the
 *  space's unique check is what refuses a second character on the cell (engine/occupancy.ts). True: it went through an
 *  exit. */
async function moveTo(c: CommandCtx, to: { x: number; y: number }, o: { path?: boolean; room?: RoomFields } = {}): Promise<boolean> {
	const exits = (await exitsHere(c)).map((x) => x.f);
	const exit = exits.find((x) => inArea(x, to));
	if (exit) { await traverse(c, exit); return true; }
	const room = o.room ?? (await roomOf(c));
	const solid = await blockedIn(c.space, c.world, room.roomId);
	// who stands on a bed or field dug under their feet walks off over it
	const claimed = solid.has(cellKey(to)) ? await claimedIn(c.space, room.roomId) : new Map<string, string>();
	const inside = claimed.get(cellKey(c.actor));
	if (solid.has(cellKey(to)) && !(inside && claimed.get(cellKey(to)) === inside)) throw new CommandError(c.world.beacons.some((b) => b.room === room.roomId && inArea(b, to)) ? "Dort brennt das Leuchtfeuer; da läuft man nicht hinein." : "Dort steht ein Bau; da geht man außen herum.");
	// at a door nobody holds a cell (isPassage): one walks onto it and through whoever stands there
	const passage = isPassage(exits, to);
	if (o.path) {
		const occ = await occupiedIn(c.space, room.roomId, c.actor.charId);
		const there = occ.get(cellKey(to));
		if (there && !passage) throw new CommandError(`Dort steht schon ${there}.`);
		if (!findPath(c.world, room.ground, c.actor, to, COMMAND_PATH, new Set([...[...occ.keys()].filter((k) => { const [x, y] = k.split(",").map(Number); return !isPassage(exits, { x: x!, y: y! }); }), ...solid]))) throw new CommandError("Dorthin führt kein freier Weg.");
	}
	if (passage) await releaseSpot(c.space, c.txn, c.actor.charId);
	await relocate(c, { room: room.roomId, x: to.x, y: to.y }, { spot: !passage });
	return false;
}

/** Takes the actor's character and writes it at a new place; its Spot goes along (`spot` false: the place is known to
 *  be its own, e.g. a step that was not taken and is only answered). */
export async function relocate(c: CommandCtx, to: { room: string; x: number; y: number }, o: { spot?: boolean; refused?: string } = {}): Promise<void> {
	if (o.spot !== false) {
		const there = await claimSpot(c.space, c.txn, c.actor, to);
		if (there) throw new CommandError(`Dort steht schon ${there}.`);
	}
	const e = await c.space.take({ type: "Character", fields: { charId: c.actor.charId } }, 5_000, { txn: c.txn });
	if (!e) throw new CommandError("Deine Figur ist gerade nicht greifbar; bitte noch einmal.");
	// `refused`: the last reason a step was not taken (told once, not with every step of a held key); a move clears it
	const { refused: _was, ...ch } = fieldsOf<CharacterFields>(e);
	await c.space.write({ type: "Character", fields: { ...ch, ...to, ...(c.step ? { ack: c.step } : {}), ...(o.refused ? { refused: o.refused } : {}) } as never }, c.txn, FOREVER);
}

/** Onto a free cell of `room`, starting at `at`: the nearest cell no online character holds, no exit and no fire is on,
 *  claimed with the space's unique check (a few tries: someone may take one meanwhile). */
export async function placeIn(c: CommandCtx, room: RoomFields, at: { x: number; y: number }, o: { exits?: boolean; /** cells not to land on (a site just staked out) */ avoid?: Iterable<string> } = {}): Promise<{ x: number; y: number }> {
	// arriving through a door: its landing is a passage, free whoever stands there
	const exits = (await exitsHere(c, room.roomId)).map((x) => x.f);
	const blocked = await blockedIn(c.space, c.world, room.roomId);
	const keepOff = new Set(o.avoid ?? []);
	if (o.exits !== false && !keepOff.has(cellKey(at)) && isPassage(exits, at) && !exits.some((x) => inArea(x, at)) && walkable(c.world, room.ground, at.x, at.y) && !blocked.has(cellKey(at))) {
		await releaseSpot(c.space, c.txn, c.actor.charId);
		return at;
	}
	const avoid = new Set([...(await occupiedIn(c.space, room.roomId, c.actor.charId)).keys(), ...blocked, ...(o.exits === false ? [] : exits.flatMap((x) => areaCells(x).map(cellKey))), ...keepOff]);
	for (let tries = 0; tries < 4; tries++) {
		const cell = freeCellNear(c.world, room.ground, at, avoid, FREE_CELL_RADIUS);
		if (!cell) break;
		if (!(await claimSpot(c.space, c.txn, c.actor, { room: room.roomId, ...cell }))) return cell;
		avoid.add(cellKey(cell));
	}
	throw new CommandError(`In ${room.name} ist kein Platz mehr.`);
}

/** Leaving a room ends the trade offers made there: one's own are withdrawn, those made to one lapse; the other side
 *  hears it. An offer being accepted right now (held) is left to that acceptance, which finds the actor gone. */
export async function dropOffers(c: CommandCtx): Promise<void> {
	for (const side of ["from", "to"] as const) for (const e of await c.space.readAll({ type: "Offer", fields: { [side]: c.actor.charId } })) {
		const taken = await c.space.takeIfExists({ type: "Offer", id: e.id }, NO_WAIT, { txn: c.txn });
		if (!taken) continue;
		const o = fieldsOf<OfferFields>(taken);
		await msg(c, side === "from" ? o.to : o.from, "info", side === "from" ? `${c.actor.name} ist gegangen; das Angebot gilt nicht mehr.` : `${c.actor.name} ist gegangen und hat dein Angebot nicht angenommen.`);
	}
}

/** Dense fog hides the ways, but never the way to the light: the exit on the shortest way to a fire that keeps this
 *  room clear stays to be found, so nobody is caught where no fire stands. Any other way is refused, and the refusal
 *  says where that fire is (or that it stands here). */
async function throughFog(c: CommandCtx, exit: ExitFields): Promise<void> {
	const cover = await coversOf(c.space, c.world, c.txn);
	const fires = c.world.beacons.filter((b) => cover.get(b.beaconId)?.includes(c.actor.room));
	const roomName = (id: string) => c.world.rooms.find((r) => r.roomId === id)?.name ?? id;
	const here = fires.find((b) => b.room === c.actor.room);
	if (here) throw new CommandError(`Der Nebel ist zu dicht; den Weg nach ${whereTo(c.world, exit)} findest du nicht. Entzünde das ${here.name} hier, dann lichtet er sich.`);
	const ways = fires.map((b) => ({ b, way: wayTo(c.world, c.actor.room, b.room) })).filter((x) => x.way);
	if (ways.some((x) => x.way === exit.name)) return; // toward the light: one finds it
	const to = ways[0];
	throw new CommandError(to
		? `Der Nebel ist zu dicht; den Weg nach ${whereTo(c.world, exit)} findest du nicht. Das ${to.b.name} steht in ${roomName(to.b.room)}; den Weg nach ${to.way} dorthin findest du noch.`
		: `Der Nebel ist zu dicht; den Weg nach ${whereTo(c.world, exit)} findest du nicht. Ein Leuchtfeuer würde helfen.`);
}

/** The region a room of another region lies in, seen from the part of the world `w` runs; null when it is here (or the
 *  world runs as one space). */
export function crossing(w: CommandCtx["world"], room: string): string | null {
	if (!w.region || w.rooms.some((r) => r.roomId === room)) return null;
	return regionOfRoom({ ...w, rooms: w.allRooms ?? w.rooms }, room);
}

export async function traverse(c: CommandCtx, exit: ExitFields): Promise<void> {
	await refuseVeiled(c, exit.destination);
	await check(c, exit.locks, "traverse", `Der Weg nach ${whereTo(c.world, exit)} ist dir versperrt.`);
	if (exit.fogMax !== undefined && (await fogOf(c.space, c.actor.room)) > exit.fogMax) await throughFog(c, exit);
	// a ferry into another region: the character leaves this space and a world worker brings it over (handover.ts)
	const toRegion = crossing(c.world, exit.destination);
	if (toRegion) {
		await dropOffers(c);
		await msg(c, "*", "info", `$you() $conj(gehst|geht) nach ${whereTo(c.world, exit)}.`, { templ: true });
		await handOff(c, c.world.region!, toRegion, { room: exit.destination, ...exit.arrive }, exit.arriveGrowthRevision ?? 0);
		return;
	}
	const dest = await roomOf(c, exit.destination);
	// arriving: the exit's arrival cell, or the nearest free one when someone stands there (never on an exit cell)
	const growth = (await c.space.readAll({ type: "RoomGrowth", fields: { roomId: dest.roomId } }, { txn: c.txn }))[0];
	const arrival = growth ? grownPoint(exit.arrive, fieldsOf<RoomGrowthFields>(growth), exit.arriveGrowthRevision ?? 0) : exit.arrive;
	const at = await placeIn(c, dest, arrival);
	await relocate(c, { room: dest.roomId, x: at.x, y: at.y }, { spot: false });
	await dropOffers(c);
	await msg(c, "*", "info", `$you() $conj(gehst|geht) nach ${whereTo(c.world, exit)}.`, { templ: true });
	await msg(c, "*", "info", `$you() $conj(kommst|kommt) an.`, { templ: true, room: dest.roomId });
	await msg(c, c.actor.charId, "look", await describeRoom(c, dest.roomId, true), { room: dest.roomId });
}

export async function describeRoom(c: CommandCtx, roomId: string, arriving = false): Promise<string> {
	const room = await roomOf(c, roomId);
	const exits = (await exitsHere(c, roomId)).map((x) => { const to = whereTo(c.world, x.f); return to === x.f.name ? to : `${x.f.name} (${to})`; }).sort();
	const items = (await c.space.readAll({ type: "Item", fields: { location: roomId } })).map((e) => fieldsOf<ItemFields>(e).name).sort();
	const scenery = (await c.space.readAll({ type: "Scenery", fields: { room: roomId } })).map((e) => String(e.fields.name)).sort();
	const others = (await online(c, roomId)).filter((ch) => ch.charId !== c.actor.charId).map((ch) => ch.name);
	const beacons = await beaconsIn(c, roomId);
	const fog = await fogOf(c.space, roomId);
	const settlement = await settlementIn(c.space, roomId, c.txn);
	return [
		room.name, room.desc,
		...(settlement ? [`Hier liegt die Siedlung ${settlement.name}.`] : []),
		...(await Promise.all(beacons.map(async (b) => `Das ${b.f.name} ${burnText(await flameOf(c.space, b.f.beaconId), await worldNowOf(c.space, c.txn))}.`))),
		...(!fog ? ["Die Luft ist klar."] : [["", "Leichter Nebel liegt über allem.", "Dichter Nebel; man sieht kaum zum Wasser.", "Undurchdringlicher Nebel verschluckt die Wege."][Math.min(3, fog)]!]),
		exits.length ? `Ausgänge: ${exits.join(", ")}.` : "Kein Weg führt hinaus.",
		...(items.length ? [`Hier liegt: ${countedNames(items, c.world).join(", ")}.`] : []),
		...(scenery.length ? [`Hier steht: ${countedNames(scenery, c.world).join(", ")}.`] : []),
		arriving && !others.length ? "Niemand ist hier." : others.length ? `Hier sind: ${others.join(", ")}.` : "Niemand sonst ist hier.",
	].join("\n");
}

const look: Command = {
	key: "look", aliases: ["schau", "sieh", "l"],
	help: "look [ding] – sich umsehen, oder ein Ding, einen Ausgang, eine Person ansehen",
	async func(c, arg) {
		if (!arg) return msg(c, c.actor.charId, "look", await describeRoom(c, c.actor.room));
		const item = itemsNamed(c.world, [...(await inventory(c)), ...(await itemsHere(c))], arg, c.actor)[0];
		if (item) return msg(c, c.actor.charId, "look", `${item.f.name}\n${item.f.desc || "Nichts Besonderes."}`);
		const beacon = byName(await beaconsIn(c, c.actor.room), arg)[0];
		if (beacon) {
			const top = (await c.space.readAll({ type: "Contribution", fields: { beaconId: beacon.f.beaconId } })).map((e) => fieldsOf<ContributionFields>(e)).sort((a, b) => b.pieces - a.pieces).slice(0, 3);
			return msg(c, c.actor.charId, "look", `${beacon.f.name}: Es ${burnText(await flameOf(c.space, beacon.f.beaconId), await worldNowOf(c.space, c.txn))}.${top.length ? `\nAm meisten nachgelegt: ${top.map((t) => `${t.name} (${t.pieces})`).join(", ")}.` : "\nNoch hat niemand nachgelegt."}`);
		}
		const exit = byName(await exitsHere(c), arg)[0];
		if (exit) return msg(c, c.actor.charId, "look", `${exit.f.name}: ${exit.f.desc || "ein Weg"}`);
		const person = (await online(c, c.actor.room)).find((ch) => ch.name.toLowerCase().startsWith(arg.toLowerCase()));
		if (person) return msg(c, c.actor.charId, "look", `${person.name} steht hier.`);
		const piece = (await c.space.readAll({ type: "Scenery", fields: { room: c.actor.room } })).map((e) => fieldsOf<SceneryFields>(e)).find((s) => s.name.toLowerCase() === arg.trim().toLowerCase());
		if (piece) return msg(c, c.actor.charId, "look", `${piece.name}\n${sceneryText(c.world, piece)}`);
		throw new NotUnderstood(`Hier ist nichts, was „${arg.slice(0, 30)}“ heißt.`);
	},
};

const say: Command = {
	key: "say", aliases: ["sag", "sage", "'"],
	help: "say <text> – etwas sagen; alle hier hören es, an Bord des großen Schiffs alle an Deck (kurz: '<text>)",
	async func(c, text) {
		if (!text) throw new CommandError("Was möchtest du sagen? Zum Beispiel: say Hallo");
		// aboard the large ship the passengers hear it, from whichever bay they boarded in (liner.ts DECK)
		await msg(c, "*", "say", `${c.actor.name}: ${cutText(text, MAX_SAY)}`, c.actor.aboard ? { room: DECK } : {});
	},
};

const emote: Command = {
	key: "emote", aliases: ["geste", "pose", ":"],
	help: "emote <tut etwas> – eine Handlung zeigen, z. B. emote winkt (kurz: :winkt)",
	async func(c, text) {
		if (!text) throw new CommandError("Was tust du? Zum Beispiel: emote winkt");
		await msg(c, "*", "emote", `${c.actor.name} ${cutText(text, MAX_SAY)}`, c.actor.aboard ? { room: DECK } : {});
	},
};

const who: Command = {
	key: "who", aliases: ["wer"],
	help: "who – wer gerade spielt",
	async func(c) {
		const rooms = new Map((await c.space.readAll({ type: "Room" })).map((e) => [String(e.fields.roomId), String(e.fields.name)]));
		const list = (await online(c, null)).map((ch) => `${ch.name}${ch.charId.startsWith("npc-siedler-") ? ", Siedler" : ""} (${rooms.get(ch.room) ?? ch.room})`).sort();
		await msg(c, c.actor.charId, "who", `Gerade spielen ${list.length}: ${list.join(", ")}`);
	},
};

const move: Command = {
	key: "move", aliases: ["laufe", "lauf"],
	help: "move <x> <y> – zu einer Stelle gehen, den ganzen Weg",
	async func(c, arg) {
		const [x, y] = arg.split(/\s+/).map(Number);
		if (!Number.isInteger(x) || !Number.isInteger(y) || arg.split(/\s+/).length !== 2) throw new CommandError("So geht es: move <x> <y>, zum Beispiel move 10 8");
		const room = await roomOf(c);
		const path = findPath(c.world, room.ground, c.actor, { x: x!, y: y! }, COMMAND_PATH);
		if (!path) throw new CommandError("Dorthin führt kein Weg.");
		if (path.length) await moveTo(c, { x: x!, y: y! }, { path: true });
	},
};

const step: Command = {
	key: "step", aliases: ["schritt"],
	help: "step <dx> <dy> – einen Schritt gehen (das tun Klick und Pfeiltaste)",
	async func(c, arg) {
		const [dx, dy] = arg.split(/\s+/).map(Number);
		// a step covers STEP_LENGTH cells on one axis at most (at scale 2 two: the same physical step as one at scale 1)
		const n = Math.abs(dx!) + Math.abs(dy!);
		if (!Number.isInteger(dx) || !Number.isInteger(dy) || n < 1 || n > STEP_LENGTH || (dx !== 0 && dy !== 0)) throw new CommandError(STEP_LENGTH > 1 ? `So geht es: step <dx> <dy> mit einem bis ${STEP_LENGTH} Schritten in einer Richtung, z. B. step ${STEP_LENGTH} 0` : "So geht es: step <dx> <dy> mit einem Schritt, z. B. step 1 0");
		const ux = Math.sign(dx!), uy = Math.sign(dy!), start = { x: c.actor.x, y: c.actor.y };
		try {
			// Growth changes persisted terrain, including rooms present in the world definition.
			const room = await roomOf(c);
			// leg by leg, each checked as a step of its own (plan section 3, "Execution"): an exit on one ends the step there,
			// a refused leg keeps the figure where the one before it ended, in the same transaction
			for (let leg = 1; leg <= n; leg++) {
				const to = { x: c.actor.x + ux, y: c.actor.y + uy };
				if (!walkable(c.world, room.ground, to.x, to.y)) throw new CommandError("Da geht es nicht weiter.");
				if (await moveTo(c, to, { room })) return;
				if (leg < n) { const { refused: _cleared, ...at } = c.actor; c.actor = { ...at, x: to.x, y: to.y }; }
			}
		} catch (e) {
			// a numbered step of a page that cannot be taken (a wall, someone there, the fire, the fog at an exit) is still
			// answered: the character stays and carries the step's number, so the page walks on from where it really is. The
			// reason is told when it is new (a held key against the same wall says it once). A refused later leg of a double
			// step keeps the legs before it, numbered or not
			const moved = c.actor.x !== start.x || c.actor.y !== start.y;
			if (!(e instanceof CommandError) || (!c.step && !moved)) throw e;
			if (c.actor.refused !== e.message) await msg(c, c.actor.charId, "error", e.message);
			if (c.step) await relocate(c, { room: c.actor.room, x: c.actor.x, y: c.actor.y }, { spot: false, refused: e.message });
		}
	},
};

/** After a character comes online: if someone else stands on its cell meanwhile, it steps to the nearest free one.
 *  Sent by the gateway when a browser connects; not offered in the help. */
const arrive: Command = {
	key: "arrive", hidden: true,
	help: "arrive – auf eine freie Stelle treten, falls die eigene besetzt ist oder ein Feuer ist",
	async func(c) {
		// its Spot on its cell (or, when someone else stands there now or it is a fire, on the nearest free one)
		const room = await roomOf(c);
		const at = await placeIn(c, room, c.actor, { exits: false });
		if (at.x !== c.actor.x || at.y !== c.actor.y) await relocate(c, { room: room.roomId, x: at.x, y: at.y }, { spot: false });
	},
};

const go: Command = {
	key: "go", aliases: ["geh", "gehe"],
	help: "go <richtung> – einen Ausgang nehmen, von überall im Raum (oder nur den Namen tippen, z. B. ost)",
	async func(c, arg) {
		const exit = byName(await exitsHere(c), arg)[0];
		if (!exit) throw new NotUnderstood(arg ? `Hier gibt es keinen Ausgang „${arg.slice(0, 20)}“.` : "Wohin? Zum Beispiel: go ost");
		await traverse(c, exit.f);
	},
};

const get: Command = {
	key: "get", aliases: ["nimm", "heb", "take"],
	help: "get <ding> – etwas aufheben, das neben dir liegt",
	async func(c, arg) {
		if (!arg) throw new NotUnderstood("Was möchtest du aufheben? Zum Beispiel: get treibholz");
		const found = itemsNamed(c.world, await itemsHere(c), arg, c.actor);
		const item = found.find((i) => reach(i.f, c.actor) <= REACH_POINT);
		if (!item) throw new (found.length ? CommandError : NotUnderstood)(found.length ? `${found[0]!.f.name} liegt zu weit weg; geh näher heran.` : `Hier liegt nichts, was „${arg.slice(0, 30)}“ heißt.`);
		await check(c, item.f.locks, "get", `${item.f.name} lässt sich nicht aufheben.`);
		// held by another world worker right now: someone else is faster
		const e = await c.space.take({ type: "Item", fields: { itemId: item.f.itemId, location: c.actor.room } }, NO_WAIT, { txn: c.txn });
		if (!e) throw new CommandError("Zu spät – jemand anderes war schneller.");
		// picked up, the tide's date no longer applies: what is carried stays
		const { expiresWorldMs: _tide, ...kept } = fieldsOf<ItemFields>(e);
		await c.space.write({ type: e.type, types: e.types.slice(1), fields: { ...kept, location: c.actor.charId, x: -1, y: -1 } as never }, c.txn, FOREVER);
		await msg(c, "*", "info", `$you() $conj(hebst|hebt) ${item.f.name} auf.`, { templ: true });
	},
};

const drop: Command = {
	key: "drop", aliases: ["leg", "lege", "lass"],
	help: "drop <ding> – etwas ablegen, wo du stehst (lege <ding> ins feuer: nachlegen)",
	async func(c, arg) {
		if (/\s(in|ins|into)\s/i.test(arg)) return put.func(c, arg); // "lege holz ins feuer"
		const item = itemsNamed(c.world, await inventory(c), arg)[0];
		if (!item) throw new NotUnderstood(arg ? `Du trägst nichts, was „${arg.slice(0, 30)}“ heißt.` : "Was möchtest du ablegen?");
		await check(c, item.f.locks, "drop", `${item.f.name} lässt sich nicht ablegen.`);
		const e = await c.space.take({ type: "Item", fields: { itemId: item.f.itemId, location: c.actor.charId } }, NO_WAIT, { txn: c.txn });
		if (!e) throw new CommandError(`${item.f.name} ist gerade nicht greifbar.`);
		await c.space.write({ type: e.type, types: e.types.slice(1), fields: { ...fieldsOf<ItemFields>(e), location: c.actor.room, x: c.actor.x, y: c.actor.y } as never }, c.txn, FOREVER);
		await msg(c, "*", "info", `$you() $conj(legst|legt) ${item.f.name} ab.`, { templ: true });
	},
};

/** The most things one give hands over: one commit holds them all. */
const GIVE_MAX = 50;

const give: Command = {
	key: "give", aliases: ["gib", "gebe", "gieb"],
	help: "give [anzahl] <ding> an <person> – jemandem hier etwas geben, z. B. give 6 münzen an Bert (nicht als Gast)",
	async func(c, arg) {
		const m = /^(.+?)\s+(?:an|to|zu)\s+(.+)$/i.exec(arg) ?? /^(.+)\s+(\S+)$/.exec(arg);
		if (!m) throw new NotUnderstood("So geht es: give [anzahl] <ding> an <person>");
		// a count first: "give 6 münzen an Bert"
		const cm = /^(\d+)\s+(.+)$/.exec(m[1]!.trim()), want = cm ? Number(cm[1]) : 1, what = cm ? cm[2]! : m[1]!;
		if (want < 1 || want > GIVE_MAX) throw new CommandError(`Du kannst 1 bis ${GIVE_MAX} Stück auf einmal geben.`);
		const hits = itemsNamed(c.world, await inventory(c), what), item = hits[0];
		if (!item) throw new NotUnderstood(`Du trägst nichts, was „${what.slice(0, 30)}“ heißt.`);
		const same = hits.filter((i) => i.f.proto === item.f.proto);
		if (same.length < want) throw new CommandError(`Du trägst nur ${same.length}× ${item.f.name}.`);
		const who = (await c.space.readAll({ type: "Character", fields: { room: c.actor.room } })).map((e) => fieldsOf<CharacterFields>(e))
			.filter((ch) => ch.charId !== c.actor.charId && !ch.aboard).find((ch) => ch.name.toLowerCase() === m[2]!.trim().toLowerCase());
		if (!who) throw new NotUnderstood(`Hier ist niemand namens „${m[2]!.slice(0, 30)}“.`);
		await check(c, item.f.locks, "give", c.account?.guest ? "Gäste können nichts weitergeben; registriere dich dafür." : `${item.f.name} lässt sich nicht weitergeben.`);
		const taken: Taken[] = [];
		for (const one of same.slice(0, want)) {
			const e = await c.space.take({ type: "Item", fields: { itemId: one.f.itemId, location: c.actor.charId } }, NO_WAIT, { txn: c.txn });
			if (!e) throw new CommandError(`${item.f.name} ist gerade nicht greifbar.`);
			taken.push(e);
		}
		await faultPause("give");
		for (const e of taken) await c.space.write({ type: e.type, types: e.types.slice(1), fields: { ...fieldsOf<ItemFields>(e), location: who.charId, x: -1, y: -1 } as never }, c.txn, FOREVER);
		await msg(c, "*", "info", `$you() $conj(gibst|gibt) ${who.name} ${want > 1 ? `${want} ${pluralOf(item.f.name, c.world)}` : item.f.name}.`, { templ: true });
	},
};

/** Things by name, each once with its count, as in the inventory: ["Stein", "Stein", "Tang"] → ["2 Steine", "Tang"]. */
function countedNames(names: string[], w: WorldDef): string[] {
	const kinds = new Map<string, number>();
	for (const n of names) kinds.set(n, (kinds.get(n) ?? 0) + 1);
	return [...kinds].sort(([a], [b]) => a.localeCompare(b)).map(([name, n]) => (n > 1 ? `${n} ${pluralOf(name, w)}` : name));
}

const inv: Command = {
	key: "inventory", aliases: ["inventar", "i", "inv"],
	help: "inventory – was du trägst",
	async func(c) {
		const list = countedNames((await inventory(c)).map((i) => i.f.name), c.world);
		await msg(c, c.actor.charId, "info", list.length ? `Du trägst: ${list.join(", ")}.` : "Du trägst nichts.");
	},
};

/** A command's help line with every word it answers to, English and German: "get/nimm/heb/take <ding> – …". The
 *  names come from key and aliases, so the list cannot drift from what the parser accepts. */
export function helpLine(cmd: Command): string {
	const { names, usage, text } = helpParts(cmd);
	return `${names.join("/")}${usage ? ` ${usage}` : ""} – ${text}`;
}

/** A command's help in parts: every word it answers to, its arguments ("<ding>", "[n] <ding>") and what it does. */
export function helpParts(cmd: Command): { names: string[]; usage: string; text: string } {
	const names = [cmd.key, ...(cmd.aliases ?? []).filter((a) => /^\p{L}{2,}$/u.test(a))];
	const rest = cmd.help.startsWith(cmd.key) ? cmd.help.slice(cmd.key.length) : ` – ${cmd.help}`;
	const dash = rest.indexOf(" – ");
	return dash < 0 ? { names, usage: "", text: rest.trim() } : { names, usage: rest.slice(0, dash).trim(), text: rest.slice(dash + 3).trim() };
}

/** The help: without a topic the intro, the commands this actor has, the topics; with one, the command or topic.
 *  Commands answer to English and German names alike; no switch is needed. */
export function helpCommand(commands: () => Command[]): Command {
	return {
		key: "help", aliases: ["hilfe", "?"],
		help: "help [befehl|thema] – diese Hilfe",
		async func(c, arg) {
			const topics = (await c.space.readAll({ type: "HelpEntry" })).map((e) => fieldsOf<HelpEntryFields>(e));
			if (!arg) {
				const intro = topics.find((t) => t.key === "intro")?.text ?? "";
				const shown = commands().filter((cmd) => !cmd.hidden);
				const lines = shown.map((cmd) => `  ${helpLine(cmd)}`);
				const more = topics.filter((t) => t.key !== "intro").map((t) => t.key).sort();
				return msg(c, c.actor.charId, "help", [intro, "Befehle:", ...lines, ...(more.length ? [`Themen: ${more.join(", ")} (help <thema>)`] : [])].filter(Boolean).join("\n"),
					{ help: { intro, commands: shown.map(helpParts), topics: more } });
			}
			const a = arg.toLowerCase();
			const cmd = commands().find((x) => x.key === a || x.aliases?.includes(a));
			if (cmd) return msg(c, c.actor.charId, "help", helpLine(cmd));
			const t = topics.find((x) => x.key === a);
			if (t) return msg(c, c.actor.charId, "help", `${t.key} (${t.category})\n${t.text}`, { help: { topic: { key: t.key, category: t.category, text: t.text } } });
			throw new NotUnderstood(`Zu „${arg.slice(0, 20)}“ gibt es keine Hilfe. „help“ zeigt alles.`);
		},
	};
}

const put: Command = {
	key: "put", aliases: ["nachlegen", "feed"],
	help: "put [anzahl|alle] <ding> in <feuer> – Brennholz in ein Leuchtfeuer neben dir legen (auch: lege 3 hölzer ins feuer)",
	async func(c, arg) {
		const m = /^(.+?)\s+(?:in|ins|into)\s+(.+)$/i.exec(arg);
		const where = m ? m[2]! : "feuer";
		// how many: "5 holz", "drei scheite", "alle hölzer"; a plural without a number ("hölzer") means all of it
		const counted = countOf(m ? m[1]! : arg);
		const what = counted.what;
		const found = itemsNamed(c.world, await inventory(c), what);
		if (!found.length) throw new NotUnderstood(what ? `Du trägst nichts, was „${what.slice(0, 30)}“ heißt.` : "Was möchtest du nachlegen? Zum Beispiel: put treibholz in feuer");
		const beacon = byName(await beaconsIn(c, c.actor.room), where, c.actor)[0];
		if (!beacon) throw new NotUnderstood(`Hier ist kein ${where.slice(0, 30)}.`);
		if (distToArea(c.actor, beacon.f) > FEED_FIRE) throw new CommandError(`Das ${beacon.f.name} ist zu weit weg; geh näher heran.`);
		const plural = counted.count === null && !found.some((i) => [i.f.name, ...i.f.aliases].some((n) => n.toLowerCase() === what.toLowerCase())) && stem(what) !== what.toLowerCase();
		const want = counted.count ?? (plural ? Infinity : 1);
		if (want === 1) { await feed(c, found[0]!, beacon.f); return; }
		// several: every one that burns, as many as asked for (or as there are), told in one line
		const fuel = found.filter((i) => c.world.fire.fuel[i.f.proto]);
		if (!fuel.length) throw new CommandError(`${found[0]!.f.name} brennt nicht.`);
		const pieces = fuel.slice(0, want);
		let last = { until: 0, now: 0 };
		for (const i of pieces) last = await feed(c, i, beacon.f, { quiet: true });
		const names = [...new Set(pieces.map((i) => i.f.name))].join(", ");
		const short = Number.isFinite(want) && pieces.length < want ? ` (mehr hast du nicht dabei)` : "";
		await msg(c, "*", "info", `$you() $conj(legst|legt) ${pieces.length} ${names} ins ${beacon.f.name}${short}. Es ${burnText({ beaconId: beacon.f.beaconId, until: last.until, litAt: last.now }, last.now)}.`, { templ: true });
	},
};

const NUMBERS: Record<string, number> = { ein: 1, eine: 1, einen: 1, zwei: 2, drei: 3, vier: 4, fünf: 5, fuenf: 5, sechs: 6, sieben: 7, acht: 8, neun: 9, zehn: 10, one: 1, two: 2, three: 3, four: 4, five: 5 };
/** "5 holz" → 5 and "holz", "drei scheite" → 3, "alle hölzer" → all; without a number: null and the words as they are. */
function countOf(words: string): { count: number | null; what: string } {
	const m = /^(\d+|alle|alles|all|[a-zäöü]+)\s+(.+)$/i.exec(words.trim());
	if (!m) return { count: null, what: words.trim() };
	const w = m[1]!.toLowerCase();
	const what = m[2]!.trim().replace(/^(?:stück|stücke|stueck|stuecke|pieces? of)\s+/i, ""); // "drei stück holz"
	if (/^\d+$/.test(w)) return { count: Math.max(1, Math.min(50, Number(w))), what };
	if (w === "alle" || w === "alles" || w === "all") return { count: Infinity, what };
	if (Object.hasOwn(NUMBERS, w)) return { count: NUMBERS[w]!, what };
	return { count: null, what: words.trim() };
}

const channel: Command = {
	key: "channel", aliases: ["kanal", "chan"],
	help: "channel <name> <text> – auf einem Kanal sprechen, den alle hören (kanal allein listet sie)",
	async func(c, arg) {
		const [name = "", ...words] = arg.split(/\s+/);
		const text = words.join(" ").trim();
		if (!name) return msg(c, c.actor.charId, "info", `Kanäle: ${c.world.channels.join(", ")} (kanal <name> <text>)`);
		const ch = c.world.channels.find((x) => x === name.toLowerCase());
		if (!ch) throw new NotUnderstood(`Einen Kanal „${name.slice(0, 20)}“ gibt es nicht. Kanäle: ${c.world.channels.join(", ")}`);
		if (!text) throw new CommandError(`Was möchtest du auf ${ch} sagen?`);
		await msg(c, `#${ch}`, "channel", `[${ch}] ${c.actor.name}: ${text.slice(0, MAX_SAY)}`);
	},
};

const reputation: Command = {
	key: "reputation", aliases: ["ruf"],
	help: "reputation – was du in die Leuchtfeuer gelegt, an Parks gepflegt und für die Gemeinschaft getan hast (Gemeinschaftsbeet, fremde Bauten ausgebessert, fremde Tiere gefüttert)",
	async func(c) {
		const mine = (await c.space.readAll({ type: "Contribution", fields: { charId: c.actor.charId } })).map((e) => fieldsOf<ContributionFields>(e));
		const pieces = mine.reduce((s, x) => s + x.pieces, 0);
		const tended = (await c.space.readAll({ type: "ParkCare", fields: { accountId: c.account?.accountId ?? "" } })).reduce((n, e) => n + Number(e.fields.points), 0);
		const deeds = c.account ? deedText(await deedsOf([c.space, ...(c.elsewhere?.values() ?? [])], c.account.accountId)) : "";
		await msg(c, c.actor.charId, "info", `${pieces ? `Dein Ruf: ${pieces} Scheit${pieces === 1 ? "" : "e"} in ${mine.length} Leuchtfeuer${mine.length === 1 ? "" : "n"}.` : "Du hast noch in kein Leuchtfeuer nachgelegt."}${tended ? ` Parks hast du ${tended} Mal gepflegt.` : ""}${deeds ? ` Für die Gemeinschaft: ${deeds}.` : ""}`);
	},
};

/** The look of one's own figure in 3D (engine/appearance.ts): the page's "Figur" panel sends the whole line. */
const avatar: Command = {
	key: "avatar", aliases: ["aussehen", "appearance"],
	help: "avatar figur <1–4> farbe <1–8> haar <1–8> haarlänge <1–4> haut <1–5> hut <1–4> brille ja|nein handschuhe ja|nein – wie deine Figur in 3D aussieht (avatar allein: wie jetzt; avatar zurück: wie zu Beginn)",
	async func(c, arg) {
		const was = c.actor.look;
		if (!arg.trim()) return msg(c, c.actor.charId, "info", was ? `Deine Figur: ${describeAppearance(was)}` : "Deine Figur sieht noch aus wie bei ihrer Ankunft. Im Menü unter „Figur“ (oder mit avatar figur 2 farbe 3 …) wählst du ihr Aussehen.");
		const reset = /^(?:zurück|zurueck|reset)$/i.test(arg.trim());
		const look = reset ? undefined : parseAppearance(arg, was ?? DEFAULT_APPEARANCE);
		if (look && "error" in look) throw new CommandError(look.error);
		const e = await c.space.take({ type: "Character", fields: { charId: c.actor.charId } }, 5_000, { txn: c.txn });
		if (!e) throw new CommandError("Deine Figur ist gerade nicht greifbar; bitte noch einmal.");
		const { look: _old, ...ch } = fieldsOf<CharacterFields>(e);
		await c.space.write({ type: "Character", fields: { ...ch, ...(look ? { look } : {}) } as never }, c.txn, FOREVER);
		await msg(c, c.actor.charId, "info", look ? `Deine Figur: ${describeAppearance(look)}` : "Deine Figur sieht wieder aus wie bei ihrer Ankunft.");
	},
};

export async function beaconsIn(c: CommandCtx, roomId: string): Promise<Array<{ e: Taken; f: BeaconFields }>> {
	return (await c.space.readAll({ type: "Beacon", fields: { room: roomId } })).map((e) => ({ e, f: fieldsOf<BeaconFields>(e) }));
}

export const DEFAULT_COMMANDS: Command[] = [look, say, emote, who, move, step, arrive, go, get, drop, put, give, inv, channel, reputation, avatar];

/** One command per exit of the room (its name and aliases), above the defaults: typing "ost" takes the exit. */
export async function exitCmdSet(c: CommandCtx): Promise<CmdSet> {
	return {
		key: "exits", priority: 10, mergeType: "Union",
		commands: (await exitsHere(c)).map(({ f }) => ({ key: f.name, aliases: f.aliases, help: `${f.name} – ${f.desc || "ein Ausgang"}`, func: (cc) => traverse(cc, f) })),
	};
}
