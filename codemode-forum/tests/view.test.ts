// Pictures on request (VIEW; docs/transitsieve-implementation-plan-2026-12-05.en.md, F2): a task that gives its
// pictures on request puts their index into the prompts and attaches only what a work item's model asked for, in the
// order it asked, from the call after the request to the item's end; a model that cannot see gets the index without the
// instruction; the item's view steps have a budget of their own; descriptions are skipped when the run says none; the
// mode is fixed when the run starts (unset: inline up to 24 pictures, on request above); an inline task holds 24; the
// views can be read back; in an encrypted room the picture ids of a view are sealed.
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import type { Snapshot } from "../server/hub.ts";
import { ForumHub } from "../server/hub.ts";
import { callPrompt, mayView, parseViews, viewedOf, viewingText, type ReadStep } from "../server/calls.ts";
import { sourceFiles } from "../server/check-host.ts";
import { addImage, describeMode, IMAGE_LIMITS, noteImage, pictureLimit, pictureMode, VIEWING } from "../server/images.ts";
import { rawSpace } from "../server/sealed-space.ts";
import { jpeg } from "./fakes.ts";
import { startServer } from "./stack.ts";

const THREE = ["fake/alpha", "fake/beta", "fake/gamma"];
const BRIEF = "Rank the signals of this batch by the evidence their plot sheets and dossiers show.";
let seq = 0;
const room = (scenario: string) => `${scenario}-v${process.pid}-${seq++}`;
const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex");
type Call = { model: string; kind: string; callId: string; images: number; hashes?: string[]; prompt: string };

const post = async (url: string, path: string, body: unknown) => {
	const r = await fetch(url + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
	return { status: r.status, body: (await r.json()) as Record<string, any> };
};
const snapshot = async (url: string, id: string) => (await (await fetch(`${url}/api/rooms/${id}`)).json()) as Snapshot;
async function until<T>(what: string, fn: () => Promise<T | null | undefined | false>, ms = 60_000): Promise<T> {
	for (const end = Date.now() + ms; ; ) {
		const v = await fn();
		if (v) return v;
		if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
		await new Promise((r) => setTimeout(r, 100));
	}
}

const step = (views: string[] | undefined, n: number): ReadStep => ({ session: "s", runId: "r", itemId: "i", step: n, slot: `i:${n}`, requests: (views ?? ["read x"]).map((v) => `view ${v}`), text: "", ts: n, ...(views ? { views } : {}) });
const index = Array.from({ length: 30 }, (_, i) => ({ imageId: `sheet-${String(i).padStart(3, "0")}`, name: `s${i}.jpg`, width: 1568, height: 780, note: i === 2 ? { text: "A dip every four days. ".repeat(20), by: "x", ts: 1 } : null }));

test("the parts: the mode by count, the limits, parsing a VIEW answer, the index and the budget", () => {
	assert.deepEqual([pictureMode({}, 24), pictureMode({}, 25), pictureMode({ pictures: "view" }, 2), pictureMode({ pictures: "inline" }, 30)], ["inline", "view", "view", "inline"]);
	assert.deepEqual([describeMode({}, "inline", 30), describeMode({}, "view", 24), describeMode({}, "view", 25), describeMode({ describe: "all" }, "view", 99)], ["all", "all", "none", "all"]);
	assert.deepEqual([pictureLimit({}), pictureLimit({ pictures: "view" }), pictureLimit({ pictures: "inline" })], [VIEWING.perTask, VIEWING.perTask, IMAGE_LIMITS.perTask]);

	assert.equal(parseViews("Here is my work", index), null);
	assert.deepEqual(parseViews("VIEW\n- sheet-004\ns1.jpg\n`sheet-009`\nsheet-004: again\nno such thing", index), { ids: ["sheet-004", "sheet-001", "sheet-009"], unknown: ["no such thing"] });
	const many = `VIEW\n${index.map((v) => v.imageId).join("\n")}`;
	assert.equal(parseViews(many, index)!.ids.length, VIEWING.perStep, "at most a step's pictures");

	const fresh = viewingText(index, [], true).join("\n");
	assert.match(fresh, /The task has 30 pictures/);
	assert.match(fresh, /- sheet-002: s2\.jpg \(1568 × 780\) — A dip every four days\./);
	assert.match(fresh, /names it by its name in backticks, as `s0\.jpg`/);
	assert.ok(!fresh.includes("Attached to this message"));
	assert.ok(fresh.length < 5000, "a description is cut in the index");
	assert.match(fresh, /a first line VIEW, then up to 12 lines/);
	assert.ok(!viewingText(index, [], false).join("\n").includes("a first line VIEW"), "no instruction for a model that cannot see");
	assert.match(viewingText(index, [], false).join("\n"), /You cannot see pictures/);

	// reading steps and view steps do not take each other's budget; the viewed pictures stay, in the order asked
	const steps = [step(undefined, 0), step(["sheet-005", "sheet-001"], 1), step(undefined, 2), step(["sheet-001", "sheet-007"], 3)];
	assert.deepEqual(viewedOf(steps), ["sheet-005", "sheet-001", "sheet-007"]);
	assert.match(viewingText(index, steps, true).join("\n"), /Attached to this message, in this order: 1\. sheet-005 \(s5\.jpg\), 2\. sheet-001 \(s1\.jpg\), 3\. sheet-007 \(s7\.jpg\)\./);
	assert.equal(mayView(steps), true);
	assert.equal(mayView([...steps, step(["sheet-010"], 4)]), false, "three view steps");
	assert.equal(mayView([step(index.slice(0, 24).map((v) => v.imageId), 0)]), false, "twenty-four pictures");
	assert.match(viewingText(index, [step(index.slice(0, 24).map((v) => v.imageId), 0)], true).join("\n"), /You cannot ask for more pictures/);
});

/** A task in a room of the scenario, with `n` small pictures added straight through images.ts (the page would hit the
 *  room's rate of uploads); their ids in order and their bytes. */
async function task(srv: Awaited<ReturnType<typeof startServer>>, scenario: string, n: number, fields: Record<string, unknown> = {}) {
	const id = room(scenario);
	const made = await post(srv.url, `/api/rooms/${id}/task`, { brief: BRIEF, ...fields });
	assert.equal(made.status, 200, JSON.stringify(made.body));
	const block = (await snapshot(srv.url, id)).blocks[0]!.blockId;
	const pics: Array<{ id: string; bytes: Buffer }> = [];
	for (let i = 0; i < n; i++) {
		const bytes = jpeg(200 + i, 100, { fill: 64 + i });
		await addImage(srv.stack.space, 3600_000, { session: id, blockId: block, imageId: `sheet-${String(i).padStart(3, "0")}`, name: `sheet ${i}.jpg`, bytes, by: "test", max: VIEWING.perTask });
		pics.push({ id: `sheet-${String(i).padStart(3, "0")}`, bytes });
	}
	return { id, block, pics };
}
const runTo = async (srv: Awaited<ReturnType<typeof startServer>>, id: string, block: string) => {
	const r = await post(srv.url, `/api/rooms/${id}/run`, { blockId: block, models: THREE, budgetTokens: 200_000 });
	assert.equal(r.status, 200, JSON.stringify(r.body));
	await until("the run's end", async () => { const s = await snapshot(srv.url, id); return s.run && !s.run.active; }, 90_000);
	return (await srv.stack.space.readAll({ type: "FakeCall", fields: { session: id } }, { limit: 400 })).map((e) => e.fields as unknown as Call);
};

test("a run with 60 pictures on request: the index in every prompt, only what the item asked for attached, in order, from the next call on; no descriptions; the views read back", async (t) => {
	const srv = await startServer();
	t.after(() => srv.close());
	const { id, block, pics } = await task(srv, "viewing", 60, { pictures: "view", describe: "none" });
	const calls = await runTo(srv, id, block);
	assert.equal(calls.filter((c) => c.kind === "describe").length, 0, "no description");
	// alpha's kickoff: first with the index and no picture, then the three it asked for (4, 1, 7: in its order, once)
	const outline = calls.filter((c) => c.model === "fake/alpha" && c.kind === "kickoff");
	assert.ok(outline.length >= 2, JSON.stringify(outline.map((c) => c.images)));
	assert.equal(outline[0]!.images, 0);
	assert.match(outline[0]!.prompt, /The task has 60 pictures/);
	assert.ok(outline[0]!.prompt.includes("- sheet-059: sheet 59.jpg"));
	assert.ok(!outline[0]!.prompt.includes("They are attached to this message"), "not the inline wording");
	const asked = [pics[4]!, pics[1]!, pics[7]!];
	assert.deepEqual(outline[1]!.hashes, asked.map((p) => sha(p.bytes)));
	assert.match(outline[1]!.prompt, /Attached to this message, in this order: 1\. sheet-004 \(sheet 4\.jpg\), 2\. sheet-001 \(sheet 1\.jpg\), 3\. sheet-007 \(sheet 7\.jpg\)\./);
	// no other item of alpha carries them, the models that cannot see get none and no instruction
	assert.ok(calls.filter((c) => c.model === "fake/alpha" && c.kind !== "kickoff").every((c) => c.images === 0), "a picture outside the item that asked for it");
	for (const c of calls.filter((x) => x.model !== "fake/alpha")) {
		assert.equal(c.images, 0);
		if (["kickoff", "outline", "draft", "revise", "review", "turn"].includes(c.kind)) {
			assert.match(c.prompt, /You cannot see pictures/, c.kind);
			assert.ok(!c.prompt.includes("a first line VIEW"));
		}
	}
	// the view step, and what the hub reads back
	const hub = new ForumHub(srv.stack.space);
	try {
		const rec = await hub.imageRecord(id, block);
		assert.equal(rec.images.length, 60);
		assert.deepEqual(rec.views.map((v) => [v.by.length > 0, v.views]), [[true, ["sheet-004", "sheet-001", "sheet-007"]]]);
		assert.equal((await hub.imageRecord(id, block, { images: false })).images.length, 0, "a later page leaves the pictures out");
	} finally { await hub.close(); }
	// in an encrypted room (the test mode) the picture ids of a view are sealed; its task stays readable for the query
	const raw = (await rawSpace(srv.stack.space).readAll({ type: "ReadStep", fields: { session: id } })).map((e) => e.fields as Record<string, unknown>);
	assert.ok(raw.length >= 1);
	if (process.env.FORUM_TEST_ENCRYPT === "1") for (const f of raw) { assert.ok("_sealed" in f); assert.equal(f.views, undefined); assert.equal(f.blockId, block); assert.ok(!JSON.stringify(f).includes("sheet-004")); }
});

test("the budget: a model that keeps asking gets twelve and twelve, then is told to hand in with the twenty-four", async (t) => {
	const srv = await startServer();
	t.after(() => srv.close());
	const { id, block } = await task(srv, "viewhog", 40, { pictures: "view", describe: "none" });
	const calls = await runTo(srv, id, block);
	const outline = calls.filter((c) => c.model === "fake/alpha" && c.kind === "kickoff");
	assert.deepEqual(outline.map((c) => c.images), [0, 12, 24]);
	assert.match(outline.at(-1)!.prompt, /You cannot ask for more pictures/);
	const views = (await srv.stack.space.readAll({ type: "ReadStep", fields: { session: id } })).map((e) => e.fields as unknown as ReadStep).filter((x) => x.views);
	assert.deepEqual(views.map((x) => x.views!.length), [12, 12]);
});

test("the mode is fixed when the run starts: unset, 25 pictures go on request without descriptions; a task that chose inline holds 24", async (t) => {
	const srv = await startServer();
	t.after(() => srv.close());
	const { id, block } = await task(srv, "viewing", 25);
	const calls = await runTo(srv, id, block);
	assert.equal(calls.filter((c) => c.kind === "describe").length, 0);
	assert.ok(calls.some((c) => c.model === "fake/alpha" && /The task has 25 pictures/.test(c.prompt)));

	const inline = await task(srv, "pictures", 24, { pictures: "inline" });
	await assert.rejects(addImage(srv.stack.space, 3600_000, { session: inline.id, blockId: inline.block, imageId: "sheet-over", name: "over.jpg", bytes: jpeg(90, 90), by: "test", max: pictureLimit({ pictures: "inline" }) }), /at most 24 pictures/);
	// through the page the hub applies the task's limit
	const up = await fetch(`${srv.url}/api/rooms/${inline.id}/images/${inline.block}?id=sheet-page-over&name=over.jpg`, { method: "POST", headers: { "content-type": "image/jpeg" }, body: new Uint8Array(jpeg(91, 91)) });
	assert.equal(up.status, 400);
	assert.match(((await up.json()) as { error: string }).error, /at most 24 pictures/);
	assert.equal((await post(srv.url, `/api/rooms/${room("pictures")}/task`, { brief: BRIEF, pictures: "sometimes" })).status, 400);

	// 200 pictures uploaded in one batch through the hub/API succeed, the 201st is refused, and the checker knows #200
	const fullId = room("pictures");
	assert.equal((await post(srv.url, `/api/rooms/${fullId}/task`, { brief: BRIEF, pictures: "view", describe: "none", docs: [{ name: "band.md", text: "# Band\nSignals 11 to 30.\n" }] })).status, 200);
	const fullBlock = (await snapshot(srv.url, fullId)).blocks[0]!.blockId;
	const tiny = new Uint8Array(jpeg(80, 80));
	for (let i = 0; i < VIEWING.perTask; i++) {
		const res = await fetch(`${srv.url}/api/rooms/${fullId}/images/${fullBlock}?id=sheet-b${String(i).padStart(3, "0")}&name=${encodeURIComponent(`sheet ${i}.jpg`)}`, { method: "POST", headers: { "content-type": "image/jpeg" }, body: tiny });
		assert.equal(res.status, 200, `picture ${i}`);
	}
	const over200 = await fetch(`${srv.url}/api/rooms/${fullId}/images/${fullBlock}?id=sheet-b200&name=over.jpg`, { method: "POST", headers: { "content-type": "image/jpeg" }, body: tiny });
	assert.equal(over200.status, 400);
	assert.match(((await over200.json()) as { error: string }).error, /at most 200 pictures/);
	const known = await sourceFiles(srv.stack.space, fullId, fullBlock);
	assert.equal(known?.get("sheet 199.jpg"), "picture", "the checker knows all 200 picture names");

	// calls that carry no pictures (pick, reply, compare) get the compact clipped index in view mode, never raw 2000-char notes
	await noteImage(srv.stack.space, 3600_000, { session: fullId, blockId: fullBlock, imageId: "sheet-b000", text: "Deep transit dip. ".repeat(110), by: "test" });
	await srv.stack.space.write({ type: "ForumRun", fields: { session: fullId, runId: "rpick", params: { runId: "rpick", blockId: fullBlock, table: "B", way: "parallel", rounds: 1, startedAt: Date.now(), models: THREE, perModel: 1, aliases: { "fake/alpha": "M1", "fake/beta": "M2", "fake/gamma": "M3" }, lang: "en", budget: { tokens: 100_000 }, pictures: "view", describe: "none" }, info: { active: true, runId: "rpick", blockId: fullBlock, table: "B", models: THREE, perModel: 1, aliases: { "fake/alpha": "M1", "fake/beta": "M2", "fake/gamma": "M3" }, phase: "pick", items: { open: 1, done: 0 }, usage: { tokens: 0, costUsd: 0 }, budget: { tokens: 100_000 } }, pending: 1, phaseLeft: 1, ts: Date.now() } }, null, 3600_000);
	const pickCall = await callPrompt(srv.stack.space, { callId: "cpick", session: fullId, runId: "rpick", kind: "pick", table: "B", agent: 0, model: "fake/alpha", lang: "en", ts: Date.now() });
	assert.equal(pickCall.images, undefined);
	assert.match(pickCall.user, /The task has 200 pictures \(not attached to this step\)/);
	assert.ok(!pickCall.user.includes("a first line VIEW") && !pickCall.user.includes("(not described yet)"));
	assert.ok(pickCall.user.length < 15_000, `clipped index length ${pickCall.user.length}`);
});
