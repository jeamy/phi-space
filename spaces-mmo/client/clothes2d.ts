// The clothes on the flat map (engine/commands/clothes.ts): the sprites are pictures drawn once (world.skins), so what a figure
// wears is painted onto a copy of its sheet: the cloth of the chest and arms, and that of the legs, each pixel in the garment's
// colour at the brightness it had. The dark outline, skin and white stay. A dress closes the gap between the legs.
import type { WornView } from "../shared/frames.ts";

/** Rows of a 48 pixel high frame: the chest, the trousers above the boots, a dress down to the boots. */
const TOP = [22, 35], LEGS = [35, 40], DRESS = [22, 42];
/** The skin of the sprites, by their palette. */
const SKIN = new Set([0xffd2a0, 0xffa274, 0xfdc7ad, 0xb94351, 0xf6e1cd]);

/** Paints the frames of a sheet (`data`: RGBA of `width`×n) in place. */
export function paintClothes(data: Uint8ClampedArray, width: number, frameW: number, frameH: number, worn: WornView): void {
	const height = data.length / 4 / width, k = frameH / 48;
	const dark = (i: number) => data[i]! * 0.3 + data[i + 1]! * 0.59 + data[i + 2]! * 0.11 < 52;
	const paint = (rows: number[], color: string, closed: boolean) => {
		const c = Number.parseInt(color.slice(1), 16), rgb = [c >> 16, (c >> 8) & 255, c & 255];
		for (let y = 0; y < height; y++) {
			const row = Math.floor((y % frameH) / k);
			if (row < rows[0]! || row >= rows[1]!) continue;
			for (let fx = 0; fx < width; fx += frameW) {
				const at = (x: number) => (y * width + fx + x) * 4, seen = (x: number) => data[at(x) + 3]! > 127, cloth: number[] = [];
				for (let x = 0; x < frameW; x++) {
					const i = at(x);
					if (!seen(x) || dark(i) || SKIN.has((data[i]! << 16) | (data[i + 1]! << 8) | data[i + 2]!) || Math.min(data[i]!, data[i + 1]!, data[i + 2]!) >= 0xe0) continue;
					cloth.push(x);
				}
				const put = (x: number, light: number) => { for (let n = 0; n < 3; n++) data[at(x) + n] = Math.min(255, rgb[n]! * light); };
				// below the belt a dress has no legs: what is dark between its two edges is a fold
				if (closed && row >= LEGS[0]! && cloth.length) for (let x = cloth[0]!; x <= cloth[cloth.length - 1]!; x++) if (seen(x) && dark(at(x))) put(x, 0.62);
				for (const x of cloth) { const i = at(x); put(x, 0.62 + ((data[i]! * 0.3 + data[i + 1]! * 0.59 + data[i + 2]! * 0.11) / 255) * 0.75); }
			}
		}
	};
	if (worn.legs) paint(LEGS, worn.legs.color, false);
	if (worn.top) paint(worn.top.dress ? DRESS : TOP, worn.top.color, !!worn.top.dress);
}
/** What tells one outfit from another (none: ""). */
export const outfitKey = (w: WornView | undefined) => (w ? `${w.top ? `${w.top.color}${w.top.dress ? "d" : ""}` : ""}/${w.legs?.color ?? ""}` : "");
