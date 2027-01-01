// The places the telescope looks from, and their night. Vienna first: it is chosen until one chooses another.
import { Sky, spotOf, sun } from "./astro.ts";
export type City = { key: string; name: string; lat: number; lon: number; zone: string; /** what is special about its sky */ about: string };
export const CITIES: readonly City[] = [
	{ key: "wien", name: "Wien", lat: 48.21, lon: 16.37, zone: "Europe/Vienna", about: "Der Große Wagen geht hier nie unter." },
	{ key: "berlin", name: "Berlin", lat: 52.52, lon: 13.41, zone: "Europe/Berlin", about: "Um die Sommersonnenwende bleibt es am Nordhorizont die ganze Nacht ein wenig hell." },
	{ key: "london", name: "London", lat: 51.51, lon: -0.13, zone: "Europe/London", about: "Durch Greenwich in London läuft der nullte Längengrad." },
	{ key: "reykjavik", name: "Reykjavík", lat: 64.15, lon: -21.94, zone: "Atlantic/Reykjavik", about: "Im Sommer wird es hier nachts nicht dunkel, im Winter dauert die Nacht fast den ganzen Tag." },
	{ key: "new-york", name: "New York", lat: 40.71, lon: -74.01, zone: "America/New_York", about: "New York liegt südlicher als Wien, etwa so wie Neapel." },
	{ key: "kairo", name: "Kairo", lat: 30.04, lon: 31.24, zone: "Africa/Cairo", about: "Der Skorpion steht hier viel höher am Himmel als in Wien." },
	{ key: "tokio", name: "Tokio", lat: 35.68, lon: 139.69, zone: "Asia/Tokyo", about: "Ist hier tiefe Nacht, scheint in Wien noch die Sonne." },
	{ key: "honolulu", name: "Honolulu", lat: 21.31, lon: -157.86, zone: "Pacific/Honolulu", about: "Von hier siehst du den Polarstern und auch das Kreuz des Südens." },
	{ key: "singapur", name: "Singapur", lat: 1.35, lon: 103.82, zone: "Asia/Singapore", about: "Fast am Äquator: Im Lauf eines Jahres ziehen beinahe alle Sternbilder vorbei." },
	{ key: "lima", name: "Lima", lat: -12.05, lon: -77.04, zone: "America/Lima", about: "Mittags steht die Sonne hier die meiste Zeit des Jahres im Norden." },
	{ key: "brasilia", name: "Brasília", lat: -15.79, lon: -47.88, zone: "America/Sao_Paulo", about: "Die Sterne auf der Flagge Brasiliens zeigen den Himmel über Rio de Janeiro, mit dem Kreuz des Südens." },
	{ key: "kapstadt", name: "Kapstadt", lat: -33.92, lon: 18.42, zone: "Africa/Johannesburg", about: "Dieselbe Uhrzeit wie im Sommer in Wien, aber ein ganz anderer Himmel." },
	{ key: "sydney", name: "Sydney", lat: -33.87, lon: 151.21, zone: "Australia/Sydney", about: "Hier steht Orion auf dem Kopf, und der Mond auch." },
];
/** The height of the Sun over a place. */
export const sunHeight = (ms: number, at: { lat: number; lon: number }): number => spotOf(new Sky(ms, at).local(sun(ms).v)).alt;
/** From how deep under the horizon the Sun lets the brighter stars through. */
export const DARK = -6;
/** The night that is or comes next at a place: the span in which the Sun stands below DARK, to five minutes; null when it does not get that dark (the far
 *  north in summer): then around the Sun's lowest stand. Looks at the 24 hours from the last noon by the Sun. */
export function nightOf(now: number, at: { lat: number; lon: number }): { from: number; to: number; deepest: number; dark: boolean } {
	const DAY = 86_400_000, STEP = 300_000, solar = now + (at.lon / 360) * DAY, noon = now - (((solar % DAY) + DAY) % DAY - DAY / 2), start = noon > now ? noon - DAY : noon;
	let from: number | null = null, to = start, deepest = start, low = 90;
	for (let t = start; t <= start + DAY; t += STEP) { const h = sunHeight(t, at); if (h < low) { low = h; deepest = t; } if (h < DARK) { from ??= t; to = t; } }
	return from === null ? { from: deepest - 3 * 3_600_000, to: deepest + 3 * 3_600_000, deepest, dark: false } : { from, to, deepest, dark: true };
}
