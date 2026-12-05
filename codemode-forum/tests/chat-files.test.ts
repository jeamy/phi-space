// The chat's link to FILES (server/files-link.ts; docs/forum-chat-plan-2026-12-04.en.md, phase 2) against a real FILES
// (spaces-files' service and HTTPS adapter with its MCP, its own development IdP): FORUM's client document admitted by
// FILES_MCP_CLIENTS, the connect begun in FORUM, the sign-in and the consent with a folder at FILES, the answer taken
// only in the browser that began it; FILES' tools in the chat as the person within the chosen folder, a removal only
// proposed and done on the click; the disconnect, after which the tools are gone; and /embed/chat framed only by the
// origins named.
import test from "node:test";
import assert from "node:assert/strict";
import https from "node:https";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import type { Resolver, Transport } from "phi-spaces/mcp/auth";
import { filesLink } from "../server/files-link.ts";
import { loginConfig } from "../server/auth.ts";
import { startServer, startStack } from "./stack.ts";
import { startDevIdp } from "./support/dev-idp.ts";
import { Browser, ORIGIN } from "./support/browser.ts";
// FILES is beside FORUM in the checkout but not in FORUM's image, whose typecheck runs without it: loaded by a path
// the compiler does not follow.
const FILES_ROOT = new URL("../../spaces-files/", import.meta.url).href;
const fromFiles = (path: string): Promise<any> => import(FILES_ROOT + path);
const { FilesService } = await fromFiles("server/service.ts");
const { serveHttp } = await fromFiles("server/http.ts");
const { startDevIdp: startFilesIdp } = await fromFiles("server/dev-idp.ts");
const { OidcClient } = await fromFiles("server/oidc.ts");
const { Browser: FilesBrowser, freePort, testCert } = await fromFiles("tests/support/browser.ts");

process.env.FORUM_REQ_PER_MIN = "10000";
const FAKES = ["fake/alpha", "fake/beta", "fake/gamma"];
const FORUM_PUBLIC = "https://forum.example";
const until = async <T>(what: string, fn: () => Promise<T | undefined | null | false>, ms = 30_000): Promise<T> => {
	const end = Date.now() + ms;
	for (;;) {
		const v = await fn();
		if (v) return v;
		if (Date.now() > end) throw new Error(`waited in vain for ${what}`);
		await new Promise((r) => setTimeout(r, 150));
	}
};
/** FORUM's network to FILES: HTTPS with the test certificate. */
const tlsFetch = ((input: string | URL, init: RequestInit = {}) => new Promise<Response>((ok, fail) => {
	const u = new URL(String(input));
	const req = https.request(u, { method: init.method ?? "GET", headers: init.headers as Record<string, string>, ca: testCert().cert }, (res) => {
		const parts: Buffer[] = [];
		res.on("data", (c) => parts.push(c));
		res.on("end", () => ok(new Response(Buffer.concat(parts), { status: res.statusCode ?? 0, headers: Object.entries(res.headers).flatMap(([k, v]) => (v === undefined ? [] : ([] as string[]).concat(v).map((x) => [k, x] as [string, string]))) })));
	});
	req.on("error", fail);
	req.end(init.body as string | undefined);
})) as typeof fetch;

test("the chat with FILES: connect, files as the person in the chosen folder, a removal on the click, disconnect", async () => {
	const root = mkdtempSync(join(tmpdir(), "forum-chat-files-"));
	// FILES with its own IdP; FORUM's client document answered by FORUM itself (the CIMD fetch has no network here)
	const filesPort = await freePort(), files = `https://localhost:${filesPort}`;
	const filesIdp = await startFilesIdp({ clients: [{ clientId: "files-test", redirectUris: [`${files}/auth/callback`] }] });
	const svc = await FilesService.open({ dataDir: null, stateDir: null, blobDir: null });
	const iss = filesIdp.issuer;
	await svc.createTenant("acme", { actorId: "adm", homeName: "adm", issuer: iss, subject: "adm" });
	await svc.provisionActor("acme", { actorKind: "user", actorId: "adm" }, "user", "olaf", "olaf", { issuer: iss, subject: "olaf" });
	const adm = (await svc.login("acme", "user", { issuer: iss, subject: "adm" })).handle, olafF = (await svc.login("acme", "user", { issuer: iss, subject: "olaf" })).handle;
	const id = async (h: string) => (await svc.issueOperationIds(h, 1))[0]!;
	await svc.createWorkspace(adm, "docs", { kind: "user", id: "olaf" }, await id(adm));
	await svc.createWorkspace(adm, "private", { kind: "user", id: "olaf" }, await id(adm));
	await svc.write(olafF, "docs", "notes.md", Buffer.from("Moon phases: new, waxing, full, waning."), 0, await id(olafF));
	await svc.write(olafF, "docs", "old.md", Buffer.from("old"), 0, await id(olafF));
	await svc.write(olafF, "private", "secret.md", Buffer.from("not for the chat"), 0, await id(olafF));
	await svc.rebuildLoginIndex();

	const stack = await startStack({ dbPath: join(root, "space.sqlite"), model: false, agents: false });
	await stack.model({ fakes: true, providers: true, authFile: join(root, "auth", "credentials.json"), env: { FORUM_LLM: "1", FORUM_MODELS: "", FORUM_OWN_PER_MIN: "1000" } });
	const idp = await startDevIdp({ clients: [{ clientId: "forum-test", clientSecret: "s3cret", redirectUris: [`${ORIGIN}/auth/callback`] }] });
	const srv = await startServer({
		stack, login: loginConfig({ FORUM_LOGIN: "oidc", FORUM_PUBLIC_ORIGIN: ORIGIN, FORUM_OIDC_ISSUER: idp.issuer, FORUM_OIDC_CLIENT_ID: "forum-test", FORUM_OIDC_CLIENT_SECRET: "s3cret" }),
		mcp: { secret: randomBytes(32) }, files: { url: files, origin: FORUM_PUBLIC, fetch: tlsFetch }, embedOrigins: [files],
	});
	const doc = `${FORUM_PUBLIC}/chat/files/client.json`;
	const resolver: Resolver = async (host) => { if (host !== "forum.example") throw new Error(`ENOTFOUND ${host}`); return [{ address: "93.184.216.34", family: 4 }]; };
	const transport: Transport = async (url) => {
		if (url.href !== doc) throw new Error(`no answer for ${url.href}`);
		const body = (await new Browser(srv.url).request("GET", "/chat/files/client.json")).body;
		return { status: 200, header: (n) => (n.toLowerCase() === "content-type" ? "application/json" : null), body: (async function* () { yield new TextEncoder().encode(body); })(), cancel: () => {} };
	};
	const oidc = new OidcClient({ issuer: iss, clientId: "files-test", redirectUri: `${files}/auth/callback` });
	const filesHttp = await serveHttp(svc, { listen: { host: "127.0.0.1", port: filesPort }, tls: testCert(), origin: files, oidc, mcp: { allowedClients: [doc], fetch: { transport, resolver } }, chat: ORIGIN.replace("http://", "https://") });
	try {
		const olaf = new Browser(srv.url);
		await olaf.signIn(idp, "olaf");
		// his own model access
		const procId = await until("a model process", async () => (await olaf.request("GET", "/api/me/access")).json.procs[0]?.procId as string | undefined);
		const job = await olaf.post("/api/me/access/job", { procId, provider: "fake", kind: "login" });
		const q = await until("the key's question", async () => ((await olaf.request("GET", "/api/me/access")).json.logins as any[]).find((l) => l.loginId === job.json.jobId)?.prompts?.find((p: any) => p.prompt));
		assert.equal((await olaf.post("/api/me/access/answer", { loginId: job.json.jobId, promptId: q.promptId, value: "sk-fake-olaf" })).status, 200);
		await until("the person's published models", async () => {
			const view = (await olaf.request("GET", "/api/me/access")).json;
			return FAKES.every(label => view.models.some((m: { label: string }) => m.label === label));
		});
		assert.equal((await olaf.post("/api/me/access/models", { models: FAKES })).status, 200);
		assert.deepEqual((await olaf.request("GET", "/api/chat/files")).json, { configured: true, linked: false, files });

		// connect: FORUM sends the window to FILES with a binding cookie
		const begin = await olaf.request("GET", "/chat/files/connect");
		assert.equal(begin.status, 302, begin.body);
		const at = new URL(String(begin.headers.location));
		assert.equal(at.origin + at.pathname, `${files}/oauth/authorize`);
		assert.equal(at.searchParams.get("client_id"), doc);
		// at FILES: sign-in, consent with one folder
		const fb = new FilesBrowser(files);
		const a = await fb.request("GET", at.pathname + at.search);
		assert.equal(a.status, 302, a.body);
		const login = await fb.request("GET", String(a.headers.location));
		const cb = new URL(await filesIdp.authorize(new URL(String(login.headers.location)).searchParams, "olaf"));
		const signed = await fb.request("GET", cb.pathname + cb.search);
		const next = /url=([^"]+)"/.exec(signed.body)![1]!.replace(/&#47;/g, "/");
		const consent = await fb.request("GET", next);
		assert.equal(consent.status, 200, consent.body);
		assert.match(consent.body, /FORUM chat/);
		const csrf = /name="csrf" value="([^"]+)"/.exec(consent.body)![1]!;
		const allow = await fb.request("POST", `/oauth/consent/${next.split("/").pop()}`, { body: new URLSearchParams({ csrf, folder: "docs", access: "write", decision: "allow" }).toString(), headers: { "content-type": "application/x-www-form-urlencoded" } });
		assert.equal(allow.status, 302, allow.body);
		const back = new URL(String(allow.headers.location));
		assert.equal(back.origin + back.pathname, `${FORUM_PUBLIC}/chat/files/callback`);
		// the answer in another browser is refused; in the one that began it, it is taken
		const other = new Browser(srv.url);
		await other.signIn(idp, "mallory");
		assert.equal((await other.request("GET", back.pathname + back.search)).status, 400, "another browser cannot take somebody's consent");
		const done = await olaf.request("GET", back.pathname + back.search);
		assert.equal(done.status, 400, "the state was used once, by the refused attempt");
		// begun again, taken in the right browser
		const again = new URL(String((await olaf.request("GET", "/chat/files/connect")).headers.location));
		// FILES knows the consent already (same rights): it answers with a code through the sign-in's resume
		let step = await fb.request("GET", again.pathname + again.search);
		for (let n = 0; n < 6 && !(step.status === 302 && String(step.headers.location).startsWith(FORUM_PUBLIC)); n++) {
			if (step.status === 302) {
				const to = String(step.headers.location);
				if (to.startsWith(iss)) { const c2 = new URL(await filesIdp.authorize(new URL(to).searchParams, "olaf")); step = await fb.request("GET", c2.pathname + c2.search); } else step = await fb.request("GET", to);
			} else if (step.status === 200 && /name="csrf"/.test(step.body)) {
				const t = /name="csrf" value="([^"]+)"/.exec(step.body)![1]!, park = /action="\/oauth\/consent\/([^"]+)"/.exec(step.body)?.[1];
				step = await fb.request("POST", `/oauth/consent/${park}`, { body: new URLSearchParams({ csrf: t, folder: "docs", access: "write", decision: "allow" }).toString(), headers: { "content-type": "application/x-www-form-urlencoded" } });
			} else if (step.status === 200 && /url=([^"]+)"/.test(step.body)) step = await fb.request("GET", /url=([^"]+)"/.exec(step.body)![1]!.replace(/&#47;/g, "/"));
			else throw new Error(`at FILES: ${step.status} ${step.body.slice(0, 300)}`);
		}
		const page2 = step;
		const back2 = new URL(String(page2.headers.location));
		assert.equal(back2.origin + back2.pathname, `${FORUM_PUBLIC}/chat/files/callback`, page2.body);
		const ok = await olaf.request("GET", back2.pathname + back2.search);
		assert.equal(ok.status, 200, ok.body);
		assert.equal((await olaf.request("GET", "/api/chat/files")).json.linked, true);

		const ask = async (text: string, chatId?: string) => {
			const s = await olaf.post("/api/chat/send", { ...(chatId ? { chatId } : {}), model: "fake/alpha", access: "own", text, lang: "en" });
			assert.equal(s.status, 200, s.body);
			const view = await until("the answer", async () => { const v = (await olaf.request("GET", `/api/chat/${s.json.chatId}`)).json; return v.busy ? null : v; });
			const turns = view.turns as any[];
			return { chatId: s.json.chatId as string, turns: turns.slice(turns.map((t) => t.role).lastIndexOf("person") + 1) };
		};
		// FILES' tools as the person, within the folder chosen
		const ws = await ask("fw");
		assert.equal(ws.turns[1].tool, "files_workspaces");
		assert.match(ws.turns[1].text, /docs/);
		assert.doesNotMatch(ws.turns[1].text, /private/, "a folder not chosen stays out of reach");
		const read = await ask("fread docs notes.md", ws.chatId);
		assert.equal(read.turns[1].ok, true, read.turns[1].text);
		assert.match(read.turns[1].text, /Moon phases/);
		const refused = await ask("fread private secret.md", ws.chatId);
		assert.equal(refused.turns[1].ok, false);
		assert.doesNotMatch(refused.turns[1].text, /not for the chat/);
		// a removal is only proposed; the click removes it
		const rm = await ask("fremove docs old.md 1", ws.chatId);
		const prop = rm.turns.find((t: any) => t.role === "proposal");
		assert.ok(prop, JSON.stringify(rm.turns));
		assert.ok((await svc.listPage(olafF, "docs", ".", null, 100)).entries.some((e: any) => e.name === "old.md"), "nothing removed yet");
		await svc.write(olafF, "docs", "old.md", Buffer.from("changed since the proposal"), 1, await id(olafF));
		assert.equal((await olaf.post(`/api/chat/${ws.chatId}/decide`, { seq: prop.seq, state: "started" })).status, 200);
		assert.equal((await svc.read(olafF, "docs", "old.md")).version, 2);
		const stale = (await olaf.request("GET", `/api/chat/${ws.chatId}`)).json.turns.at(-1);
		assert.equal(stale.ok, false);
		assert.match(stale.text, /versionConflict/);
		const updated = await ask("fremove docs old.md 2", ws.chatId);
		const confirmed = updated.turns.find(t => t.role === "proposal");
		assert.equal((await olaf.post(`/api/chat/${ws.chatId}/decide`, { seq: confirmed.seq, state: "started" })).status, 200);
		assert.ok(!(await svc.listPage(olafF, "docs", ".", null, 100)).entries.some((e: any) => e.name === "old.md"), "removed on the click");
		const after = (await olaf.request("GET", `/api/chat/${ws.chatId}`)).json.turns as any[];
		assert.deepEqual([after.at(-1).role, after.at(-1).tool, after.at(-1).ok], ["result", "files_remove", true]);

		// the chat alone may be framed by FILES and nobody else; every other page by nobody
		const embed = await olaf.request("GET", "/embed/chat");
		assert.match(String(embed.headers["content-security-policy"]), new RegExp(`frame-ancestors ${files.replace(/[.]/g, "\\.")};`));
		assert.equal(embed.headers["x-frame-options"], undefined);
		const home = await olaf.request("GET", "/api/chat/files");
		assert.match(String(home.headers["content-security-policy"]), /frame-ancestors 'none'/);
		assert.equal(home.headers["x-frame-options"], "DENY");

		// disconnect: the link is gone, and with it the tools
		assert.equal((await olaf.post("/api/chat/files/disconnect", {})).status, 200);
		assert.equal((await olaf.request("GET", "/api/chat/files")).json.linked, false);
		const gone = await ask("fw", ws.chatId);
		assert.equal(gone.turns[1].ok, false);
		assert.match(gone.turns[1].text, /no tool files_workspaces/i);
	} finally { await filesHttp.close(); await filesIdp.close(); await svc.close(); await srv.close(); await idp.close(); await stack.close(); rmSync(root, { recursive: true, force: true }); }
});

test("refresh once, ignore a previous link's late 401, retry a failed revocation after restart", async () => {
	const stack = await startStack({ model: false, agents: false });
	let time = Date.now(), refreshes = 0, revoked = false, offline = true;
	const blocked = Promise.withResolvers<void>(), release = Promise.withResolvers<void>();
	const fake: typeof fetch = async (url, init) => {
		const path = new URL(String(url)).pathname;
		if (path === "/oauth/token") {
			const form = new URLSearchParams(String(init?.body));
			const refresh = form.get("grant_type") === "refresh_token";
			if (refresh) refreshes++;
			const token = refresh ? "renewed" : form.get("code");
			return Response.json({ access_token: token, refresh_token: token, expires_in: 60 });
		}
		if (path === "/oauth/revoke") {
			if (offline) return new Response(null, { status: 503 });
			revoked = true;
			return new Response(null);
		}
		if (JSON.parse(String(init?.body)).params.name === "blocked") {
			blocked.resolve();
			await release.promise;
			return new Response(null, { status: 401 });
		}
		return Response.json({ result: { content: [] } });
	};
	const setup = { origin: FORUM_PUBLIC, files: "https://files.example", secret: randomBytes(32), space: stack.space, now: () => time, fetch: fake };
	let link = filesLink(setup);
	const connect = async (code: string) => {
		const start = await link.start("person"), q = new URL(start.location).searchParams;
		q.set("code", code);
		await link.finish(q, start.binding);
	};
	try {
		await connect("first");
		time += 45_000;
		await Promise.all([link.callTool("person", "a", {}), link.callTool("person", "b", {})]);
		assert.equal(refreshes, 1);
		const late = link.callTool("person", "blocked", {});
		await blocked.promise;
		await connect("second");
		release.resolve();
		await assert.rejects(late, /ended the connection/);
		assert.equal(await link.linked("person"), true);
		await link.disconnect("person");
		assert.equal(await link.linked("person"), false);
		assert.ok(await stack.space.count({ type: "ChatFilesRevoke" }));
		link.close();
		offline = false;
		link = filesLink(setup);
		await until("durable revocation", async () => revoked && !(await stack.space.count({ type: "ChatFilesRevoke" })));
	} finally { release.resolve(); link.close(); await stack.close(); }
});
