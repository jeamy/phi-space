// The authorization server of the MCP layer (docs/mcp-contract.en.md, section 5): configuration, crypto, the fetch of
// foreign documents, clients, the sign-in with parking and consent, the token endpoint, the access check, revocation,
// the upstream check, events, and a whole connection through `mcpHandler`. Cases after the template's tests.
import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, randomBytes, sign } from "node:crypto";
import { test } from "node:test";
import { checkTools, mcpHandler, PROTOCOL_2026 } from "../src/mcp/index.ts";
import {
	addressBlocked, afterSignIn, afterSignOut, authorizationServerMetadata, authorize, checkAccess, checkCimdDocument, checkFetchUrl,
	cimdCacheUntil, clientAllowed, connections, consent, DCR_PREFIX, hashValue, isCimdClientId, jwks, knownClient, mcpAuthConfig,
	newSigningJwk, open, protectedResourceMetadata, randomValue, redirectMatches, registerRequest, resolveClient, resume,
	revokeClientGrants, revokeConnection, revokeRequest, safeFetch, SafeFetchError, seal, slugFor, tokenRequest, upstreamChecker,
	wwwAuthenticate, type McpAuthConfigInput, type McpGrantEntry, type UpstreamAnswer,
} from "../src/mcp/auth/index.ts";
import { issueAccessToken } from "../src/mcp/auth/token.ts";
import {
	CHATGPT, CLAUDE, CLAUDE_CODE, CLAUDE_REDIRECT, fakeResolver, fakeTransport, fixture, ORIGIN, pkce, PUBLIC_IP, VSCODE, world,
} from "./support/mcp-auth.ts";

const HOUR = 3600 * 1000, DAY = 24 * HOUR;
const scopes = { offered: ["a:read", "a:write"], default: ["a:read"], readOnly: ["a:read"], includes: {} };
const input = (o: Partial<McpAuthConfigInput> = {}): McpAuthConfigInput => ({
	origin: "https://x.example", signing: [{ kid: "k", privateJwk: newSigningJwk() }], sealing: [{ kid: "s", key: randomBytes(32) }], scopes, ...o,
});

// ---------------------------------------------------------------------------
// Configuration and crypto

test("config: defaults and canonical addresses; https unless local; keys, scopes and lifetimes checked", () => {
	const c = mcpAuthConfig(input({ origin: "HTTPS://X.Example:443", mcpPath: "/api/mcp/" }));
	assert.equal(c.issuer, "https://x.example");
	assert.equal(c.resource, "https://x.example/api/mcp");
	assert.equal(c.host, "x.example");
	assert.equal(c.lifetimes.accessToken, 900);
	assert.equal(c.lifetimes.grantMax, 90 * 86400);
	assert.equal(c.replayRing, 5);
	assert.equal(mcpAuthConfig(input({ origin: "http://localhost:4100", local: true })).issuer, "http://localhost:4100");
	for (const bad of [
		input({ origin: "http://x.example" }), input({ origin: "http://localhost:4100" }), input({ origin: "https://x.example/path" }),
		input({ origin: "https://u:p@x.example" }), input({ mcpPath: "/" }), input({ signing: [] }), input({ sealing: [{ kid: "s", key: randomBytes(16) }] }),
		input({ signing: [{ kid: "k", privateJwk: { kty: "EC", crv: "P-384", d: "x" } }] }),
		input({ scopes: { ...scopes, default: ["b"] } }), input({ scopes: { ...scopes, includes: { "a:write": ["c"] } } }),
		input({ replayRing: 0 }), input({ lifetimes: { grantIdle: 100 * 86400 } }), input({ lifetimes: { cimdCache: 10 } }),
	]) assert.throws(() => mcpAuthConfig(bad), { name: "McpAuthConfigError" });
});

test("crypto: hashes, random values; sealing with a ring of keys, a changed value is noticed", () => {
	assert.equal(hashValue("abc"), createHash("sha256").update("abc").digest("base64url"));
	assert.match(randomValue(), /^[A-Za-z0-9_-]{43}$/);
	assert.throws(() => randomValue(8), RangeError);
	const old = { kid: "old", key: randomBytes(32) }, cur = { kid: "new", key: randomBytes(32) };
	const sealed = seal([old], "secret refresh token");
	assert.match(sealed.value, /^v1\.old\./);
	assert.ok(!sealed.value.includes("secret"));
	assert.equal(open([cur, old], sealed), "secret refresh token", "an old key still opens");
	assert.throws(() => open([cur], sealed), /not in the ring/);
	const parts = sealed.value.split(".");
	parts[3] = Buffer.from("tampered!").toString("base64url");
	assert.throws(() => open([old], { ...sealed, value: parts.join(".") }));
	assert.throws(() => open([old], { kid: "new", value: sealed.value }), /malformed/, "the kid is bound to the value");
});

test("JWKS: public parts only, the current key first, the old one stays and verifies its tokens", async () => {
	const w = await world();
	const old = w.config.signing[0]!;
	const token = issueAccessToken(w.config, { sub: "s", clientId: CLAUDE, scopes: ["files:read"], grantId: "g" }, w.now).token;
	const turned = { ...w.config, signing: [{ kid: "k2", privateJwk: newSigningJwk() }, old] };
	const keys = jwks(turned).keys;
	assert.deepEqual(keys.map((k) => k.kid), ["k2", "k1"]);
	for (const k of keys) { assert.equal(k.d, undefined); assert.equal(k.alg, "ES256"); assert.equal(k.use, "sig"); }
	const { readAccessToken } = await import("../src/mcp/auth/verify.ts");
	assert.ok(readAccessToken(turned, token, w.now), "a token of the old key verifies with the turned JWKS");
	assert.ok(readAccessToken(turned, issueAccessToken(turned, { sub: "s", clientId: CLAUDE, scopes: [], grantId: "g" }, w.now).token, w.now));
});

test("metadata (RFC 9728, RFC 8414) and WWW-Authenticate", async () => {
	const w = await world();
	assert.deepEqual(protectedResourceMetadata(w.config, { name: "FILES" }), {
		resource: `${ORIGIN}/api/mcp`, authorization_servers: [ORIGIN], scopes_supported: ["files:read", "files:write"], bearer_methods_supported: ["header"], resource_name: "FILES",
	});
	const m = authorizationServerMetadata(w.config, { dcrOn: false });
	assert.equal(m.issuer, ORIGIN);
	assert.equal(m.authorization_endpoint, `${ORIGIN}/oauth/authorize`);
	assert.equal(m.client_id_metadata_document_supported, true);
	assert.equal(m.authorization_response_iss_parameter_supported, true);
	assert.deepEqual(m.code_challenge_methods_supported, ["S256"]);
	assert.equal("registration_endpoint" in m, false);
	assert.equal(authorizationServerMetadata(w.config, { dcrOn: true }).registration_endpoint, `${ORIGIN}/oauth/register`);
	assert.equal(wwwAuthenticate(w.config), `Bearer resource_metadata="${ORIGIN}/.well-known/oauth-protected-resource/api/mcp", scope="files:read files:write"`);
	assert.match(wwwAuthenticate(w.config, { error: "insufficient_scope", scope: ["files:write"], description: 'say "hi"\n' }), /error="insufficient_scope", scope="files:write", error_description="say \\"hi\\""$/);
});

// ---------------------------------------------------------------------------
// Fetching foreign documents

test("blocked addresses: private, reserved, IPv4 inside IPv6", () => {
	for (const a of ["127.0.0.1", "10.1.2.3", "172.16.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "::", "fc00::1", "fe80::1",
		"::ffff:127.0.0.1", "::ffff:10.0.0.1", "64:ff9b::a00:1", "2002::1", "2001:db8::1", "ff02::1", "not an ip"]) assert.equal(addressBlocked(a), true, a);
	for (const a of [PUBLIC_IP, "2606:4700::1111", "::ffff:93.184.216.34"]) assert.equal(addressBlocked(a), false, a);
	assert.throws(() => checkFetchUrl("http://claude.ai/x"), SafeFetchError);
	assert.throws(() => checkFetchUrl("https://u:p@claude.ai/x"), SafeFetchError);
	assert.throws(() => checkFetchUrl("https://127.0.0.1/x"), { reason: "address" });
	assert.throws(() => checkFetchUrl("https://[::1]/x"), { reason: "address" });
});

test("safe fetch: the user agent; a private resolution refused before connecting; rebinding; redirects; size; status", async () => {
	const t = fakeTransport({
		"https://a.example/doc": { body: "{}" },
		"https://a.example/moved": { status: 302, headers: { location: "/doc" } },
		"https://a.example/away": { status: 302, headers: { location: "https://b.example/doc" } },
		"https://a.example/big": { body: "x".repeat(70 * 1024) },
		"https://a.example/claims": { headers: { "content-length": String(1 << 20) }, body: "{}" },
		"https://a.example/gone": { status: 404 },
		"https://a.example/slow": { body: [], hang: true },
	});
	const r = fakeResolver({ "a.example": PUBLIC_IP, "b.example": PUBLIC_IP, "inner.example": "10.0.0.5", "flip.example": [PUBLIC_IP, "127.0.0.1"] });
	const o = { transport: t, resolver: r };
	const ok = await safeFetch("https://a.example/doc", o);
	assert.equal(ok.text, "{}");
	assert.equal(t.connected[0]!.headers["user-agent"], "phi-spaces-mcp/0.1");
	assert.equal(t.connected[0]!.address, PUBLIC_IP);
	await assert.rejects(safeFetch("https://inner.example/doc", o), { reason: "address" });
	assert.equal(t.connected.length, 1, "no connection to a private address");
	assert.equal((await safeFetch("https://a.example/moved", o)).url, "https://a.example/doc");
	await assert.rejects(safeFetch("https://a.example/away", o), { reason: "redirect" });
	await assert.rejects(safeFetch("https://a.example/big", o), { reason: "size" });
	await assert.rejects(safeFetch("https://a.example/claims", o), { reason: "size" });
	await assert.rejects(safeFetch("https://a.example/gone", o), { reason: "status" });
	await assert.rejects(safeFetch("https://a.example/slow", { ...o, timeMs: 50 }), { reason: "time" });
	const flip = fakeTransport({ "https://flip.example/doc": { body: "{}" } });
	await safeFetch("https://flip.example/doc", { transport: flip, resolver: r });
	await assert.rejects(safeFetch("https://flip.example/doc", { transport: flip, resolver: r }), { reason: "address" }, "the second resolution is private");
});

// ---------------------------------------------------------------------------
// Clients

test("the CIMD documents of real clients are accepted; known clients by their full id", () => {
	for (const [name, id] of [["claude", CLAUDE], ["claude-code", CLAUDE_CODE], ["chatgpt", CHATGPT], ["vscode", VSCODE]] as const) {
		const m = checkCimdDocument(id, JSON.parse(fixture(name)));
		assert.ok(m.redirect_uris.length > 0);
		assert.ok(m.grant_types!.every((g) => g === "authorization_code" || g === "refresh_token"), "unoffered grant types dropped");
	}
	assert.equal(slugFor(CLAUDE, "cimd"), "claude");
	assert.equal(slugFor(CLAUDE_CODE, "cimd"), "claude-code");
	assert.equal(knownClient("https://chatgpt.com/oauth/abc_123/client.json")?.slug, "chatgpt");
	assert.equal(slugFor("https://Other.Example:8443/c.json", "cimd"), "other.example");
	assert.equal(slugFor("dcr_x", "dcr"), "dcr");
	assert.throws(() => checkCimdDocument(CLAUDE, { ...JSON.parse(fixture("claude")), client_id: "https://evil.example/c" }), { reason: "cimd-document" });
	assert.throws(() => checkCimdDocument(CLAUDE, { ...JSON.parse(fixture("claude")), client_secret: "x" }), { reason: "cimd-document" });
	assert.throws(() => checkCimdDocument(CLAUDE, { ...JSON.parse(fixture("claude")), redirect_uris: ["http://evil.example/cb"] }), { reason: "cimd-document" });
	assert.throws(() => checkCimdDocument(CLAUDE, { ...JSON.parse(fixture("claude")), token_endpoint_auth_method: "client_secret_post" }), { reason: "cimd-document" });
	assert.equal(checkCimdDocument(CLAUDE, { ...JSON.parse(fixture("claude")), client_name: "Cl‮aude\u0000" + "x".repeat(200) }).client_name!.length, 100);
});

test("client ids, redirects (loopback with any port), cache lifetimes, allowed clients", () => {
	assert.equal(isCimdClientId(CLAUDE), true);
	for (const bad of ["http://claude.ai/x", "https://claude.ai/", "https://claude.ai/x?y=1", "https://claude.ai/x#f", "https://CLAUDE.ai/x", "https://claude.ai:443/x", "https://claude.ai/a/../x"]) assert.equal(isCimdClientId(bad), false, bad);
	assert.equal(redirectMatches(["http://localhost/callback"], "http://localhost:51234/callback"), true);
	assert.equal(redirectMatches(["http://localhost/callback"], "http://localhost:51234/other"), false);
	assert.equal(redirectMatches(["https://x.example/cb"], "https://x.example:444/cb"), false);
	assert.equal(redirectMatches([CLAUDE_REDIRECT], CLAUDE_REDIRECT), true);
	const t0 = 0;
	assert.equal(cimdCacheUntil(null, t0, 86400), 86400 * 1000);
	assert.equal(cimdCacheUntil("max-age=10", t0, 86400), 60 * 1000);
	assert.equal(cimdCacheUntil("public, max-age=600", t0, 86400), 600 * 1000);
	assert.equal(cimdCacheUntil("max-age=999999", t0, 86400), 86400 * 1000);
	assert.equal(cimdCacheUntil("no-store", t0, 86400), 60 * 1000);
	const s = { mcpOn: true, allowedClients: [CLAUDE, CHATGPT], otherCimdClients: false, dcrOn: false, readOnly: false, allowedOrigins: [] };
	assert.equal(clientAllowed(CLAUDE, "cimd", s), true);
	assert.equal(clientAllowed(CLAUDE_CODE, "cimd", s), false, "a known client only from the list");
	assert.equal(clientAllowed("https://chatgpt.com/oauth/abc/client.json", "cimd", s), true);
	assert.equal(clientAllowed("https://other.example/c.json", "cimd", s), false);
	assert.equal(clientAllowed("https://other.example/c.json", "cimd", { ...s, otherCimdClients: true }), true);
	assert.equal(clientAllowed(CLAUDE_CODE, "cimd", { ...s, otherCimdClients: true }), false, "known clients never through the other switch");
	assert.equal(clientAllowed("dcr_x", "dcr", s), false);
	assert.equal(clientAllowed(CLAUDE, "cimd", { ...s, mcpOn: false }), false);
});

test("resolving: a CIMD document fetched once, stored with slug and expiry, then from the cache; a private host refused", async () => {
	const w = await world({ settings: { otherCimdClients: true }, answers: { "https://inner.example/c.json": { body: "{}" } } });
	const c = await resolveClient(CLAUDE, w.deps());
	assert.equal(c.slug, "claude");
	assert.equal(c.expires, w.now + HOUR, "max-age of the answer");
	await resolveClient(CLAUDE, w.deps());
	assert.equal(w.transport.connected.length, 1);
	w.resolver.calls.length = 0;
	await assert.rejects(resolveClient("https://inner.example/c.json", { ...w.deps(), fetch: { ...w.fetch, resolver: fakeResolver({ "inner.example": "10.0.0.1" }) } }), { reason: "cimd-fetch", fetch: "address" });
	await assert.rejects(resolveClient("https://other.example/x?y", w.deps()), { reason: "client-id" });
	await assert.rejects(resolveClient("dcr_unknown", w.deps()), { reason: "not-allowed" });
	assert.equal(w.transport.connected.length, 1, "refusals without a fetch");
});

test("DCR: off is 404 and no registration endpoint; on registers, a secret kept only as its hash", async () => {
	const off = await world();
	const body = JSON.stringify({ redirect_uris: ["https://app.example/cb"], token_endpoint_auth_method: "none", client_name: "App" });
	assert.equal((await registerRequest(off.req("/oauth/register", { headers: { "content-type": "application/json" }, body }), off.deps())).status, 404);
	assert.equal(off.events.at(-1)?.type, "dcr.rejected");
	const w = await world({ settings: { dcrOn: true } });
	const r = await registerRequest(w.req("/oauth/register", { headers: { "content-type": "application/json" }, body }), w.deps());
	assert.equal(r.status, 201);
	const reg = await r.json() as { client_id: string; client_secret?: string };
	assert.ok(reg.client_id.startsWith(DCR_PREFIX));
	assert.equal(reg.client_secret, undefined);
	assert.equal((await resolveClient(reg.client_id, w.deps())).kind, "dcr");
	const s = await registerRequest(w.req("/oauth/register", { headers: { "content-type": "application/json" }, body: JSON.stringify({ redirect_uris: ["https://app.example/cb"] }) }), w.deps());
	const sec = await s.json() as { client_id: string; client_secret: string; token_endpoint_auth_method: string };
	assert.equal(sec.token_endpoint_auth_method, "client_secret_basic");
	const stored = await w.store.clientGet(sec.client_id, w.now);
	assert.equal(stored?.secretHash, hashValue(sec.client_secret));
	assert.ok(!JSON.stringify(stored).includes(sec.client_secret));
	for (const [type, b] of [["text/plain", body], ["application/json", "{"], ["application/json", JSON.stringify({ redirect_uris: ["http://evil.example/cb"] })], ["application/json", "x".repeat(20000)]] as const) {
		const bad = await registerRequest(w.req("/oauth/register", { headers: { "content-type": type }, body: b }), w.deps());
		assert.equal(bad.status, 400, `${type} ${b.slice(0, 20)}`);
	}
	assert.deepEqual(w.events.map((e) => e.type), ["client.registered", "client.registered", "dcr.rejected", "dcr.rejected", "dcr.rejected", "dcr.rejected"]);
});

// ---------------------------------------------------------------------------
// The sign-in

test("the whole way: authorize, sign-in, consent, token, refresh, access", async () => {
	const w = await world();
	const s = await w.signIn({ state: "st-9" });
	assert.equal(s.taken, "taken");
	assert.match(s.authorize.kind === "signIn" ? s.authorize.setCookie : "", /^__Host-phi-mcp-park=[A-Za-z0-9_-]{43}; Path=\/; HttpOnly; SameSite=Lax; Max-Age=600; Secure$/);
	assert.equal(s.resume.kind, "consentView");
	if (s.resume.kind === "consentView") {
		assert.equal(s.resume.view.host, "claude.ai");
		assert.equal(s.resume.view.clientName, "Claude");
		assert.deepEqual(s.resume.view.scopes, ["files:read", "files:write"]);
		assert.equal(s.resume.view.readOnlyChoice, true);
		assert.equal(s.resume.view.localhostOnly, false);
	}
	assert.equal(s.url.searchParams.get("state"), "st-9");
	assert.equal(s.url.searchParams.get("iss"), ORIGIN);
	const c = await w.connect();
	assert.equal(c.scope, "files:read files:write");
	assert.equal(c.expires_in, 900);
	const access = await checkAccess(w.bearer(c.access_token), w.deps());
	assert.ok(access.ok);
	if (access.ok) {
		assert.deepEqual(access.ctx.person, { subject: "sub-1", name: "Ada" });
		assert.equal(access.ctx.source, "mcp:claude");
		assert.deepEqual(access.ctx.scopes, ["files:read", "files:write"]);
		assert.equal(access.ctx.readOnly, false);
	}
	const g = (await w.store.grantsList({ person: "u1" }))[0]!;
	assert.equal(open(w.config.sealing, g.upstream!.refreshToken), "upstream-rt-1");
	const r = await w.refresh(CLAUDE, c.refresh_token);
	assert.equal(r.status, 200);
	assert.equal(r.headers.get("cache-control"), "no-store");
	const next = await r.json() as { refresh_token: string; access_token: string };
	assert.notEqual(next.refresh_token, c.refresh_token);
	assert.ok((await checkAccess(w.bearer(next.access_token), w.deps())).ok);
});

test("authorize: error pages before a valid client and redirect; after them a redirect with error, state and iss, nothing parked", async () => {
	const w = await world();
	const { challenge } = pkce();
	const page = async (p: Record<string, string>) => { const r = await authorize(w.req(w.authorizeUrl(p)), w.deps()); return r.kind === "errorPage" ? r.error : r.kind; };
	assert.equal(await page({ redirect_uri: CLAUDE_REDIRECT, code_challenge: challenge }), "client-id");
	assert.equal(await page({ client_id: "https://evil.example/c.json", redirect_uri: CLAUDE_REDIRECT, code_challenge: challenge }), "client-not-allowed");
	assert.equal(await page({ client_id: CLAUDE, redirect_uri: "https://evil.example/cb", code_challenge: challenge }), "redirect-uri");
	const codes = async () => (await w.store.grantsList({})).length;
	const err = async (p: Record<string, string>) => {
		const r = await authorize(w.req(w.authorizeUrl({ client_id: CLAUDE, redirect_uri: CLAUDE_REDIRECT, state: "s1", ...p })), w.deps());
		assert.equal(r.kind, "redirect");
		const u = new URL(r.kind === "redirect" ? r.location : "");
		assert.equal(u.searchParams.get("iss"), ORIGIN);
		assert.equal(u.searchParams.get("state"), "s1");
		return u.searchParams.get("error");
	};
	assert.equal(await err({}), "invalid_request", "no code_challenge");
	assert.equal(await err({ code_challenge: challenge, code_challenge_method: "plain" }), "invalid_request");
	assert.equal(await err({ code_challenge: challenge, response_type: "token" }), "unsupported_response_type");
	assert.equal(await err({ code_challenge: challenge, resource: "https://other.example/api/mcp" }), "invalid_target");
	assert.equal(await err({ code_challenge: challenge, scope: "files:read admin" }), "invalid_scope");
	assert.equal(await codes(), 0);
	assert.equal(w.events.filter((e) => e.type === "authorize.rejected").length, 8, "one event per refusal");
	w.settings.mcpOn = false;
	assert.equal(await page({ client_id: CLAUDE, redirect_uri: CLAUDE_REDIRECT, code_challenge: challenge }), "mcp-off");
});

test("resume: no cookie, a foreign cookie, an unknown id; no session means sign in; a session without sign-in a page", async () => {
	const w = await world();
	const { challenge } = pkce();
	const a = await authorize(w.req(w.authorizeUrl({ client_id: CLAUDE, redirect_uri: CLAUDE_REDIRECT, code_challenge: challenge })), w.deps());
	assert.equal(a.kind, "signIn");
	if (a.kind !== "signIn") return;
	const cookie = a.setCookie.split(";")[0]!, id = a.next.split("/").pop()!;
	const at = async (o: { cookie?: string; session?: string }, parkId = id) => { const r = await resume(parkId, w.req(a.next, o), w.deps()); return r.kind === "errorPage" ? r.error : r.kind; };
	assert.equal(await at({ session: "u1" }), "browser");
	assert.equal(await at({ cookie: `__Host-phi-mcp-park=${randomValue(32)}`, session: "u1" }), "browser");
	assert.equal(await at({ cookie }, randomValue(32)), "expired");
	assert.equal(await at({ cookie }), "signIn");
	assert.equal(await at({ cookie, session: "u1" }), "sign-in-incomplete");
	assert.equal(await afterSignIn({ next: a.next, request: w.req("/cb"), account: w.accounts.get("u1")! }, w.deps()), "browser");
	assert.equal(await afterSignIn({ next: "/elsewhere", request: w.req("/cb", { cookie }), account: w.accounts.get("u1")! }, w.deps()), "no-park");
});

test("without an upstream token (no offline_access): an error to the client and the park used; allowed when the instance needs none", async () => {
	const w = await world();
	const s = await w.signIn({ upstream: null });
	assert.equal(s.url.searchParams.get("error"), "server_error");
	assert.equal(s.code, null);
	const plain = await world({ requireUpstream: false });
	const c = await plain.connect({ upstream: null });
	assert.ok((await checkAccess(plain.bearer(c.access_token), plain.deps())).ok);
	assert.equal((await plain.store.grantsList({}))[0]!.upstream, undefined);
});

test("consent: deny gives access_denied; read only cuts the scopes; only the signed-in person of the park; POST only", async () => {
	const w = await world();
	const { challenge } = pkce();
	const start = async () => {
		const a = await authorize(w.req(w.authorizeUrl({ client_id: CLAUDE, redirect_uri: CLAUDE_REDIRECT, code_challenge: challenge })), w.deps());
		if (a.kind !== "signIn") throw new Error("no sign-in");
		const cookie = a.setCookie.split(";")[0]!, id = a.next.split("/").pop()!;
		await afterSignIn({ next: a.next, request: w.req("/cb", { cookie }), account: w.accounts.get("u2")!, upstreamRefreshToken: "up" }, w.deps());
		return { cookie, id };
	};
	const p1 = await start();
	assert.equal((await consent(p1.id, w.req("/c", { method: "GET", cookie: p1.cookie, session: "u2" }), { allow: true }, w.deps())).kind, "errorPage");
	const other = await consent(p1.id, w.req("/c", { method: "POST", cookie: p1.cookie, session: "u1" }), { allow: true }, w.deps());
	assert.equal(other.kind === "errorPage" && other.error, "account");
	const no = await consent(p1.id, w.req("/c", { method: "POST", cookie: p1.cookie, session: "u2" }), { allow: false }, w.deps());
	assert.equal(no.kind === "redirect" && new URL(no.location).searchParams.get("error"), "access_denied");
	const p2 = await start();
	const ro = await consent(p2.id, w.req("/c", { method: "POST", cookie: p2.cookie, session: "u2" }), { allow: true, readOnly: true }, w.deps());
	assert.equal(ro.kind, "redirect");
	const code = ro.kind === "redirect" ? new URL(ro.location).searchParams.get("code")! : "";
	assert.equal((await w.store.codeGet("code", hashValue(code), w.now))?.readOnly, true);
	assert.deepEqual((await w.store.codeGet("code", hashValue(code), w.now))?.scopes, ["files:read"]);
});

test("an existing grant with the same or wider rights: the code without the consent page (grant.extended)", async () => {
	const w = await world();
	await w.connect();
	const again = await w.signIn({ scope: "files:read" });
	assert.equal(again.resume.kind, "redirect", "no consent page");
	assert.ok(w.events.some((e) => e.type === "grant.extended"));
	await w.store.grantsRevokeFor({ sub: "sub-1" }, "test", w.now);
	assert.equal((await w.signIn()).resume.kind, "consentView", "a revoked grant asks again");
});

test("application data: the consent's appData reaches the grant, a code without consent carries the covering grant's, a wrong one throws", async () => {
	const w = await world();
	const c = await w.connect({ appData: { agent: "mcp-a1", folders: "2" } });
	const r = await checkAccess(w.bearer(c.access_token), w.deps());
	assert.ok(r.ok);
	assert.deepEqual(r.grant.appData, { agent: "mcp-a1", folders: "2" });
	const again = await w.connect({ scope: "files:read" });
	assert.equal(again.resume.kind, "redirect", "no consent page");
	const r2 = await checkAccess(w.bearer(again.access_token), w.deps());
	assert.ok(r2.ok);
	assert.notEqual(r2.grant.id, r.grant.id);
	assert.deepEqual(r2.grant.appData, { agent: "mcp-a1", folders: "2" });
	const plain = await w.connect({ person: "u2" });
	const r3 = await checkAccess(w.bearer(plain.access_token), w.deps());
	assert.ok(r3.ok);
	assert.equal(r3.grant.appData, undefined);
	await w.store.grantsRevokeFor({ sub: "sub-2" }, "test", w.now);
	for (const bad of [{ "a b": "x" }, { a: 1 }, { a: "x".repeat(513) }, Object.fromEntries(Array.from({ length: 17 }, (_, i) => [`k${i}`, "v"]))])
		await assert.rejects(w.signIn({ person: "u2", scope: "files:write", appData: bad as Record<string, string> }), TypeError);
});

test("Claude Code: a loopback redirect with any port; read-only instance cuts scopes and forces read only", async () => {
	const w = await world({ settings: { readOnly: true } });
	const s = await w.signIn({ clientId: CLAUDE_CODE, redirectUri: "http://localhost:53682/callback" });
	assert.equal(s.resume.kind === "consentView" && s.resume.view.localhostOnly, true);
	assert.equal(s.resume.kind === "consentView" && s.resume.view.readOnlyForced, true);
	assert.deepEqual(s.resume.kind === "consentView" && s.resume.view.scopes, ["files:read"]);
	const c = await w.connect({ clientId: CLAUDE_CODE, redirectUri: "http://127.0.0.1:40000/callback" });
	assert.equal(c.scope, "files:read");
	const a = await checkAccess(w.bearer(c.access_token), w.deps());
	assert.equal(a.ok && a.ctx.readOnly, true);
	assert.equal(a.ok && a.ctx.source, "mcp:claude-code");
});

// ---------------------------------------------------------------------------
// The token endpoint

test("code: used once; a replay revokes the grant made from it; a wrong attempt uses it up; parallel: one grant", async () => {
	const w = await world();
	const s = await w.signIn();
	const form = { grant_type: "authorization_code", code: s.code!, code_verifier: s.verifier, redirect_uri: CLAUDE_REDIRECT, client_id: CLAUDE };
	const first = await tokenRequest(w.req("/oauth/token", { form }), w.deps());
	assert.equal(first.status, 200);
	const t = await first.json() as { access_token: string };
	const replay = await tokenRequest(w.req("/oauth/token", { form }), w.deps());
	assert.equal((await replay.json() as { error: string }).error, "invalid_grant");
	assert.equal(w.events.at(-1)?.type, "code.replay");
	assert.equal((await checkAccess(w.bearer(t.access_token), w.deps())).ok, false, "the grant of the replayed code is revoked");

	const s2 = await w.signIn({ person: "u2" });
	const wrong = await tokenRequest(w.req("/oauth/token", { form: { ...form, code: s2.code!, code_verifier: pkce().verifier } }), w.deps());
	assert.equal((await wrong.json() as { error: string }).error, "invalid_grant");
	const late = await tokenRequest(w.req("/oauth/token", { form: { ...form, code: s2.code!, code_verifier: s2.verifier } }), w.deps());
	assert.equal(late.status, 400, "the wrong attempt used the code");

	const s3 = await w.signIn({ person: "u2" });
	const all = await Promise.all(Array.from({ length: 5 }, () => tokenRequest(w.req("/oauth/token", { form: { ...form, code: s3.code!, code_verifier: s3.verifier } }), w.deps())));
	assert.equal(all.filter((r) => r.status === 200).length, 1);
});

test("refresh: a token of the ring revokes; an older or random one is refused without revoking; parallel at most one", async () => {
	const w = await world();
	const c = await w.connect();
	let rt = c.refresh_token;
	const used: string[] = [];
	for (let i = 0; i < 6; i++) {
		const r = await w.refresh(CLAUDE, rt);
		assert.equal(r.status, 200);
		used.push(rt);
		rt = (await r.json() as { refresh_token: string }).refresh_token;
	}
	assert.equal((await w.refresh(CLAUDE, used[0]!)).status, 400, "older than the ring");
	assert.equal((await w.refresh(CLAUDE, randomValue())).status, 400);
	assert.equal((await w.store.grantsList({})).length, 1, "nothing revoked");
	assert.equal((await w.refresh(CLAUDE, used.at(-1)!)).status, 400);
	assert.equal(w.events.at(-1)?.type, "refresh.replay");
	assert.equal((await w.refresh(CLAUDE, rt)).status, 400, "the current one is dead as well");

	const p = await w.connect({ person: "u2" });
	const results = await Promise.all(Array.from({ length: 4 }, () => w.refresh(CLAUDE, p.refresh_token)));
	assert.ok(results.filter((r) => r.status === 200).length <= 1);
});

test("refresh: scope narrowing and beyond; revoked, expired, another client, a blocked account; the upstream check", async () => {
	const w = await world();
	const c = await w.connect();
	const narrow = await w.refresh(CLAUDE, c.refresh_token, { scope: "files:read" });
	const n = await narrow.json() as { scope: string; refresh_token: string; access_token: string };
	assert.equal(n.scope, "files:read");
	const a = await checkAccess(w.bearer(n.access_token), w.deps());
	assert.deepEqual(a.ok && a.ctx.scopes, ["files:read"]);
	assert.equal((await (await w.refresh(CLAUDE, n.refresh_token, { scope: "files:admin" })).json() as { error: string }).error, "invalid_scope");

	const other = await w.connect({ clientId: CLAUDE_CODE, redirectUri: "http://localhost:5000/callback" });
	assert.equal((await w.refresh(CLAUDE, other.refresh_token)).status, 400, "another client's token");
	w.accounts.set("u1", { ...w.accounts.get("u1")!, active: false });
	assert.equal((await w.refresh(CLAUDE_CODE, other.refresh_token)).status, 400);
	assert.equal(w.events.at(-1)?.type, "grant.revoked");
	w.accounts.set("u1", { ...w.accounts.get("u1")!, active: true });

	const u = await w.connect({ person: "u2" });
	const revoked = await tokenRequest(w.req("/oauth/token", { form: { grant_type: "refresh_token", refresh_token: u.refresh_token, client_id: CLAUDE } }), { ...w.deps(), upstreamCheck: async () => "revoked" });
	assert.equal(revoked.status, 400);
	assert.equal(w.events.at(-1)?.type, "upstream.revoked");
	const later = await w.connect({ person: "u2" });
	w.now += 31 * DAY;
	assert.equal((await w.refresh(CLAUDE, later.refresh_token)).status, 400, "idle too long");
});

test("a changed client (its redirect gone) revokes the grant on refresh", async () => {
	const w = await world();
	const c = await w.connect();
	const entry = (await w.store.clientGet(CLAUDE, w.now))!;
	await w.store.clientPut({ ...entry, metadata: { ...entry.metadata, redirect_uris: ["https://claude.ai/other"] } });
	assert.equal((await w.refresh(CLAUDE, c.refresh_token)).status, 400);
	assert.equal((w.events.at(-1) as { reason?: string }).reason, "client-changed");
});

test("client authentication: the method must match; secret by Basic and post; two methods; private_key_jwt with RS256", async () => {
	const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
	const jwk = { ...publicKey.export({ format: "jwk" }), kid: "rsa-1", use: "sig", alg: "RS256" };
	const w = await world({ settings: { dcrOn: true }, answers: { "https://chatgpt.com/oauth/jwks.json": { body: JSON.stringify({ keys: [jwk] }) } } });
	const b64 = (v: unknown) => Buffer.from(JSON.stringify(v)).toString("base64url");
	const assertion = (p: Record<string, unknown>, alg = "RS256") => {
		const input = `${b64({ alg, kid: "rsa-1", typ: "JWT" })}.${b64({ iss: CHATGPT, sub: CHATGPT, aud: `${ORIGIN}/oauth/token`, exp: Math.floor(w.now / 1000) + 300, jti: randomValue(16), ...p })}`;
		return `${input}.${sign("sha256", Buffer.from(input), privateKey).toString("base64url")}`;
	};
	const redirect = "https://chatgpt.com/connector_platform_oauth_redirect";
	const s = await w.signIn({ clientId: CHATGPT, redirectUri: redirect });
	const jti = randomValue(16);
	const form = (a: string) => ({ grant_type: "authorization_code", code: s.code!, code_verifier: s.verifier, redirect_uri: redirect, client_assertion_type: "urn:ietf:params:oauth:client-assertion-type:jwt-bearer", client_assertion: a });
	const token = (a: string) => tokenRequest(w.req("/oauth/token", { form: form(a) }), w.deps());
	for (const bad of [assertion({ aud: "https://elsewhere.example" }), assertion({ iss: "https://evil.example" }), assertion({ exp: Math.floor(w.now / 1000) + 3600 }),
		assertion({ exp: Math.floor(w.now / 1000) - 3600 }), assertion({}, "HS256"), assertion({}).slice(0, -4) + "AAAA"]) {
		const r = await token(bad);
		assert.equal(r.status, 401, bad.slice(0, 30));
	}
	const ok = await token(assertion({ aud: ORIGIN, jti }));
	assert.equal(ok.status, 200, JSON.stringify(await ok.clone().json()));
	const again = await tokenRequest(w.req("/oauth/token", { form: { grant_type: "refresh_token", refresh_token: (await ok.json() as { refresh_token: string }).refresh_token, client_assertion_type: "urn:ietf:params:oauth:client-assertion-type:jwt-bearer", client_assertion: assertion({ jti }) } }), w.deps());
	assert.equal(again.status, 401, "a jti only once");

	const reg = await (await registerRequest(w.req("/oauth/register", { headers: { "content-type": "application/json" }, body: JSON.stringify({ redirect_uris: ["https://app.example/cb"], token_endpoint_auth_method: "client_secret_post" }) }), w.deps())).json() as { client_id: string; client_secret: string };
	const t = (form: Record<string, string>, headers: Record<string, string> = {}) => tokenRequest(w.req("/oauth/token", { form: { grant_type: "refresh_token", refresh_token: "x".repeat(43), ...form }, headers }), w.deps());
	assert.equal((await (await t({ client_id: reg.client_id, client_secret: "wrong" })).json() as { error: string }).error, "invalid_client");
	assert.equal((await (await t({ client_id: reg.client_id, client_secret: reg.client_secret })).json() as { error: string }).error, "invalid_grant", "authenticated, the token unknown");
	const basic = `Basic ${Buffer.from(`${reg.client_id}:${reg.client_secret}`).toString("base64")}`;
	const wrongMethod = await t({}, { authorization: basic });
	assert.equal(wrongMethod.status, 401);
	assert.equal(wrongMethod.headers.get("www-authenticate"), 'Basic realm="oauth"');
	assert.equal((await (await t({ client_secret: "x" }, { authorization: basic })).json() as { error: string }).error, "invalid_request", "two methods");
	assert.equal((await (await t({ client_id: CLAUDE, client_secret: "x" })).json() as { error: string }).error, "invalid_client", "a public client with a secret");
});

test("the endpoint: form type, a parameter twice, grant_type, the method, MCP off", async () => {
	const w = await world();
	const post = (body: string, type = "application/x-www-form-urlencoded") => tokenRequest(w.req("/oauth/token", { body, headers: { "content-type": type } }), w.deps());
	assert.equal((await (await post("{}", "application/json")).json() as { error: string }).error, "invalid_request");
	assert.equal((await (await post("grant_type=refresh_token&grant_type=refresh_token")).json() as { error: string }).error, "invalid_request");
	assert.equal((await (await post("client_id=x")).json() as { error: string }).error, "invalid_request");
	assert.equal((await (await post("grant_type=password&client_id=x")).json() as { error: string }).error, "unsupported_grant_type");
	assert.equal((await tokenRequest(w.req("/oauth/token"), w.deps())).status, 405);
	w.settings.mcpOn = false;
	assert.equal((await (await post("grant_type=refresh_token")).json() as { error: string }).error, "unauthorized_client");
	assert.equal(w.events.length, 6);
	assert.ok(w.events.every((e) => e.type === "token.rejected"));
});

// ---------------------------------------------------------------------------
// The access check

test("access: no token is 401 with resource_metadata and the default scope; the token only in the header", async () => {
	const w = await world();
	const c = await w.connect();
	const none = await checkAccess(w.req("/api/mcp", { method: "POST" }), w.deps());
	assert.equal(none.ok, false);
	if (!none.ok) {
		assert.equal(none.response.status, 401);
		assert.equal(none.response.headers.get("www-authenticate"), wwwAuthenticate(w.config));
	}
	assert.equal((await checkAccess(w.req(`/api/mcp?access_token=${c.access_token}`, { method: "POST" }), w.deps())).ok, false);
	assert.equal((await checkAccess(w.req("/api/mcp", { method: "POST", body: `access_token=${c.access_token}` }), w.deps())).ok, false);
});

test("access: invalid tokens; a revoked grant blocks a valid token; grant, account, instance and client each 401", async () => {
	const w = await world();
	const c = await w.connect();
	const reason = async (token: string) => { const r = await checkAccess(w.bearer(token), w.deps()); return r.ok ? "ok" : r.reason; };
	assert.equal(await reason(c.access_token), "ok");
	const foreign = { ...w.config, signing: [{ kid: "k1", privateJwk: newSigningJwk() }] };
	assert.equal(await reason(issueAccessToken(foreign, { sub: "sub-1", clientId: CLAUDE, scopes: ["files:read"], grantId: "g" }, w.now).token), "token");
	assert.equal(await reason(issueAccessToken({ ...w.config, resource: `${ORIGIN}/other` }, { sub: "sub-1", clientId: CLAUDE, scopes: [], grantId: "g" }, w.now).token), "token");
	assert.equal(await reason("garbage.garbage.garbage"), "token");
	w.now += 16 * 60 * 1000;
	assert.equal(await reason(c.access_token), "token", "expired");
	w.now -= 16 * 60 * 1000;
	w.accounts.set("u1", { ...w.accounts.get("u1")!, active: false });
	assert.equal(await reason(c.access_token), "account");
	w.accounts.set("u1", { ...w.accounts.get("u1")!, sub: "sub-other" });
	assert.equal(await reason(c.access_token), "account", "the person bound to another identity");
	w.accounts.set("u1", { ...w.accounts.get("u1")!, active: true, sub: "sub-1" });
	w.settings.allowedClients = [];
	assert.equal(await reason(c.access_token), "client");
	w.settings.allowedClients = [CLAUDE];
	w.settings.mcpOn = false;
	assert.equal(await reason(c.access_token), "mcp-off");
	w.settings.mcpOn = true;
	await w.store.grantsRevokeFor({ sub: "sub-1" }, "test", w.now);
	assert.equal(await reason(c.access_token), "grant");
	const r = await checkAccess(w.bearer(c.access_token), w.deps());
	assert.match(!r.ok ? r.response.headers.get("www-authenticate")! : "", /error="invalid_token"/);
});

test("access: the upstream check revokes on revocation and blocks without revoking on a long outage; last use written hourly", async () => {
	const w = await world();
	const c = await w.connect();
	const g = (await w.store.grantsList({}))[0]!;
	const blocked = await checkAccess(w.bearer(c.access_token), { ...w.deps(), upstreamCheck: async () => "outage-blocked" });
	assert.equal(!blocked.ok && blocked.reason, "upstream-outage");
	assert.equal((await w.store.grantGet(g.id))?.status, "active");
	const token = () => issueAccessToken(w.config, { sub: "sub-1", clientId: CLAUDE, scopes: ["files:read"], grantId: g.id }, w.now).token;
	w.now += 30 * 60 * 1000;
	assert.ok((await checkAccess(w.bearer(token()), w.deps())).ok);
	assert.equal((await w.store.grantGet(g.id))?.lastUsed, g.lastUsed, "not yet an hour");
	w.now += 31 * 60 * 1000;
	const fresh = token();
	assert.ok((await checkAccess(w.bearer(fresh), w.deps())).ok);
	assert.equal((await w.store.grantGet(g.id))?.lastUsed, w.now);
	const gone = await checkAccess(w.bearer(fresh), { ...w.deps(), upstreamCheck: async () => "revoked" });
	assert.equal(!gone.ok && gone.reason, "upstream-revoked");
	assert.equal((await w.store.grantGet(g.id))?.status, "revoked");
	assert.deepEqual(w.events.filter((e) => e.type.startsWith("upstream.")).map((e) => e.type), ["upstream.failed", "upstream.revoked"]);
});

// ---------------------------------------------------------------------------
// Revocation and the helpers

test("/oauth/revoke: refresh and access tokens revoke the grant; unknown and foreign: 200 without effect", async () => {
	const w = await world();
	const a = await w.connect();
	const b = await w.connect({ person: "u2" });
	const revoke = (token: string, clientId = CLAUDE, hint?: string) => revokeRequest(w.req("/oauth/revoke", { form: { token, client_id: clientId, ...(hint ? { token_type_hint: hint } : {}) } }), w.deps());
	assert.equal((await revoke(randomValue())).status, 200);
	assert.equal((await revoke(b.refresh_token, CLAUDE_CODE)).status, 200, "another client's token");
	assert.equal((await w.store.grantsList({})).length, 2);
	assert.equal((await revoke(a.access_token, CLAUDE, "access_token")).status, 200);
	assert.equal((await w.store.grantsList({ person: "u1" })).length, 0);
	w.settings.mcpOn = false;
	assert.equal((await revoke(b.refresh_token)).status, 200, "revoking works with MCP off");
	assert.equal((await w.store.grantsList({})).length, 0);
	assert.equal((await revokeRequest(w.req("/oauth/revoke", { form: { client_id: CLAUDE } }), w.deps())).status, 400);
});

test("helpers: connections without secrets, revocation of one's own grants only, sign-out, a client removed", async () => {
	const w = await world();
	const a = await w.connect();
	await w.connect({ person: "u2" });
	await w.connect({ clientId: CLAUDE_CODE, redirectUri: "http://localhost:1/callback" });
	const mine = await connections(w.store, { person: "u1" }, w.now);
	assert.equal(mine.length, 2);
	const text = JSON.stringify(mine);
	for (const secret of [a.refresh_token, a.access_token, "upstream-rt-1", "refreshHash", "upstream"]) assert.ok(!text.includes(secret), secret);
	assert.equal(mine.find((c) => c.clientId === CLAUDE)?.host, "claude.ai");
	const theirs = (await connections(w.store, { person: "u2" }, w.now))[0]!;
	assert.equal(await revokeConnection(w.store, "u1", theirs.grantId, w.now), false);
	assert.equal(await revokeConnection(w.store, "u2", theirs.grantId, w.now), true);
	assert.equal(await revokeClientGrants(w.store, CLAUDE_CODE, w.now, (e) => w.events.push(e)), 1);
	assert.equal(await afterSignOut(w.store, "sub-1", w.now, (e) => w.events.push(e)), 1);
	assert.equal((await connections(w.store, {}, w.now)).length, 0);
	assert.deepEqual(w.events.filter((e) => e.type === "grant.revoked").map((e) => (e as { reason: string }).reason), ["settings", "sign-out"]);
});

// ---------------------------------------------------------------------------
// The upstream check

test("upstream: fresh means no call; then a refresh, the new token sealed at once; role or sub gone; invalid_grant; no token", async () => {
	const w = await world();
	await w.connect();
	const grant = async () => (await w.store.grantsList({}))[0]!;
	let answer: UpstreamAnswer = { kind: "ok", refreshToken: "upstream-rt-2", claims: { sub: "sub-1", roles: ["files"] } };
	const calls: string[] = [];
	let t = w.now;
	const check = upstreamChecker({ config: w.config, store: w.store, refresh: async (rt) => { calls.push(rt); return answer; }, roleHolds: (c) => Array.isArray(c.roles) && c.roles.includes("files"), now: () => t });
	assert.equal(await check(await grant()), "ok");
	assert.equal(calls.length, 0, "checked at the exchange");
	t += 16 * 60 * 1000;
	assert.equal(await check(await grant()), "ok");
	assert.deepEqual(calls, ["upstream-rt-1"]);
	const g = await grant();
	assert.equal(open(w.config.sealing, g.upstream!.refreshToken), "upstream-rt-2");
	assert.equal(g.upstream!.checkedAt, t);
	t += 16 * 60 * 1000;
	answer = { kind: "ok", refreshToken: "upstream-rt-3", claims: { sub: "sub-1", roles: [] } };
	assert.equal(await check(await grant()), "revoked");
	assert.equal(open(w.config.sealing, (await grant()).upstream!.refreshToken), "upstream-rt-3", "the new token is kept anyway");
	answer = { kind: "revoked" };
	assert.equal(await check(await grant()), "revoked");
	assert.equal(await check({ ...(await grant()), upstream: undefined } as McpGrantEntry), "revoked");
});

test("upstream: an outage is tolerated for an hour after the last check, then blocked, never revoked; one call per grant at a time", async () => {
	const w = await world();
	await w.connect();
	const grant = async () => (await w.store.grantsList({}))[0]!;
	let t = w.now, calls = 0;
	let release: () => void = () => {};
	const check = upstreamChecker({
		config: w.config, store: w.store, roleHolds: () => true, now: () => t,
		refresh: async () => { calls++; await new Promise<void>((r) => { release = r; }); return { kind: "outage" }; },
	});
	t += 20 * 60 * 1000;
	const g = await grant();
	const both = Promise.all([check(g), check(g)]);
	await new Promise((r) => setTimeout(r, 20));
	release();
	assert.deepEqual(await both, ["outage", "outage"]);
	assert.equal(calls, 1, "single flight");
	assert.equal(await check(await grant()), "outage", "within the pause: no call");
	assert.equal(calls, 1);
	t += 50 * 60 * 1000;
	const p = check(await grant());
	await new Promise((r) => setTimeout(r, 20));
	release();
	assert.equal(await p, "outage-blocked");
	assert.equal((await grant()).status, "active");
	assert.ok((await grant()).upstream!.outageSince);
});

// ---------------------------------------------------------------------------
// Events

test("events: no secrets in them; an error of the hook breaks nothing", async () => {
	const w = await world({ settings: { dcrOn: true } });
	const c = await w.connect();
	await w.refresh(CLAUDE, c.refresh_token);
	await w.refresh(CLAUDE, c.refresh_token);
	await checkAccess(w.bearer(c.access_token), w.deps());
	const text = JSON.stringify(w.events);
	for (const secret of [c.refresh_token, c.access_token, c.code!, c.cookie.split("=")[1]!, c.parkId, "upstream-rt-1"]) assert.ok(!text.includes(secret));
	assert.deepEqual([...new Set(w.events.map((e) => e.type))].sort(), ["access.rejected", "grant.created", "refresh.replay"]);
	const throwing = await world();
	const deps = () => ({ ...throwing.deps(), event: () => { throw new Error("hook"); } });
	const { challenge } = pkce();
	const r = await authorize(throwing.req(throwing.authorizeUrl({ client_id: "https://evil.example/c", redirect_uri: CLAUDE_REDIRECT, code_challenge: challenge })), deps());
	assert.equal(r.kind, "errorPage");
});

// ---------------------------------------------------------------------------
// Through the MCP endpoint

test("mcpHandler with checkAccess: the tool runs as the person with the client's source; a read-only token gets a step-up", async () => {
	const w = await world();
	const tools = checkTools([
		{ name: "whoami", title: "Who am I", description: "The signed-in person.", kind: "read", scope: "files:read", input: { type: "object", properties: {}, additionalProperties: false },
			run: async (_: unknown, c: { who: string; source: string }) => ({ who: c.who, source: c.source }) },
		{ name: "write_note", title: "Write a note", description: "Writes.", kind: "write", scope: "files:write", input: { type: "object", properties: {}, additionalProperties: false },
			run: async () => "written" },
	] as const);
	const handler = mcpHandler({
		server: { name: "files", version: "0.0.1" }, tools, contextFor: (ctx) => ({ who: ctx.person.subject, source: ctx.source }),
		config: { issuer: w.config.issuer, resource: w.config.resource, host: w.config.host, includes: w.config.scopes.includes },
		access: (r) => checkAccess(r, w.deps()), allowedOrigins: [], now: () => w.now,
	});
	const call = (token: string, name: string) => handler(new Request(`${ORIGIN}/api/mcp`, {
		method: "POST",
		headers: { host: "files.example", authorization: `Bearer ${token}`, "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": PROTOCOL_2026, "mcp-method": "tools/call", "mcp-name": name },
		body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: {}, _meta: { "io.modelcontextprotocol/protocolVersion": PROTOCOL_2026, "io.modelcontextprotocol/clientCapabilities": {} } } }),
	}));
	const c = await w.connect({ readOnly: true });
	const r = await call(c.access_token, "whoami");
	assert.equal(r.status, 200);
	const body = await r.json() as { result: { structuredContent?: unknown; content: { text: string }[] } };
	assert.match(JSON.stringify(body.result), /sub-1/);
	assert.match(JSON.stringify(body.result), /mcp:claude/);
	const up = await call(c.access_token, "write_note");
	assert.equal(up.status, 200, "read only: the write tool is hidden, not a step-up");
	const full = await w.connect({ person: "u2" });
	const narrow = await (await w.refresh(CLAUDE, full.refresh_token, { scope: "files:read" })).json() as { access_token: string };
	const step = await call(narrow.access_token, "write_note");
	assert.equal(step.status, 403);
	assert.match(step.headers.get("www-authenticate")!, /error="insufficient_scope", scope="files:write"/);
	const none = await handler(new Request(`${ORIGIN}/api/mcp`, { method: "POST", headers: { host: "files.example", "content-type": "application/json" }, body: "{}" }));
	assert.equal(none.status, 401);
	assert.match(none.headers.get("www-authenticate")!, /resource_metadata=/);
});
