// The browser and admin adapter (docs/zanzibar-agent-filesystem-plan.en.md, sections 2 and 5, phase 4): HTTPS, or
// plain HTTP on a loopback address behind a TLS proxy (nginx) whose public origin is https; the login through an OpenID
// provider (server/oidc.ts) or with a username and password (server/passwords.ts), the session as an opaque handle in a `__Host-` cookie
// (Secure, HttpOnly, SameSite=Strict), every mutation and every API call checked for the service's own origin and a
// CSRF token bound to the session before it reaches the service, and the page itself (web/).
//
// Routes: GET / and /app/* (the page), GET /link (the consent page: a person grants an agent folders they own, after
// which a sign-in started there with ?next= returns to it), GET /auth/login[?tenant=][&next=], GET /auth/callback, POST /auth/password (the
// form of GET /auth/login without an OpenID provider), POST /auth/select (the tenant
// choice after a login with several bindings), POST /auth/logout, GET /api/session, POST /api/call {op, args}; and the
// recovery interface of an open restore (section 6.5, step 2): GET /recovery/login?tenant= (the same OIDC sign-in,
// admitted by the recovery roster alone), GET /recovery (its page), GET /api/recovery/session, POST /api/recovery
// {op, args}, POST /recovery/logout, under a cookie of its own that no ordinary route reads.
// The identity comes from the verified ID token alone; no header, parameter or body names an actor or a tenant with
// authority: a tenant selector chooses only among the login index's bindings of that identity, and the tenant's
// FsActor row decides. Nothing is logged: not contents, not handles, not tokens, not paths.
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { readFileSync } from "node:fs";
import http from "node:http";
import https from "node:https";
import { stripTypeScriptTypes } from "node:module";
import { join } from "node:path";
import { ROOT } from "./env.ts";
import { filesMcp, RESUME_NEXT, type FilesMcp, type McpOptions } from "./mcp.ts";
import type { OidcClient, Pending, Verified, VerifiedWithRefresh } from "./oidc.ts";
import { Attempts, checkUsername, LOCAL_ISSUER, verifyPassword } from "./passwords.ts";
import type { FilesService } from "./service.ts";
import { ADMIN_OPS, base64Chars, CONSENT_OPS, FILE_OPS, isObj, RECOVERY_OPS, runOp, wireError } from "./wire.ts";
import { BadCall } from "./wire.ts";

export type HttpOptions = {
	listen: { host: string; port: number };
	/** HTTPS with this certificate; without it plain HTTP, admitted only on a loopback address (a TLS proxy in front). */
	tls?: { cert: string | Buffer; key: string | Buffer };
	/** The service's public origin, e.g. `https://localhost:4200`: the only accepted Origin, the base of the redirect URI. */
	origin: string;
	/** The OpenID provider; without one, GET /auth/login shows the password form (usernames of the issuer `local`). */
	oidc?: OidcClient;
	/** The bounds on failed password attempts (server/passwords.ts). */
	attempts?: Attempts;
	/** Requests at once (default 64), counted from their arrival, before any session lookup: the one global bound of section 5. */
	maxInflight?: number;
	/** How long a started login may take (default 10 minutes). */
	loginTtlMs?: number;
	/** MCP for AI clients (server/mcp.ts): only with an OpenID provider, whose refresh token the connection checks. */
	mcp?: Omit<McpOptions, "origin" | "oidc" | "now">;
	/** FORUM's origin (FILES_CHAT_URL): its chat is shown in a panel of the page, framed from there and nowhere else */
	chat?: string;
	now?: () => number;
};

export type HttpServer = { port: number; close(): Promise<void> };

export const SESSION_COOKIE = "__Host-files";
const LOGIN_COOKIE = "__Host-files-login";
const CHOICE_COOKIE = "__Host-files-choice";
export const RECOVERY_COOKIE = "__Host-files-recovery";
const CSRF_HEADER = "x-files-csrf";
const MAX_PENDING = 1000;
const OPS = { ...FILE_OPS, ...ADMIN_OPS, ...CONSENT_OPS };
/** The page's modules, served with their types stripped; nothing else under /app. */
const ASSETS: Record<string, string> = {
	"/app/app.ts": "web/app.ts",
	"/client/draft.ts": "client/draft.ts",
	"/app/style.css": "web/style.css",
	"/app/recovery.ts": "web/recovery.ts",
	"/app/theme.ts": "web/theme.ts",
	"/app/help.ts": "web/help.ts",
	"/app/i18n.ts": "web/i18n.ts",
	"/app/palettes.ts": "web/palettes.ts",
	"/app/link.ts": "web/link.ts",
	"/client/folders.ts": "client/folders.ts",
};

/** A hash of the page's files: the HTML names them with ?v=<this>, so a cache in front (a CDN that keeps stylesheets
 *  for hours whatever the service says) never serves an older file to a newer page. */
const ASSET_VERSION = createHash("sha256").update(Object.values(ASSETS).map((f) => readFileSync(join(ROOT, f), "utf8")).join("\0")).digest("hex").slice(0, 12);
const versioned = (html: string) => html.replace(/((?:src|href)=")(\/app\/[^"?]+)"/g, `$1$2?v=${ASSET_VERSION}"`);

const PAGE_HEADERS = {
	"content-security-policy": "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
	"x-content-type-options": "nosniff",
	"referrer-policy": "no-referrer",
	"cross-origin-opener-policy": "same-origin",
};
const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);
/** Where a sign-in may return to besides the page: the consent page with its question, or the resume of an MCP
 *  connection's request, on this origin only. */
const nextOf = (v: unknown): string | null => typeof v === "string" && v.length <= 2048 && (/^\/link(\?[^\s\\#]*)?$/.test(v) || RESUME_NEXT.test(v)) ? v : null;

function cookies(h: string | undefined): Map<string, string> {
	const m = new Map<string, string>();
	for (const part of (h ?? "").split(";")) {
		const i = part.indexOf("=");
		if (i > 0) m.set(part.slice(0, i).trim(), part.slice(i + 1).trim());
	}
	return m;
}
const cookie = (name: string, value: string, o: { maxAgeS: number; sameSite: "Strict" | "Lax" }) =>
	`${name}=${value}; Path=/; Secure; HttpOnly; SameSite=${o.sameSite}; Max-Age=${o.maxAgeS}`;
const clear = (name: string) => `${name}=; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=0`;
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const same = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };

export async function serveHttp(svc: FilesService, o: HttpOptions): Promise<HttpServer> {
	// FORUM's chat (FILES_CHAT_URL) may be framed by the page; nothing else
	const chat = o.chat ? new URL(o.chat).origin : null;
	const pageHeaders = chat ? { ...PAGE_HEADERS, "content-security-policy": PAGE_HEADERS["content-security-policy"].replace("frame-ancestors", `frame-src ${chat}; frame-ancestors`) } : PAGE_HEADERS;
	const origin = new URL(o.origin).origin;
	if (!origin.startsWith("https://")) throw new Error("the public origin must be https");
	if (!o.tls && !["127.0.0.1", "::1", "localhost"].includes(o.listen.host)) throw new Error("plain HTTP listens only on a loopback address, behind a TLS proxy");
	const attempts = o.attempts ?? new Attempts({ now: o.now });
	// HSTS pins a whole host name to https, every port: never for a loopback name, where other plain-http tools run
	const hsts: Record<string, string> = LOOPBACK.has(new URL(origin).hostname) ? {} : { "strict-transport-security": "max-age=31536000" };
	const now = o.now ?? Date.now;
	const ttl = o.loginTtlMs ?? 600_000;
	const maxInflight = o.maxInflight ?? 64;
	const maxBody = base64Chars(svc.limits.maxFileBytes) + 64 * 1024;
	/** The sign-in forms (username and password, a tenant's choice): a few fields. */
	const FORM_MAX = 8 * 1024;
	const csrfKey = randomBytes(32);
	const csrfFor = (handle: string) => createHmac("sha256", csrfKey).update(handle).digest("base64url");
	if (o.mcp && !o.oidc) throw new Error("MCP needs an OpenID provider: a connection is checked against its refresh token");
	const mcp: FilesMcp | null = o.mcp && o.oidc ? filesMcp(svc, { ...o.mcp, origin, oidc: o.oidc, ...(o.now ? { now: o.now } : {}) }) : null;
	// logins under way, by state; the browser that started one holds its binding in a cookie
	const logins = new Map<string, { pending: Pending; binding: string; tenant: string | null; recovery: boolean; next: string | null; exp: number }>();
	// verified identities choosing among several tenants, by the token in their cookie (an MCP sign-in keeps the
	// provider's refresh token here until the choice, in memory only)
	const choices = new Map<string, { who: VerifiedWithRefresh; tenants: string[]; next: string | null; exp: number }>();
	const prune = <V extends { exp: number }>(m: Map<string, V>) => {
		const t = now();
		for (const [k, v] of m) if (v.exp <= t) m.delete(k);
		while (m.size >= MAX_PENDING) m.delete(m.keys().next().value!);
	};
	let inflight = 0;

	/** `bilingual`: the page's texts are keys of web/i18n.ts; it gets the language switch. */
	const page = (res: import("node:http").ServerResponse, status: number, title: string, body: string, extra: Record<string, string | string[]> = {}, bilingual = false) => {
		res.writeHead(status, { ...pageHeaders, ...hsts, "content-type": "text/html; charset=utf-8", "cache-control": "no-store", ...extra });
		res.end(versioned(`<!doctype html><html lang="en" data-mode="dark" data-palette="spaces_default"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)} · PHI-SPACES Files</title><link rel="stylesheet" href="/app/style.css"><script type="module" src="/app/theme.ts"></script>${bilingual ? `<script type="module" src="/app/i18n.ts"></script>` : ""}`
			+ `<header class="top"><a class="brand" href="/">PHI-<b>SPACES</b> <span class="sub">Files</span></a><span class="spacer"></span>${bilingual ? `<div class="lang-switch" role="group" data-aria="tip.lang"><button type="button" data-lang="de">DE</button><button type="button" data-lang="en">EN</button></div>` : ""}<div class="theme-controls"></div></header><main class="note"><h1${bilingual ? ` data-t="noaccess.title"` : ""}>${esc(title)}</h1>${body}</main></html>`));
	};
	/** A verified identity without an account here: what to do, and a way to another account. The texts are keys of
	 *  web/i18n.ts with their English text. With a provider the way leads through its sign-out: its session would give
	 *  the same account again (and asking it to sign in anew keeps the account). Where it cannot be named there is no
	 *  such button. */
	const noAccess = async (res: import("node:http").ServerResponse, where: "none" | "there", extra: Record<string, string | string[]> = {}) => {
		let other: string | null = "/auth/login";
		if (o.oidc) try { other = await o.oidc.endSessionUrl(`${origin}/`); } catch { other = null; }
		const p = (key: string, text: string, cls = "") => `<p${cls ? ` class="${cls}"` : ""} data-t="${key}">${text}</p>`;
		return page(res, 403, "No access",
			(where === "none" ? p("noaccess.none", "You are signed in, but this account has no access to any tenant.") : p("noaccess.there", "You are signed in, but this account has no access there."))
			+ p("noaccess.ask", "Signing in is not yet an account in FILES. Ask a FILES administrator to register you.")
			+ p("noaccess.forum", "You can also use FORUM without an account in FILES.")
			+ (other === null ? "" : `<p><a class="action" href="${esc(other)}" data-t="noaccess.other">Sign in with another account</a></p>`
				+ (o.oidc ? p("noaccess.signout", "This signs you out at the sign-in service first. Then sign in again here.", "consent-note") : "")),
			extra, true);
	};
	const json = (res: import("node:http").ServerResponse, status: number, v: unknown, extra: Record<string, string | string[]> = {}) => {
		res.writeHead(status, { ...pageHeaders, ...hsts, "content-type": "application/json", "cache-control": "no-store", ...extra });
		res.end(JSON.stringify(v));
	};
	/** A browser request from this origin: Origin must be ours, and a Fetch Metadata header, where sent, same-origin. */
	const sameOrigin = (req: import("node:http").IncomingMessage) => {
		const site = req.headers["sec-fetch-site"];
		return req.headers.origin === origin && (site === undefined || site === "same-origin");
	};

	/** Logs the verified identity into `tenant` with a fresh handle, ending the browser's previous session. */
	const enter = async (res: import("node:http").ServerResponse, jar: Map<string, string>, who: VerifiedWithRefresh, tenant: string, next: string | null, req?: import("node:http").IncomingMessage) => {
		const r = await svc.login(tenant, "user", { issuer: who.issuer, subject: who.subject });
		// an MCP connection's request waits for this person: hand over the person and the provider's refresh token
		// (the park cookie of the browser that started it decides, phi-spaces/mcp/auth afterSignIn)
		if (mcp && next !== null && RESUME_NEXT.test(next) && req) await mcp.afterSignIn(next, toRequest(req, null), tenant, r.actor.actorId, who.refreshToken);
		const old = jar.get(SESSION_COOKIE);
		if (old) svc.state.endSession(old);
		const maxAgeS = Math.max(1, Math.floor((r.expiresAt - now()) / 1000));
		// a page, not a redirect: a SameSite=Strict cookie is not sent along a redirect chain that began at the IdP
		const to = esc(next ?? "/");
		page(res, 200, "Signed in", `<p><a href="${to}">Continue</a></p><meta http-equiv="refresh" content="0;url=${to}">`,
			{ "set-cookie": [cookie(SESSION_COOKIE, r.handle, { maxAgeS, sameSite: "Strict" }), clear(LOGIN_COOKIE), clear(CHOICE_COOKIE)] });
	};

	/** A verified identity (from the OpenID provider or a password): into the recovery interface, a tenant, or a choice. */
	const signedIn = async (res: import("node:http").ServerResponse, jar: Map<string, string>, who: VerifiedWithRefresh, tenant: string | null, recovery: boolean, next: string | null = null, req?: import("node:http").IncomingMessage) => {
		if (recovery) {
			// the roster decides, not the login index or any row of the restored data
			let r: { handle: string; expiresAt: number };
			try { r = await svc.recoveryLogin(tenant!, who); }
			catch { return page(res, 403, "No recovery access", "<p>No restore is open, or this account is not on the tenant's recovery roster.</p>", { "set-cookie": clear(LOGIN_COOKIE) }); }
			const old = jar.get(RECOVERY_COOKIE);
			if (old) svc.state.endSession(old);
			const maxAgeS = Math.max(1, Math.floor((r.expiresAt - now()) / 1000));
			return page(res, 200, "Signed in for recovery", `<p><a href="/recovery">Continue</a></p><meta http-equiv="refresh" content="0;url=/recovery">`,
				{ "set-cookie": [cookie(RECOVERY_COOKIE, r.handle, { maxAgeS, sameSite: "Strict" }), clear(LOGIN_COOKIE)] });
		}
		const tenants = svc.state.tenantsFor(who.issuer, who.subject);
		if (tenant !== null && !tenants.includes(tenant)) return noAccess(res, "there", { "set-cookie": clear(LOGIN_COOKIE) });
		const pick = tenant ?? (tenants.length === 1 ? tenants[0] : null);
		if (tenants.length === 0) return noAccess(res, "none", { "set-cookie": clear(LOGIN_COOKIE) });
		if (pick !== null) return enter(res, jar, who, pick, next, req);
		prune(choices);
		const token = randomBytes(24).toString("base64url");
		choices.set(token, { who, tenants, next, exp: now() + ttl });
		const forms = tenants.map((t) => `<form method="post" action="/auth/select"><input type="hidden" name="tenant" value="${esc(t)}"><button>${esc(t)}</button></form>`).join("");
		return page(res, 200, "Choose a tenant", forms, { "set-cookie": [cookie(CHOICE_COOKIE, token, { maxAgeS: Math.floor(ttl / 1000), sameSite: "Strict" }), clear(LOGIN_COOKIE)] });
	};

	/** A request body up to `max` bytes (null beyond). The sign-in forms are read with FORM_MAX: they come before any
	 *  check of who sends them, so they must not hold the memory of a file upload. */
	const readBody = (req: import("node:http").IncomingMessage, max = maxBody) => new Promise<Buffer | null>((resolve, reject) => {
		const len = Number(req.headers["content-length"] ?? NaN);
		if (Number.isFinite(len) && len > max) { resolve(null); req.resume(); return; }
		const chunks: Buffer[] = [];
		let n = 0;
		req.on("data", (c: Buffer) => { n += c.length; if (n > max) { resolve(null); req.destroy(); return; } chunks.push(c); });
		req.on("end", () => resolve(Buffer.concat(chunks)));
		req.on("error", reject);
	});

	const handle = async (req: import("node:http").IncomingMessage, res: import("node:http").ServerResponse) => {
		const url = new URL(req.url ?? "/", origin);
		const jar = cookies(req.headers.cookie);
		const route = `${req.method} ${url.pathname}`;

		if (route === "GET /") {
			res.writeHead(200, { ...pageHeaders, ...hsts, "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
			res.end(versioned(readFileSync(join(ROOT, "web", "index.html"), "utf8")));
			return;
		}
		if (req.method === "GET" && Object.hasOwn(ASSETS, url.pathname)) {
			const file = ASSETS[url.pathname];
			const text = readFileSync(join(ROOT, file), "utf8");
			const js = file.endsWith(".ts");
			res.writeHead(200, { ...pageHeaders, ...hsts, "content-type": js ? "text/javascript; charset=utf-8" : "text/css; charset=utf-8", "cache-control": "no-cache" });
			res.end(js ? stripTypeScriptTypes(text) : text);
			return;
		}
		if (route === "GET /link") {
			res.writeHead(200, { ...pageHeaders, ...hsts, "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
			res.end(versioned(readFileSync(join(ROOT, "web", "link.html"), "utf8")));
			return;
		}
		if (route === "GET /recovery") {
			res.writeHead(200, { ...pageHeaders, ...hsts, "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
			res.end(versioned(readFileSync(join(ROOT, "web", "recovery.html"), "utf8")));
			return;
		}
		if (route === "GET /auth/login" || route === "GET /recovery/login") {
			prune(logins);
			const recovery = route === "GET /recovery/login";
			const tenant = url.searchParams.get("tenant");
			const next = recovery ? null : nextOf(url.searchParams.get("next"));
			if (recovery && !tenant) return page(res, 400, "Recovery sign-in", "<p>Name the tenant: /recovery/login?tenant=…</p>");
			if (!o.oidc) {
				const hidden = `${tenant ? `<input type="hidden" name="tenant" value="${esc(tenant)}">` : ""}${recovery ? `<input type="hidden" name="recovery" value="1">` : ""}${next ? `<input type="hidden" name="next" value="${esc(next)}">` : ""}`;
				return page(res, 200, recovery ? "Recovery sign-in" : "Sign in", `<form method="post" action="/auth/password" class="login">${hidden}<label>Username <input name="username" autocomplete="username" required autofocus></label><label>Password <input name="password" type="password" autocomplete="current-password" required></label><button>Sign in</button></form>`);
			}
			// the recovery interface holds the strongest authority: it never rides on an older session at the provider
			// an MCP connection asks the provider for lasting access (offline_access): its refresh token checks the person later
			const pending = await o.oidc.begin(recovery ? { maxAgeS: 0 } : next !== null && mcp && RESUME_NEXT.test(next) ? { offline: true } : {});
			const binding = randomBytes(24).toString("base64url");
			logins.set(pending.state, { pending, binding, tenant, recovery, next, exp: now() + ttl });
			res.writeHead(302, { ...pageHeaders, ...hsts, location: pending.authorizeUrl, "cache-control": "no-store",
				"set-cookie": cookie(LOGIN_COOKIE, binding, { maxAgeS: Math.floor(ttl / 1000), sameSite: "Lax" }) });
			res.end();
			return;
		}
		if (route === "GET /auth/callback") {
			const state = url.searchParams.get("state") ?? "", code = url.searchParams.get("code") ?? "";
			const l = logins.get(state);
			logins.delete(state); // a state is used once
			if (!l || l.exp <= now() || !same(l.binding, jar.get(LOGIN_COOKIE) ?? "") || !code)
				return page(res, 400, "Sign-in failed", `<p>This sign-in was not started here, has expired or was used already. <a href="/auth/login">Sign in again</a></p>`, { "set-cookie": clear(LOGIN_COOKIE) });
			if (!o.oidc) return page(res, 404, "Sign-in failed", "<p>No identity provider is configured.</p>");
			let who: VerifiedWithRefresh;
			try { who = await o.oidc.complete(l.pending, code); }
			catch { return page(res, 400, "Sign-in failed", `<p>The identity provider's answer could not be verified. <a href="/auth/login">Sign in again</a></p>`, { "set-cookie": clear(LOGIN_COOKIE) }); }
			return signedIn(res, jar, who, l.tenant, l.recovery, l.next, req);
		}
		if (route === "POST /auth/password") {
			if (o.oidc) return page(res, 404, "Sign-in failed", "<p>Sign in through the identity provider. <a href=\"/auth/login\">Sign in</a></p>");
			if (!sameOrigin(req)) return page(res, 403, "Refused", "<p>A request from another origin.</p>");
			const body = await readBody(req, FORM_MAX);
			if (body === null) return page(res, 413, "Sign-in failed", "<p>The form is too large.</p>");
			const f = new URLSearchParams(body === null ? "" : body.toString("utf8"));
			const username = (f.get("username") ?? "").trim().toLowerCase(), password = f.get("password") ?? "";
			const tenant = f.get("tenant") || null, recovery = f.get("recovery") === "1", next = recovery ? null : nextOf(f.get("next"));
			if (recovery && !tenant) return page(res, 400, "Recovery sign-in", "<p>Name the tenant: /recovery/login?tenant=…</p>");
			const back = new URLSearchParams({ ...(tenant ? { tenant } : {}), ...(next ? { next } : {}) }).toString();
			const again = `<a href="/auth/login${back ? `?${esc(back)}` : ""}">Sign in again</a>`;
			let user: string;
			try { user = checkUsername(username); } catch { return page(res, 401, "Sign-in failed", `<p>Wrong username or password. ${again}</p>`); }
			if (!attempts.allowed(user)) return page(res, 429, "Sign-in failed", `<p>Too many failed attempts; try again later.</p>`, { "retry-after": "900" });
			// counted as failed before the check, taken back on success: attempts side by side cannot pass `allowed` all
			attempts.failed(user);
			if (!(await verifyPassword(password, svc.state.passwordHash(user)))) {
				return page(res, 401, "Sign-in failed", `<p>Wrong username or password. ${again}</p>`);
			}
			attempts.succeeded(user);
			return signedIn(res, jar, { issuer: LOCAL_ISSUER, subject: user }, tenant, recovery, next);
		}
		if (route === "POST /auth/select") {
			if (!sameOrigin(req)) return page(res, 403, "Refused", "<p>A request from another origin.</p>");
			const token = jar.get(CHOICE_COOKIE) ?? "";
			const c = choices.get(token);
			// the choice first: without it the body is not read at all
			if (!c || c.exp <= now()) { req.resume(); return page(res, 400, "Sign-in failed", `<p>The choice has expired. <a href="/auth/login">Sign in again</a></p>`); }
			const body = await readBody(req, FORM_MAX);
			const tenant = body === null ? null : new URLSearchParams(body.toString("utf8")).get("tenant");
			if (tenant === null || !c.tenants.includes(tenant)) return noAccess(res, "there");
			choices.delete(token);
			return enter(res, jar, c.who, tenant, c.next, req);
		}
		if (route === "POST /auth/logout" || route === "POST /recovery/logout") {
			const name = route === "POST /auth/logout" ? SESSION_COOKIE : RECOVERY_COOKIE;
			const h = jar.get(name);
			if (!sameOrigin(req) || !h || !same(csrfFor(h), String(req.headers[CSRF_HEADER] ?? ""))) return json(res, 403, { ok: false, error: { code: "permissionDenied", message: "origin or CSRF token refused" } });
			svc.state.endSession(h);
			// with a provider, the page goes on to its end-session endpoint: the next sign-in asks again. A provider that
			// cannot be reached does not keep the local session alive.
			let next: string | null = null;
			if (o.oidc) try { next = await o.oidc.endSessionUrl(`${origin}/`); } catch { /* signed out here all the same */ }
			return json(res, 200, { ok: true, value: { next } }, { "set-cookie": clear(name) });
		}
		if (route === "GET /api/recovery/session") {
			const h = jar.get(RECOVERY_COOKIE);
			const site = req.headers["sec-fetch-site"];
			if (site !== undefined && site !== "same-origin") return json(res, 403, { ok: false, error: { code: "permissionDenied", message: "a request from another origin" } });
			if (!h) return json(res, 401, { ok: false, error: { code: "unauthenticated", message: "not signed in for recovery" } });
			try { return json(res, 200, { ok: true, value: { ...svc.recoverySessionInfo(h), csrf: csrfFor(h) } }); }
			catch (e) { return json(res, 401, { ok: false, error: wireError(e) }); }
		}
		if (route === "GET /api/session") {
			const h = jar.get(SESSION_COOKIE);
			const site = req.headers["sec-fetch-site"];
			if (site !== undefined && site !== "same-origin") return json(res, 403, { ok: false, error: { code: "permissionDenied", message: "a request from another origin" } });
			if (!h) return json(res, 401, { ok: false, error: { code: "unauthenticated", message: "not signed in" } });
			try { return json(res, 200, { ok: true, value: { ...(await svc.sessionInfo(h)), csrf: csrfFor(h), mcp: mcp !== null, chat } }); }
			catch (e) { const error = wireError(e); return json(res, error.code === "unauthenticated" ? 401 : 200, { ok: false, error }); }
		}
		if (route === "POST /api/call" || route === "POST /api/recovery") {
			const recovery = route === "POST /api/recovery";
			const h = jar.get(recovery ? RECOVERY_COOKIE : SESSION_COOKIE);
			if (!sameOrigin(req) || !String(req.headers["content-type"] ?? "").startsWith("application/json"))
				return json(res, 403, { ok: false, error: { code: "permissionDenied", message: "a request from another origin" } });
			if (!h) return json(res, 401, { ok: false, error: { code: "unauthenticated", message: "not signed in" } });
			if (!same(csrfFor(h), String(req.headers[CSRF_HEADER] ?? ""))) return json(res, 403, { ok: false, error: { code: "permissionDenied", message: "CSRF token refused" } });
			const body = await readBody(req);
			if (body === null) return json(res, 413, { ok: false, error: { code: "capacityExceeded", message: "the request is too large" } });
			let msg: unknown;
			try { msg = JSON.parse(body.toString("utf8")); } catch { msg = undefined; }
			const r = isObj(msg) ? await runOp(recovery ? RECOVERY_OPS : OPS, svc, h, msg.op, msg.args) : { ok: false as const, error: wireError(new BadCall("a call is one JSON object {op, args}")) };
			return json(res, !r.ok && r.error.code === "unauthenticated" ? 401 : 200, r);
		}
		if (mcp) {
			const h = jar.get(SESSION_COOKIE) ?? null;
			// the authorization server's forms are small; the MCP endpoint takes a file's text
			const body = req.method === "POST" ? await readBody(req, url.pathname === "/api/mcp" ? maxBody : 64 * 1024) : null;
			if (req.method === "POST" && body === null) return json(res, 413, { ok: false, error: { code: "capacityExceeded", message: "the request is too large" } });
			const r = await mcp.route(toRequest(req, body), { handle: h, csrf: h ? csrfFor(h) : null });
			if (r) return send(res, r);
		}
		json(res, 404, { ok: false, error: { code: "notFound", message: "no such route" } });
	};

	/** A node request as a web request (the body already read; null: none, or too large). */
	function toRequest(req: import("node:http").IncomingMessage, body: Buffer | null): Request {
		const headers = new Headers();
		for (const [k, v] of Object.entries(req.headers)) if (v !== undefined && !k.startsWith(":")) for (const x of ([] as string[]).concat(v)) headers.append(k, x);
		const method = req.method ?? "GET";
		return new Request(new URL(req.url ?? "/", origin), { method, headers, ...(body !== null && method !== "GET" && method !== "HEAD" ? { body: new Uint8Array(body) } : {}) });
	}
	/** A web response to the node one. */
	async function send(res: import("node:http").ServerResponse, r: Response): Promise<void> {
		const headers: Record<string, string | string[]> = { ...hsts };
		r.headers.forEach((v, k) => { if (k !== "set-cookie") headers[k] = v; });
		const cookies = r.headers.getSetCookie();
		if (cookies.length) headers["set-cookie"] = cookies;
		res.writeHead(r.status, headers);
		res.end(Buffer.from(await r.arrayBuffer()));
	}

	const onRequest = (req: import("node:http").IncomingMessage, res: import("node:http").ServerResponse) => {
		// the global bound: a request counts until it is answered; one with a session enters its tenant's queue, whose
		// own bound then applies, but the HTTP layer holds every request alike until it is answered
		if (inflight >= maxInflight) { json(res, 503, { ok: false, error: { code: "unavailable", message: "busy", retryAfterMs: 1000 } }, { "retry-after": "1" }); req.resume(); return; }
		inflight++;
		res.on("close", () => { inflight--; });
		handle(req, res).catch(() => { if (!res.headersSent) json(res, 500, { ok: false, error: { code: "internal", message: "internal error" } }); else res.destroy(); });
	};
	const server = o.tls ? https.createServer({ cert: o.tls.cert, key: o.tls.key, minVersion: "TLSv1.2" }, onRequest) : http.createServer(onRequest);
	server.headersTimeout = 20_000;
	server.requestTimeout = 120_000;
	await new Promise<void>((r, j) => { server.once("error", j); server.listen(o.listen.port, o.listen.host, r); });
	return {
		port: (server.address() as { port: number }).port,
		close: () => new Promise<void>((r) => { server.closeAllConnections(); server.close(() => r()); }),
	};
}
