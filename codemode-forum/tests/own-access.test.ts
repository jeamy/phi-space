// Model access of a person's own (docs/forum-byo-keys-plan-2026-11-29.en.md, phases 2 to 4): a person's key serves only
// their own runs and never the operator's, nor the other way round; removing it counts from the next call; nobody sees
// anyone else's access, answers their login or ends it; the key is in no file of the space; nothing comes from the
// environment or the pi CLI's login; calls on persons' access wait in a queue of their own; no web search, 20 rooms.
// pi-ai's Models and the credential files are real; the providers are those of tests/providers.ts.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loginConfig } from "../server/auth.ts";
import { blockedProviders, OWN_PROVIDERS, refuseToken } from "../server/own-access.ts";
import { accessOfPerson, bookedOn, callType, payerOf, seeingModels } from "../server/payer.ts";
import { ownRunMs, ownRuns, takePlace } from "../server/places.ts";
import { RoomLocked } from "../server/sealed-space.ts";
import { startSpaceRun } from "../server/run.ts";
import { researchOn } from "../server/research.ts";
import { createRoom, MAX_ROOMS } from "../server/rooms.ts";
import { checkDocs, SOURCE_LIMITS } from "../server/sources.ts";
import { spentToday } from "../server/models.ts";
import { fileCredentialStore, fileModels } from "../../spaces/agent/src/live-models.ts";
import { startServer, startStack, type Stack } from "./stack.ts";
import { startDevIdp, type DevIdp } from "./support/dev-idp.ts";
import { Browser, ORIGIN } from "./support/browser.ts";

// the pages below ask more often than a person's browser
process.env.FORUM_REQ_PER_MIN = "10000";

const FAKES = ["fake/alpha", "fake/beta", "fake/gamma"];
const until = async <T>(what: string, fn: () => Promise<T | undefined | null | false>, ms = 30_000): Promise<T> => {
	const end = Date.now() + ms;
	for (;;) {
		const v = await fn();
		if (v) return v;
		if (Date.now() > end) throw new Error(`waited in vain for ${what}`);
		await new Promise((r) => setTimeout(r, 150));
	}
};
type Srv = Awaited<ReturnType<typeof startServer>>;
type Ctx = { root: string; stack: Stack; idp: DevIdp; srv: Srv; people: string; keylog: string; person: (name: string) => Promise<{ b: Browser; id: string }> };
async function setUp(o: { fakes?: boolean; agents?: boolean; env?: Record<string, string> } = {}): Promise<Ctx> {
	const root = mkdtempSync(join(tmpdir(), "forum-own-")), authFile = join(root, "auth", "credentials.json"), keylog = join(root, "keys.log");
	const stack = await startStack({ dbPath: join(root, "space.sqlite"), model: false, agents: o.agents ?? false });
	if (o.agents) await stack.checker();
	await stack.model({ fakes: o.fakes ?? false, providers: true, authFile, env: { FORUM_LLM: "1", FORUM_MODELS: "", FORUM_TEST_KEYLOG: keylog, ...(o.env ?? {}) } });
	const idp = await startDevIdp({ clients: [{ clientId: "forum-test", clientSecret: "s3cret", redirectUris: [`${ORIGIN}/auth/callback`] }] });
	const srv = await startServer({ stack, login: loginConfig({ FORUM_LOGIN: "oidc", FORUM_PUBLIC_ORIGIN: ORIGIN, FORUM_OIDC_ISSUER: idp.issuer, FORUM_OIDC_CLIENT_ID: "forum-test", FORUM_OIDC_CLIENT_SECRET: "s3cret", FORUM_ADMINS: `${idp.issuer} ada` }) });
	const person = async (name: string) => { const b = new Browser(srv.url); await b.signIn(idp, name); return { b, id: (await b.request("GET", "/api/me")).json.user.id as string }; };
	return { root, stack, idp, srv, people: join(root, "auth", "people"), keylog, person };
}
const tearDown = async (c: Ctx) => { await c.srv.close(); await c.idp.close(); await c.stack.close(); rmSync(c.root, { recursive: true, force: true }); };
const access = async (b: Browser) => (await b.request("GET", "/api/me/access")).json;
const procOf = (b: Browser) => until("a model process", async () => (await access(b)).procs[0]?.procId as string | undefined);
const job = async (b: Browser, provider: string, kind: string) => b.post("/api/me/access/job", { procId: await procOf(b), provider, kind });
const loginOf = async (b: Browser, loginId: string) => ((await access(b)).logins as any[]).find((l) => l.loginId === loginId);
const question = (b: Browser, loginId: string, n: number) => until(`question ${n + 1}`, async () => ((await loginOf(b, loginId))?.prompts ?? []).filter((p: any) => p.prompt)[n]);
/** Enters a key; how the login ended. */
async function enter(b: Browser, provider: "fake" | "forum-test", key: string): Promise<any> {
	const r = await job(b, provider, "login");
	assert.equal(r.status, 200, r.body);
	const loginId = r.json.jobId as string;
	for (const [i, value] of (provider === "fake" ? [key] : ["eu", "team", key]).entries()) {
		const q = await question(b, loginId, i);
		assert.equal((await b.post("/api/me/access/answer", { loginId, promptId: q.promptId, value })).status, 200);
	}
	return until("the login's end", async () => { const l = await loginOf(b, loginId); return l && l.state !== "running" && l; });
}
const resultOf = (b: Browser, jobId: string) => until("the job's result", async () => ((await access(b)).results as any[]).find((x) => x.jobId === jobId));
const room = async (b: Browser, name: string) => {
	assert.equal((await b.post("/api/rooms", { room: name })).status, 200);
	return (await b.post(`/api/rooms/${name}/task`, { brief: "Plan an app that shows the starry sky at a time and place." })).json.blockId as string;
};

test("whose access pays: only a signed-in person who is not an administrator pays with their own", () => {
	const person = { ip: "user:u1", admin: false };
	assert.equal(payerOf(person), "u1");
	for (const c of [undefined, { ip: "user:u1", admin: true }, { ip: "10.0.0.1", admin: false }]) assert.equal(payerOf(c), null);
	assert.deepEqual([callType({ client: person }), callType({}), bookedOn(person), bookedOn({ ip: "10.0.0.1", admin: false }), bookedOn(undefined)], ["OwnCall", "LlmCall", "own:u1", "10.0.0.1", "local"]);
});

test("a person's store: nothing from the pi CLI's login, the environment or another provider; what another store removed stays gone", async () => {
	const root = mkdtempSync(join(tmpdir(), "forum-own-store-")), was = process.env.OPENAI_API_KEY;
	try {
		writeFileSync(join(root, "auth.json"), JSON.stringify({ openai: { type: "api_key", key: "sk-operator" } }));
		process.env.OPENAI_API_KEY = "sk-operator-env";
		const file = join(root, "people", "x.json"), o = { seedFrom: null, reread: true, ambient: false, only: Object.keys(OWN_PROVIDERS) };
		const models = fileModels(file, o);
		assert.equal(existsSync(file), false, "made by the first key only");
		assert.equal(await models.checkAuth("openai"), undefined);
		assert.equal((await models.getAvailable()).length, 0);
		assert.deepEqual(models.getProviders().map((p) => p.id).sort(), Object.keys(OWN_PROVIDERS).sort());
		assert.ok(await fileModels(join(root, "other.json"), { seedFrom: null }).checkAuth("openai"), "the operator's still finds the variable: this test can fail");
		// two stores on one file: a key one removes while the other is still entering another does not come back
		const a = fileCredentialStore(file, o), b = fileCredentialStore(file, o);
		await a.modify("openai", async () => ({ type: "api_key", key: "sk-1" }));
		assert.ok(await models.checkAuth("openai"));
		assert.equal(statSync(file).mode & 0o777, 0o600);
		await b.modify("google", async () => { await a.delete("openai"); return { type: "api_key", key: "g-1" }; });
		assert.deepEqual(Object.keys(JSON.parse(readFileSync(file, "utf8"))), ["google"]);
		assert.equal(await models.checkAuth("openai"), undefined, "gone at the next look");
	} finally { if (was === undefined) delete process.env.OPENAI_API_KEY; else process.env.OPENAI_API_KEY = was; rmSync(root, { recursive: true, force: true }); }
});

test("a variable an SDK reads by itself keeps its providers from persons; a subscription's token is no key", () => {
	assert.deepEqual(blockedProviders({}), {});
	assert.deepEqual(Object.keys(blockedProviders({ OPENAI_ORG_ID: "org" })).sort(), ["deepseek", "groq", "openai", "openrouter", "xai"]);
	assert.deepEqual(blockedProviders({ GOOGLE_GENAI_USE_VERTEXAI: "true" }), { google: ["GOOGLE_GENAI_USE_VERTEXAI"] });
	assert.deepEqual(Object.keys(blockedProviders({ ANTHROPIC_CUSTOM_HEADERS: "x: y" })).sort(), ["anthropic", "openrouter"]);
	assert.throws(() => refuseToken("sk-ant-oat01-abc"), /not an API key/);
	refuseToken("sk-ant-api03-abc");
});

test("keys of two people: each call goes out with its own, nobody sees or touches another's, and the space holds none", async () => {
	const c = await setUp({ env: { OPENAI_API_KEY: "sk-operator-env", ANTHROPIC_CUSTOM_HEADERS: "x-operator: yes" } });
	try {
		const nora = await c.person("nora"), olaf = await c.person("olaf"), ada = await c.person("ada");
		const offered = await until("the providers", async () => { const p = (await access(nora.b)).procs[0]; return p && (p.providers as any[]); });
		const ids = offered.map((x: any) => x.id);
		assert.ok(ids.includes("openai") && !ids.includes("anthropic") && !ids.includes("openrouter") && !ids.includes("amazon-bedrock"), ids.join(" "));
		assert.ok(offered.every((x: any) => x.state === null && x.oauth === null), "the operator's variable is no access of hers, and there is no sign-in");
		assert.equal((await job(nora.b, "anthropic", "login")).status, 400);
		assert.equal((await job(nora.b, "fake", "reach")).status, 400);

		// while nora enters her key, olaf and the administrator neither see it, nor answer, nor end it
		const loginId = (await job(nora.b, "forum-test", "login")).json.jobId as string, q = await question(nora.b, loginId, 0);
		assert.equal(((await access(olaf.b)).logins as any[]).length, 0);
		assert.equal(((await ada.b.request("GET", "/api/admin/providers")).json.logins as any[]).length, 0);
		assert.equal((await olaf.b.post("/api/me/access/answer", { loginId, promptId: q.promptId, value: "eu" })).status, 400);
		assert.equal((await ada.b.post("/api/admin/providers/answer", { loginId, promptId: q.promptId, value: "eu" })).status, 400);
		await olaf.b.post("/api/me/access/cancel", { loginId });
		await ada.b.post("/api/admin/providers/cancel", { loginId });
		assert.match((await job(nora.b, "fake", "login")).json.error, /already/, "one at a time");
		assert.equal((await loginOf(nora.b, loginId)).state, "running");
		await nora.b.post("/api/me/access/cancel", { loginId });
		assert.equal((await until("the end", async () => { const l = await loginOf(nora.b, loginId); return l && l.state !== "running" && l; })).state, "failed");

		// a wrong key is not quoted back; a right one counts for its owner alone
		const bad = await enter(nora.b, "forum-test", "wrong-key-of-nora");
		assert.deepEqual([bad.state, String(bad.error).includes("wrong-key")], ["failed", false]);
		assert.match((await enter(nora.b, "fake", "sk-ant-oat01-token")).error, /not an API key/);
		assert.equal((await enter(nora.b, "forum-test", "sk-test-NORA-SECRET")).state, "done");
		assert.equal((await access(olaf.b)).models.length, 0);
		assert.equal((await job(olaf.b, "forum-test", "test")).status, 400);
		assert.equal((await enter(olaf.b, "forum-test", "sk-test-OLAF-SECRET")).state, "done");
		const operator = ((await ada.b.request("GET", "/api/admin/providers")).json.procs as any[]).flatMap((p) => p.providers).find((x) => x.id === "forum-test");
		assert.equal(operator.state, null, "the operator has no access by it");
		for (const [who, key] of [[nora, "sk-test-NORA-SECRET"], [olaf, "sk-test-OLAF-SECRET"]] as const) {
			const before = existsSync(c.keylog) ? readFileSync(c.keylog, "utf8").length : 0;
			const r = await resultOf(who.b, (await job(who.b, "forum-test", "test")).json.jobId);
			assert.equal(r.ok, true, r.error);
			assert.deepEqual(readFileSync(c.keylog, "utf8").slice(before).trim().split("\n").map((l) => l.split(" ")[1]), [key]);
		}
		// a file each, mode 600, named by the person's ID; the key's bytes are nowhere in the space's files
		assert.deepEqual(readdirSync(c.people).sort(), [`${nora.id}.json`, `${olaf.id}.json`].sort());
		for (const f of readdirSync(c.people)) assert.equal(statSync(join(c.people, f)).mode & 0o777, 0o600);
		for (const f of readdirSync(c.root).filter((x) => x.startsWith("space.sqlite"))) {
			const bytes = readFileSync(join(c.root, f));
			for (const secret of ["NORA-SECRET", "OLAF-SECRET", "wrong-key-of-nora", "sk-ant-oat01-token"]) assert.ok(!bytes.includes(secret), `${f} has ${secret}`);
		}
		// removed: gone for her, still there for him
		const gone = await resultOf(nora.b, (await job(nora.b, "forum-test", "logout")).json.jobId);
		assert.equal(gone.ok, true);
		assert.deepEqual([(await access(nora.b)).models.length, (await access(olaf.b)).models.length], [0, 2]);
		assert.equal((await job(nora.b, "forum-test", "test")).status, 400);
	} finally { await tearDown(c); }
});

test("a run on the starter's own access: a member's run books to the member, never to the operator's allowance", async () => {
	const c = await setUp({ fakes: true, agents: true });
	try {
		const nora = await c.person("nora"), olaf = await c.person("olaf"), ada = await c.person("ada");
		const blockId = await room(nora.b, "roll-own");
		assert.equal((await nora.b.post("/api/rooms/roll-own/access", { userId: olaf.id, role: "member" })).status, 200);
		const body = { blockId, models: FAKES, budgetTokens: 100_000, way: "turns", rounds: 0 };
		assert.equal((await nora.b.post("/api/rooms/roll-own/run", body)).status, 403, "no access of her own");
		assert.equal((await enter(olaf.b, "fake", "sk-fake-olaf")).state, "done");
		assert.equal((await nora.b.post("/api/rooms/roll-own/run", body)).status, 403, "a member's key is not hers, in her own room either");
		// he chooses among what he reaches; before that nothing is offered, and the list is his alone
		assert.deepEqual((await olaf.b.request("GET", "/api/models")).json.models, []);
		assert.match((await olaf.b.post("/api/rooms/roll-own/run", body)).json.error, /Model not available/);
		assert.equal((await olaf.b.post("/api/me/access/models", { models: ["fake/none"] })).status, 400);
		assert.equal((await olaf.b.post("/api/me/access/models", { models: FAKES })).status, 200);
		const his = (await olaf.b.request("GET", "/api/models")).json, hers = (await nora.b.request("GET", "/api/models")).json, operators = (await ada.b.request("GET", "/api/models")).json;
		assert.deepEqual([his.own, his.models.map((m: any) => m.label)], [true, FAKES]);
		assert.deepEqual([hers.own, hers.models], [true, []]);
		assert.deepEqual([operators.own, operators.models.length], [undefined, 4]);
		// his checks are his: the operator's of the same model are others
		assert.equal((await olaf.b.post("/api/rooms/roll-own/check", { models: ["fake/alpha"] })).json.results[0].ok, true);
		assert.equal((await olaf.b.post("/api/rooms/roll-own/check", { models: ["fake/alpha"], cached: true })).json.results.length, 1);
		await room(ada.b, "roll-ada");
		assert.equal((await ada.b.post("/api/rooms/roll-ada/check", { models: ["fake/alpha"], cached: true })).json.results.length, 0);
		// pictures follow what he reaches, not his choice nor the operator's list
		const client = { ip: `user:${olaf.id}`, admin: false };
		assert.deepEqual([...(await seeingModels(c.stack.space, client))], ["fake/alpha"]);
		assert.equal((await seeingModels(c.stack.space, { ip: `user:${nora.id}`, admin: false })).size, 0);

		const started = await olaf.b.post("/api/rooms/roll-own/run", body);
		assert.equal(started.status, 200, started.body);
		// the agents of the run are its own pool's, and one run of a person goes at a time
		assert.equal(await c.stack.space.count({ type: "AgentSlot" }), 0);
		assert.equal(await c.stack.space.count({ type: "OwnRunOf", fields: { owner: olaf.id } }), 1);
		await until("the run's end", async () => { const r = (await olaf.b.request("GET", "/api/rooms/roll-own")).json.run; return r && !r.active && r.phase === "done"; }, 90_000);
		const spends = (await c.stack.space.readAll({ type: "Spend", fields: { session: "roll-own" } }, { limit: 200 })).map((e) => e.fields as any);
		assert.ok(spends.length > 4, String(spends.length));
		assert.deepEqual([...new Set(spends.map((x) => `${x.ip} ${x.admin}`))], [`own:${olaf.id} false`]);
		assert.equal(await spentToday(c.stack.space, client.ip), 0, "the operator's allowance of the day is untouched");
		assert.equal(await c.stack.space.count({ type: "QuotaUse", fields: { key: "llm" } }), 0);
		assert.equal(await c.stack.space.count({ type: "QuotaUse", fields: { key: `llm:${olaf.id}` } }), spends.length);
	} finally { await tearDown(c); }
});

test("the model process: the queue must fit the payer, a removed key counts at the next call, a full minute holds up its person alone", async () => {
	const c = await setUp({ fakes: true, env: { FORUM_OWN_PER_MIN: "2", FORUM_OWN_STORE_MIB: "1" } });
	try {
		const nora = await c.person("nora"), olaf = await c.person("olaf");
		await enter(nora.b, "fake", "sk-fake-nora");
		await enter(olaf.b, "fake", "sk-fake-olaf");
		await room(nora.b, "roll-queue");
		let n = 0;
		const ask = async (type: string, client: unknown, more: Record<string, unknown> = {}) => {
			const callId = `c${n++}`;
			await c.stack.space.write({ type, fields: { callId, session: "roll-queue", kind: "ping", agent: 0, model: "fake/alpha", lang: "en", ...(client ? { client } : {}), ...more, ts: Date.now() } as never }, null, 120_000);
			return callId;
		};
		const answer = async (callId: string, ms = 30_000) => (await c.stack.space.take({ type: "LlmResult", fields: { callId } }, ms))?.fields as { ok: boolean; error?: string } | undefined;
		const her = { ip: `user:${nora.id}`, admin: false }, him = { ip: `user:${olaf.id}`, admin: false };
		assert.match((await answer(await ask("LlmCall", her)))!.error!, /for its administrators/);
		for (const wrong of [null, { ...her, admin: true }]) assert.match((await answer(await ask("OwnCall", wrong)))!.error!, /nobody whose access/);
		assert.match((await answer(await ask("OwnCall", { ip: "user:../../credentials", admin: false })))!.error!, /No such person/);
		// begin in a fresh minute, so the two calls below are counted in one
		const left = 60_000 - (Date.now() % 60_000);
		if (left < 20_000) await new Promise((r) => setTimeout(r, left + 200));
		for (let i = 0; i < 2; i++) { const r = await answer(await ask("OwnCall", her)); assert.equal(r?.ok, true, String(r?.error)); }
		const waits = await Promise.all(Array.from({ length: 8 }, () => ask("OwnCall", her)));
		// more of her calls wait than there are workers, and his and the operator's are answered all the same
		assert.equal((await answer(await ask("OwnCall", him), 8_000))?.ok, true);
		assert.equal((await answer(await ask("LlmCall", { ip: "user:x", admin: true }), 8_000))?.ok, true);
		assert.equal(await c.stack.space.count({ type: "LlmResult" }), 0, "hers still wait");
		for (const callId of waits) await c.stack.space.take({ type: "OwnCall", fields: { callId } }, 2_000);
		// in a room whose owner's storage is full no call is made and nothing booked (storage.ts; 1 MiB in this test)
		const booked = () => c.stack.space.count({ type: "Spend", fields: { ip: `own:${olaf.id}` } }), once = await booked();
		await createRoom(c.stack.space, "full", "owner-full");
		for (let i = 0; i < 27; i++) await c.stack.space.write({ type: "Note", fields: { session: "full", i, text: "x".repeat(40_000) } }, null, 600_000);
		assert.match((await answer(await ask("OwnCall", him, { store: "owner-full" })))!.error!, /storage of this room's owner is full/);
		assert.equal(await booked(), once);
		// his key removed: his next call is refused, and nothing is booked for it
		const ip = `own:${olaf.id}`, before = await c.stack.space.count({ type: "Spend", fields: { ip } });
		await resultOf(olaf.b, (await job(olaf.b, "fake", "logout")).json.jobId);
		assert.match((await answer(await ask("OwnCall", him)))!.error!, /no model access of your own/);
		assert.equal(await c.stack.space.count({ type: "Spend", fields: { ip } }), before);
		assert.deepEqual(await accessOfPerson(c.stack.space, olaf.id), { providers: [], models: [] });
	} finally { await tearDown(c); }
});

test("other costs: no web search in a run on a person's own access, at most 20 rooms of one's own", async () => {
	const stack = await startStack({ agents: false, model: false });
	try {
		const { space } = stack;
		await space.write({ type: "ForumAdmin", fields: { key: "research", on: true, ts: Date.now() } }, null, 60_000);
		await space.write({ type: "ForumSetting", fields: { key: "room:sky", value: { research: true }, by: "test", ts: Date.now() } as never }, null, 60_000);
		assert.deepEqual([await researchOn(space, "sky", undefined), await researchOn(space, "sky", { ip: "user:u1", admin: true }), await researchOn(space, "sky", { ip: "user:u1", admin: false })], [true, true, false]);
		// the sources process refuses it too, whatever a model asks for
		await stack.sources({ env: { FORUM_TEST: "1", FORUM_TEST_SEARCH_MODULE: "tests/search-fake.ts" } });
		const ask = async (requestId: string, client: unknown) => {
			await space.write({ type: "SourceRequest", fields: { requestId, session: "sky", blockId: "b1", op: "call", sourceId: "s1", call: { op: "web", query: "stars", client }, ts: Date.now() } as never }, null, 60_000);
			return String(((await space.take({ type: "SourceResult", fields: { requestId } }, 20_000))!.fields as any).text);
		};
		assert.match(await ask("r1", { ip: "user:u1", admin: false }), /not available in this run/);
		assert.equal(await space.count({ type: "QuotaUse", fields: { key: "search" } }), 0);
		assert.doesNotMatch(await ask("r2", { ip: "user:u1", admin: true }), /not available|switched off/);
		// the limit of rooms at its edge, also for rooms made at the same moment
		for (let i = 0; i < MAX_ROOMS - 1; i++) await createRoom(space, `room-${i}`, "owner-a", MAX_ROOMS);
		await Promise.allSettled(["x", "y", "z"].map((n) => createRoom(space, `same-${n}`, "owner-a", MAX_ROOMS)));
		assert.ok((await space.count({ type: "RoomAccess", fields: { owner: "owner-a" } })) <= MAX_ROOMS);
		while ((await space.count({ type: "RoomAccess", fields: { owner: "owner-a" } })) < MAX_ROOMS) await createRoom(space, "last", "owner-a", MAX_ROOMS);
		await assert.rejects(createRoom(space, "one-more", "owner-a", MAX_ROOMS), /20 rooms already/);
		assert.equal(await space.count({ type: "RoomAccess", fields: { session: "one-more" } }), 0);
		await createRoom(space, "one-more", "owner-a");
		await createRoom(space, "of-b", "owner-b", MAX_ROOMS);
	} finally { await stack.close(); }
});

test("places: one run of a person, as many as there are places, and a run that is gone frees its place", async () => {
	const stack = await startStack({ agents: false, model: false });
	try {
		const { space } = stack;
		const start = async (owner: string, session: string) => {
			const t = await space.createTransaction(30_000);
			try {
				await takePlace(space, t.id, 600_000, { owner, session, runId: `r${session}` });
				await space.write({ type: "ForumRun", fields: { session, runId: `r${session}`, params: { startedAt: Date.now() }, ts: Date.now() } as never }, t.id, 600_000, { unique: ["session"] });
				await space.commit(t.id);
			} catch (e) { await space.abort(t.id); throw e; }
		};
		await start("p0", "s0");
		await assert.rejects(start("p0", "s0b"), /one at a time/);
		// started at the same moment: exactly as many as there are places
		const got = await Promise.allSettled(Array.from({ length: ownRuns() + 2 }, (_, i) => start(`q${i}`, `t${i}`)));
		assert.equal(got.filter((x) => x.status === "fulfilled").length, ownRuns() - 1, JSON.stringify(got.map((x) => (x.status === "rejected" ? String(x.reason) : "ok"))));
		await assert.rejects(start("late", "late"), /places .* are taken/);
		assert.equal(await space.count({ type: "OwnRunOf", fields: { owner: "late" } }), 0, "a refused start leaves nothing");
		assert.ok(await space.take({ type: "ForumRun", fields: { session: "s0" } }, 1000));
		await start("late", "late");
		assert.equal(await space.count({ type: "OwnPlace" }), ownRuns());
	} finally { await stack.close(); }
});

test("a run over its time is ended by the next start, in a closed encrypted room too: place and slots come free together", async () => {
	const stack = await startStack({ agents: false, model: false });
	try {
		const { space } = stack, models = ["f/a", "f/b", "f/c"];
		// as in a closed room: a line of the room cannot be sealed
		const closed = new Proxy(space, { get(t, k) {
			if (k === "write") return async (e: { type: string; fields: { session: string } }, ...rest: unknown[]) => { if (e.type === "ForumLine") throw new RoomLocked(e.fields.session); return (t.write as (...a: unknown[]) => unknown)(e, ...rest); };
			const v = (t as never as Record<PropertyKey, unknown>)[k];
			return typeof v === "function" ? v.bind(t) : v;
		} }) as typeof space;
		const start = async (owner: string, session: string, startedAt: number) => {
			const t = await space.createTransaction(30_000), runId = `r${session}`;
			try {
				await takePlace(closed, t.id, 600_000, { owner, session, runId });
				await startSpaceRun(space, t.id, 600_000, { session, params: { runId, blockId: "b", table: "A", both: true, rounds: 1, startedAt, models, perModel: 1, aliases: {}, budget: { tokens: 1000 }, client: { ip: `user:${owner}`, admin: false } } as never });
				await space.commit(t.id);
			} catch (e) { await space.abort(t.id); throw e; }
		};
		const now = Date.now();
		await start("young", "young", now - ownRunMs() + 60_000);
		await start("old", "old", now - ownRunMs() - 1000);
		assert.equal(await space.count({ type: "OwnSlot", fields: { session: "old" } }), 6);
		await start("next", "next", now);
		for (const type of ["ForumRun", "TableRun", "OwnSlot", "WorkItem", "OwnPlace", "OwnRunOf"]) assert.equal(await space.count({ type, fields: { session: "old" } }), 0, type);
		assert.equal(await space.count({ type: "ForumRunDone", fields: { session: "old" } }), 1);
		assert.equal(await space.count({ type: "OwnSlot", fields: { session: "young" } }), 6, "one within its time goes on");
		assert.equal(await space.count({ type: "OwnPlace" }), 2);
	} finally { await stack.close(); }
});

test("uploaded documents at their edge: the last byte and the last document that fit, and one more", () => {
	const text = (n: number) => "x".repeat(n), doc = (i: number, n: number) => ({ name: `d${i}.txt`, text: text(n) });
	const per = Math.floor(SOURCE_LIMITS.docsBytes / SOURCE_LIMITS.docs), full = Array.from({ length: SOURCE_LIMITS.docs }, (_, i) => doc(i, per));
	const fits = checkDocs(full);
	assert.equal(fits.length, SOURCE_LIMITS.docs);
	assert.throws(() => checkDocs([...full.slice(1), doc(0, per + 1)]), /bytes together/);
	assert.throws(() => checkDocs(Array.from({ length: SOURCE_LIMITS.docs + 1 }, (_, i) => doc(i, 1))), /at most|10/);
});

test("creating an account: offered only with FORUM_REGISTER=1, then the same login with prompt=create", async () => {
	const c = await setUp({});
	const was = process.env.FORUM_REGISTER;
	try {
		const b = new Browser(c.srv.url);
		const start = async () => new URL(String((await b.request("GET", "/auth/login?create=1")).headers.location)).searchParams;
		delete process.env.FORUM_REGISTER;
		assert.equal((await b.request("GET", "/api/me")).json.register, undefined);
		assert.equal((await start()).get("prompt"), null);
		process.env.FORUM_REGISTER = "1";
		assert.equal((await b.request("GET", "/api/me")).json.register, true);
		const q = await start();
		assert.deepEqual([q.get("prompt"), q.get("code_challenge_method"), !!q.get("state") && !!q.get("nonce")], ["create", "S256", true]);
		assert.equal(new URL(String((await b.request("GET", "/auth/login")).headers.location)).searchParams.get("prompt"), null);
	} finally { if (was === undefined) delete process.env.FORUM_REGISTER; else process.env.FORUM_REGISTER = was; await tearDown(c); }
});
