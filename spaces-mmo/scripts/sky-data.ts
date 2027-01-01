// node --experimental-strip-types scripts/sky-data.ts <asciisky>/static/data: writes client/sky/sky-data.json, the fixed sky of the observatory, from asciisky's
// data (its SOURCES.md says where they come from; so does worlds/leuchtfeuer/assets/CREDITS.md): the stars one sees with the naked eye and those the
// constellations' lines need, the names of the brightest, the 88 constellations and the Milky Way as a grid of 2 degrees.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
const dir = process.argv[2];
if (!dir) throw new Error("the folder static/data of asciisky is missing");
const read = (f: string) => JSON.parse(readFileSync(join(dir, f), "utf8"));
type Star = [hip: number, ra: number, dec: number, mag: number];
const all = read("stars.json") as { stars: Star[]; names: Record<string, string> }, west = read("figures/western.json") as Array<{ id: string; la: string; de: string; en: string; rank: number; lines: number[][] }>, milky = read("milkyway.json") as { step: number; cols: number; rows: number; levels: string };
const used = new Set(west.flatMap((f) => f.lines.flat())), stars = all.stars.filter(([hip, , , mag]) => mag <= 5.5 || used.has(hip)).sort((a, b) => a[3] - b[3]), at = new Map(stars.map(([hip], i) => [hip, i]));
const out = {
	stars: stars.map(([, ra, dec, mag]) => [+ra.toFixed(2), +dec.toFixed(2), +mag.toFixed(1)]),
	names: Object.fromEntries(stars.flatMap(([hip, , , mag], i) => (mag < 2.6 && all.names[hip] ? [[i, all.names[hip]]] : []))),
	figures: west.map((f) => ({ id: f.id, la: f.la, de: f.de, en: f.en, lines: f.lines.map((l) => l.map((h) => at.get(h)!)) })),
	milky: { step: milky.step, cols: milky.cols, rows: milky.rows, levels: milky.levels },
};
for (const f of out.figures) if (f.lines.flat().some((i) => i === undefined)) throw new Error(`${f.id}: a star of its lines is missing`);
writeFileSync(new URL("../client/sky/sky-data.json", import.meta.url), JSON.stringify(out));
console.log(`${out.stars.length} stars, ${Object.keys(out.names).length} names, ${out.figures.length} constellations`);
