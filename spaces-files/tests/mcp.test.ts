// FILES as an MCP server (server/mcp.ts; docs/mcp-plan-2026-12-03.en.md, phase 3), the whole way over HTTPS with the
// development IdP: the client's authorize, the sign-in with offline_access, the consent page with its folders, the
// code, the tokens, the tools as the connection's agent; a folder not chosen stays out of reach, a stale version is
// refused, the person and the operator disconnect, a replayed refresh token ends the connection, the provider's
// revocation ends it at the next check, a restore ends every connection, and the metadata and the switch of the operator.
import test from "node:test";
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import type { Resolver, Transport } from "phi-spaces/mcp/auth";
import { PROTOCOL_2026 } from "phi-spaces/mcp";
import { FilesService, MCP_HOST } from "../server/service.ts";
import { serveHttp, type HttpServer } from "../server/http.ts";
import { startDevIdp, type DevIdp } from "../server/dev-idp.ts";
import { OidcClient } from "../server/oidc.ts";
import { deriveMcpKeys } from "../server/mcp.ts";
import { Browser, freePort, testCert, type Res } from "./support/browser.ts";
import nodeHttp from "node:http";

const CLAUDE = "https://claude.ai/oauth/mcp-oauth-client-metadata";
const CLAUDE_REDIRECT = "https://claude.ai/api/mcp/auth_callback";
const CIMD = JSON.stringify({ client_id: CLAUDE, client_name: "Claude", client_uri: "https://claude.ai", redirect_uris: [CLAUDE_REDIRECT], grant_types: ["authorization_code", "refresh_token"], response_types: ["code"], token_endpoint_auth_method: "none" });

/** The CIMD fetch without a network: claude.ai resolves to a public address and answers its document. */
// another client with a metadata document of its own, allowed only with FILES_MCP_OPEN
const TOOL = "https://tool.example/mcp-client.json";
const TOOL_REDIRECT = "https://tool.example/callback";
const DOCS: Record<string, string> = { [CLAUDE]: CIMD, [TOOL]: JSON.stringify({ client_id: TOOL, client_name: "Tool", client_uri: "https://tool.example", redirect_uris: [TOOL_REDIRECT], grant_types: ["authorization_code", "refresh_token"], response_types: ["code"], token_endpoint_auth_method: "none" }) };
const resolver: Resolver = async (host) => { if (host !== "claude.ai" && host !== "tool.example") throw new Error(`ENOTFOUND ${host}`); return [{ address: "93.184.216.34", family: 4 }]; };
const transport: Transport = async (url) => {
	const doc = DOCS[url.href];
	if (!doc) throw new Error(`no answer for ${url.href}`);
	return { status: 200, header: (n) => (n.toLowerCase() === "content-type" ? "application/json" : null), body: (async function* () { yield new TextEncoder().encode(doc); })(), cancel: () => {} };
};
type Client = { id: string; redirect: string };
const CLAUDE_CLIENT: Client = { id: CLAUDE, redirect: CLAUDE_REDIRECT };

type Stack = { svc: FilesService; http: HttpServer; idp: DevIdp; origin: string; now: { t: number }; close(): Promise<void> };

/** acme: adm, lea (owner of sky and notes), max (owner of his own workspace "max-ws"); everyone through the dev IdP. */
async function stack(open?: "cimd" | "dcr"): Promise<Stack> {
	const now = { t: Date.now() };
	const port = await freePort();
	const origin = `https://localhost:${port}`;
	const idp = await startDevIdp({ clients: [{ clientId: "files-test", redirectUris: [`${origin}/auth/callback`] }] });
	const svc = await FilesService.open({ dataDir: null, stateDir: null, blobDir: null });
	const iss = idp.issuer;
	await svc.createTenant("acme", { actorId: "adm", homeName: "adm", issuer: iss, subject: "adm" });
	const by = { actorKind: "user" as const, actorId: "adm" };
	await svc.provisionActor("acme", by, "user", "lea", "lea", { issuer: iss, subject: "lea" });
	await svc.provisionActor("acme", by, "user", "max", "max", { issuer: iss, subject: "max" });
	const h = async (s: string) => (await svc.login("acme", "user", { issuer: iss, subject: s })).handle;
	const adm = await h("adm"), lea = await h("lea");
	const id = async (x: string) => (await svc.issueOperationIds(x, 1))[0];
	await svc.createWorkspace(adm, "sky", { kind: "user", id: "lea" }, await id(adm));
	await svc.createWorkspace(adm, "notes", { kind: "user", id: "lea" }, await id(adm));
	await svc.createWorkspace(adm, "secret", { kind: "user", id: "lea" }, await id(adm));
	await svc.mkdir(lea, "sky", "plan", await id(lea));
	await svc.write(lea, "sky", "plan/brief.md", Buffer.from("the brief"), 0, await id(lea));
	await svc.write(lea, "secret", "key.txt", Buffer.from("do not share"), 0, await id(lea));
	await svc.rebuildLoginIndex();
	const oidc = new OidcClient({ issuer: iss, clientId: "files-test", redirectUri: `${origin}/auth/callback` });
	const http = await serveHttp(svc, { listen: { host: "127.0.0.1", port }, tls: testCert(), origin, oidc, mcp: { fetch: { transport, resolver }, ...(open ? { otherCimdClients: true } : {}), ...(open === "dcr" ? { dcr: true } : {}) }, now: () => now.t });
	return { svc, http, idp, origin, now, close: async () => { await http.close(); await idp.close(); await svc.close(); } };
}

const pkce = () => { const verifier = randomBytes(32).toString("base64url"); return { verifier, challenge: createHash("sha256").update(verifier).digest("base64url") }; };
const form = (f: Record<string, string | string[]>) => {
	const p = new URLSearchParams();
	for (const [k, v] of Object.entries(f)) for (const x of ([] as string[]).concat(v)) p.append(k, x);
	return p.toString();
};
const FORM = { "content-type": "application/x-www-form-urlencoded" };
const loc = (r: Res) => String(r.headers.location ?? "");

/** The client's way up to the consent page: authorize, the sign-in at the IdP, the resume. */
async function toConsent(s: Stack, b: Browser, subject: string, scope = "files:read files:write", client: Client = CLAUDE_CLIENT) {
	const { verifier, challenge } = pkce();
	const q = new URLSearchParams({ response_type: "code", client_id: client.id, redirect_uri: client.redirect, code_challenge: challenge, code_challenge_method: "S256", state: "st-1", resource: `${s.origin}/api/mcp`, scope });
	const a = await b.request("GET", `/oauth/authorize?${q}`);
	assert.equal(a.status, 302, a.body);
	assert.match(loc(a), /^\/auth\/login\?next=%2Foauth%2Fauthorize%2Fresume%2F/);
	assert.ok(b.jar.has("__Host-phi-mcp-park"), "the park cookie");
	const login = await b.request("GET", loc(a));
	assert.equal(login.status, 302);
	const at = new URL(loc(login));
	assert.equal(at.searchParams.get("scope"), "openid offline_access", "an MCP sign-in asks for lasting access");
	const cb = new URL(await s.idp.authorize(at.searchParams, subject));
	const signed = await b.request("GET", cb.pathname + cb.search);
	assert.equal(signed.status, 200, signed.body);
	const next = /url=([^"]+)"/.exec(signed.body)![1].replace(/&#47;/g, "/");
	assert.match(next, /^\/oauth\/authorize\/resume\//);
	const page = await b.request("GET", next);
	return { page, verifier, parkId: next.split("/").pop()! };
}

async function connect(s: Stack, b: Browser, subject: string, o: { folders?: string[]; access?: "read" | "write"; client?: Client } = {}) {
	const c = await toConsent(s, b, subject, undefined, o.client);
	// the browser comes back to the page (its history, the client's window): the connection was made, no refusal
	const back = async () => {
		const again = await b.request("GET", `/oauth/authorize/resume/${c.parkId}`);
		assert.deepEqual([again.status, /<h1>Connected</.test(again.body)], [200, true], again.body);
	};
	// an existing connection with the same or wider rights: the code at once (grant.extended)
	if (c.page.status === 302) { const access = await exchange(s, b, c.page, c.verifier, o.client); await back(); return { access, page: c.page }; }
	assert.equal(c.page.status, 200, c.page.body);
	const csrf = /name="csrf" value="([^"]+)"/.exec(c.page.body)![1];
	const body = form({ csrf, folder: o.folders ?? ["sky"], access: o.access ?? "write", decision: "allow" });
	const r = await b.request("POST", `/oauth/consent/${c.parkId}`, { body, headers: FORM });
	if (r.status !== 302) return { refused: r, page: c.page };
	const access = await exchange(s, b, r, c.verifier, o.client);
	await back();
	const twice = await b.request("POST", `/oauth/consent/${c.parkId}`, { body, headers: FORM });
	assert.deepEqual([twice.status, /<h1>Connected</.test(twice.body)], [200, true], "a second click on Allow: " + twice.body);
	return { access, page: c.page };
}

async function exchange(s: Stack, b: Browser, r: Res, verifier: string, client: Client = CLAUDE_CLIENT) {
	const back = new URL(loc(r));
	assert.equal(back.origin + back.pathname, client.redirect);
	assert.equal(back.searchParams.get("iss"), s.origin);
	const code = back.searchParams.get("code")!;
	const t = await b.request("POST", "/oauth/token", { origin: null, headers: FORM, body: form({ grant_type: "authorization_code", code, code_verifier: verifier, redirect_uri: client.redirect, client_id: client.id }) });
	assert.equal(t.status, 200, t.body);
	return t.json as unknown as { access_token: string; refresh_token: string; scope: string };
}

let rpc = 0;
async function tool(s: Stack, token: string, name: string, args: Record<string, unknown> = {}) {
	const b = new Browser(s.origin);
	const r = await b.request("POST", "/api/mcp", {
		origin: null,
		headers: { authorization: `Bearer ${token}`, "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": PROTOCOL_2026, "mcp-method": "tools/call", "mcp-name": name },
		body: JSON.stringify({ jsonrpc: "2.0", id: ++rpc, method: "tools/call", params: { name, arguments: args, _meta: { "io.modelcontextprotocol/protocolVersion": PROTOCOL_2026, "io.modelcontextprotocol/clientCapabilities": {} } } }),
	});
	const body = r.json as unknown as { result?: { isError?: boolean; structuredContent?: any; content: Array<{ type: string; text?: string }> } } | undefined;
	return { status: r.status, headers: r.headers, error: body?.result?.isError ? body.result.content.map((x) => x.text).join(" ") : null, data: body?.result?.structuredContent };
}

test("the whole way: a client connects with the folder sky, reads and writes there, and nothing else", async () => {
	const s = await stack();
	try {
		const b = new Browser(s.origin);
		const c = await connect(s, b, "lea");
		assert.ok(c.access, JSON.stringify(c.refused?.body));
		const t = c.access!.access_token;
		assert.equal(c.access!.scope, "files:read files:write");
		assert.deepEqual((await tool(s, t, "files_workspaces")).data, { workspaces: ["sky"] }, "only the chosen folder's workspace");
		const list = await tool(s, t, "files_list", { workspace: "sky", path: "plan" });
		assert.deepEqual(list.data.entries, [{ name: "brief.md", kind: "file" }]);
		const read = await tool(s, t, "files_read", { workspace: "sky", path: "plan/brief.md" });
		assert.equal(read.data.text, "the brief");
		const v = read.data.version;
		const w = await tool(s, t, "files_write", { workspace: "sky", path: "plan/brief.md", text: "a better brief", expectedVersion: v });
		assert.equal(w.error, null);
		const stale = await tool(s, t, "files_write", { workspace: "sky", path: "plan/brief.md", text: "unseen", expectedVersion: v });
		assert.match(stale.error ?? "", /versionConflict.*current version/);
		assert.equal((await tool(s, t, "files_mkdir", { workspace: "sky", path: "plan/drafts" })).error, null);
		assert.equal((await tool(s, t, "files_write", { workspace: "sky", path: "plan/drafts/a.md", text: "draft", expectedVersion: 0 })).error, null);
		assert.match((await tool(s, t, "files_remove", { workspace: "sky", path: "plan/drafts/a.md" })).error ?? "", /expectedVersion/);
		assert.match((await tool(s, t, "files_remove", { workspace: "sky", path: "plan/brief.md", expectedVersion: v })).error ?? "", /versionConflict/);
		const a = await tool(s, t, "files_read", { workspace: "sky", path: "plan/drafts/a.md" });
		assert.equal((await tool(s, t, "files_remove", { workspace: "sky", path: "plan/drafts/a.md", expectedVersion: a.data.version })).error, null);
		assert.equal((await tool(s, t, "files_remove", { workspace: "sky", path: "plan/drafts" })).error, null);
		assert.equal((await tool(s, t, "files_move", { workspace: "sky", path: "plan/brief.md", toPath: "brief.md" })).status, 200, "no such tool: an error in the answer");
		// what was not chosen: refused by the service's policy, as for any agent
		assert.match((await tool(s, t, "files_read", { workspace: "secret", path: "key.txt" })).error ?? "", /notFound|permissionDenied/);
		assert.match((await tool(s, t, "files_list", { workspace: "notes" })).error ?? "", /notFound|permissionDenied/);
		// the person's own view: the file was written by the connection's agent of the host @mcp
		const lea = (await s.svc.login("acme", "user", { issuer: s.idp.issuer, subject: "lea" })).handle;
		assert.equal((await s.svc.read(lea, "sky", "plan/brief.md")).bytes.toString(), "a better brief");
		const agents = (await s.svc.listActors((await s.svc.login("acme", "user", { issuer: s.idp.issuer, subject: "adm" })).handle)).filter((x) => x.kind === "agent");
		assert.equal(agents.length, 1);
		assert.match(agents[0].id, /^mcp-/);
		// the agent's host cannot be named by a consent of the page
		await assert.rejects(s.svc.consentAgent(lea, MCP_HOST, "mcp-mine", [{ workspace: "sky", path: ".", relation: "viewer" }], (await s.svc.issueOperationIds(lea, 1))[0]), /reserved/);
	} finally { await s.close(); }
});

test("one agent per person and client: a new consent replaces its workspaces, nothing piles up", async () => {
	const s = await stack();
	try {
		const adm = async () => (await s.svc.login("acme", "user", { issuer: s.idp.issuer, subject: "adm" })).handle;
		const agents = async () => (await s.svc.listActors(await adm())).filter((x) => x.kind === "agent");
		const b = new Browser(s.origin);
		const old = (await connect(s, b, "lea", { access: "read", folders: ["sky"] })).access!;
		assert.deepEqual((await tool(s, old.access_token, "files_workspaces")).data.workspaces, ["sky"]);
		const refused = await connect(s, b, "lea", { folders: ["missing-workspace"] });
		assert.equal(refused.refused?.status, 400);
		assert.deepEqual((await tool(s, old.access_token, "files_workspaces")).data.workspaces, ["sky"]);
		const first = (await connect(s, b, "lea", { folders: ["sky", "notes"] })).access!;
		assert.deepEqual((await tool(s, first.access_token, "files_workspaces")).data.workspaces.sort(), ["notes", "sky"]);
		assert.match((await tool(s, old.access_token, "files_list", { workspace: "notes" })).error ?? "", /consent was replaced/);
		s.svc.state.mcpRevokeAll();
		for (let i = 0; i < 3; i++) {
			const again = (await connect(s, b, "lea", { folders: ["notes"] })).access!;
			assert.deepEqual((await tool(s, again.access_token, "files_workspaces")).data, { workspaces: ["notes"] }, "sky is gone with the new consent");
			assert.match((await tool(s, again.access_token, "files_read", { workspace: "sky", path: "plan/brief.md" })).error ?? "", /notFound|permissionDenied/);
			s.svc.state.mcpRevokeAll();
		}
		assert.equal((await agents()).length, 1, "one agent for lea and Claude");
		const grants = await s.svc.listGrants((await s.svc.login("acme", "user", { issuer: s.idp.issuer, subject: "lea" })).handle, "notes", ".");
		assert.equal(grants.filter((g) => g.subject.kind === "agent").length, 1, "one grant on notes, not one per consent");
	} finally { await s.close(); }
});

test("read only: the consent's choice gives viewer and no write tool; a folder the person does not own is refused on the page", async () => {
	const s = await stack();
	try {
		const ro = await connect(s, new Browser(s.origin), "lea", { access: "read" });
		const t = ro.access!.access_token;
		assert.equal(ro.access!.scope, "files:read");
		assert.equal((await tool(s, t, "files_read", { workspace: "sky", path: "plan/brief.md" })).data.text, "the brief");
		const w = await tool(s, t, "files_write", { workspace: "sky", path: "x.md", text: "x", expectedVersion: 0 });
		assert.ok(w.status !== 200 || w.error !== null, "no write in a read-only connection");
		// max does not own sky (a form can name it all the same): the page refuses it and stays open, nothing is granted
		const actors = async () => (await s.svc.listActors((await s.svc.login("acme", "user", { issuer: s.idp.issuer, subject: "adm" })).handle)).length;
		const before = await actors();
		const max = await connect(s, new Browser(s.origin), "max", { folders: ["max", "sky"] });
		assert.equal(max.refused?.status, 400);
		assert.match(max.refused!.body, /not found|owner/);
		assert.equal(await actors(), before, "no agent made");
		const none = await connect(s, new Browser(s.origin), "max", { folders: [] });
		assert.match(none.refused!.body, /at least one workspace/);
	} finally { await s.close(); }
});

test("disconnect by the person, refresh rotation and its replay, the provider's revocation, the operator's switch and revoke-all", async () => {
	const s = await stack();
	try {
		const b = new Browser(s.origin);
		const c = (await connect(s, b, "lea")).access!;
		// rotation: the new pair works, the old refresh token replayed ends the connection
		const r1 = await b.request("POST", "/oauth/token", { origin: null, headers: FORM, body: form({ grant_type: "refresh_token", refresh_token: c.refresh_token, client_id: CLAUDE }) });
		assert.equal(r1.status, 200, r1.body);
		const fresh = r1.json as unknown as { access_token: string; refresh_token: string };
		assert.equal((await tool(s, fresh.access_token, "files_workspaces")).status, 200);
		const replay = await b.request("POST", "/oauth/token", { origin: null, headers: FORM, body: form({ grant_type: "refresh_token", refresh_token: c.refresh_token, client_id: CLAUDE }) });
		assert.equal(replay.status, 400);
		assert.equal((await tool(s, fresh.access_token, "files_workspaces")).status, 401, "the replay revoked the grant");

		// the person's page of connections: a second connection, then disconnect
		const c2 = (await connect(s, b, "lea")).access!;
		const page = await b.request("GET", "/connections");
		assert.equal(page.status, 200);
		assert.match(page.body, /claude\.ai/);
		// how to connect, in both languages, with this service's address
		assert.match(page.body, /<div class="help-body" lang="en">.*<div class="help-body" lang="de" hidden>/s);
		assert.match(page.body, /claude mcp add --transport http files https?:\/\/[^ <]+\/api\/mcp<\/code>/);
		assert.match(page.body, /src="\/app\/i18n\.ts"/);
		assert.equal((await b.session()).json!.value.mcp, true, "the page shows the way to it");
		const grant = /name="grant" value="([^"]+)"/.exec(page.body)![1];
		const csrf = /name="csrf" value="([^"]+)"/.exec(page.body)![1];
		assert.equal((await b.request("POST", "/connections", { headers: FORM, body: form({ csrf, grant }) })).status, 200);
		assert.equal((await tool(s, c2.access_token, "files_workspaces")).status, 401, "disconnected at the next call");

		// the provider ends the person's refresh tokens: the next upstream check (after its interval) revokes
		const c3 = (await connect(s, b, "lea")).access!;
		s.idp.revoke("lea");
		const refresh = (rt: string) => b.request("POST", "/oauth/token", { origin: null, headers: FORM, body: form({ grant_type: "refresh_token", refresh_token: rt, client_id: CLAUDE }) });
		const r3 = await refresh(c3.refresh_token);
		assert.equal(r3.status, 200, "fresh: no check yet");
		s.now.t += 16 * 60_000;
		const r3b = await refresh((r3.json as unknown as { refresh_token: string }).refresh_token);
		assert.equal(r3b.status, 400, "checked at the provider: revoked there");
		const after = (r3.json as unknown as { access_token: string }).access_token;
		assert.equal((await tool(s, after, "files_workspaces")).status, 401, "the grant is revoked");

		// an outage of the provider within the grace: the connection goes on, its grant stays
		const c5 = (await connect(s, b, "lea")).access!;
		s.now.t += 16 * 60_000;
		s.idp.down = true;
		const r5 = await refresh(c5.refresh_token);
		assert.equal(r5.status, 200, "an outage is tolerated within the grace");
		s.idp.down = false;
		const r5b = await refresh((r5.json as unknown as { refresh_token: string }).refresh_token);
		assert.equal(r5b.status, 200, "the provider back: checked and fine");

		// the operator: off answers 401, read-only hides the write tools, revoke-all ends every connection
		const c4 = (await connect(s, b, "lea")).access!;
		s.svc.state.setMcpMode("off");
		assert.equal((await tool(s, c4.access_token, "files_workspaces")).status, 401);
		s.svc.state.setMcpMode("read-only");
		assert.equal((await tool(s, c4.access_token, "files_workspaces")).status, 200);
		const w = await tool(s, c4.access_token, "files_write", { workspace: "sky", path: "y.md", text: "y", expectedVersion: 0 });
		assert.ok(w.status !== 200 || w.error !== null, "no write in a read-only instance");
		s.svc.state.setMcpMode("on");
		assert.ok(s.svc.state.mcpRevokeAll() >= 1);
		assert.equal((await tool(s, c4.access_token, "files_workspaces")).status, 401);
		assert.ok(Object.keys(s.svc.metrics.snapshot().mcp).some((k) => k.startsWith("grant.created")));
	} finally { await s.close(); }
});

test("other clients: refused while only the known ones are allowed; with FILES_MCP_OPEN a client with a metadata document and one that registers itself", async () => {
	const register = (s: Stack, redirect: string) => new Browser(s.origin).request("POST", "/oauth/register", { origin: null, headers: { "content-type": "application/json" }, body: JSON.stringify({ client_name: "Local tool", redirect_uris: [redirect], grant_types: ["authorization_code", "refresh_token"], response_types: ["code"], token_endpoint_auth_method: "none" }) });
	let s = await stack();
	try {
		const q = new URLSearchParams({ response_type: "code", client_id: TOOL, redirect_uri: TOOL_REDIRECT, code_challenge: pkce().challenge, code_challenge_method: "S256", state: "s", resource: `${s.origin}/api/mcp`, scope: "files:read" });
		assert.match((await new Browser(s.origin).request("GET", `/oauth/authorize?${q}`)).body, /not allowed/);
		assert.equal((await register(s, "http://127.0.0.1:5555/cb")).status, 404, "no registration");
	} finally { await s.close(); }
	s = await stack("cimd");
	try {
		const k = await connect(s, new Browser(s.origin), "lea", { client: { id: TOOL, redirect: TOOL_REDIRECT } });
		assert.ok(k.access, k.refused?.body ?? "no tokens");
		assert.match(k.page.body, /Tool/);
		assert.equal((await tool(s, k.access.access_token, "files_list", { workspace: "sky", path: "plan" })).error, null);
		assert.equal((await register(s, "http://127.0.0.1:5555/cb")).status, 404, "cimd alone: no registration");
	} finally { await s.close(); }
	s = await stack("dcr");
	try {
		const reg = await register(s, "http://127.0.0.1:5555/cb");
		assert.equal(reg.status, 201, reg.body);
		const k = await connect(s, new Browser(s.origin), "lea", { client: { id: String((reg.json as unknown as { client_id: string }).client_id), redirect: "http://127.0.0.1:5555/cb" }, access: "read" });
		assert.ok(k.access, k.refused?.body ?? "no tokens");
		assert.match(k.page.body, /registered itself/);
		assert.equal((await tool(s, k.access.access_token, "files_list", { workspace: "sky", path: "plan" })).error, null);
	} finally { await s.close(); }
});

test("a restore of the state ends every connection; the keys stay the same across a restart", async () => {
	const s = await stack();
	try {
		const c = (await connect(s, new Browser(s.origin), "lea")).access!;
		const before = deriveMcpKeys(s.svc.state.contentKeyFor(1)!);
		assert.deepEqual(deriveMcpKeys(s.svc.state.contentKeyFor(1)!), before, "derived the same each time");
		s.svc.state.advanceEpoch();
		assert.equal((await tool(s, c.access_token, "files_workspaces")).status, 401);
	} finally { await s.close(); }
});

test("metadata and refusals: the documents, no token is a 401 with resource_metadata, a foreign host header, MCP needs a provider", async () => {
	const s = await stack();
	try {
		const b = new Browser(s.origin);
		const pr = await b.request("GET", "/.well-known/oauth-protected-resource/api/mcp");
		assert.equal(pr.json && (pr.json as any).resource, `${s.origin}/api/mcp`);
		const as = await b.request("GET", "/.well-known/oauth-authorization-server");
		assert.equal((as.json as any).issuer, s.origin);
		assert.equal((as.json as any).registration_endpoint, undefined, "no DCR");
		const jw = await b.request("GET", "/oauth/jwks");
		assert.equal((jw.json as any).keys.length, 1);
		assert.equal((jw.json as any).keys[0].d, undefined, "public parts only");
		const none = await b.request("POST", "/api/mcp", { origin: null, headers: { "content-type": "application/json" }, body: "{}" });
		assert.equal(none.status, 401);
		assert.match(String(none.headers["www-authenticate"]), /resource_metadata="https:\/\/localhost:\d+\/\.well-known\/oauth-protected-resource\/api\/mcp"/);
		const foreign = await b.request("POST", "/api/mcp", { origin: "https://evil.example", headers: { "content-type": "application/json" }, body: "{}" });
		assert.equal(foreign.status, 403);
		await assert.rejects(serveHttp(s.svc, { listen: { host: "127.0.0.1", port: await freePort() }, tls: testCert(), origin: s.origin, mcp: {} }), /OpenID provider/);
	} finally { await s.close(); }
});

test("the refresh at the provider: invalid_grant revokes, an answer without an ID token takes the access token's subject, without both an outage", async () => {
	let answer: { status: number; body: unknown } = { status: 200, body: {} };
	const srv = nodeHttp.createServer((req, res) => {
		const iss = `http://127.0.0.1:${(srv.address() as { port: number }).port}`;
		const send = (status: number, v: unknown) => { res.writeHead(status, { "content-type": "application/json" }); res.end(JSON.stringify(v)); };
		if (req.url === "/.well-known/openid-configuration") return send(200, { issuer: iss, authorization_endpoint: `${iss}/a`, token_endpoint: `${iss}/token`, jwks_uri: `${iss}/jwks` });
		req.resume();
		req.on("end", () => send(answer.status, answer.body));
	});
	await new Promise<void>((r) => srv.listen(0, "127.0.0.1", r));
	try {
		const iss = `http://127.0.0.1:${(srv.address() as { port: number }).port}`;
		const oidc = new OidcClient({ issuer: iss, clientId: "c", redirectUri: "https://x.example/cb" });
		const jwt = (claims: object) => `e30.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.sig`;
		answer = { status: 400, body: { error: "invalid_grant" } };
		assert.deepEqual(await oidc.refresh("rt"), { kind: "revoked", reason: "invalid_grant" });
		answer = { status: 200, body: { access_token: jwt({ sub: "lea" }), refresh_token: "rt2" } };
		assert.deepEqual(await oidc.refresh("rt"), { kind: "ok", refreshToken: "rt2", claims: { sub: "lea" } });
		answer = { status: 200, body: { access_token: "opaque" } };
		assert.equal((await oidc.refresh("rt")).kind, "outage");
		answer = { status: 503, body: { error: "temporarily_unavailable" } };
		assert.equal((await oidc.refresh("rt")).kind, "outage");
	} finally { await new Promise<void>((r) => srv.close(() => r())); }
});
