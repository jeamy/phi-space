// `/oauth/authorize` with parking, resuming after the sign-in, and consent (docs/mcp-contract.en.md, section 5), as the
// template's authorize.ts. Every connection gets a sign-in of its own at the provider (its own refresh token per
// grant): the checked request is parked, the application sends the person to its sign-in with `next=<resume>`, its
// callback hands person and upstream token over with `afterSignIn`, and `resume` shows the consent or issues the code
// at once. The grant is made only at the token endpoint; the code carries all it needs.
//
// The functions return values, no `Response`: pages, redirects and cookies are the application's.
import { effectiveScopes } from "../tools.ts";
import { ClientError, isLoopback, redirectMatches, resolveClient, type ClientDeps } from "./clients.ts";
import { emit } from "./events.ts";
import { hashValue, randomValue, seal } from "./crypto.ts";
import type { FetchReason } from "./safe-fetch.ts";
import type { AppData, ClientAuthMethod, ClientKind, McpAccount, McpAccounts, McpClientEntry, McpCodeEntry, McpGrantEntry } from "./types.ts";

/** Errors where no redirect to the client is possible or allowed. */
export type AuthorizePageError =
	| "method" | "mcp-off" | "parameter" | "client-id" | "client-unknown" | "client-not-allowed" | "cimd-fetch"
	| "cimd-document" | "redirect-uri" | "expired" | "browser" | "account" | "sign-in-incomplete";

export type ConsentView = {
	parkId: string;
	clientId: string;
	kind: ClientKind;
	/** the host to show: of the `client_id` (CIMD) or of the redirect (DCR) */
	host: string;
	/** DCR: the client's statements are not checked */
	unchecked: boolean;
	/** only loopback redirects: a warning (MCP specification) */
	localhostOnly: boolean;
	/** CIMD only (checked origin); DCR names are free and never shown */
	clientName?: string;
	scopes: readonly string[];
	readOnlyForced: boolean;
	/** offer "read only" as a choice */
	readOnlyChoice: boolean;
	account: { name?: string };
	expires: number;
};

export type AuthorizeResult =
	| { kind: "errorPage"; error: AuthorizePageError; status: number; fetch?: FetchReason }
	| { kind: "redirect"; location: string; error?: { error: string; description: string } }
	| { kind: "signIn"; next: string; setCookie: string }
	| { kind: "consentView"; view: ConsentView };

/** The person's decision on the consent page; `appData` the application's values for the connection (types.ts). */
export type ConsentDecision = { allow: boolean; readOnly?: boolean; appData?: AppData };

const APP_KEY = /^[A-Za-z0-9_.-]{1,64}$/;

/** The application's values, checked: a mistake there is the application's, so it throws. */
export function checkAppData(v: unknown): AppData {
	if (typeof v !== "object" || v === null || Array.isArray(v)) throw new TypeError("appData must be an object");
	const e = Object.entries(v);
	if (e.length > 16) throw new TypeError("appData has more than 16 keys");
	for (const [k, x] of e) if (!APP_KEY.test(k) || typeof x !== "string" || x.length > 512) throw new TypeError(`appData.${k} is not allowed`);
	return Object.fromEntries(e) as AppData;
}

/** Repeat visits after a completed browser flow. Only a successful code or an explicit denial is remembered. */
export function consentHistory(now: () => number) {
	const entries = new Map<string, { at: number; status: "connected" | "denied" }>();
	return (park: string, r: AuthorizeResult, denied: boolean) => {
		const t = now(), cutoff = t - 15 * 60_000;
		if (r.kind === "redirect" && (!r.error || (denied && r.error.error === "access_denied"))) {
			for (const [k, v] of entries) {
				if (v.at >= cutoff && entries.size < 2000) break;
				entries.delete(k);
			}
			entries.set(park, { at: t, status: r.error ? "denied" : "connected" });
		}
		const e = entries.get(park);
		return r.kind === "errorPage" && r.error === "expired" && e && e.at >= cutoff ? e.status : null;
	};
}

export type AuthorizeDeps = ClientDeps & {
	accounts: McpAccounts;
	/** a grant needs the provider's refresh token (`offline_access`); true by default */
	requireUpstream?: boolean;
	/** Also check application-owned consent before reusing a previous grant. */
	consentCurrent?: (grant: McpGrantEntry) => Promise<boolean>;
};

// ---------------------------------------------------------------------------
// The cookie of the browser binding

/** `__Host-` only under https. */
export function parkCookieName(issuer: string): string {
	return issuer.startsWith("https:") ? "__Host-phi-mcp-park" : "phi-mcp-park";
}

function parkCookie(issuer: string, value: string, maxAge: number): string {
	const secure = issuer.startsWith("https:") ? "; Secure" : "";
	return `${parkCookieName(issuer)}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}

const COOKIE_VALUE = /^[A-Za-z0-9_-]{43}$/;

function readCookie(request: Request, name: string): string | null {
	const header = request.headers.get("cookie");
	if (!header) return null;
	for (const part of header.split(";")) {
		const i = part.indexOf("=");
		if (i > 0 && part.slice(0, i).trim() === name) {
			const value = part.slice(i + 1).trim();
			return COOKIE_VALUE.test(value) ? value : null;
		}
	}
	return null;
}

function bindingMatches(request: Request, issuer: string, park: McpCodeEntry): boolean {
	const value = readCookie(request, parkCookieName(issuer));
	return value !== null && park.browserBinding !== undefined && hashValue(value) === park.browserBinding;
}

// ---------------------------------------------------------------------------
// Paths

export const RESUME_PATH = "/oauth/authorize/resume/";
const PARK_ID = /^[A-Za-z0-9_-]{43}$/;

/** The park id of `/oauth/authorize/resume/<id>`, or null. */
export function parkIdFromNext(next: string | null | undefined): string | null {
	if (!next || !next.startsWith(RESUME_PATH)) return null;
	const id = next.slice(RESUME_PATH.length);
	return PARK_ID.test(id) ? id : null;
}

// ---------------------------------------------------------------------------
// Helpers

const page = (error: AuthorizePageError, status = 400): AuthorizeResult => ({ kind: "errorPage", error, status });

function back(redirectUri: string, issuer: string, values: Record<string, string | undefined>): AuthorizeResult & { kind: "redirect" } {
	const url = new URL(redirectUri);
	for (const [k, v] of Object.entries(values)) if (v !== undefined) url.searchParams.set(k, v);
	url.searchParams.set("iss", issuer);
	return { kind: "redirect", location: url.href };
}

function errorRedirect(redirectUri: string, issuer: string, error: string, description: string, state?: string): AuthorizeResult {
	return { ...back(redirectUri, issuer, { error, error_description: description, state }), error: { error, description } };
}

/** Emits exactly one event when the result is a refusal. */
function reportRefusal(d: Pick<AuthorizeDeps, "event" | "now">, r: AuthorizeResult, clientId?: string | null): AuthorizeResult {
	const id = clientId && clientId.length <= 512 ? { clientId } : {};
	if (r.kind === "errorPage") {
		if (r.error === "cimd-fetch" || r.error === "cimd-document") emit(d.event, d.now, { type: "cimd.rejected", reason: r.error, ...(r.fetch ? { fetch: r.fetch } : {}), ...id });
		else emit(d.event, d.now, { type: "authorize.rejected", reason: r.error, ...id });
	} else if (r.kind === "redirect" && r.error) {
		emit(d.event, d.now, { type: "authorize.rejected", reason: r.error.description, error: r.error.error, ...id });
	}
	return r;
}

const AUTH_RANK: Record<ClientAuthMethod, number> = { none: 0, client_secret_basic: 1, client_secret_post: 1, private_key_jwt: 2 };

/** Whether `now` is weaker than `before`. */
export function weakerMethod(now: ClientAuthMethod, before: ClientAuthMethod | undefined): boolean {
	return before !== undefined && AUTH_RANK[now] < AUTH_RANK[before];
}

/** The scopes of the parameter: empty gives the default, an unknown one null; a read-only instance cuts them. */
export function scopesFromRequest(value: string | null, d: Pick<ClientDeps, "config" | "settings">): string[] | null {
	const { offered, readOnly } = d.config.scopes;
	const asked = value === null || value.trim() === "" ? [...d.config.scopes.default] : [...new Set(value.trim().split(/ +/))];
	if (asked.some((s) => !offered.includes(s))) return null;
	if (!d.settings.readOnly) return asked;
	const cut = asked.filter((s) => readOnly.includes(s));
	return cut.length > 0 ? cut : [...readOnly];
}

function readOnlyScopes(scopes: readonly string[], d: Pick<ClientDeps, "config">): string[] {
	const cut = scopes.filter((s) => d.config.scopes.readOnly.includes(s));
	return cut.length > 0 ? cut : [...d.config.scopes.readOnly];
}

const areReadOnly = (scopes: readonly string[], d: Pick<ClientDeps, "config">) => scopes.every((s) => d.config.scopes.readOnly.includes(s));
const normalResource = (v: string) => v.length > 1 && v.endsWith("/") ? v.slice(0, -1) : v;

const CODE_CHALLENGE = /^[A-Za-z0-9._~-]{43,128}$/;
const ONCE = ["client_id", "redirect_uri", "response_type", "response_mode", "code_challenge", "code_challenge_method", "state", "scope", "resource"];

function pageError(e: ClientError): AuthorizePageError {
	switch (e.reason) {
		case "not-allowed": return "client-not-allowed";
		case "unknown": return "client-unknown";
		case "cimd-fetch": return "cimd-fetch";
		case "cimd-document": return "cimd-document";
		default: return "client-id";
	}
}

function clientPage(e: ClientError): AuthorizeResult {
	const r = { kind: "errorPage" as const, error: pageError(e), status: e.reason === "not-allowed" ? 403 : 400 };
	return e.fetch ? { ...r, fetch: e.fetch } : r;
}

/** Resolves the client again; a page when it no longer fits. */
async function clientForPark(park: McpCodeEntry, d: AuthorizeDeps): Promise<{ client: McpClientEntry } | { result: AuthorizeResult }> {
	if (!d.settings.mcpOn) return { result: page("mcp-off", 403) };
	let client: McpClientEntry;
	try { client = await resolveClient(park.clientId, d); } catch (e) {
		if (e instanceof ClientError) return { result: clientPage(e) };
		throw e;
	}
	if (!park.request?.redirect_uri || !redirectMatches(client.metadata.redirect_uris, park.request.redirect_uri)) return { result: page("redirect-uri") };
	return { client };
}

/** An active grant of this person and client that covers the scopes. */
async function existingGrant(account: McpAccount, client: McpClientEntry, resource: string, scopes: readonly string[], d: AuthorizeDeps): Promise<McpGrantEntry | null> {
	for (const g of await d.store.grantsList({ person: account.id, clientId: client.clientId })) {
		if (g.status !== "active" || g.resource !== resource) continue;
		if (g.idleExpires <= d.now || g.maxExpires <= d.now) continue;
		if (weakerMethod(client.metadata.token_endpoint_auth_method, g.clientAuthMethod)) continue;
		const has = effectiveScopes(g.scopes, d.config.scopes.includes);
		if (scopes.every((s) => has.has(s)) && (!d.consentCurrent || await d.consentCurrent(g))) return g;
	}
	return null;
}

/** Consumes the parked request and creates the code; a redirect with `code`, `state` and `iss`. */
async function issueCode(parkHash: string, client: McpClientEntry, v: { person: string; scopes: readonly string[]; readOnly: boolean; consentAt: number; appData?: AppData }, d: AuthorizeDeps): Promise<AuthorizeResult> {
	const park = await d.store.codeConsume("parked", parkHash, d.now);
	if (!park || !park.request || !park.person || !park.sub || (d.requireUpstream !== false && !park.upstream)) return page("expired");
	// the account changed in another tab between reading and consuming: no code
	if (park.person !== v.person) return page("account", 403);
	const a = park.request;
	const code = randomValue(32);
	const created = await d.store.codeCreate({
		kind: "code",
		hash: hashValue(code),
		clientId: client.clientId,
		person: park.person,
		sub: park.sub,
		redirectUri: a.redirect_uri!,
		codeChallenge: a.code_challenge!,
		resource: a.resource!,
		scopes: [...v.scopes],
		readOnly: v.readOnly,
		clientAuthMethod: client.metadata.token_endpoint_auth_method,
		consentAt: v.consentAt,
		...(v.appData ? { appData: { ...v.appData } } : {}),
		...(park.upstream ? { upstream: park.upstream } : {}),
		expires: d.now + d.config.lifetimes.code * 1000,
	});
	if (!created) throw new Error("code collision");
	return back(a.redirect_uri!, d.config.issuer, { code, state: a.state });
}

// ---------------------------------------------------------------------------
// GET /oauth/authorize

/**
 * Checks the request and parks it. Before a valid client and redirect: an error page; after them: a redirect with
 * `error` and `iss`. On success `signIn` (every connection signs in at the provider).
 */
export async function authorize(request: Request, d: AuthorizeDeps): Promise<AuthorizeResult> {
	return reportRefusal(d, await authorizeQuietly(request, d), new URL(request.url).searchParams.get("client_id"));
}

async function authorizeQuietly(request: Request, d: AuthorizeDeps): Promise<AuthorizeResult> {
	if (request.method !== "GET") return page("method", 405);
	if (!d.settings.mcpOn) return page("mcp-off", 403);
	const p = new URL(request.url).searchParams;
	if (p.getAll("client_id").length > 1 || p.getAll("redirect_uri").length > 1) return page("parameter");
	const clientId = p.get("client_id");
	if (!clientId) return page("client-id");
	let client: McpClientEntry;
	try { client = await resolveClient(clientId, d); } catch (e) {
		if (e instanceof ClientError) return clientPage(e);
		throw e;
	}
	const redirectUri = p.get("redirect_uri");
	if (!redirectUri || !redirectMatches(client.metadata.redirect_uris, redirectUri)) return page("redirect-uri");

	// from here errors go to the client
	const rawState = p.get("state") ?? undefined;
	const state = rawState !== undefined && rawState.length <= 2048 ? rawState : undefined;
	const fail = (error: string, text: string) => errorRedirect(redirectUri, d.config.issuer, error, text, state);
	if (rawState !== undefined && state === undefined) return fail("invalid_request", "state too long");
	if (ONCE.some((n) => p.getAll(n).length > 1)) return p.getAll("resource").length > 1 ? fail("invalid_target", "one resource only") : fail("invalid_request", "parameter twice");
	const responseType = p.get("response_type");
	if (!responseType) return fail("invalid_request", "response_type missing");
	if (responseType !== "code") return fail("unsupported_response_type", "code only");
	const responseMode = p.get("response_mode");
	if (responseMode !== null && responseMode !== "query") return fail("invalid_request", "response_mode=query only");
	if (p.get("code_challenge_method") !== "S256") return fail("invalid_request", "PKCE with S256 is required");
	const challenge = p.get("code_challenge");
	if (!challenge || !CODE_CHALLENGE.test(challenge)) return fail("invalid_request", "code_challenge missing or invalid");
	const rawResource = p.get("resource");
	if (rawResource !== null && normalResource(rawResource) !== d.config.resource) return fail("invalid_target", "resource is not this MCP endpoint");
	const scopes = scopesFromRequest(p.get("scope"), d);
	if (!scopes) return fail("invalid_scope", "unknown scope");

	const cookieValue = readCookie(request, parkCookieName(d.config.issuer)) ?? randomValue(32);
	const parkId = randomValue(32);
	const req: Record<string, string> = { client_id: client.clientId, redirect_uri: redirectUri, code_challenge: challenge, resource: d.config.resource, scope: scopes.join(" ") };
	if (state !== undefined) req.state = state;
	const created = await d.store.codeCreate({
		kind: "parked", hash: hashValue(parkId), clientId: client.clientId, browserBinding: hashValue(cookieValue), request: req,
		expires: d.now + d.config.lifetimes.parked * 1000,
	});
	if (!created) throw new Error("park collision");
	return { kind: "signIn", next: `${RESUME_PATH}${parkId}`, setCookie: parkCookie(d.config.issuer, cookieValue, d.config.lifetimes.parked) };
}

// ---------------------------------------------------------------------------
// The sign-in hand-over (the application's callback)

export type SignInResult = "taken" | "no-park" | "browser" | "expired";

/**
 * Attaches person and upstream token to the parked request named in `next`; only from the browser that began it (the
 * cookie); always replaces person and token together (a change of account). Without `upstreamRefreshToken` no token
 * stays.
 */
export async function afterSignIn(
	e: { next: string | null | undefined; request: Request; account: McpAccount; upstreamRefreshToken?: string | null },
	d: Pick<AuthorizeDeps, "config" | "store" | "now" | "event">,
): Promise<SignInResult> {
	const parkId = parkIdFromNext(e.next);
	if (!parkId) return "no-park";
	const hash = hashValue(parkId);
	const refused = (reason: "expired" | "browser", clientId?: string): SignInResult => {
		emit(d.event, d.now, { type: "authorize.rejected", reason: `sign-in-${reason}`, sub: e.account.sub, ...(clientId ? { clientId } : {}) });
		return reason;
	};
	const park = await d.store.codeGet("parked", hash, d.now);
	if (!park) return refused("expired");
	if (!bindingMatches(e.request, d.config.issuer, park)) return refused("browser", park.clientId);
	const upstream = e.upstreamRefreshToken ? seal(d.config.sealing, e.upstreamRefreshToken) : undefined;
	const ok = await d.store.parkedSignIn(hash, { person: e.account.id, sub: e.account.sub, ...(upstream ? { upstream } : {}) }, d.now);
	return ok ? "taken" : refused("expired", park.clientId);
}

// ---------------------------------------------------------------------------
// GET /oauth/authorize/resume/<id>

async function checkedPark(parkId: string, request: Request, d: AuthorizeDeps, box: { clientId?: string }): Promise<{ park: McpCodeEntry; hash: string; client: McpClientEntry } | AuthorizeResult> {
	if (!PARK_ID.test(parkId)) return page("expired");
	const hash = hashValue(parkId);
	const park = await d.store.codeGet("parked", hash, d.now);
	if (!park || !park.request) return page("expired");
	box.clientId = park.clientId;
	if (!bindingMatches(request, d.config.issuer, park)) return page("browser", 403);
	const c = await clientForPark(park, d);
	if ("result" in c) return c.result;
	return { park, hash, client: c.client };
}

const parkScopes = (park: McpCodeEntry) => (park.request?.scope ?? "").split(" ").filter(Boolean);

const NO_OFFLINE = "sign-in without lasting access (offline_access)";

/**
 * Resuming after the sign-in. No session, or another person than signed in: `signIn` (e.g. after a change of
 * account). A session but no sign-in on the park: an error page (the hand-over is missing; no loop). No upstream token:
 * an error to the client. An existing grant with the same or wider rights: the code without consent. Else `consentView`.
 */
export async function resume(parkId: string, request: Request, d: AuthorizeDeps): Promise<AuthorizeResult> {
	const box: { clientId?: string } = {};
	return reportRefusal(d, await resumeQuietly(parkId, request, d, box), box.clientId);
}

async function resumeQuietly(parkId: string, request: Request, d: AuthorizeDeps, box: { clientId?: string }): Promise<AuthorizeResult> {
	if (request.method !== "GET") return page("method", 405);
	const c = await checkedPark(parkId, request, d, box);
	if ("kind" in c) return c;
	const { park, hash, client } = c;
	const a = park.request!;
	const fail = (error: string, text: string) => errorRedirect(a.redirect_uri!, d.config.issuer, error, text, a.state);

	const account = await d.accounts.fromSession(request);
	if (!account || (park.person !== undefined && park.person !== account.id)) {
		const cookieValue = readCookie(request, parkCookieName(d.config.issuer))!;
		return { kind: "signIn", next: `${RESUME_PATH}${parkId}`, setCookie: parkCookie(d.config.issuer, cookieValue, d.config.lifetimes.parked) };
	}
	if (park.person === undefined) return page("sign-in-incomplete", 500);
	if (!account.active) { await d.store.codeConsume("parked", hash, d.now); return fail("access_denied", "account blocked"); }
	if (d.requireUpstream !== false && !park.upstream) { await d.store.codeConsume("parked", hash, d.now); return fail("server_error", NO_OFFLINE); }

	const scopes = parkScopes(park);
	const existing = await existingGrant(account, client, a.resource!, scopes, d);
	if (existing) {
		const r = await issueCode(hash, client, { person: account.id, scopes, readOnly: areReadOnly(scopes, d), consentAt: existing.consentAt, ...(existing.appData ? { appData: existing.appData } : {}) }, d);
		if (r.kind === "redirect" && !r.error) emit(d.event, d.now, { type: "grant.extended", clientId: client.clientId, grantId: existing.id, sub: account.sub, scopes });
		return r;
	}
	const readOnlyForced = d.settings.readOnly;
	return {
		kind: "consentView",
		view: {
			parkId,
			clientId: client.clientId,
			kind: client.kind,
			host: client.kind === "cimd" ? new URL(client.clientId).host : new URL(a.redirect_uri!).host,
			unchecked: client.kind === "dcr",
			localhostOnly: client.metadata.redirect_uris.every((r) => isLoopback(new URL(r))),
			...(client.kind === "cimd" && client.metadata.client_name ? { clientName: client.metadata.client_name } : {}),
			scopes,
			readOnlyForced,
			readOnlyChoice: !readOnlyForced && !areReadOnly(scopes, d),
			account: account.name ? { name: account.name } : {},
			expires: park.expires,
		},
	};
}

// ---------------------------------------------------------------------------
// POST of the consent form

/**
 * The decision of the consent page (POST only). Checks before consuming: the cookie binding, the signed-in person equal
 * to the person on the park, instance and client. Deny: `access_denied`; allow: the code (cut to "read only" when chosen).
 * The application checks its CSRF protection before.
 */
export async function consent(parkId: string, request: Request, decision: ConsentDecision, d: AuthorizeDeps): Promise<AuthorizeResult> {
	const box: { clientId?: string } = {};
	return reportRefusal(d, await consentQuietly(parkId, request, decision, d, box), box.clientId);
}

async function consentQuietly(parkId: string, request: Request, decision: ConsentDecision, d: AuthorizeDeps, box: { clientId?: string }): Promise<AuthorizeResult> {
	if (decision.appData !== undefined) checkAppData(decision.appData);
	if (request.method !== "POST") return page("method", 405);
	const c = await checkedPark(parkId, request, d, box);
	if ("kind" in c) return c;
	const { park, hash, client } = c;
	const a = park.request!;
	const account = await d.accounts.fromSession(request);
	if (!account || park.person === undefined || account.id !== park.person) return page("account", 403);
	if (!account.active || !decision.allow) {
		if (!(await d.store.codeConsume("parked", hash, d.now))) return page("expired");
		return errorRedirect(a.redirect_uri!, d.config.issuer, "access_denied", account.active ? "consent denied" : "account blocked", a.state);
	}
	if (d.requireUpstream !== false && !park.upstream) {
		await d.store.codeConsume("parked", hash, d.now);
		return errorRedirect(a.redirect_uri!, d.config.issuer, "server_error", NO_OFFLINE, a.state);
	}
	let scopes = parkScopes(park);
	if (decision.readOnly || d.settings.readOnly) scopes = readOnlyScopes(scopes, d);
	return issueCode(hash, client, { person: account.id, scopes, readOnly: areReadOnly(scopes, d), consentAt: d.now, ...(decision.appData ? { appData: decision.appData } : {}) }, d);
}
