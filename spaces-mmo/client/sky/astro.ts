// The real sky in the browser: where a star, the Sun, the Moon and the planets stand over a place at a moment. The fixed sky is that of
// asciisky (static/js/astro.js, by the same author, MIT); the planets go by the JPL's mean elements (Standish, 1800 to 2050), the Moon
// by the main terms of Meeus, Astronomical Algorithms, chapter 47. Good to a tenth of a degree (the Moon to a quarter), which is less than one sees here;
// tests/sky.test.ts holds it against asciisky's server (Skyfield, DE421). Pure functions; angles in degrees, times in ms.
const RAD = Math.PI / 180, DEG = 180 / Math.PI, J2000 = 2451545.0;
/** J2000 obliquity of the ecliptic. */
const OBLIQUITY = 23.43928;
export const wrap360 = (d: number): number => ((d % 360) + 360) % 360;
export const wrap180 = (d: number): number => wrap360(d + 180) - 180;
const sin = (d: number) => Math.sin(d * RAD), cos = (d: number) => Math.cos(d * RAD), asin = (x: number) => Math.asin(Math.max(-1, Math.min(1, x))) * DEG;
const centuries = (ms: number) => (ms / 86_400_000 + 2_440_587.5 - J2000) / 36_525;
export type V3 = [number, number, number];
export type Place = { lat: number; lon: number };
export type Spot = { alt: number; az: number };

/** Greenwich mean sidereal time. */
export function siderealTime(ms: number): number { const T = centuries(ms), d = T * 36_525; return wrap360(280.46061837 + 360.98564736629 * d + 0.000387933 * T * T); }
export const unitVector = (ra: number, dec: number): V3 => [cos(dec) * cos(ra), cos(dec) * sin(ra), sin(dec)];

/** Row-major rotation from J2000 to the mean equator and equinox of date (IAU 1976). */
function precession(ms: number): number[] {
	const T = centuries(ms), zeta = (2306.2181 * T + 0.30188 * T * T) / 3600, z = (2306.2181 * T + 1.09468 * T * T) / 3600, theta = (2004.3109 * T - 0.42665 * T * T) / 3600;
	const cx = cos(zeta), sx = sin(zeta), cz = cos(z), sz = sin(z), ct = cos(theta), st = sin(theta);
	return [cx * ct * cz - sx * sz, -sx * ct * cz - cx * sz, -st * cz, cx * ct * sz + sx * cz, -sx * ct * sz + cx * cz, -st * sz, cx * st, -sx * st, ct];
}
const multiply = (a: number[], b: number[]) => Array.from({ length: 9 }, (_, i) => { const r = Math.floor(i / 3) * 3, c = i % 3; return a[r]! * b[c]! + a[r + 1]! * b[3 + c]! + a[r + 2]! * b[6 + c]!; });

/** The sky over one place at one time: J2000 vectors to north, east and up. */
export class Sky {
	readonly m: number[]; readonly ms: number; readonly at: Place;
	constructor(ms: number, at: Place) {
		this.ms = ms; this.at = at;
		const lst = siderealTime(ms) + at.lon, sl = sin(lst), cl = cos(lst), sp = sin(at.lat), cp = cos(at.lat);
		this.m = multiply([-sp * cl, -sp * sl, cp, -sl, cl, 0, cp * cl, cp * sl, sp], precession(ms));
	}
	/** A J2000 direction as [north, east, up]. */
	local(v: readonly number[]): V3 { const m = this.m, [x, y, z] = v as V3; return [m[0]! * x + m[1]! * y + m[2]! * z, m[3]! * x + m[4]! * y + m[5]! * z, m[6]! * x + m[7]! * y + m[8]! * z]; }
	spot(v: readonly number[]): Spot { const [n, e, u] = this.local(v); return { alt: asin(u), az: wrap360(Math.atan2(e, n) * DEG) }; }
	/** Where a body stands for somebody here: the Moon is so near that it stands lower than seen from the middle of the Earth. */
	body(b: Pick<Body, "v" | "km">): V3 {
		const [n, e, u] = this.local(b.v);
		if (!b.km || b.km > 1e6) return [n, e, u];
		const up = u - 6_371 / b.km, l = Math.hypot(n, e, up);
		return [n / l, e / l, up / l];
	}
	/** Right ascension and declination of a local direction. */
	raDec(v: readonly number[]): { ra: number; dec: number } { const m = this.m, [n, e, u] = v as V3, x = m[0]! * n + m[3]! * e + m[6]! * u, y = m[1]! * n + m[4]! * e + m[7]! * u, z = m[2]! * n + m[5]! * e + m[8]! * u; return { ra: wrap360(Math.atan2(y, x) * DEG), dec: asin(z) }; }
}
export const spotOf = ([n, e, u]: V3): Spot => ({ alt: asin(u), az: wrap360(Math.atan2(e, n) * DEG) });
export const towards = (s: Spot): V3 => [cos(s.alt) * cos(s.az), cos(s.alt) * sin(s.az), sin(s.alt)];

/** Ecliptic (J2000) to equatorial axes. */
const equatorial = ([x, y, z]: V3): V3 => [x, y * cos(OBLIQUITY) - z * sin(OBLIQUITY), y * sin(OBLIQUITY) + z * cos(OBLIQUITY)];
const length = (v: V3) => Math.hypot(...v);

export type PlanetKey = "merkur" | "venus" | "mars" | "jupiter" | "saturn" | "uranus" | "neptun";
export const PLANETS: readonly PlanetKey[] = ["merkur", "venus", "mars", "jupiter", "saturn", "uranus", "neptun"];
/** Mean elements at J2000 and their change in a century: a (au), e, inclination, mean longitude, longitude of perihelion, of the node. */
const ELEMENTS: Record<PlanetKey | "erde", readonly [number, number, number, number, number, number, number, number, number, number, number, number]> = {
	merkur: [0.38709927, 0.20563593, 7.00497902, 252.2503235, 77.45779628, 48.33076593, 0.00000037, 0.00001906, -0.00594749, 149472.67411175, 0.16047689, -0.12534081],
	venus: [0.72333566, 0.00677672, 3.39467605, 181.9790995, 131.60246718, 76.67984255, 0.0000039, -0.00004107, -0.0007889, 58517.81538729, 0.00268329, -0.27769418],
	erde: [1.00000261, 0.01671123, -0.00001531, 100.46457166, 102.93768193, 0, 0.00000562, -0.00004392, -0.01294668, 35999.37244981, 0.32327364, 0],
	mars: [1.52371034, 0.0933941, 1.84969142, -4.55343205, -23.94362959, 49.55953891, 0.00001847, 0.00007882, -0.00813131, 19140.30268499, 0.44441088, -0.29257343],
	jupiter: [5.202887, 0.04838624, 1.30439695, 34.39644051, 14.72847983, 100.47390909, -0.00011607, -0.00013253, -0.00183714, 3034.74612775, 0.21252668, 0.20469106],
	saturn: [9.53667594, 0.05386179, 2.48599187, 49.95424423, 92.59887831, 113.66242448, -0.0012506, -0.00050991, 0.00193609, 1222.49362201, -0.41897216, -0.28867794],
	uranus: [19.18916464, 0.04725744, 0.77263783, 313.23810451, 170.9542763, 74.01692503, -0.00196176, -0.00004397, -0.00242939, 428.48202785, 0.40805281, 0.04240589],
	neptun: [30.06992276, 0.00859048, 1.77004347, -55.12002969, 44.96476227, 131.78422574, 0.00026291, 0.00005105, 0.00035372, 218.45945325, -0.32241464, -0.00508664],
};
/** A planet from the Sun, ecliptic J2000, in au. */
function heliocentric(key: PlanetKey | "erde", ms: number): V3 {
	const T = centuries(ms), q = ELEMENTS[key], at = (i: number) => q[i]! + q[i + 6]! * T, a = at(0), e = at(1), I = at(2), peri = at(4), node = at(5), w = peri - node, M = wrap180(at(3) - peri);
	let E = M + e * DEG * sin(M);
	for (let i = 0; i < 8; i++) E += (M - (E - e * DEG * sin(E))) / (1 - e * cos(E));
	const x = a * (cos(E) - e), y = a * Math.sqrt(1 - e * e) * sin(E);
	return [(cos(w) * cos(node) - sin(w) * sin(node) * cos(I)) * x + (-sin(w) * cos(node) - cos(w) * sin(node) * cos(I)) * y, (cos(w) * sin(node) + sin(w) * cos(node) * cos(I)) * x + (-sin(w) * sin(node) + cos(w) * cos(node) * cos(I)) * y, sin(w) * sin(I) * x + cos(w) * sin(I) * y];
}

/** A body of the solar system as seen from the Earth: its direction (J2000), magnitude, lit part (0 to 1) and distance. */
export type Body = { key: "sonne" | "mond" | PlanetKey; v: V3; mag: number; lit: number; /** million km, for what is told of it */ far: number; /** km, only of the Moon */ km?: number };
const AU = 149.597870700;
const unit = (v: V3): V3 => { const l = length(v); return [v[0] / l, v[1] / l, v[2] / l]; };
export function sun(ms: number): Body { const e = heliocentric("erde", ms), v: V3 = [-e[0], -e[1], -e[2]]; return { key: "sonne", v: unit(equatorial(v)), mag: -26.7, lit: 1, far: length(v) * AU }; }
export function planet(key: PlanetKey, ms: number): Body {
	const e = heliocentric("erde", ms);
	let p = heliocentric(key, ms), d: V3 = [p[0] - e[0], p[1] - e[1], p[2] - e[2]];
	// the light took its way: one sees it where it was then (499 s an au)
	p = heliocentric(key, ms - length(d) * 499_005); d = [p[0] - e[0], p[1] - e[1], p[2] - e[2]];
	const r = length(p), far = length(d), R = length(e), i = Math.acos(Math.max(-1, Math.min(1, (r * r + far * far - R * R) / (2 * r * far)))) * DEG, dist = 5 * Math.log10(r * far);
	const mag = dist + { merkur: -0.42 + 0.038 * i - 0.000273 * i ** 2 + 0.000002 * i ** 3, venus: -4.4 + 0.0009 * i + 0.000239 * i ** 2 - 0.00000065 * i ** 3, mars: -1.52 + 0.016 * i, jupiter: -9.4 + 0.005 * i, saturn: -8.88, uranus: -7.19, neptun: -6.87 }[key];
	return { key, v: unit(equatorial(d)), mag, lit: (1 + cos(i)) / 2, far: far * AU };
}
/** Main terms of the Moon's longitude and distance (D, M, M', F, sine of the longitude in 1e-6 degrees, cosine of the distance in 1e-3 km), and of its latitude. */
const MOON_LR = [[0, 0, 1, 0, 6288774, -20905355], [2, 0, -1, 0, 1274027, -3699111], [2, 0, 0, 0, 658314, -2955968], [0, 0, 2, 0, 213618, -569925], [0, 1, 0, 0, -185116, 48888], [0, 0, 0, 2, -114332, -3149], [2, 0, -2, 0, 58793, 246158], [2, -1, -1, 0, 57066, -152138], [2, 0, 1, 0, 53322, -170733], [2, -1, 0, 0, 45758, -204586], [0, 1, -1, 0, -40923, -129620], [1, 0, 0, 0, -34720, 108743], [0, 1, 1, 0, -30383, 104755], [2, 0, 0, -2, 15327, 10321]] as const;
const MOON_B = [[0, 0, 0, 1, 5128122], [0, 0, 1, 1, 280602], [0, 0, 1, -1, 277693], [2, 0, 0, -1, 173237], [2, 0, -1, 1, 55413], [2, 0, -1, -1, 46271], [2, 0, 0, 1, 32573], [0, 0, 2, 1, 17198]] as const;
export function moon(ms: number): Body {
	const T = centuries(ms), L = 218.3164477 + 481267.88123421 * T, D = 297.8501921 + 445267.1114034 * T, M = 357.5291092 + 35999.0502909 * T, Mm = 134.9633964 + 477198.8675055 * T, F = 93.272095 + 483202.0175233 * T;
	let l = 0, r = 0, b = 0;
	for (const [d, m, n, f, sl, cr] of MOON_LR) { const a = d * D + m * M + n * Mm + f * F; l += sl * sin(a); r += cr * cos(a); }
	for (const [d, m, n, f, sb] of MOON_B) b += sb * sin(d * D + m * M + n * Mm + f * F);
	// back from the equinox of date to that of J2000
	const lon = L + l / 1e6 - 1.396971 * T, lat = b / 1e6, km = 385_000.56 + r / 1000, v = equatorial([cos(lat) * cos(lon), cos(lat) * sin(lon), sin(lat)]), s = sun(ms).v;
	const apart = Math.acos(Math.max(-1, Math.min(1, v[0] * s[0] + v[1] * s[1] + v[2] * s[2]))) * DEG, lit = (1 - cos(apart)) / 2;
	return { key: "mond", v, mag: -12.7 + 2.5 * Math.log10(1 / Math.max(0.01, lit)), lit, far: km / 1e6, km };
}
/** Whether the Moon waxes (its lit side towards the evening). */
export const waxing = (ms: number): boolean => moon(ms + 3_600_000).lit > moon(ms).lit;

/** Galilean moons after Meeus, chapter 44 (low accuracy; asciisky jupiterMoons): x in radii of Jupiter, west of it positive; `behind`: on the far half of their orbit. */
export function jupiterMoons(ms: number): Array<{ name: string; x: number; behind: boolean }> {
	const d = centuries(ms) * 36_525, V = 172.74 + 0.00111588 * d, M = 357.529 + 0.9856003 * d, N = 20.02 + 0.0830853 * d + 0.329 * sin(V), J = 66.115 + 0.9025179 * d - 0.329 * sin(V);
	const A = 1.915 * sin(M) + 0.02 * sin(2 * M), B = 5.555 * sin(N) + 0.168 * sin(2 * N), K = J + A - B, R = 1.00014 - 0.01671 * cos(M) - 0.00014 * cos(2 * M), r = 5.20872 - 0.25208 * cos(N) - 0.00611 * cos(2 * N);
	const delta = Math.sqrt(r * r + R * R - 2 * r * R * cos(K)), psi = asin((R / delta) * sin(K)), t = d - delta / 173;
	const u = [163.8069 + 203.4058646 * t, 358.414 + 101.2916335 * t, 5.7176 + 50.234518 * t, 224.8092 + 21.48798 * t].map((x) => x + psi - B), far = [5.9057, 9.3966, 14.9883, 26.3627];
	return ["Io", "Europa", "Ganymed", "Kallisto"].map((name, i) => ({ name, x: far[i]! * sin(u[i]!), behind: cos(u[i]!) < 0 }));
}
