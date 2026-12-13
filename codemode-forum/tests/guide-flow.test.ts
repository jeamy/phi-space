// The guided path against the stack with the fake models (docs/forum-bedienung-plan-2026-11-29.en.md, 4.6): the
// requests its five steps make (the room, the task, the check of the sets' models on entering step 4, the forecast,
// the start) start a run with the set's models and the way's `way` and `rounds`; against the spaces-files fixture the
// workspace step links the room and the guide goes on at the task, which takes the material.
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

test("the workspace step against spaces-files: linked there, the guide goes on at the task, which takes the material", async (t) => {
	const { filesService } = await import("./support/files-service.ts");
	const f = await filesService();
	const srv = await startServer();
	t.after(async () => { await srv.close(); await f.close(); });
	await srv.stack.sources({ env: f.env });
	const id = `workspace-guide-${process.pid}`, agent = `room-${id}`;
	for (const end = Date.now() + 40_000; !(await get<{ files: unknown }>(srv.url, `/api/rooms/${id}/link`)).files; ) { if (Date.now() > end) throw new Error("no spaces-files"); await new Promise((r) => setTimeout(r, 100)); }
	await f.must({ op: "agent", id: agent });
	await f.must({ op: "workspace", name: "sky" });
	await f.must({ op: "write", ws: "sky", path: "plan/needs.md", text: "# Needs\nShow every Messier object above the horizon.\n" });
	await f.must({ op: "grant", ws: "sky", path: ".", relation: "editor", agent });
	const state = (s: Snapshot) => ({ canWrite: true, tasks: s.blocks.length, ran: hadRun(s.run, s.blocks), linked: !!s.link, skipped: false, left: false, forTask: false });
	assert.equal(startStep(state(await get<Snapshot>(srv.url, `/api/rooms/${id}`))), 1);
	// step 2: check, then link (the requests of RoomLinkForm)
	assert.equal((await post(srv.url, `/api/rooms/${id}/link`, { action: "check", project: { workspace: "sky", path: "plan" } })).status, 200);
	const linked = await post(srv.url, `/api/rooms/${id}/link`, { action: "link", project: { workspace: "sky", path: "plan" } });
	assert.equal(linked.status, 200, JSON.stringify(linked.body));
	const snap = await get<Snapshot>(srv.url, `/api/rooms/${id}`);
	assert.deepEqual([showGuide(state(snap)), startStep(state(snap))], [true, 3]); // a reload resumes at the task
	// step 3 with "Material aus dem Workspace mitnehmen" ticked
	const task = await post(srv.url, `/api/rooms/${id}/task`, { brief: "Plan an app that shows the starry sky at a time and place.", files: true });
	assert.equal(task.status, 200, JSON.stringify(task.body));
	const after = await get<Snapshot>(srv.url, `/api/rooms/${id}`);
	assert.ok(after.blocks[0]!.sources.some((x) => x.kind === "files"), JSON.stringify(after.blocks[0]!.sources));
	assert.equal(startStep(state(after)), 4);
});
