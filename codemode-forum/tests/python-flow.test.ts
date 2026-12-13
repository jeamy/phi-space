// How a Python program gets to its worker and back (docs/forum-python-plan-2026-11-30.en.md, phase 2): who may run one,
// the day's bounds and a person's places, a worker or a sandbox that goes away, Python turned off while requests wait,
// a sandbox without Python, encrypted rooms, the page and a run of models in both languages. The worker here is a
// stand-in that runs no code. The test of both languages also runs with the real worker in its container
// (FORUM_TEST_PYTHON: its socket; tests/wall/python.ts).
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import net from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Snapshot } from "../server/hub.ts";
import { loginConfig, userIdOf } from "../server/auth.ts";
import { readingText, type ReadStep } from "../server/calls.ts";
import type { Client } from "../server/payer.ts";
import { askScript, mayPython, pythonOff, pythonPerson, pythonProblem, pythonSetting, scriptFile, type ScriptRun } from "../server/scripts.ts";
import { openFields, rawSpace, sealFields } from "../server/sealed-space.ts";
import { startServer, startStack, type Stack } from "./stack.ts";
import { Browser } from "./support/browser.ts";
import { startDevIdp } from "./support/dev-idp.ts";

const THREE = ["fake/alpha", "fake/beta", "fake/gamma"];
const BRIEF = "Plan an app that shows the starry sky at a time and place.";
const STARS = "name,magnitude\nSirius,-1.46\nCanopus,-0.74\nPolaris,1.98\nAlcor,3.99\nfaint one,6.5\nfainter,7.2\n";
const TOKEN = "open sesame";
const ADMIN: Client = { ip: "user:ada", admin: true }, OLAF: Client = { ip: "user:olaf", admin: false }, MIA: Client = { ip: "user:mia", admin: false }, GUEST: Client = { ip: "127.0.0.1", admin: false };
let seq = 0;
const room = (s: string) => `${s}-y${process.pid}-${seq++}`;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function until<T>(what: string, fn: () => Promise<T | null | undefined | false>, ms = 60_000): Promise<T> {
	for (const end = Date.now() + ms; ; await sleep(50)) {
		const v = await fn();
		if (v) return v;
		if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
	}
}
type T = { after(f: () => unknown): void };

/** A stand-in worker. It answers by the program's text: 6 * 7; a program that reads (its file is asked for, the answer
 *  is 4); `hold` (until `release`); `leave` (the connection ends); `busy` (refused as often as `busy` says). */
async function standIn(t: T) {
	const dir = mkdtempSync(join(tmpdir(), "fpf-")), socket = join(dir, "python.sock"), open = new Set<net.Socket>(), codes: string[] = [], texts: string[] = [];
	const state = { codes, texts, busy: 0, silent: false, held: 0, release: () => {}, socket };
	const gate = { ok: () => {}, shut: Promise.resolve() };
	const close = () => { gate.shut = new Promise<void>((r) => { gate.ok = r; }); state.release = () => { gate.ok(); close(); }; };
	close();
	const server = net.createServer((c) => {
		open.add(c);
		let text = "";
		const send = (value: string) => { if (!c.destroyed) c.end(`=${JSON.stringify(["value", value])}\n!done\n`); };
		c.on("error", () => {});
		c.on("close", () => open.delete(c));
		c.on("data", (d) => {
			text += d;
			for (let nl = text.indexOf("\n"); nl >= 0; nl = text.indexOf("\n")) {
				const m = JSON.parse(text.slice(0, nl)) as { code?: string; id?: string; text?: string; error?: string };
				text = text.slice(nl + 1);
				if (state.silent) { c.destroy(); return; }
				if (m.code === undefined) { texts.push(m.text ?? `error: ${m.error}`); send("4"); continue; }
				if (m.code !== "6 * 7") codes.push(m.code);
				if (m.code === "busy" && state.busy-- > 0) { c.end("!busy\n"); continue; }
				if (m.code === "leave") { c.destroy(); return; }
				c.write("r\n");
				const path = /await read\("([^"]+)"\)/.exec(m.code)?.[1];
				if (path) c.write(`?${JSON.stringify(["1", path])}\n`);
				else if (m.code === "hold") { state.held++; void gate.shut.then(() => send("1")); }
				else send(m.code === "6 * 7" ? "42" : "1");
			}
		});
	});
	await new Promise<void>((ok) => server.listen(socket, ok));
	t.after(() => { for (const c of open) c.destroy(); server.close(); rmSync(dir, { recursive: true, force: true }); });
	return state;
}
const env = (socket: string, more: Record<string, string> = {}) => ({ FORUM_PYTHON: "members", FORUM_PYTHON_WORKER: socket, FORUM_PYTHON_PROBE_MS: "200", ...more });
const there = (s: Stack) => until("a sandbox that runs Python", async () => (await s.space.readAll({ type: "SandboxInfo", fields: { python: true } }, { limit: 5 }))[0]);
/** A stack without agents and models, for requests alone. */
async function bare(t: T) {
	const stack = await startStack({ agents: false, model: false });
	t.after(() => stack.close());
	return { stack, space: stack.space, ask: (code: string, client: Client | undefined, session = room("plain"), waitMs = 20_000) => askScript(stack.space, { session, blockId: "b", code, by: "test", language: "python", ...(client ? { client } : {}) }, waitMs) };
}

test("who may run Python: the setting, the person, and nobody without an account but an administrator", () => {
	const all = [ADMIN, { ip: "127.0.0.1", admin: true }, OLAF, GUEST, undefined, null];
	assert.deepEqual(all.map((c) => mayPython("off", c)), [false, false, false, false, false, false]);
	assert.deepEqual(all.map((c) => mayPython(undefined, c)), [false, false, false, false, false, false]);
	assert.deepEqual(all.map((c) => mayPython("admins", c)), [true, true, false, false, false, false]);
	assert.deepEqual(all.map((c) => mayPython("members", c)), [true, true, true, false, false, false]);
	assert.deepEqual([ADMIN, { ip: "127.0.0.1", admin: true }].map(pythonPerson), ["user:ada", "operator"]);
	const had = process.env.FORUM_PYTHON;
	try {
		for (const [v, is] of [["", "off"], ["off", "off"], ["admins", "admins"], [" members ", "members"], ["Admins", "off"], ["1", "off"], ["all", "off"]] as const) { process.env.FORUM_PYTHON = v; assert.equal(pythonSetting(), is, v); }
	} finally { process.env.FORUM_PYTHON = had; }
});

test("the prompt: Python is offered only when it may be used; without it the text is what it was", () => {
	const docs = [{ sourceId: "docs", kind: "docs", name: "docs", files: 1 } as unknown as Parameters<typeof readingText>[0][number]];
	const step = (n: number) => ({ step: n, requests: ["run"], text: "x", script: `s0000000${n}` }) as unknown as ReadStep;
	for (const sources of [[], docs]) {
		const without = readingText(sources, [], false, true), withIt = readingText(sources, [], false, true, true);
		assert.doesNotMatch(without.join("\n"), /python/i);
		const added = withIt.join("\n").split("\n").filter((l) => !without.join("\n").split("\n").includes(l));
		assert.equal(added.length, 1);
		assert.match(added[0]!, /^The program may also be Python, in a ```python block instead of the ```js block/);
		assert.equal(added[0]!.includes("await read"), sources.length > 0);
		assert.equal(withIt.join("\n").replace(`${added[0]}\n`, ""), without.join("\n"));
	}
	assert.doesNotMatch(readingText(docs, [step(0), step(1), step(2)], false, true, true).join("\n"), /Python/, "no runs left: nothing is offered");
});

test("encrypted rooms: a request shows its id, its room and its time, nothing else", () => {
	const key = Buffer.alloc(32, 7), fields = { requestId: "r1", session: "room", blockId: "b", code: "print('secret')", by: "Ada", client: ADMIN, ts: 1 };
	const sealed = sealFields("PythonRequest", fields, key);
	assert.deepEqual(Object.keys(sealed).sort(), ["_sealed", "requestId", "session", "ts"]);
	assert.doesNotMatch(JSON.stringify(sealed), /secret|Ada|ada|blockId/);
	assert.deepEqual(openFields("PythonRequest", sealed, key), fields);
});

test("a locked room's request stays for a sandbox that has its key, and holds up no other", { skip: process.env.FORUM_TEST_ENCRYPT === "1" ? "every room's key is known there" : false }, async (t) => {
	const w = await standIn(t), { stack, space, ask } = await bare(t), session = room("locked"), raw = rawSpace(space);
	await raw.write({ type: "RoomCrypt", fields: { session, check: "x", by: "x", ts: 1 } }, null, 60_000);
	await raw.write({ type: "PythonRequest", fields: sealFields("PythonRequest", { requestId: "locked1", session, blockId: "b", code: "locked", by: "x", client: ADMIN, ts: 1 }, Buffer.alloc(32, 7)) as never }, null, 60_000);
	await stack.sandbox({ env: env(w.socket) });
	await there(stack);
	assert.equal((await ask("open", OLAF)).value, "1");
	await sleep(700);
	assert.deepEqual([w.codes, await space.count({ type: "PythonRequest", fields: { requestId: "locked1" } })], [["open"], 1]);
});

test("announced only after a test job, withdrawn when the worker goes away, and back with it; off is never announced", async (t) => {
	const w = await standIn(t), { stack, space, ask } = await bare(t);
	w.silent = true;
	await stack.sandbox({ env: env(w.socket) });
	await until("the sandbox", async () => space.readIfExists({ type: "SandboxInfo" }, 0));
	await sleep(800);
	assert.equal(await space.count({ type: "SandboxInfo", fields: { python: true } }), 0, "a socket alone is not enough");
	assert.equal((await ask("1", OLAF)).error, "No sandbox that runs Python is there now");
	// set to run Python, and its worker does not work: the sandbox for those who may, their rights for the others
	assert.deepEqual([await pythonOff(space, OLAF), await pythonOff(space, GUEST)], ["sandbox", "rights"]);
	w.silent = false;
	await there(stack);
	assert.equal(await until("one entry", async () => (await space.count({ type: "SandboxInfo" })) === 1), true);
	assert.deepEqual([await pythonOff(space, OLAF), await pythonOff(space, GUEST)], [null, "rights"]);
	assert.deepEqual([(await ask("1", OLAF)).value, (await ask("1", GUEST)).error, (await ask("1", undefined)).error], ["1", "Python is not open to you here", "Python is not open to you here"]);
	w.silent = true;
	const gone = await ask("2", OLAF);
	assert.deepEqual([gone.ok, gone.kind], [false, "unavailable"], JSON.stringify(gone));
	assert.equal(await pythonProblem(space, ADMIN), "No sandbox that runs Python is there now");
	assert.equal(await space.count({ type: "SandboxInfo", fields: { scripts: true } }), 1, "JavaScript goes on");
	w.silent = false;
	await there(stack);
	assert.equal((await ask("3", OLAF)).value, "1");
	// a worker that is busy with another sandbox's job: asked again, one use of the day
	w.busy = 2;
	assert.equal((await ask("busy", OLAF)).value, "1");
	assert.equal(w.codes.filter((c) => c === "busy").length, 3);
	assert.equal(await space.count({ type: "QuotaUse", fields: { key: "python:user:olaf" } }), 4);
});

test("why Python cannot be used: the setting, the rights or the sandbox", async (t) => {
	const { stack, space } = await bare(t);
	assert.equal(await pythonOff(space, ADMIN), "sandbox", "no sandbox at all");
	// one from before this was announced runs no Python: to the page it is off
	const old = await space.write({ type: "SandboxInfo", fields: { procId: "old", isolation: "worker", pdf: true, scripts: true, ts: 1 } }, null, 60_000);
	assert.equal(await pythonOff(space, ADMIN), "setting");
	await space.cancel(old.id);
	await stack.sandbox({ env: { FORUM_PYTHON: "off", FORUM_PYTHON_WORKER: "" } });
	await until("the sandbox", async () => (await space.count({ type: "SandboxInfo" })) === 1);
	assert.deepEqual([await pythonOff(space, ADMIN), await pythonProblem(space, ADMIN)], ["setting", "Python is switched off"]);
	// beside it one that is set to run Python but has no worker
	await stack.sandbox({ env: { FORUM_PYTHON: "admins", FORUM_PYTHON_WORKER: "" } });
	await until("the second", async () => (await space.count({ type: "SandboxInfo" })) === 2);
	assert.deepEqual([await pythonOff(space, ADMIN), await pythonOff(space, OLAF)], ["sandbox", "rights"]);
});

test("the setting holds in the sandbox too, and the strictest of several counts", async (t) => {
	const w = await standIn(t), { stack, space, ask } = await bare(t);
	await stack.sandbox({ env: env(w.socket, { FORUM_PYTHON: "admins" }) });
	await there(stack);
	assert.deepEqual([(await ask("1", ADMIN)).value, (await ask("1", OLAF)).error], ["1", "Python is not open to you here"]);
	// written past the callers' check: the sandbox refuses it, and the worker never gets it
	const direct = async (requestId: string, more: Record<string, unknown>) => {
		await space.write({ type: "PythonRequest", fields: { requestId, session: room("plain"), blockId: "b", code: "past", by: "x", ts: Date.now(), ...more } as never }, null, 60_000);
		return (await space.take({ type: "ScriptResult", fields: { requestId } }, 20_000))!.fields as { ok: boolean; kind: string };
	};
	for (const more of [{ client: OLAF }, {}, { client: { ip: "user:olaf", admin: "yes" } }]) assert.deepEqual((({ ok, kind }) => [ok, kind])(await direct(`d${seq++}`, more)), [false, "rights"], JSON.stringify(more));
	assert.ok(!w.codes.includes("past"));
	const w2 = await standIn(t);
	await stack.sandbox({ env: env(w2.socket) });
	await until("the second", async () => (await space.count({ type: "SandboxInfo", fields: { python: true } })) === 2);
	assert.equal(await pythonProblem(space, OLAF), "Python is not open to you here");
	assert.equal(await pythonProblem(space, ADMIN), null);
});

test("turned off while requests wait: they get an answer; a sandbox without Python leaves them alone", async (t) => {
	const w = await standIn(t), { stack, space, ask } = await bare(t);
	const first = await stack.sandbox({ env: env(w.socket) });
	await there(stack);
	const holding = ask("hold", ADMIN, undefined, 40_000);
	await until("the first to run", async () => w.held === 1);
	const waiting = ask("waits", OLAF, undefined, 40_000);
	await until("the second to wait", async () => (await space.count({ type: "PythonRequest" })) === 1);
	// one that is to run Python but has no worker, and scripts beside it: it takes neither
	const other = await stack.sandbox({ env: env(join(tmpdir(), "no-such-python.sock")) });
	assert.equal((await askScript(space, { session: room("plain"), blockId: "b", code: "return 5", by: "test" })).value, "5");
	// nor does one that is off, while another runs Python
	const off = await stack.sandbox({ env: env(w.socket, { FORUM_PYTHON: "off" }) });
	await sleep(1000);
	assert.equal(await space.count({ type: "PythonRequest" }), 1, "left alone");
	await stack.kill(off);
	await stack.kill(first);
	await stack.kill(other);
	await until("both to wait again", async () => (await space.count({ type: "PythonRequest" })) === 2);
	await stack.sandbox({ env: env(w.socket, { FORUM_PYTHON: "off" }) });
	for (const r of [await holding, await waiting]) assert.deepEqual([r.ok, r.error], [false, "Python is switched off"], JSON.stringify(r));
	assert.ok(!w.codes.includes("waits"));
	assert.equal(await space.count({ type: "PythonWait" }), 0);
});

test("the day's bounds at their edge: each person's own, and all together", async (t) => {
	const w = await standIn(t), { stack, space, ask } = await bare(t);
	await stack.sandbox({ env: env(w.socket, { FORUM_PYTHON_PER_PERSON_DAY: "2", FORUM_PYTHON_PER_DAY: "3" }) });
	await there(stack);
	const own = "Your Python programs of the day are used up (FORUM_PYTHON_PER_PERSON_DAY)", day = "The Python programs of the day are used up (FORUM_PYTHON_PER_DAY)";
	const got: string[] = [];
	for (const c of [OLAF, OLAF, OLAF, MIA, MIA, ADMIN]) { const r = await ask("1", c); got.push(r.ok ? "ran" : r.error!); }
	assert.deepEqual(got, ["ran", "ran", own, "ran", day, day]);
	assert.equal(w.codes.length, 3);
	assert.equal(await space.count({ type: "QuotaUse", fields: { key: "script" } }), 0, "JavaScript's bound is its own");
	assert.equal((await askScript(space, { session: room("plain"), blockId: "b", code: "return 1", by: "test" })).value, "1");
	const none = await bare(t);
	await none.stack.sandbox({ env: env(w.socket, { FORUM_PYTHON_PER_DAY: "0" }) });
	await there(none.stack);
	assert.equal((await none.ask("1", ADMIN)).error, day);
});

test("a person's places: the third request waits for one, another person's does not, and each comes free", async (t) => {
	const w = await standIn(t), { stack, space, ask } = await bare(t);
	await stack.sandbox({ env: env(w.socket) });
	await there(stack);
	const one = ask("hold", OLAF), two = ask("two", OLAF);
	await until("the first to run, the second to wait", async () => w.held === 1 && (await space.count({ type: "PythonRequest" })) === 1);
	const late = await ask("late", OLAF, undefined, 2000);
	assert.deepEqual([late.ok, late.kind, late.error], [false, "quota", "Too many Python programs of yours wait already (at most 2 at once)"]);
	const three = ask("three", OLAF), mia = ask("mia", MIA);
	await until("Mia's to wait", async () => (await space.count({ type: "PythonRequest" })) === 2);
	assert.equal(await space.count({ type: "PythonWait", fields: { person: "user:olaf" } }), 2);
	w.release();
	assert.deepEqual((await Promise.all([one, two, three, mia])).map((r) => r.value), ["1", "1", "1", "1"]);
	assert.ok(!w.codes.includes("late"));
	assert.equal(await space.count({ type: "PythonWait" }), 0);
	// many at once never hold more than the places there are
	let most = 0, over = false;
	const watch = (async () => { while (!over) { most = Math.max(most, await space.count({ type: "PythonWait" })); await sleep(10); } })();
	assert.ok((await Promise.all(Array.from({ length: 6 }, (_, i) => ask(`n${i}`, OLAF)))).every((r) => r.ok));
	over = true;
	await watch;
	assert.ok(most >= 1 && most <= 2, `${most}`);
});

test("the worker or the sandbox goes away during a job: an answer, or the request is there again and one answer comes", async (t) => {
	const w = await standIn(t), { stack, space, ask } = await bare(t);
	const marker = join(mkdtempSync(join(tmpdir(), "fpf-held-")), "held");
	t.after(() => rmSync(join(marker, ".."), { recursive: true, force: true }));
	const first = await stack.sandbox({ env: env(w.socket, { FORUM_SANDBOX_LEASE_MS: "3000", FORUM_TEST: "1", FORUM_TEST_SCRIPT_PAUSE: marker }) });
	await there(stack);
	const pending = ask("after all", OLAF, undefined, 60_000);
	await until("the sandbox to hold it", async () => existsSync(marker));
	await stack.kill(first, "SIGKILL");
	await stack.sandbox({ env: env(w.socket, { FORUM_SANDBOX_LEASE_MS: "3000" }) });
	assert.equal((await pending).value, "1");
	assert.deepEqual(w.codes, ["after all"]);
	assert.equal((await ask("leave", OLAF)).kind, "unavailable");
	await there(stack);
	assert.equal((await ask("next", OLAF)).value, "1");
	assert.equal(await space.count({ type: "ScriptResult" }), 0);
	assert.equal(await space.count({ type: "PythonRequest" }), 0);
});

test("the page with a sign-in: the same rule as in the sandbox, whatever the request says of its sender", async (t) => {
	const w = await standIn(t), ORIGIN = "http://localhost:4100";
	const idp = await startDevIdp({ clients: [{ clientId: "forum-test", clientSecret: "s3cret", redirectUris: [`${ORIGIN}/auth/callback`] }] });
	const login = loginConfig({ FORUM_LOGIN: "oidc", FORUM_PUBLIC_ORIGIN: ORIGIN, FORUM_OIDC_ISSUER: idp.issuer, FORUM_OIDC_CLIENT_ID: "forum-test", FORUM_OIDC_CLIENT_SECRET: "s3cret", FORUM_ADMINS: `${idp.issuer} ada` });
	const srv = await startServer({ login, fakes: THREE });
	t.after(async () => { await srv.close(); await idp.close(); });
	const box = await srv.stack.sandbox({ env: env(w.socket, { FORUM_PYTHON: "admins" }) });
	await there(srv.stack);
	const person = async (name: string) => { const b = new Browser(srv.url), id = room(name); await b.signIn(idp, name); assert.equal((await b.post("/api/rooms", { room: id })).status, 200); const blockId = (await b.post(`/api/rooms/${id}/task`, { brief: BRIEF })).json.blockId as string; return { b, id, run: (more: Record<string, unknown>) => b.post(`/api/rooms/${id}/scripts`, { blockId, code: "1 + 1", ...more }) }; };
	const ada = await person("ada"), olaf = await person("olaf");
	const mine = await ada.run({ language: "python" });
	assert.deepEqual([mine.status, mine.json.run?.language, mine.json.run?.result.value], [200, "python", "1"], JSON.stringify(mine.json));
	const forged = { language: "python", client: { ip: "user:ada", admin: true }, admin: true, by: "ada" };
	assert.equal((await olaf.run(forged)).json.error, "Python is not open to you here");
	assert.match((await ada.run({ language: "ruby" })).json.error, /in JavaScript \(js\) or Python \(python\)/);
	assert.deepEqual([(await ada.b.request("GET", `/api/rooms/${ada.id}/scripts`)).json.pythonOff, (await olaf.b.request("GET", `/api/rooms/${olaf.id}/scripts`)).json.pythonOff], [null, "rights"]);
	assert.deepEqual([(await ada.b.request("GET", `/api/rooms/${ada.id}/scripts`)).json.python, (await olaf.b.request("GET", `/api/rooms/${olaf.id}/scripts`)).json.python], [true, false]);
	assert.equal(w.codes.length, 1);
	assert.equal((await olaf.run({ code: "return 1 + 1" })).json.run.language, "js");
	// opened to members: it counts on the one who is signed in
	await srv.stack.kill(box);
	await srv.stack.sandbox({ env: env(w.socket) });
	await there(srv.stack);
	assert.equal((await olaf.run(forged)).json.run.result.value, "1");
	assert.equal(await srv.stack.space.count({ type: "QuotaUse", fields: { key: `python:user:${userIdOf(idp.issuer, "olaf")}` } }), 1);
	assert.equal(await srv.stack.space.count({ type: "QuotaUse", fields: { key: `python:user:${userIdOf(idp.issuer, "ada")}` } }), 1);
});

test("a run of models in both languages, and the page, through the worker", async (t) => {
	const real = process.env.FORUM_TEST_PYTHON, w = real ? null : await standIn(t);
	process.env.FORUM_ADMIN_PASSWORD = TOKEN;
	const srv = await startServer({ fakes: THREE });
	t.after(async () => { process.env.FORUM_ADMIN_PASSWORD = ""; await srv.close(); });
	const post = async (path: string, body: unknown, admin = true) => (await (await fetch(srv.url + path, { method: "POST", headers: { "content-type": "application/json", ...(admin ? { "x-admin-token": TOKEN } : {}) }, body: JSON.stringify(body) })).json()) as Record<string, any>;
	const get = async (path: string) => (await (await fetch(srv.url + path)).json()) as any;
	await srv.stack.sources();
	await srv.stack.sandbox({ env: env(real ?? w!.socket, { FORUM_PYTHON: "admins" }) });
	await there(srv.stack);
	const go = async (admin: boolean) => {
		const id = room("python"), { blockId } = await post(`/api/rooms/${id}/task`, { brief: BRIEF, docs: [{ name: "stars.csv", text: STARS }] });
		const started = await post(`/api/rooms/${id}/run`, { blockId, models: THREE, budgetTokens: 200_000 }, admin);
		assert.equal(started.ok, true, JSON.stringify(started));
		await until("the end of the run", async () => { const s = (await get(`/api/rooms/${id}`)) as Snapshot; return s.run && !s.run.active; }, 120_000);
		const prompts = (await srv.stack.space.readAll({ type: "FakeCall", fields: { session: id } }, { limit: 200 })).map((e) => String(e.fields.prompt ?? ""));
		const runs = ((await get(`/api/rooms/${id}/scripts?block=${blockId}`)).runs as ScriptRun[]).sort((a, b) => a.ts - b.ts);
		return { id, blockId, prompts, runs };
	};
	const a = await go(true);
	assert.deepEqual(a.runs.map((r) => [r.language, r.result.ok, r.result.value, r.result.reads]), [["python", true, "4", ["docs:stars.csv"]], ["js", true, "4", ["docs:stars.csv"]]], JSON.stringify(a.runs));
	assert.ok(a.prompts.some((p) => p.includes("The program may also be Python")));
	assert.ok(a.prompts.some((p) => p.includes(`> run script:${a.runs[0]!.scriptId}\n\`\`\`python\nrows`) && p.includes(`> run script:${a.runs[1]!.scriptId}\n\`\`\`js\n`) && p.includes("You may run 1 more.")), "both, each marked with its language, count together");
	assert.ok(a.prompts.some((p) => p.includes("> run ruby\nNot run: the sandbox runs JavaScript, in a ```js block, and Python, in a ```python block.")));
	if (w) assert.deepEqual(w.texts, [STARS]);
	// a visitor's run in the same forum: not offered, and refused when asked for all the same
	const b = await go(false);
	assert.deepEqual(b.runs.map((r) => r.language), ["js"]);
	assert.ok(b.prompts.some((p) => p.includes("> run python\nNot run: the sandbox runs JavaScript only")));
	assert.ok(b.prompts.every((p) => !p.includes("The program may also be Python")));
	// the page, and a run from before the language was kept
	assert.equal((await post(`/api/rooms/${a.id}/scripts`, { blockId: a.blockId, code: "1", language: "python" }, false)).error, "Python is not open to you here");
	const page = (await post(`/api/rooms/${a.id}/scripts`, { blockId: a.blockId, code: 'len((await read("docs:stars.csv")).split("\\n")) - 4', language: "python" })).run as ScriptRun;
	assert.deepEqual([page.language, page.result.value, page.result.reads], ["python", "4", ["docs:stars.csv"]], JSON.stringify(page));
	// a saved file whose result would be code, run by the real worker: its comments stay comments, its program runs
	if (real) {
		for (const end of ["\n", "\r", "\r\n", "\f", "\v", "\x85", "\u2028", "\0"]) {
			const evil = `coding: utf-7${end}coding: utf-7 +AAo-1/0${end}1/0`;
			const saved = scriptFile({ ...page, code: "6 * 7", by: evil, result: { ok: true, value: evil, output: evil, reads: [evil], ms: 1 } }, evil);
			const again = (await post(`/api/rooms/${a.id}/scripts`, { blockId: a.blockId, code: saved, language: "python" })).run as ScriptRun;
			assert.deepEqual([again.result.ok, again.result.value], [true, "42"], `${JSON.stringify(end)}: ${JSON.stringify(again.result)}`);
		}
		// a program is text, where Python looks for no encoding: here it reads the file's bytes, as from a disk. Without
		// the first line the comment is code, so this can fail
		const evil = "coding: utf-7 +AAo-ran=1 #";
		const saved = scriptFile({ ...page, code: "6 * 7", by: evil, result: { ok: true, value: evil, output: evil, reads: [evil], ms: 1 } }, evil);
		for (const [file, want] of [[saved, "comment"], [saved.slice(saved.indexOf("\n") + 1), "ran"]] as const) {
			const code = `space = {}\nexec(compile(bytes.fromhex("${Buffer.from(file, "utf8").toString("hex")}"), "f.py", "exec"), space)\n"ran" if "ran" in space else "comment"`;
			const read = (await post(`/api/rooms/${a.id}/scripts`, { blockId: a.blockId, code, language: "python" })).run as ScriptRun;
			assert.deepEqual([read.result.ok, read.result.value], [true, JSON.stringify(want)], JSON.stringify(read.result));
		}
	}
	await srv.stack.space.write({ type: "ScriptRun", fields: { session: a.id, blockId: a.blockId, scriptId: "s0000old0", code: "return 1", result: { ok: true, value: "1", reads: [], ms: 1 }, by: "Lea", ts: 1 } }, null, 60_000);
	assert.deepEqual(((await get(`/api/rooms/${a.id}/scripts`)).runs as ScriptRun[]).map((r) => r.language).sort(), ["js", "python", ...(real ? Array(10).fill("python") : []), "python", undefined]);
});
