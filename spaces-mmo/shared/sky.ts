// From which places a constellation is found at the observatory: one rule for the page (client/sky/) and the engine (engine/commands/stars.ts).
/** How high (degrees) the middle of a constellation must rise over a place at its highest. */
export const SEEN_FROM = 8;
/** The height at which something of declination `dec` stands highest over latitude `lat`. */
export const highest = (dec: number, lat: number): number => 90 - Math.abs(lat - dec);
export const seenFrom = (dec: number, lat: number): boolean => highest(dec, lat) >= SEEN_FROM;
