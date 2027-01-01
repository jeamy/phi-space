// The observatory: at night its telescope shows the real sky over a city of one's choice (client/sky/ draws it). `sterne [city]` tells what is found from there,
// `sterne <name> [city]` looks at a constellation, the Moon or a planet, each a page in the nature book. A constellation is found from every city over
// which it rises high enough in the course of a year (shared/sky.ts): the telescope turns to any hour and day, so nobody waits for a season.
import { calendar } from "../../../shared/worldtime.ts";
import { highest, seenFrom } from "../../../shared/sky.ts";
import type { SkyDef } from "../../../shared/world-def.ts";
import { worldNowOf } from "../clock.ts";
import type { Command } from "../cmdsets.ts";
import { CommandError, msg, NotUnderstood } from "../context.ts";
import { noteNature } from "./nature.ts";

const names = (x: { key: string; name: string; aliases: string[]; latin?: string }) => [x.key, x.name.toLowerCase(), ...(x.latin ? [x.latin.toLowerCase()] : []), ...x.aliases];
/** What is said apart into the thing looked at and the city at its end ("orion sydney", "orion von Sydney aus"); the first city when none is named. */
export function aimed(d: SkyDef, said: string): { what: string; city: SkyDef["cities"][number] } {
	const line = said.trim().toLowerCase().replace(/\s+aus$/, "");
	for (const city of d.cities) for (const n of names(city)) {
		if (line === n) return { what: "", city };
		if (line.endsWith(` ${n}`)) return { what: line.slice(0, -n.length - 1).replace(/\s+(?:von|über|ueber|aus|in|from|over)$/, "").replace(/^(?:von|über|ueber|aus|in|from|over)$/, "").trim(), city };
	}
	return { what: line, city: d.cities[0]! };
}

const sterne: Command = {
	key: "sterne", aliases: ["sternbild", "sternbilder", "fernrohr", "stars"],
	help: "sterne [sternbild oder planet] [stadt] – nachts durch das Fernrohr der Sternwarte schauen: der echte Himmel über einer Stadt, oder etwas davon genauer (sterne orion sydney)",
	async func(c, arg) {
		const d = c.world.sky;
		if (!d) throw new CommandError("In dieser Welt gibt es keine Sternwarte.");
		if (c.actor.room !== d.room) throw new CommandError("Das große Fernrohr steht in der Sternwarte auf der Sterneninsel. „ziel“ zeigt, ob sie schon gebaut ist.");
		const hour = calendar(await worldNowOf(c.space, c.txn)).hour;
		if (hour >= 4 && hour < 21) throw new CommandError(`Solange es hell ist, siehst du keine Sterne. Komm zwischen 21 und 4 Uhr wieder; jetzt ist es ${hour} Uhr.`);
		const { what, city } = aimed(d, arg), up = d.figures.filter((f) => seenFrom(f.dec, city.lat)).map((f) => f.name).join(", ");
		if (!what) return msg(c, c.actor.charId, "look", `Durch das große Fernrohr siehst du den Himmel über ${city.name}. Im Lauf des Jahres ziehen vorbei: ${up}. Dazu ${d.bodies.map((b) => b.name).join(", ")}.`);
		const f = d.figures.find((x) => names(x).includes(what)), b = f ? undefined : d.bodies.find((x) => names(x).includes(what));
		if (!f && !b) throw new NotUnderstood(`„${what.slice(0, 30)}“ kennt das Himmelsbuch nicht. Über ${city.name} findest du: ${up}.`);
		if (f && !seenFrom(f.dec, city.lat)) {
			const from = d.cities.reduce((a, x) => (highest(f.dec, x.lat) > highest(f.dec, a.lat) ? x : a));
			throw new CommandError(`${f.name} steigt über ${city.name} nie hoch genug über den Horizont. Schau von einer anderen Stadt, zum Beispiel von ${from.name}.`);
		}
		await msg(c, c.actor.charId, "look", f ? `${f.name} (${f.latin})\n${f.look}` : `${b!.name}\n${b!.look}`);
		await noteNature(c, [(f ?? b!).key]);
	},
};
export const STAR_COMMANDS: Command[] = [sterne];
