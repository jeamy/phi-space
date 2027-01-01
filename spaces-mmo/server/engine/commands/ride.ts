// Riding (docs/naturliste-2026-12-31.en.md): `reite` puts the figure on a horse it leads along, `absteigen` down again. Like clothes (clothes.ts) the horse
// is then no thing in the pack but part of the figure (CharacterFields.rides): it weighs nothing, cannot be sold, goes along to other regions, and comes
// back into the pack as the same one. The page walks a rider's steps at a quicker pace (client/walk.ts RIDE_MS); the gateways' bound on steps stays.
import { FOREVER } from "phi-spaces";
import { fieldsOf, type CharacterFields } from "../../model.ts";
import type { Command } from "../cmdsets.ts";
import { CommandError, inventory, msg, type CommandCtx } from "../context.ts";
import { resolvePrototype, spawn } from "../prototypes.ts";
import { isInterior } from "./interior.ts";
import { consume } from "./trade.ts";

/** What one rides. */
const MOUNT = "pferd";
async function figure(c: CommandCtx): Promise<CharacterFields> {
	const e = await c.space.take({ type: "Character", fields: { charId: c.actor.charId } }, 5_000, { txn: c.txn });
	if (!e) throw new CommandError("Deine Figur ist gerade nicht greifbar; bitte noch einmal.");
	return fieldsOf<CharacterFields>(e);
}
const reite: Command = {
	key: "reite", aliases: ["reiten", "aufsitzen", "aufsteigen", "ride", "mount"],
	help: "reite – auf ein Pferd steigen, das du bei dir hast: Du bist schneller unterwegs und musst es nicht tragen („absteigen“: wieder herunter)",
	async func(c) {
		if (c.actor.rides) throw new CommandError("Du sitzt schon auf deinem Pferd.");
		if (isInterior(c.actor.room)) throw new CommandError("Im Haus reitet man nicht; geh erst hinaus.");
		const it = (await inventory(c)).find((i) => i.f.proto === MOUNT);
		if (!it) throw new CommandError("Du hast kein Pferd bei dir. Gesa am Markt von Kupferhafen verkauft Pferde; aus deinem Gehege holst du eins mit „ausstallen“.");
		const ch = await figure(c);
		await consume(c, it.f, c.actor.charId);
		await c.space.write({ type: "Character", fields: { ...ch, rides: { itemId: it.f.itemId, proto: it.f.proto } } as never }, c.txn, FOREVER);
		await msg(c, "*", "emote", `${c.actor.name} steigt aufs Pferd.`);
	},
};
const absteigen: Command = {
	key: "absteigen", aliases: ["absitzen", "dismount"],
	help: "absteigen – vom Pferd steigen; du führst es dann wieder bei dir",
	async func(c) {
		const { rides, ...ch } = await figure(c);
		if (!rides) throw new CommandError("Du sitzt auf keinem Pferd.");
		const p = await resolvePrototype(c.space, rides.proto);
		if (!p) throw new CommandError("Das geht gerade nicht; bitte noch einmal.");
		await spawn(c.space, c.txn, c.world, p, { itemId: rides.itemId, location: c.actor.charId, x: -1, y: -1 }, {});
		await c.space.write({ type: "Character", fields: ch as never }, c.txn, FOREVER);
		await msg(c, "*", "emote", `${c.actor.name} steigt vom Pferd und klopft ihm den Hals.`);
	},
};
export const RIDE_COMMANDS: Command[] = [reite, absteigen];
