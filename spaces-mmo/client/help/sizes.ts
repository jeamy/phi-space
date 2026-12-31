// The sizes in the help (articles.ts, and the world's own topics and commands) are written in the cells of a world of grid scale 1,
// where a hut is 2×2. The world this page shows may have a finer grid: its menus and sentences say 4×4 for the same hut. So
// the help is counted in its cells when it is shown: areas ("2×2"), and distances ("bis zwei Felder", "drei Schritte", "two cells").
import { gridScale } from "../../shared/rules.ts";

const WORDS: Record<"de" | "en", readonly string[]> = {
	de: ["null", "ein", "zwei", "drei", "vier", "fünf", "sechs", "sieben", "acht", "neun", "zehn", "elf", "zwölf"],
	en: ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"],
};
/** `text` with its cells counted at grid scale `s`; the same text at scale 1. For the help only: what the world says of its own
 *  things is counted in its cells already. */
export function inCells(text: string, s = gridScale()): string {
	if (s === 1) return text;
	return text.replace(/(?<![\d×])(\d+)×(\d+)(?![\d×])/g, (_, w: string, h: string) => `${Number(w) * s}×${Number(h) * s}`)
		.replace(/(?<!\p{L})(\p{L}+)(?= (?:Feldern?|Schritten?|cells|steps)(?!\p{L}))/gu, (word) => {
			for (const list of [WORDS.de, WORDS.en]) { const n = list.indexOf(word); if (n > 1) return list[n * s] ?? String(n * s); }
			return word;
		});
}
