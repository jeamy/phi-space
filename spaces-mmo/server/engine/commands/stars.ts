// The observatory (docs/naturliste-2026-12-31.en.md): at night its telescope shows the constellations of the season. `sterne` tells which stand in the
// sky, `sterne <name>` looks at one, which is a page in the nature book. The page draws them (client/SkyPanel.tsx).
import { calendar } from "../../../shared/worldtime.ts";
import { seasonNow, worldNowOf } from "../clock.ts";
import type { Command } from "../cmdsets.ts";
import { CommandError, msg, NotUnderstood } from "../context.ts";
import { noteNature } from "./nature.ts";

const SEASONS = ["Frühling", "Sommer", "Herbst", "Winter"];
const sterne: Command = {
	key: "sterne", aliases: ["sternbild", "sternbilder", "fernrohr", "stars"],
	help: "sterne [sternbild] – nachts durch das Fernrohr der Sternwarte schauen: welche Sternbilder gerade am Himmel stehen, oder eins genauer ansehen",
	async func(c, arg) {
		const d = c.world.sky;
		if (!d) throw new CommandError("In dieser Welt gibt es keine Sternwarte.");
		if (c.actor.room !== d.room) throw new CommandError("Das große Fernrohr steht in der Sternwarte auf der Sterneninsel. „ziel“ zeigt, ob sie schon gebaut ist.");
		const now = await worldNowOf(c.space, c.txn), hour = calendar(now).hour;
		if (hour >= 4 && hour < 21) throw new CommandError(`Solange es hell ist, siehst du keine Sterne. Komm zwischen 21 und 4 Uhr wieder; jetzt ist es ${hour} Uhr.`);
		const season = await seasonNow(c.space, now), up = d.figures.filter((f) => season === null || f.seasons.includes(season)), said = arg.trim().toLowerCase();
		if (!said) return msg(c, c.actor.charId, "look", `Durch das große Fernrohr siehst du heute Nacht: ${up.map((f) => f.name).join(", ")}.`);
		const f = d.figures.find((x) => x.key === said || x.name.toLowerCase() === said || x.latin.toLowerCase() === said || x.aliases.includes(said));
		if (!f) throw new NotUnderstood(`Ein Sternbild „${arg.trim().slice(0, 30)}“ kennt das Himmelsbuch nicht. Heute Nacht siehst du: ${up.map((x) => x.name).join(", ")}.`);
		if (!up.includes(f)) throw new CommandError(`${f.name} steht jetzt nicht am Abendhimmel. Schau wieder im ${f.seasons.map((i) => SEASONS[i]).join(" oder im ")}.`);
		await msg(c, c.actor.charId, "look", `${f.name} (${f.latin})\n${f.look}`);
		await noteNature(c, [f.key]);
	},
};
export const STAR_COMMANDS: Command[] = [sterne];
