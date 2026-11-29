// The guided path against the stack with the fake models (docs/forum-bedienung-plan-2026-11-29.en.md, 4.6): the
// requests its five steps make (the room, the task, the check of the sets' models on entering step 4, the forecast,
// the start) start a run with the set's models and the way's `way` and `rounds`. The workspace step's link is the
// fold's own (tests/files.test.ts).
import test from "node:test";
import assert from "node:assert/strict";
import type { Snapshot } from "../server/hub.ts";
import { modelSets } from "../client/lib/model-sets.ts";
import { presetParams } from "../client/lib/presets.ts";
import { hadRun, showGuide, startStep } from "../client/lib/guide.ts";
import { startServer } from "./stack.ts";

const post = async (url: string, path: string, body: unknown) => {
	const r = await fetch(url + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
	return { status: r.status, body: (await r.json()) as Record<string, any> };
};
const get = async <T>(url: string, path: string) => (await (await fetch(url + path)).json()) as T;

test("the five steps' requests start a run with the set's models and the way's way and rounds", async (t) => {
	const srv = await startServer();
	t.after(() => srv.close());
	const id = `roll-guide-${process.pid}`;
	// 1 the room: new, so the guide shows from step 1
	let snap = await get<Snapshot>(srv.url, `/api/rooms/${id}`);
	const state = (s: Snapshot) => ({ canWrite: true, tasks: s.blocks.length, ran: hadRun(s.run, s.blocks), linked: !!s.link, skipped: false, left: false, forTask: false });
	assert.deepEqual([showGuide(state(snap)), startStep(state(snap))], [true, 1]);
	// 2 the workspace, skipped; 3 the task
	const { blockId } = (await post(srv.url, `/api/rooms/${id}/task`, { brief: "Plan an app that shows the starry sky at a time and place." })).body;
	snap = await get<Snapshot>(srv.url, `/api/rooms/${id}`);
	assert.deepEqual([showGuide(state(snap)), startStep(state(snap))], [true, 4]); // a reload resumes at the models
	// 4 the models: the sets made from the allowed models, their models checked on entering
	const models = await get<{ models: Array<{ label: string; images?: boolean; usdPerM?: number }>; sets?: Record<string, string[]> }>(srv.url, "/api/models");
	const first = modelSets({ models: models.models, min: snap.limits.minModels, max: snap.limits.maxModels, named: models.sets });
	const both = [...new Set([...first.strong.models, ...first.cheap.models])].slice(0, snap.limits.maxModels);
	const checked = (await post(srv.url, `/api/rooms/${id}/check`, { models: both })).body.results as Array<{ model: string; light: "green" | "red" | "yellow" | "grey" }>;
	assert.equal(checked.length, both.length);
	const lights = Object.fromEntries(checked.map((c) => [c.model, c.light]));
	const set = modelSets({ models: models.models, lights, min: snap.limits.minModels, max: snap.limits.maxModels, named: models.sets });
	// the fakes are one provider: no strong set, with the reason; the cheap one is three of them
	assert.deepEqual(set.strong.why, { code: "providers", n: 1 });
	assert.equal(set.cheap.models.length, 3);
	// 5 the run: Schnell, a dollar budget, the preview, the start
	const way = presetParams("quick");
	const f = await post(srv.url, `/api/rooms/${id}/forecast`, { blockId, models: set.cheap.models, ...way, budgetUsd: 2 });
	assert.equal(f.status, 200);
	assert.ok(f.body.tokens.high > 0);
	assert.equal((await post(srv.url, `/api/rooms/${id}/run`, { blockId, models: set.cheap.models, ...way, budgetUsd: 2, budgetTokens: 50_000 })).status, 200);
	snap = await get<Snapshot>(srv.url, `/api/rooms/${id}`);
	assert.deepEqual([snap.run!.models, snap.run!.table, snap.run!.rounds], [set.cheap.models, "B", 2]);
	// the run started: the room shows its panes
	assert.equal(showGuide(state(snap)), false);
});
