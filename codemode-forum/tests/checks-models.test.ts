// The check of the models before a run (docs/forum-bedienung-plan-2026-11-29.en.md, 4.1), with the fake models of the
// scenario "lights": each failure gives its light and reason; the check is booked on the day, never on a run; a second
// check while the first is fresh calls no model, and `cached` asks none; the checks per minute are held.
import test from "node:test";
import assert from "node:assert/strict";
import { startServer } from "./stack.ts";

const FOUR = ["fake/alpha", "fake/beta", "fake/gamma", "fake/delta"];
const post = async (url: string, path: string, body: unknown) => {
	const r = await fetch(url + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
	return { status: r.status, body: (await r.json()) as Record<string, any> };
};

test("each failure its light and reason; booked on the day, not on a run; fresh results ask no model; a limit per minute", async (t) => {
	const srv = await startServer({ fakes: FOUR });
	t.after(() => srv.close());
	const id = `lights-${process.pid}`, space = srv.stack.space;
	const pings = () => space.count({ type: "FakeCall", fields: { session: id, kind: "ping" } });
	const first = await post(srv.url, `/api/rooms/${id}/check`, { models: [...FOUR, "fake/none"] });
	assert.equal(first.status, 200, JSON.stringify(first.body));
	const by = Object.fromEntries((first.body.results as Array<{ model: string; light: string; reason?: string; error?: string; ts: number }>).map((r) => [r.model, [r.light, r.reason]]));
	assert.deepEqual(by, { "fake/alpha": ["green", undefined], "fake/beta": ["red", "quota"], "fake/gamma": ["yellow", "rate"], "fake/delta": ["red", "param"], "fake/none": ["red", "catalog"] });
	assert.equal(await pings(), 4);
	// booked on the day of whoever asked, as kind ping, never on a run
	const spends = (await space.readAll({ type: "Spend", fields: { session: id } }, { limit: 20 })).map((e) => e.fields as { kind: string; runId?: string });
	assert.ok(spends.length >= 1 && spends.every((x) => x.kind === "ping" && !x.runId), JSON.stringify(spends));
	// fresh: asked again, no model is called
	const again = await post(srv.url, `/api/rooms/${id}/check`, { models: ["fake/alpha", "fake/beta", "fake/delta"] });
	assert.deepEqual(again.body.results.map((r: { model: string; light: string }) => [r.model, r.light]), [["fake/alpha", "green"], ["fake/beta", "red"], ["fake/delta", "red"]]);
	assert.equal(await pings(), 4);
	// `cached`: only what was checked, nothing asked; another room sees the same results
	const cached = await post(srv.url, `/api/rooms/${id}-2/check`, { models: FOUR, cached: true });
	assert.deepEqual(cached.body.results.map((r: { model: string }) => r.model).sort(), ["fake/alpha", "fake/beta", "fake/delta", "fake/gamma"]);
	assert.equal(await space.count({ type: "FakeCall", fields: { kind: "ping" } }), 4);
	// at most four checks a minute that ask a model (each result stale at once here)
	process.env.FORUM_CHECK_FRESH_S = "0.001";
	t.after(() => { delete process.env.FORUM_CHECK_FRESH_S; });
	const other = `lights-${process.pid}-3`;
	const codes: number[] = [];
	for (let i = 0; i < 6; i++) codes.push((await post(srv.url, `/api/rooms/${other}/check`, { models: ["fake/gamma"] })).status);
	assert.ok(codes.includes(400) && codes.slice(0, 1).every((c) => c === 200), codes.join(","));
});
