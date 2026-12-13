// The two sets of models (docs/forum-bedienung-plan-2026-11-29.en.md, 4.3), made from made-up providers and prices:
// three providers give a strong set of three, two give none with the reason; Günstig spreads over providers and fills
// up; a red model is replaced by the next; a task with pictures gets a model that takes them; the administrator's set
// stands in for the made one.
import test from "node:test";
import assert from "node:assert/strict";
import { modelSets, type SetModel } from "../client/lib/model-sets.ts";

const M: SetModel[] = [
	{ label: "anth/opus", usdPerM: 30 }, { label: "anth/haiku", usdPerM: 2 },
	{ label: "oai/big", usdPerM: 20, images: true }, { label: "oai/mini", usdPerM: 1 },
	{ label: "mis/large", usdPerM: 8 }, { label: "mis/small", usdPerM: 0.5 },
	{ label: "goo/flash", usdPerM: 0.4, images: true },
];
const sets = (o: Partial<Parameters<typeof modelSets>[0]> = {}) => modelSets({ models: M, min: 3, max: 5, ...o });

test("Stark: from each of three providers its dearest; Günstig: the cheapest from different providers", () => {
	const s = sets();
	assert.deepEqual(s.strong, { models: ["anth/opus", "oai/big", "mis/large"] });
	assert.deepEqual(s.cheap, { models: ["goo/flash", "mis/small", "oai/mini"] });
});

test("two providers give no strong set, with the reason; Günstig fills up from one provider", () => {
	const two = M.filter((m) => m.label.startsWith("anth/") || m.label.startsWith("oai/"));
	const s = sets({ models: two });
	assert.deepEqual(s.strong, { models: [], why: { code: "providers", n: 2 } });
	assert.deepEqual(s.cheap.models, ["oai/mini", "anth/haiku", "oai/big"]);
	assert.deepEqual(sets({ models: two.slice(0, 2) }).cheap, { models: [], why: { code: "models", n: 2 } });
});

test("a red model stays out and the next comes in", () => {
	const s = sets({ lights: { "anth/opus": "red", "goo/flash": "red", "oai/big": "yellow" } });
	assert.deepEqual(s.strong.models, ["oai/big", "mis/large", "anth/haiku"]);
	assert.deepEqual(s.cheap.models, ["mis/small", "oai/mini", "anth/haiku"]);
});

test("a task with pictures gets a model that takes them, else the set says why", () => {
	const noPics = M.map(({ images: _i, ...m }) => m);
	assert.ok(sets({ pictures: true }).strong.models.includes("oai/big"));
	// Günstig without a model that reads pictures among its three: the cheapest that does comes in for its provider's
	const cheap = sets({ pictures: true, models: M.filter((m) => m.label !== "goo/flash") }).cheap.models;
	assert.deepEqual(cheap, ["mis/small", "oai/big", "anth/haiku"]);
	assert.deepEqual(sets({ pictures: true, models: noPics }).strong, { models: [], why: { code: "pictures", n: 0 } });
});

test("the administrator's set stands in for the made one; a red or unknown model in it is filled from the made order", () => {
	const named = { strong: ["mis/small", "goo/flash", "anth/haiku"] };
	assert.deepEqual(sets({ named }).strong, { models: ["mis/small", "goo/flash", "anth/haiku"], named: true });
	assert.deepEqual(sets({ named, lights: { "goo/flash": "red" } }).strong.models, ["mis/small", "anth/haiku", "anth/opus"]);
	assert.deepEqual(sets({ named: { cheap: ["x/gone", "oai/mini", "mis/small"] } }).cheap.models, ["oai/mini", "mis/small", "goo/flash"]);
	// one provider only, but named: the administrator's choice holds
	assert.deepEqual(sets({ models: M.filter((m) => m.label.startsWith("anth/") || m.label.startsWith("oai/")), named: { strong: ["anth/opus", "anth/haiku", "oai/mini"] } }).strong.models, ["anth/opus", "anth/haiku", "oai/mini"]);
});
