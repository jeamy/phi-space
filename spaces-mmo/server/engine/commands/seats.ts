// Sitting and lying in the open (docs/naturliste-2026-12-31.en.md "For outdoors"): `setzen` beside a lounger or a chair, anybody's, puts the figure on
// it; the next step leaves it. What a seat is: shared/seats.ts.
import { SEATS } from "../../../shared/seats.ts";
import { BESIDE } from "../../../shared/rules.ts";
import { FOREVER, NO_WAIT } from "phi-spaces";
import { fieldsOf, type BuildingFields } from "../../model.ts";
import type { Command } from "../cmdsets.ts";
import { CommandError, msg, roomOf } from "../context.ts";
import { footprint, occupiedIn, takeFootprint, writeFootprint } from "../occupancy.ts";
import { holdRoomOrRefuse } from "../room-lock.ts";
import { distTo, refusal } from "./build.ts";
import { relocate } from "./default.ts";

/** The kind of seat a line names, if it names one. */
const kindOf = (arg: string) => { const said = arg.trim().toLowerCase(); return said ? Object.keys(SEATS).find((k) => SEATS[k]!.words.some((x) => said.includes(x))) : undefined; };

const setzen: Command = {
	key: "setzen", aliases: ["hinsetzen", "hinlegen", "sit", "lie"],
	help: "setzen [liege|sessel] – dich auf die Strandliege oder in den Gartensessel neben dir setzen; der nächste Schritt steht wieder auf",
	async func(c, arg) {
		if (c.actor.rides) throw new CommandError("Steig erst vom Pferd („absteigen“).");
		// named: that kind; else whatever stands nearest
		const kind = kindOf(arg);
		const seats = (await c.space.readAll({ type: "Building", fields: { room: c.actor.room } })).map((e) => fieldsOf<BuildingFields>(e)).filter((b) => SEATS[b.plan] && (!kind || b.plan === kind) && distTo(c.actor, b) <= BESIDE).sort((a, b) => distTo(c.actor, a) - distTo(c.actor, b) || a.buildId.localeCompare(b.buildId));
		if (!seats.length) throw new CommandError("Neben dir steht nichts zum Sitzen. „bau strandliege“ und „bau gartensessel“ stellen etwas auf.");
		if (distTo(c.actor, seats[0]!) === 0) throw new CommandError("Du hast es dir schon bequem gemacht.");
		const taken = await occupiedIn(c.space, c.actor.room, c.actor.charId);
		const on = (b: BuildingFields) => [...taken].find(([k]) => { const [x, y] = k.split(",").map(Number); return distTo({ x: x!, y: y! }, b) === 0; })?.[1];
		const free = seats.find((b) => !on(b));
		if (!free) throw new CommandError(`Da sitzt schon ${on(seats[0]!)}.`);
		await relocate(c, { room: c.actor.room, x: free.x, y: free.y });
		await msg(c, "*", "emote", `${c.actor.name} ${SEATS[free.plan]!.does}`);
	},
};

/** One's own seat beside one (or under one) turned a quarter clockwise. A lounger takes other cells then: where they are not free it turns
 *  by a half, on its own. */
const drehe: Command = {
	key: "drehe", aliases: ["drehen", "turn"],
	help: "drehe [liege|sessel] – deine Strandliege oder deinen Gartensessel neben dir um ein Viertel drehen",
	async func(c, arg) {
		const kind = kindOf(arg), near = (await c.space.readAll({ type: "Building", fields: { room: c.actor.room } })).filter((e) => { const b = fieldsOf<BuildingFields>(e); return SEATS[b.plan] && (!kind || b.plan === kind) && distTo(c.actor, b) <= BESIDE; })
			.sort((a, b) => distTo(c.actor, fieldsOf<BuildingFields>(a)) - distTo(c.actor, fieldsOf<BuildingFields>(b)) || String(a.fields.buildId).localeCompare(String(b.fields.buildId)));
		if (!near.length) throw new CommandError("Neben dir steht keine Liege und kein Sessel zum Drehen.");
		const mine = near.find((e) => e.fields.owner === c.actor.charId || (c.account && e.fields.accountId === c.account.accountId));
		if (!mine) throw new CommandError(`Das gehört ${fieldsOf<BuildingFields>(near[0]!).ownerName}; drehen darf nur, wer es gebaut hat.`);
		const b = fieldsOf<BuildingFields>(mine), id = b.buildId, room = await roomOf(c), long = b.w !== b.h;
		const rect = { x: b.x, y: b.y, w: b.h, h: b.w };
		if (long) await holdRoomOrRefuse(c, room.roomId);
		const quarter = !long || !(await refusal(c, room, rect, false, false, id, true));
		const t = await c.space.takeIfExists({ id: mine.id }, NO_WAIT, { txn: c.txn });
		if (!t) throw new CommandError("Das ist gerade in Benutzung; bitte gleich noch einmal.");
		const at = quarter ? rect : { x: b.x, y: b.y, w: b.w, h: b.h };
		if (long && quarter) { await takeFootprint(c.space, c.txn, room.roomId, id); await writeFootprint(c.space, c.txn, footprint(room.roomId, id, at), true); }
		await c.space.write({ type: t.type, types: t.types.slice(1), fields: { ...t.fields, ...at, turn: ((b.turn ?? 0) + (quarter ? 1 : 2)) % 4 } as never }, c.txn, FOREVER);
		await msg(c, c.actor.charId, "info", quarter ? `Gedreht: ${b.name}.` : `Halb gedreht: ${b.name}. Für ein Viertel ist daneben kein Platz.`);
	},
};
export const SEAT_COMMANDS: Command[] = [setzen, drehe];
