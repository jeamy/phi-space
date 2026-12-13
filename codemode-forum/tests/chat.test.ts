// A person's chat with a model (server/chat.ts, server/chat-prompt.ts; docs/forum-chat-plan-2026-12-04.en.md, phase 1)
// with the fake models of tests/fakes.ts (chatTeam): no chat without a model of one's own; a greeting; a tool through
// the fixed form, as the person with their role, booked on their own access; a section written against a stale
// revision and then the right one, carrying "<person> via <model>"; a run only proposed, decided once; the step cap; a
// request that cannot be read; a viewer's chat that cannot write; someone else's chat that does not exist.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { writeVersion } from "../server/plandoc.ts";
import { loginConfig } from "../server/auth.ts";
import { CHAT } from "../server/chat-prompt.ts";
import { startServer, startStack } from "./stack.ts";
import { startDevIdp } from "./support/dev-idp.ts";
import { Browser, ORIGIN } from "./support/browser.ts";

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

test("a chat with a model of one's own: tools as the person, a run only proposed, the step cap", { skip: process.env.FORUM_TEST_ENCRYPT === "1" ? "every room is encrypted there, and the chat reads none" : false }, async () => {
	const root = mkdtempSync(join(tmpdir(), "forum-chat-"));
	const stack = await startStack({ dbPath: join(root, "space.sqlite"), model: false, agents: false });
	await stack.model({ fakes: true, providers: true, authFile: join(root, "auth", "credentials.json"), env: { FORUM_LLM: "1", FORUM_MODELS: "", FORUM_OWN_PER_MIN: "1000" } });
	const idp = await startDevIdp({ clients: [{ clientId: "forum-test", clientSecret: "s3cret", redirectUris: [`${ORIGIN}/auth/callback`] }] });
	const srv = await startServer({ stack, login: loginConfig({ FORUM_LOGIN: "oidc", FORUM_PUBLIC_ORIGIN: ORIGIN, FORUM_OIDC_ISSUER: idp.issuer, FORUM_OIDC_CLIENT_ID: "forum-test", FORUM_OIDC_CLIENT_SECRET: "s3cret", FORUM_ADMINS: `${idp.issuer} ada` }), mcp: null });
	const person = async (name: string) => { const b = new Browser(srv.url); await b.signIn(idp, name); const me = (await b.request("GET", "/api/me")).json.user; return { b, id: me.id as string, name: me.name as string }; };
	const ownKey = async (b: Browser, key: string) => {
		const procId = await until("a model process", async () => (await b.request("GET", "/api/me/access")).json.procs[0]?.procId as string | undefined);
		const job = await b.post("/api/me/access/job", { procId, provider: "fake", kind: "login" });
		assert.equal(job.status, 200, job.body);
		const q = await until("the key's question", async () => ((await b.request("GET", "/api/me/access")).json.logins as any[]).find((l) => l.loginId === job.json.jobId)?.prompts?.find((p: any) => p.prompt));
		assert.equal((await b.post("/api/me/access/answer", { loginId: job.json.jobId, promptId: q.promptId, value: key })).status, 200);
		await until("the person's published models", async () => {
			const view = (await b.request("GET", "/api/me/access")).json;
			return FAKES.every(label => view.models.some((m: { label: string }) => m.label === label));
		});
		assert.equal((await b.post("/api/me/access/models", { models: FAKES })).status, 200);
	};
	/** Sends a message and waits until the model is done with it; the turns after the message. */
	const ask = async (b: Browser, text: string, chatId?: string) => {
		const s = await b.post("/api/chat/send", { ...(chatId ? { chatId } : {}), model: "fake/alpha", access: "own", text, lang: "en" });
		assert.equal(s.status, 200, s.body);
		const id = s.json.chatId as string;
		const view = await until("the answer", async () => { const v = (await b.request("GET", `/api/chat/${id}`)).json; return v.busy ? null : v; });
		const turns = view.turns as any[];
		const from = turns.map((t) => t.role).lastIndexOf("person");
		return { chatId: id, turns: turns.slice(from + 1), all: turns };
	};
	try {
		const olaf = await person("olaf");
		// no model of his own yet: nothing to choose, nothing sent
		assert.deepEqual((await olaf.b.request("GET", "/api/chat")).json.models, []);
		const none = await olaf.b.post("/api/chat/send", { model: "fake/alpha", access: "own", text: "hello" });
		assert.equal(none.status, 400);
		assert.match(none.json.error, /My model access/);
		assert.equal((await olaf.b.post("/api/chat/send", { model: "fake/alpha", access: "forum", text: "hello" })).status, 403, "the installation's models are for administrators");
		await ownKey(olaf.b, "sk-fake-olaf");
		assert.deepEqual(((await olaf.b.request("GET", "/api/chat")).json.models as any[]).map((m) => [m.label, m.access]), FAKES.map((m) => [m, "own"]));

		// a greeting
		const hi = await ask(olaf.b, "hello");
		assert.deepEqual(hi.turns.map((t: any) => [t.role, t.text]), [["model", "Hello from fake/alpha."]]);
		const chats = (await olaf.b.request("GET", "/api/chat")).json.chats as any[];
		assert.deepEqual(chats.map((x) => [x.chatId, x.title, x.model]), [[hi.chatId, "hello", "fake/alpha"]]);
		// booked on his own access, as a chat call
		await until("the spend", async () => (await stack.space.readAll({ type: "Spend", fields: { ip: `own:${olaf.id}`, kind: "chat" } })).length > 0);

		// a room with a document; the model reads it through the tool
		assert.equal((await olaf.b.post("/api/rooms", { room: "talk" })).status, 200);
		const task = (await olaf.b.post("/api/rooms/talk/task", { brief: "Plan a small app that shows the moon phase." })).json.blockId as string;
		const tx = await stack.space.createTransaction(30_000);
		await writeVersion(stack.space, tx.id, 600_000, { session: "talk", blockId: task, table: "A" }, { author: "M1", model: "fake/beta" }, { changes: [{ title: "Goal", text: "Show the moon phase." }, { title: "Steps", text: "Compute it." }] });
		await stack.space.commit(tx.id);
		const read = await ask(olaf.b, `read talk ${task}`, hi.chatId);
		assert.deepEqual(read.turns.map((t: any) => [t.role, t.tool ?? ""]), [["call", "forum_result"], ["result", "forum_result"], ["model", ""]]);
		assert.equal(read.turns[1].ok, true);
		const goal = JSON.parse(read.turns[1].text.split("\n").pop()).sections[0];
		assert.equal(goal.title, "Goal");
		assert.match(read.turns[2].text, /^Done: /);

		// a section against a revision that is not the newest: nothing written; then against the right one
		const stale = await ask(olaf.b, `write talk ${task} ${goal.sectionId} ${goal.rev + 5} By the chat.`, hi.chatId);
		assert.match(stale.turns[1].text, /"written":false/);
		const wrote = await ask(olaf.b, `write talk ${task} ${goal.sectionId} ${goal.rev} By the chat.`, hi.chatId);
		assert.match(wrote.turns[1].text, /"written":true/, wrote.turns[1].text);
		const again = await ask(olaf.b, `read talk ${task}`, hi.chatId);
		const now = JSON.parse(again.turns[1].text.split("\n").pop()).sections[0];
		assert.deepEqual([now.text, now.author], ["By the chat.", `${olaf.name} via alpha`]);

		// a run is only proposed; the person decides once
		const runs = await stack.space.count({ type: "ForumRun" });
		const start = await ask(olaf.b, `start talk ${task}`, hi.chatId);
		const prop = start.turns.find((t: any) => t.role === "proposal");
		assert.ok(prop, JSON.stringify(start.turns));
		assert.equal(prop.state, "open");
		assert.equal(await stack.space.count({ type: "ForumRun" }), runs, "no run started");
		assert.equal((await olaf.b.post(`/api/chat/${hi.chatId}/decide`, { seq: prop.seq, state: "discarded" })).status, 200);
		assert.equal((await olaf.b.post(`/api/chat/${hi.chatId}/decide`, { seq: prop.seq, state: "started" })).status, 409);

		// tools until no more are allowed; then the model must answer
		const loop = await ask(olaf.b, "loop", hi.chatId);
		assert.equal(loop.turns.filter((t: any) => t.role === "call").length, CHAT.steps);
		assert.deepEqual([loop.turns.at(-1).role, loop.turns.at(-1).text], ["model", "Enough tools."]);
		// a request that cannot be read comes back to the model
		const bad = await ask(olaf.b, "bad", hi.chatId);
		assert.equal(bad.turns[0].role, "result");
		assert.match(bad.turns[0].text, /could not be read/);

		// a stop ends the wait for an answer at once: the chat is free again
		const held = await olaf.b.post("/api/chat/send", { chatId: hi.chatId, model: "fake/alpha", access: "own", text: "hold", lang: "en" });
		assert.equal(held.status, 200, held.body);
		await new Promise((r) => setTimeout(r, 800));
		assert.equal((await olaf.b.post(`/api/chat/${hi.chatId}/decide`, { seq: prop.seq, state: "discarded" })).status, 409, "no decision while the model works");
		const t0 = Date.now();
		assert.equal((await olaf.b.post(`/api/chat/${hi.chatId}/stop`, {})).status, 200);
		const stopped = await until("the stop", async () => { const v = (await olaf.b.request("GET", `/api/chat/${hi.chatId}`)).json; return v.busy ? null : v; }, 4_000);
		assert.ok(Date.now() - t0 < 4_000);
		assert.deepEqual([stopped.turns.at(-1).role, stopped.turns.at(-1).text], ["error", "Stopped."]);
		assert.deepEqual((await ask(olaf.b, "hello", hi.chatId)).turns.map((t: any) => t.text), ["Hello from fake/alpha."]);

		// what a chat holds counts against the person's storage
		const usage = (await olaf.b.request("GET", "/api/me/access")).json.storage;
		assert.ok(usage.used > 0, JSON.stringify(usage));

		// an administrator chooses between their own models and the installation's
		const ada = await person("ada");
		const adaModels = (await ada.b.request("GET", "/api/chat")).json.models as any[];
		assert.ok(adaModels.some((m) => m.access === "forum"), JSON.stringify(adaModels));
		const forumModel = adaModels.find((m) => m.access === "forum").label;
		const fs = await ada.b.post("/api/chat/send", { model: forumModel, access: "forum", text: "hello", lang: "en" });
		assert.equal(fs.status, 200, fs.body);
		const adaChat = await until("ada's answer", async () => { const v = (await ada.b.request("GET", `/api/chat/${fs.json.chatId}`)).json; return v.busy ? null : v; });
		assert.equal(adaChat.turns.at(-1).text, `Hello from ${forumModel}.`);
		await until("ada's spend", async () => (await stack.space.readAll({ type: "Spend", fields: { kind: "chat", admin: true } })).length > 0);
		assert.equal((await stack.space.readAll({ type: "Spend", fields: { ip: `own:${ada.id}` } })).length, 0, "not on her own access");

		// a viewer's chat reads, writes nothing
		const vera = await person("vera");
		assert.equal((await olaf.b.post("/api/rooms/talk/access", { userId: vera.id, role: "viewer" })).status, 200);
		await ownKey(vera.b, "sk-fake-vera");
		const v = await ask(vera.b, `write talk ${task} ${goal.sectionId} ${goal.rev + 1} From the viewer.`);
		assert.equal(v.turns[1].ok, false);
		assert.match(v.turns[1].text, /role/);
		// someone else's chat does not exist
		assert.equal((await vera.b.request("GET", `/api/chat/${hi.chatId}`)).status, 404);
		assert.equal((await vera.b.post(`/api/chat/${hi.chatId}/delete`, {})).status, 404);
		assert.equal((await olaf.b.post(`/api/chat/${hi.chatId}/delete`, {})).status, 200);
		assert.deepEqual((await olaf.b.request("GET", "/api/chat")).json.chats, []);
	} finally { await srv.close(); await idp.close(); await stack.close(); rmSync(root, { recursive: true, force: true }); }
});
