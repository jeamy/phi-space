// Something special on every island (docs/naturliste-2026-12-31.en.md): in certain places `suche` looks for the one treasure that is found
// nowhere else.
//
// - Everyone has the same luck and takes nothing from anybody: what one finds does not lie about, it is found by looking. An account looks in a
//   place once a real day and in `perDay` places in all; a guest keeps nothing for long and looks later.
// - A search finds the treasure with the place's `chance`; the `sure`-th one without luck finds it for certain, so nobody looks in vain forever.
//   Any other brings a small thing of the shore.
// - What an account did lies as one entry a region (TreasureHunt): a place belongs to one region, the searches of a day are summed over all.
import { FOREVER } from "phi-spaces";
import { dayOf } from "../../../shared/tradeship.ts";
import { fieldsOf, type TreasureHuntFields } from "../../model.ts";
import type { Command } from "../cmdsets.ts";
import { CommandError, msg } from "../context.ts";
import { random, timeNow } from "../source.ts";
import { giveBack, human } from "./build.ts";

const suche: Command = {
	key: "suche", aliases: ["suchen", "schatzsuche", "search"],
	help: "suche – dort, wo eine Insel ihren besonderen Schatz hat, danach suchen: jeden Tag einmal je Ort (nicht als Gast)",
	async func(c) {
		const d = c.world.treasures;
		if (!d) throw new CommandError("In dieser Welt gibt es keine Inselschätze.");
		const rooms = c.world.allRooms ?? c.world.rooms, place = d.places.find((p) => p.room === c.actor.room);
		if (!place) throw new CommandError(`Hier liegt kein Inselschatz. Suchen lohnt sich hier: ${d.places.map((p) => { const r = rooms.find((x) => x.roomId === p.room); return `${r?.name ?? p.room} (${r?.island ?? ""})`; }).join(", ")}.`);
		if (!c.account || c.account.guest) throw new CommandError("Gäste können noch keine Schätze suchen; registriere dich dafür.");
		if (!human(c)) throw new CommandError("Die Schätze sind für die Menschen der Inseln.");
		const accountId = c.account.accountId, key = { type: "TreasureHunt", fields: { accountId } }, day = dayOf(timeNow()).day;
		let today = 0;
		for (const s of [c.space, ...(c.elsewhere?.values() ?? [])]) for (const e of await s.readAll(key)) { const f = fieldsOf<TreasureHuntFields>(e); if (f.day === day) today += f.rooms.length; }
		const held = await c.space.takeIfExists(key, 5_000, { txn: c.txn }), had = held ? fieldsOf<TreasureHuntFields>(held) : null, rooms_ = had?.day === day ? had.rooms : [];
		if (rooms_.includes(place.room)) throw new CommandError("Hier hast du heute schon gesucht. Morgen kann wieder etwas da sein.");
		if (today >= d.perDay) throw new CommandError(`Du hast heute schon an ${d.perDay} Orten gesucht. Morgen geht es weiter.`);
		const tries = (had?.tries[place.room] ?? 0) + 1, lucky = random() < place.chance || tries >= place.sure;
		const f: TreasureHuntFields = { accountId, day, rooms: [...rooms_, place.room], tries: { ...had?.tries, [place.room]: lucky ? 0 : tries } };
		await c.space.write({ type: "TreasureHunt", fields: f as never }, c.txn, FOREVER);
		if (!lucky) {
			const got = await giveBack(c, [{ proto: place.small, count: 1 }]);
			return msg(c, c.actor.charId, "info", `${place.search} Diesmal findest du nur ${got.join(", ")}. Aber wer weiß, was morgen hier liegt.`);
		}
		let at = random() * place.finds.reduce((n, x) => n + x.weight, 0);
		const find = place.finds.find((x) => (at -= x.weight) < 0) ?? place.finds.at(-1)!, got = await giveBack(c, [{ proto: find.proto, count: 1 }]);
		await msg(c, c.actor.charId, "info", `${place.search} Da leuchtet etwas: Du hast einen Inselschatz gefunden! ${got.join(", ")}.`);
		for (const e of await c.space.readAll({ type: "Character", fields: { room: c.actor.room } })) if (e.fields.charId !== c.actor.charId && !String(e.fields.charId).startsWith("npc-")) { await msg(c, "*", "info", `${c.actor.name} hat hier einen Inselschatz gefunden!`); break; }
	},
};
export const TREASURE_COMMANDS: Command[] = [suche];
