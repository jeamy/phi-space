// How the sky lies on the window (SkyWindow.tsx): one looks at a point of it, and round that point it is laid flat (stereographic: shapes stay true, the
// horizon is an arc of a circle). Pure; directions are [north, east, up] (astro.ts).
import { Sky, spotOf, towards, unitVector, wrap360, type Spot, type V3 } from "./astro.ts";

export type Look = Spot & { /** degrees from the top of the window to its foot */ fov: number };
export const FOV_MIN = 12, FOV_MAX = 130;
/** Never quite to the zenith nor under the horizon: there left and right would turn over. */
export const clampLook = (l: Look): Look => ({ az: wrap360(l.az), alt: Math.max(4, Math.min(86, l.alt)), fov: Math.max(FOV_MIN, Math.min(FOV_MAX, l.fov)) });
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export class Lens {
	readonly w: number; readonly h: number; readonly scale: number; readonly look: Look;
	readonly #f: V3; readonly #r: V3; readonly #u: V3;
	constructor(look: Look, w: number, h: number) {
		this.w = w; this.h = h; this.look = look; this.scale = h / (4 * Math.tan((look.fov * Math.PI) / 720));
		this.#f = towards(look); this.#r = towards({ alt: 0, az: look.az + 90 }); this.#u = towards({ alt: look.alt + 90, az: look.az });
	}
	/** Where a direction lies in the window; null behind one's back. */
	at(v: V3): { x: number; y: number } | null {
		const d = dot(v, this.#f);
		if (d < -0.75) return null;
		const k = (2 * this.scale) / (1 + d);
		return { x: this.w / 2 + k * dot(v, this.#r), y: this.h / 2 - k * dot(v, this.#u) };
	}
	/** The direction at a place of the window. */
	from(x: number, y: number): V3 {
		const a = (x - this.w / 2) / (2 * this.scale), b = (this.h / 2 - y) / (2 * this.scale), q = a * a + b * b, d = (1 - q) / (1 + q), s = 2 / (1 + q);
		return [0, 1, 2].map((i) => d * this.#f[i]! + s * a * this.#r[i]! + s * b * this.#u[i]!) as V3;
	}
	/** The circle inside which the sky lies: the horizon. */
	horizon(): { x: number; y: number; r: number } { const h = (this.look.alt * Math.PI) / 180; return { x: this.w / 2, y: this.h / 2 - (2 * this.scale) / Math.tan(h), r: (2 * this.scale) / Math.sin(h) }; }
}

/** The constellation (IAU) a figure of the world is. */
const IAU: Record<string, string> = { "grosser-wagen": "UMa", "kleiner-wagen": "UMi", kassiopeia: "Cas", orion: "Ori", stier: "Tau", zwillinge: "Gem", loewe: "Leo", jungfrau: "Vir", baerenhueter: "Boo", leier: "Lyr", schwan: "Cyg", adler: "Aql", pegasus: "Peg", andromeda: "And", "kreuz-des-suedens": "Cru", zentaur: "Cen", skorpion: "Sco", schuetze: "Sgr", "grosser-hund": "CMa" };
export const iauOf = (key: string): string | undefined => IAU[key];
/** The Great Wagon is the first seven lines of the Great Bear. */
export const WAGON_LINES = 7;

export type SkyData = { stars: Array<[ra: number, dec: number, mag: number]>; names: Record<string, string>; figures: Array<{ id: string; la: string; de: string; en: string; lines: number[][] }>; milky: { step: number; cols: number; rows: number; levels: string } };
/** The lines of a constellation, of the Great Bear only its Wagon when that is asked for. */
export const linesOf = (d: SkyData, id: string, wagon = false): number[][] => { const l = d.figures.find((f) => f.id === id)?.lines ?? []; return wagon ? l.slice(0, WAGON_LINES) : l; };
/** The middle of some stars (J2000). */
export function middle(d: SkyData, lines: number[][]): V3 {
	const m: V3 = [0, 0, 0];
	for (const i of new Set(lines.flat())) { const s = d.stars[i]!, v = unitVector(s[0], s[1]); m[0] += v[0]; m[1] += v[1]; m[2] += v[2]; }
	const l = Math.hypot(...m) || 1;
	return [m[0] / l, m[1] / l, m[2] / l];
}
/** When in a night something stands highest, and how high: from `from` to `to`, looked at every ten minutes. */
export function best(v: readonly number[], night: { from: number; to: number }, at: { lat: number; lon: number }): { ms: number; spot: Spot } {
	let top = { ms: night.from, spot: { alt: -90, az: 0 } as Spot };
	for (let ms = night.from; ms <= night.to; ms += 600_000) { const spot = new Sky(ms, at).spot(v); if (spot.alt > top.spot.alt) top = { ms, spot }; }
	return top;
}
const WAYS = ["Norden", "Nordosten", "Osten", "Südosten", "Süden", "Südwesten", "Westen", "Nordwesten"];
export const wayOf = (az: number): string => WAYS[Math.round(wrap360(az) / 45) % 8]!;
export const heightOf = (alt: number): string => (alt < 20 ? "tief" : alt < 50 ? "halb hoch" : alt < 75 ? "hoch" : "fast ganz oben");
/** The faintest star one sees by the height of the Sun: none by day, all in full night. */
export const faintest = (sun: number): number => (sun > -3 ? 0 : sun > -18 ? 0.5 + ((-sun - 3) / 15) * 5.1 : 5.6);
export { spotOf };
