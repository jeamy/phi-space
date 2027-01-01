// Sitting and lying in the open (docs/naturliste-2026-12-31.en.md "For outdoors"): `setzen` beside a lounger or a chair, anybody's, puts the figure on
// it; the next step leaves it. What a seat is: shared/seats.ts.
import { SEATS } from "../../../shared/seats.ts";
import { BESIDE } from "../../../shared/rules.ts";
import { fieldsOf, type BuildingFields } from "../../model.ts";
import type { Command } from "../cmdsets.ts";
import { CommandError, msg } from "../context.ts";
import { occupiedIn } from "../occupancy.ts";
import { distTo } from "./build.ts";
import { relocate } from "./default.ts";

const setzen: Command = {
	key: "setzen", aliases: ["hinsetzen", "hinlegen", "sit", "lie"],
	help: "setzen [liege|sessel] – dich auf die Strandliege oder in den Gartensessel neben dir setzen; der nächste Schritt steht wieder auf",
	async func(c, arg) {
		if (c.actor.rides) throw new CommandError("Steig erst vom Pferd („absteigen“).");
		// named: that kind; else whatever stands nearest
		const said = arg.trim().toLowerCase(), kind = said && Object.keys(SEATS).find((k) => SEATS[k]!.words.some((x) => said.includes(x)));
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
export const SEAT_COMMANDS: Command[] = [setzen];
