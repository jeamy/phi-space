// Before a run (docs/forum-bedienung-plan-2026-11-29.en.md, 4.1 and 4.2): the check of the chosen models, one call of a
// few tokens each, with a failure sorted into a reason, and the forecast of what the run would cost.
import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_TOKENS, forecast } from "../server/forecast.ts";
import { checkReason } from "../server/hub.ts";
import { startServer } from "./stack.ts";

const THREE = ["fake/alpha", "fake/beta", "fake/gamma"];
let seq = 0;
const room = (scenario: string) => `${scenario}-f${process.pid}-${seq++}`;
const post = async (url: string, path: string, body: unknown) => {
	const r = await fetch(url + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
	return { status: r.status, body: (await r.json()) as Record<string, any> };
};

test("the forecast grows with rounds, models and the way, a vote is the cheapest, dollars only with every price", () => {
	const base = { models: 3, way: "parallel" as const, rounds: 2, sections: 5, written: false };
	const one = forecast({ ...base, rounds: 1 }), two = forecast(base), five = forecast({ ...base, models: 5 }), both = forecast({ ...base, way: "both" });
	assert.ok(one.tokens.low <= two.tokens.low && one.tokens.high < two.tokens.high);
	assert.ok(five.tokens.high > two.tokens.high && both.tokens.high > two.tokens.high);
	assert.ok(two.tokens.low < two.tokens.high);
	// a vote: the roll call and one ballot of each
	const vote = forecast({ ...base, vote: true, written: true });
	assert.deepEqual([vote.calls, vote.tokens.low], [{ low: 6, high: 6 }, 3 * DEFAULT_TOKENS.rollcall + 3 * DEFAULT_TOKENS.review]);
	// measured averages replace the defaults
	assert.equal(forecast({ ...base, vote: true, written: true, measured: { review: 1000, rollcall: 100 } }).tokens.low, 3300);
	assert.equal(forecast({ ...base, vote: true, written: true, measured: { review: 1000 } }).measured, true);
	// the checks of the models (pings) and a roll call alone leave it a guess (seen in a live run on a new store)
	assert.equal(forecast({ ...base, vote: true, written: true, measured: { ping: 25, rollcall: 100 } }).measured, false);
	assert.equal(two.usd, undefined);
	assert.equal(forecast({ ...base, usdPerM: [1, 2] }).usd, undefined); // a model without a price: no dollar figure
	const usd = forecast({ ...base, usdPerM: [1, 2, 3] }).usd!;
	assert.ok(Math.abs(usd.low - (two.tokens.low * 2) / 1e6) < 1e-9);
});

test("the preview by model: each a share, a subscription marked, a model without a price in tokens, the limit that ends the run first", () => {
	const base = { models: 3, way: "parallel" as const, rounds: 2, sections: 5, written: false };
	const all = forecast(base);
	const f = forecast({ ...base, priced: [{ label: "a", usdPerM: 2 }, { label: "b", usdPerM: 4, subscription: true }, { label: "c" }] });
	assert.equal(f.perModel!.length, 3);
	assert.deepEqual(f.perModel!.map((m) => [m.label, !!m.usd, !!m.subscription, !!m.unknown]), [["a", true, false, false], ["b", true, true, false], ["c", false, false, true]]);
	// an equal share of the tokens each; the dollars count the two with a price, and say so
	assert.equal(f.perModel![0]!.tokens.high, Math.round(all.tokens.high / 3));
	assert.ok(Math.abs(f.usd!.high - (f.perModel![0]!.tokens.high * 6) / 1e6) < 1e-9);
	assert.equal(f.usdPartial, true);
	assert.equal(forecast({ ...base, priced: [{ label: "c" }] }).usd, undefined);
	// both tables cost more than one
	assert.ok(forecast({ ...base, way: "both", priced: [{ label: "a", usdPerM: 2 }] }).usd!.high > forecast({ ...base, priced: [{ label: "a", usdPerM: 2 }] }).usd!.high);
	// the limit reached first on the way to the high estimate: tokens, with about the dollars there; or the dollars
	const priced = [{ label: "a", usdPerM: 2 }, { label: "b", usdPerM: 2 }, { label: "c", usdPerM: 2 }];
	const high = forecast({ ...base, priced }).usd!.high;
	const byTokens = forecast({ ...base, priced, limits: { tokens: 10_000, usd: high * 2 } }).binding!;
	assert.deepEqual([byTokens.by, byTokens.tokens], ["tokens", 10_000]);
	assert.ok(Math.abs(byTokens.usd! - 10_000 * 2 / 1e6) < 1e-9);
	const byUsd = forecast({ ...base, priced, limits: { tokens: all.tokens.high * 2, usd: high / 2 } }).binding!;
	assert.deepEqual([byUsd.by, byUsd.usd], ["usd", high / 2]);
	assert.ok(Math.abs(byUsd.tokens - all.tokens.high / 2) <= 1);
	// a budget above the high estimate ends nothing early
	assert.equal(forecast({ ...base, priced, limits: { tokens: all.tokens.high * 2, usd: high * 2 } }).binding, undefined);
});

test("a failed check is sorted into a reason", () => {
	assert.deepEqual(["429 Too Many Requests", "You exceeded your current quota", "Unsupported parameter: 'reasoning_effort'", "The model gpt-x does not exist or you do not have access", "model fake/x is not allowed", "the model process did not answer in time", "empty answer"].map(checkReason), ["rate", "quota", "param", "catalog", "catalog", "timeout", "other"]);
});

test("the check before a run: each chosen model asked once, what fails with its reason, booked on the day; the forecast from the page", async (t) => {
	const srv = await startServer();
	t.after(() => srv.close());
	const id = room("mute");
	const { blockId } = (await post(srv.url, `/api/rooms/${id}/task`, { brief: "Plan an app that shows the starry sky at a time and place." })).body;
	const r = await post(srv.url, `/api/rooms/${id}/check`, { models: [...THREE, "fake/none"] });
	assert.equal(r.status, 200, JSON.stringify(r.body));
	const by = Object.fromEntries((r.body.results as Array<{ model: string; ok: boolean; reason?: string }>).map((x) => [x.model, [x.ok, x.reason]]));
	assert.deepEqual(by, { "fake/alpha": [true, undefined], "fake/beta": [false, "other"], "fake/gamma": [true, undefined], "fake/none": [false, "catalog"] });
	// three calls made (the fourth model is not allowed), every one booked as a check, the failed one too
	const spends = (await srv.stack.space.readAll({ type: "Spend", fields: { session: id } }, { limit: 20 })).map((e) => e.fields as { kind: string; model: string });
	assert.deepEqual(spends.map((x) => [x.kind, x.model]).sort(), [["ping", "fake/alpha"], ["ping", "fake/beta"], ["ping", "fake/gamma"]]);
	assert.match(String((await post(srv.url, `/api/rooms/${id}/check`, { models: [] })).body.error), /Choose the models/);
	const f = await post(srv.url, `/api/rooms/${id}/forecast`, { blockId, models: THREE, way: "parallel", rounds: 2 });
	assert.equal(f.status, 200);
	assert.ok(f.body.tokens.low > 0 && f.body.tokens.high > f.body.tokens.low && f.body.sections === 5, JSON.stringify(f.body));
});
