// Waiting for work (server/space.ts, awaitWork): requests of rooms a process cannot read now stay where they are, the
// others are answered, and waiting leaves next to nothing in the space.
import test from "node:test";
import assert from "node:assert/strict";
import { rawSpace, sealFields } from "../server/sealed-space.ts";
import { askScript } from "../server/scripts.ts";
import { awaitWork } from "../server/space.ts";
import { startServer } from "./stack.ts";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const TEXT = "name,magnitude\nSirius,-1.46\n";

test("requests a process cannot read stay, the others are answered, and waiting leaves hardly a claim", { skip: process.env.FORUM_TEST_ENCRYPT === "1" ? "every room's key is known there" : false }, async (t) => {
	const srv = await startServer({ fakes: ["fake/alpha", "fake/beta", "fake/gamma"] });
	t.after(() => srv.close());
	await srv.stack.sources();
	await srv.stack.sandbox();
	const space = srv.stack.space, raw = rawSpace(space), id = `free-w${process.pid}`, session = `locked-w${process.pid}`, key = Buffer.alloc(32, 7);
	for (let n = 0; n < 200 && !(await space.count({ type: "SandboxInfo", fields: { scripts: true } })); n++) await sleep(100);
	const made = await fetch(`${srv.url}/api/rooms/${id}/task`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ brief: "Plan an app that shows the starry sky at a time and place.", docs: [{ name: "stars.csv", text: TEXT }] }) });
	const { blockId } = (await made.json()) as { blockId: string };
	assert.equal(made.status, 200);
	await raw.write({ type: "RoomCrypt", fields: { session, check: "x", by: "x", ts: 1 } }, null, 120_000);
	for (const type of ["ScriptRequest", "SourceRequest"]) await raw.write({ type, fields: sealFields(type, { requestId: `locked-${type}`, session, blockId: "b", code: "return 2", by: "x", ts: 1 }, key) as never }, null, 120_000);
	await sleep(1500);
	const claims = async () => ((await raw.stats()) as unknown as { bytes: { claims: number } }).bytes.claims;
	const before = await claims();
	await sleep(5000);
	const left = (await claims()) - before;
	assert.ok(left < 20_000, `${left} bytes in 5 s`);
	for (let n = 0; n < 2; n++) assert.equal((await askScript(space, { session: id, blockId, code: 'return (await read("docs:stars.csv")).length', by: "test" }, 15_000)).value, String(TEXT.length));
	for (const type of ["ScriptRequest", "SourceRequest"]) assert.equal(await raw.count({ type, fields: { session } }), 1, type);

	// the wait itself: its end and a halt are kept while only such a request is there, and one that can be read ends it
	const locked = { type: "ScriptRequest", fields: { session } };
	const began = Date.now();
	assert.equal(await awaitWork(space, locked, undefined, 1500), false);
	assert.ok(Date.now() - began < 5000);
	const halt = new AbortController(), halted = awaitWork(space, locked, halt.signal, 60_000);
	setTimeout(() => halt.abort(), 300);
	assert.equal(await halted, false);
	const mixed = awaitWork(space, { type: "CheckWait" }, undefined, 10_000);
	await space.write({ type: "CheckWait", fields: { session: id } }, null, 10_000);
	assert.equal(await mixed, true);
});
