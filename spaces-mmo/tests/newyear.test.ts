// When the fireworks are (client/newyear.ts): the same moment for everybody, by the clock of Berlin.
import { test } from "node:test";
import assert from "node:assert/strict";
import { showAt } from "../client/newyear.ts";
const at = (t: string) => showAt(Date.parse(`${t}+01:00`));
test("fireworks on New Year's Eve: every hour, later every quarter, a countdown and the great one at midnight; at no other time", () => {
	assert.deepEqual(at("2026-12-31T18:01:00"), { grand: false });
	assert.equal(at("2026-12-31T18:04:00"), null);
	assert.deepEqual(at("2026-12-31T22:46:00"), { grand: false });
	assert.deepEqual(at("2026-12-31T23:59:51"), { grand: false, countdown: 9 });
	assert.deepEqual(at("2027-01-01T00:00:00"), { grand: true, year: 2027 });
	assert.deepEqual(at("2027-01-01T00:19:59"), { grand: true, year: 2027 });
	assert.equal(at("2027-01-01T00:20:00"), null);
	assert.deepEqual(at("2027-01-01T20:02:00"), { grand: false });
	assert.equal(at("2027-01-02T00:00:00"), null);
	assert.equal(at("2026-06-15T22:00:00"), null);
});
