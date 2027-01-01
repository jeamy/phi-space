// The real sky of the observatory (client/sky/): places of Sun, Moon, planets and stars against asciisky's server (sky-reference.json), nights of the cities.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PLANETS, Sky, moon, planet, spotOf, sun, towards, unitVector, waxing, type V3 } from "../client/sky/astro.ts";
import { CITIES, DARK, nightOf, sunHeight } from "../client/sky/cities.ts";

const ref = JSON.parse(readFileSync(new URL("./sky-reference.json", import.meta.url), "utf8")) as { stars: Record<string, [number, number]>; spots: Array<{ t: string; c: string; r: Record<string, [number, number]> }>; moon: Array<{ t: string; lit: number }> };
const apart = (a: V3, b: V3) => Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]))) * 180 / Math.PI;

test("Sun, planets, Moon and stars stand where asciisky's server sees them, from four cities, 2026 to 2035", () => {
	const worst = new Map<string, number>();
	for (const s of ref.spots) {
		const ms = Date.parse(s.t), city = CITIES.find((c) => c.key === s.c)!, sky = new Sky(ms, city);
		for (const [key, [alt, az]] of Object.entries(s.r)) {
			const star = ref.stars[key], v = star ? sky.local(unitVector(...star)) : sky.body(key === "sonne" ? sun(ms) : key === "mond" ? moon(ms) : planet(key as (typeof PLANETS)[number], ms));
			worst.set(key, Math.max(worst.get(key) ?? 0, apart(v, towards({ alt, az }))));
		}
	}
	for (const [key, off] of worst) assert.ok(off < (key === "mond" ? 0.3 : 0.2), `${key}: ${off.toFixed(3)} degrees off`);
	for (const m of ref.moon) assert.ok(Math.abs(moon(Date.parse(m.t)).lit - m.lit) < 0.02, `${m.t}: ${moon(Date.parse(m.t)).lit} for ${m.lit}`);
	assert.ok(waxing(Date.parse("2027-01-10T00:00Z")) && !waxing(Date.parse("2026-12-28T00:00Z")));
	assert.deepEqual(Object.values(spotOf(towards({ alt: 30, az: 200 }))).map(Math.round), [30, 200]);
});

test("each city has its night: dark in Vienna tonight, never in Reykjavík in June, and always the one that is or comes next", () => {
	assert.equal(CITIES[0]!.name, "Wien");
	assert.equal(new Set(CITIES.map((c) => c.key)).size, CITIES.length);
	for (const c of CITIES) {
		assert.doesNotThrow(() => new Intl.DateTimeFormat("de", { timeZone: c.zone }), c.name);
		for (const t of ["2027-01-01T15:00Z", "2027-04-10T03:00Z", "2027-09-01T21:00Z"]) {
			const now = Date.parse(t), n = nightOf(now, c);
			assert.ok(n.dark && n.to > n.from && n.to > now - 12 * 3600e3 && n.from < now + 24 * 3600e3, `${c.name} ${t}`);
			assert.ok(sunHeight((n.from + n.to) / 2, c) < DARK && sunHeight(n.from - 1200e3, c) > DARK, c.name);
		}
	}
	const june = Date.parse("2027-06-21T12:00Z");
	assert.equal(nightOf(june, CITIES.find((c) => c.key === "reykjavik")!).dark, false);
	assert.equal(nightOf(june, CITIES[0]!).dark, true);
});
