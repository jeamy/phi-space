// Encrypted rooms, phase A (docs/forum-verschluesselung-plan-2026-11-29.en.md): every process reads and writes a room's
// entries through the sealing layer. After a run with material, a person's message and objection and the models'
// sections, objections and ballots, the space read WITHOUT the layer holds none of it in plaintext; the same scan
// finds it in the fake models' log (FakeCall, a test entry outside the layer), so it would find a leak.
import test from "node:test";
import { createHmac } from "node:crypto";
import assert from "node:assert/strict";
import { connectSpace as rawConnect } from "phi-spaces";
import { openFields, PLAIN, RoomLocked, sealedSpace, sealFields, setRoomKeys, SealedTemplate, type RoomState } from "../server/sealed-space.ts";
import { QUOTE } from "./fakes.ts";
import { startServer } from "./stack.ts";

process.env.FORUM_TEST_ENCRYPT = "1";
const THREE = ["fake/alpha", "fake/beta", "fake/gamma"];
const BRIEF = "Plan the lighthouse of Quellmoor-Ost so that its keeper reads the sky.";
const MATERIAL = "The keeper's notebook says the lamp turns at eleven turns a minute in Quellmoor.";
const SAID = "Quellmoor's keeper asks the table for the night watch rota.";
const OBJECTED = "Quellmoor's harbour wall is missing from the plan.";
const MARKS = ["Quellmoor", QUOTE, "Revised by"];
/** The test mode's own lookup (sealed-space.ts testState), set again after a test replaced it. */
const defaultState = (s: string): RoomState => ({ encrypted: true, key: createHmac("sha256", process.env.FORUM_TEST_ENCRYPT_SECRET || "forum-test-encrypt").update(`room-key|${s}`).digest() });
let seq = 0;
const room = (scenario: string) => `${scenario}-e${process.pid}-${seq++}`;
const post = async (url: string, path: string, body: unknown) => {
	const r = await fetch(url + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
	return { status: r.status, body: (await r.json()) as Record<string, any> };
};
async function until<T>(what: string, fn: () => Promise<T | null | undefined | false>, ms = 60_000): Promise<T> {
	for (const end = Date.now() + ms; ; ) {
		const v = await fn();
		if (v) return v;
		if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
		await new Promise((r) => setTimeout(r, 100));
	}
}
/** Every readable string of an entry's fields, as JSON. */
const leaks = (entries: Array<{ type: string; fields: unknown }>) => entries.flatMap((e) => MARKS.filter((m) => JSON.stringify(e.fields).includes(m)).map((m) => `${e.type}: ${m}`));

test("the sealing layer: a moved or changed sealed field does not open, a template on a sealed field is refused, a locked room is neither read nor written", async () => {
	const key = Buffer.alloc(32, 7), other = Buffer.alloc(32, 8);
	const fields = { session: "r1", blockId: "b1", objId: "o1", sectionId: "s1", state: "open", model: "m", round: 1, ts: 1, defect: "Quellmoor is missing", fix: "add it" };
	const sealed = sealFields("PlanObjection", fields, key);
	assert.deepEqual(Object.keys(sealed).sort(), ["_sealed", "blockId", "model", "objId", "round", "sectionId", "session", "state", "ts"]);
	assert.ok(!JSON.stringify(sealed).includes("Quellmoor"));
	assert.deepEqual(openFields("PlanObjection", sealed, key), fields);
	assert.throws(() => openFields("PlanObjection", sealed, other));
	assert.throws(() => openFields("PlanObjection", { ...sealed, session: "r2" }, key)); // moved to another room
	assert.throws(() => openFields("PlanObjection", { ...sealed, objId: "o2" }, key)); // or another entry
	assert.throws(() => openFields("PlanMessage", sealed, key)); // or another type
	// the layer itself, on a space that only records
	const written: unknown[] = [];
	const fake = { write: async (e: unknown) => { written.push(e); return { id: "x", lease: 0 }; }, readAll: async () => [], count: async () => 0 } as never;
	const states = new Map<string, RoomState>([["open", { encrypted: true, key }], ["shut", { encrypted: true, key: null }], ["plain", { encrypted: false }]]);
	setRoomKeys((s) => states.get(s) ?? { encrypted: false });
	try {
		const sp = sealedSpace(fake) as { write: (e: unknown) => Promise<unknown>; readAll: (t: unknown) => Promise<unknown>; count: (t: unknown) => Promise<number> };
		await sp.write({ type: "PlanMessage", fields: { session: "open", msgId: "m1", text: "Quellmoor" } });
		await sp.write({ type: "PlanMessage", fields: { session: "plain", msgId: "m2", text: "Quellmoor" } });
		await assert.rejects(sp.write({ type: "PlanMessage", fields: { session: "shut", msgId: "m3", text: "x" } }), RoomLocked);
		assert.deepEqual(written.map((e) => JSON.stringify(e).includes("Quellmoor")), [false, true]);
		await assert.rejects(sp.readAll({ type: "PlanMessage", fields: { session: "open", text: "Quellmoor" } }), SealedTemplate);
		assert.equal(await sp.count({ type: "PlanMessage", fields: { session: "open", msgId: "m1" } }), 0);
	} finally { setRoomKeys(defaultState); }
	assert.ok(Object.keys(PLAIN).length > 30);
});

test("after a run in an encrypted room the raw space holds no brief, material, message, objection or section text", async (t) => {
	setRoomKeys(defaultState);
	const srv = await startServer();
	t.after(() => srv.close());
	const raw = rawConnect(srv.stack.spec);
	t.after(() => raw.close());
	const id = room("crowd");
	const made = await post(srv.url, `/api/rooms/${id}/task`, { brief: BRIEF, docs: [{ name: "notebook.md", text: MATERIAL }] });
	assert.equal(made.status, 200, JSON.stringify(made.body));
	assert.equal((await post(srv.url, `/api/rooms/${id}/message`, { blockId: made.body.blockId, text: SAID, by: "Lea" })).status, 200);
	assert.equal((await post(srv.url, `/api/rooms/${id}/run`, { models: THREE, budgetTokens: 200_000, way: "parallel", rounds: 1 })).status, 200);
	const s = await until("the end of the run", async () => { const x = (await (await fetch(`${srv.url}/api/rooms/${id}`)).json()) as { run?: { active: boolean; accepted?: unknown } }; return x.run && !x.run.active ? x : null; });
	assert.ok(s.run!.accepted, "the run went through the layer and was accepted");
	const obj = await post(srv.url, `/api/rooms/${id}/objection`, { blockId: made.body.blockId, section: "Goal", text: OBJECTED, by: "Lea" });
	assert.equal(obj.status, 200, JSON.stringify(obj.body));
	// through the layer every process sees it all
	const view = (await (await fetch(`${srv.url}/api/rooms/${id}/talk/${made.body.blockId}`)).json()) as { objections: Array<{ defect: string }>; messages: Array<{ text: string }> };
	assert.ok(view.objections.some((o) => o.defect === OBJECTED) && view.messages.some((m) => m.text === SAID));
	// without it: nothing of the room's contents
	const all = (await raw.space.readAll(undefined, { limit: 5000 })).filter((e) => (e.fields as { session?: string }).session === id);
	const types = new Set(all.map((e) => e.type));
	for (const need of ["PlanTask", "PlanSource", "PlanDoc", "PlanSection", "PlanMessage", "PlanObjection", "PlanBallot", "ForumLine", "RollCall", "SourceFile"]) assert.ok(types.has(need), `${need} was written: ${[...types].join(", ")}`);
	assert.deepEqual(leaks(all.filter((e) => e.type !== "FakeCall")), []);
	// the counter-probe: the fake models' log is outside the layer, and the same scan finds the room's words there
	assert.ok(leaks(all.filter((e) => e.type === "FakeCall")).length > 0);
});
