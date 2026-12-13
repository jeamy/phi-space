// `POST /oauth/token` (docs/mcp-contract.en.md, section 5), as the template's token.ts: `authorization_code` makes the
// grant from the code; `refresh_token` rotates conditionally, a token from the ring revokes the grant, an unknown one
// gives `invalid_grant` without revocation. Form data only, answers with `Cache-Control: no-store`.
import { createHash } from "node:crypto";
import { effectiveScopes } from "../tools.ts";
import { weakerMethod } from "./authorize.ts";
import { ClientAuthError, authenticateClient } from "./client-auth.ts";
import { markClientUsed, redirectMatches, type ClientDeps } from "./clients.ts";
import { hashValue, randomValue, signJwt } from "./crypto.ts";
import { emit, type EventWithoutTime } from "./events.ts";
import { emptyResponse, jsonResponse } from "./http.ts";
import type { McpAccounts, McpAuthConfig, McpClientEntry, McpGrantEntry } from "./types.ts";

/** The outcome of the upstream check; `outage-blocked`: an outage longer than the grace. */
export type UpstreamResult = "ok" | "revoked" | "outage" | "outage-blocked";

export type TokenDeps = ClientDeps & {
	accounts: McpAccounts;
	/** the upstream check on refresh; without it `ok` */
	upstreamCheck?: (grant: McpGrantEntry) => Promise<UpstreamResult>;
	/** a grant needs the provider's refresh token; true by default (as `AuthorizeDeps`) */
	requireUpstream?: boolean;
};

export const REVOKE_REASONS = {
	refreshReplay: "refresh-replayed",
	codeReplay: "code-replayed",
	clientChanged: "client-changed",
	account: "account",
	upstream: "upstream-revoked",
} as const;

export const TOKEN_MAX_BYTES = 16 * 1024;
const VERIFIER = /^[A-Za-z0-9._~-]{43,128}$/;

/** An OAuth error of the token and revocation endpoints; `report` replaces the `token.rejected` event. */
export class TokenError extends Error {
	readonly error: string;
	readonly status: number;
	readonly report?: EventWithoutTime;
	constructor(error: string, message: string, status = 400, report?: EventWithoutTime) {
		super(message); this.error = error; this.status = status; if (report) this.report = report;
	}
}

/** Reads a form (`application/x-www-form-urlencoded`, at most 16 KB, no parameter twice). */
export async function readForm(request: Request): Promise<URLSearchParams> {
	if (!/^application\/x-www-form-urlencoded\s*(;|$)/i.test(request.headers.get("content-type") ?? "")) {
		throw new TokenError("invalid_request", "Content-Type must be application/x-www-form-urlencoded");
	}
	if (!request.body) return new URLSearchParams();
	const reader = request.body.getReader(), parts: Uint8Array[] = [];
	let sum = 0;
	for (;;) {
		const { done, value } = await reader.read();
		if (done) break;
		sum += value.byteLength;
		if (sum > TOKEN_MAX_BYTES) { await reader.cancel().catch(() => {}); throw new TokenError("invalid_request", "body too large"); }
		parts.push(value);
	}
	const form = new URLSearchParams(Buffer.concat(parts).toString("utf8"));
	const seen = new Set<string>();
	for (const k of form.keys()) {
		if (seen.has(k)) throw new TokenError("invalid_request", `parameter twice: ${k}`);
		seen.add(k);
	}
	return form;
}

// ---------------------------------------------------------------------------
// Access tokens

export const ACCESS_TOKEN_TYPE = "at+jwt";

export type AccessTokenContent = { sub: string; clientId: string; scopes: readonly string[]; grantId: string };

/** A JWT (ES256, `typ: at+jwt`, `kid`): `iss`, `aud` the canonical MCP address, `sub`, `client_id`, `scope`, `grant`, `jti`, `iat`, `exp`. */
export function issueAccessToken(config: McpAuthConfig, c: AccessTokenContent, now: number): { token: string; expiresIn: number } {
	const iat = Math.floor(now / 1000), expiresIn = config.lifetimes.accessToken;
	const token = signJwt(config, { typ: ACCESS_TOKEN_TYPE }, {
		iss: config.issuer, aud: config.resource, sub: c.sub, client_id: c.clientId, scope: c.scopes.join(" "), grant: c.grantId,
		jti: randomValue(16), iat, exp: iat + expiresIn,
	});
	return { token, expiresIn };
}

// ---------------------------------------------------------------------------

const normalResource = (v: string) => v.length > 1 && v.endsWith("/") ? v.slice(0, -1) : v;
const pkceMatches = (verifier: string, challenge: string) => createHash("sha256").update(verifier, "ascii").digest("base64url") === challenge;
const idleUntil = (d: TokenDeps, max: number) => Math.min(d.now + d.config.lifetimes.grantIdle * 1000, max);
const ids = (g: McpGrantEntry) => ({ clientId: g.clientId, grantId: g.id, sub: g.sub });

function tokenAnswer(d: TokenDeps, grant: McpGrantEntry, scopes: readonly string[], refreshToken: string): Response {
	const { token, expiresIn } = issueAccessToken(d.config, { sub: grant.sub, clientId: grant.clientId, scopes, grantId: grant.id }, d.now);
	return jsonResponse(200, { access_token: token, token_type: "Bearer", expires_in: expiresIn, refresh_token: refreshToken, scope: scopes.join(" ") });
}

/** The account exists, is active and is the person of the grant or code. */
async function accountHolds(d: TokenDeps, sub: string, person: string): Promise<boolean> {
	const a = await d.accounts.byId(person);
	return a !== null && a.active && a.id === person && a.sub === sub;
}

async function exchangeCode(form: URLSearchParams, client: McpClientEntry, d: TokenDeps): Promise<Response> {
	const code = form.get("code"), verifier = form.get("code_verifier"), redirectUri = form.get("redirect_uri");
	if (!code) throw new TokenError("invalid_request", "code missing");
	if (!verifier || !VERIFIER.test(verifier)) throw new TokenError("invalid_request", "code_verifier missing or invalid");
	if (!redirectUri) throw new TokenError("invalid_request", "redirect_uri missing");

	// consumption first: a wrong attempt uses the code up (RFC 6749, 4.1.2)
	const codeHash = hashValue(code);
	const entry = await d.store.codeConsume("code", codeHash, d.now);
	if (!entry) {
		// used before: revoke the grant made from it
		const used = await d.store.codeConsumedGet("code", codeHash, d.now);
		if (used) {
			if (used.grant) await d.store.grantRevoke(used.grant, REVOKE_REASONS.codeReplay, d.now);
			throw new TokenError("invalid_grant", "code used before", 400, {
				type: "code.replay", clientId: used.clientId, ...(used.grant ? { grantId: used.grant } : {}), ...(used.sub ? { sub: used.sub } : {}),
			});
		}
		throw new TokenError("invalid_grant", "code invalid or expired");
	}
	if (entry.clientId !== client.clientId) throw new TokenError("invalid_grant", "code of another client");
	if (entry.redirectUri !== redirectUri) throw new TokenError("invalid_grant", "redirect_uri does not match");
	if (!entry.codeChallenge || !pkceMatches(verifier, entry.codeChallenge)) throw new TokenError("invalid_grant", "PKCE does not match");
	const resource = form.get("resource");
	if (resource !== null && normalResource(resource) !== entry.resource) throw new TokenError("invalid_target", "resource does not match");
	if (!entry.person || !entry.sub || !entry.resource || !entry.scopes || entry.consentAt === undefined || (d.requireUpstream !== false && !entry.upstream)) {
		throw new TokenError("invalid_grant", "code incomplete");
	}
	if (!(await accountHolds(d, entry.sub, entry.person))) throw new TokenError("invalid_grant", "account not active");

	const refreshToken = randomValue(32);
	const max = d.now + d.config.lifetimes.grantMax * 1000;
	const grant = await d.store.grantCreate({
		person: entry.person, sub: entry.sub, clientId: client.clientId, slug: client.slug, resource: entry.resource,
		...(entry.redirectUri ? { redirectUri: entry.redirectUri } : {}),
		scopes: [...entry.scopes], readOnly: entry.readOnly ?? false,
		...(entry.clientAuthMethod ? { clientAuthMethod: entry.clientAuthMethod } : {}),
		consentAt: entry.consentAt, ...(entry.appData ? { appData: { ...entry.appData } } : {}), refreshHash: hashValue(refreshToken), lastUsed: d.now, idleExpires: idleUntil(d, max), maxExpires: max,
		...(entry.upstream ? { upstream: { refreshToken: entry.upstream, checkedAt: d.now, outageSince: null } } : {}),
	});
	await d.store.codeSetGrant(codeHash, grant.id);
	emit(d.event, d.now, { type: "grant.created", ...ids(grant), scopes: grant.scopes });
	await markClientUsed(client, d);
	return tokenAnswer(d, grant, grant.scopes, refreshToken);
}

async function refresh(form: URLSearchParams, client: McpClientEntry, d: TokenDeps): Promise<Response> {
	const rt = form.get("refresh_token");
	if (!rt) throw new TokenError("invalid_request", "refresh_token missing");
	const hash = hashValue(rt);
	const hit = await d.store.grantByRefresh(hash);
	if (!hit) throw new TokenError("invalid_grant", "refresh token unknown");
	const grant = hit.grant;
	if (grant.clientId !== client.clientId) throw new TokenError("invalid_grant", "refresh token of another client");
	if (hit.kind === "used") {
		await d.store.grantRevoke(grant.id, REVOKE_REASONS.refreshReplay, d.now);
		throw new TokenError("invalid_grant", "refresh token used before; connection revoked", 400, { type: "refresh.replay", ...ids(grant) });
	}
	if (grant.status !== "active") throw new TokenError("invalid_grant", "connection revoked");
	if (grant.idleExpires <= d.now || grant.maxExpires <= d.now) throw new TokenError("invalid_grant", "connection expired");

	// a changed client never widens a consent silently
	const changed = weakerMethod(client.metadata.token_endpoint_auth_method, grant.clientAuthMethod)
		|| (grant.redirectUri !== undefined && !redirectMatches(client.metadata.redirect_uris, grant.redirectUri));
	if (changed) {
		await d.store.grantRevoke(grant.id, REVOKE_REASONS.clientChanged, d.now);
		throw new TokenError("invalid_grant", "the client changed; connect again", 400, { type: "grant.revoked", reason: REVOKE_REASONS.clientChanged, ...ids(grant) });
	}
	const resource = form.get("resource");
	if (resource !== null && normalResource(resource) !== grant.resource) throw new TokenError("invalid_target", "resource does not match");
	let scopes: readonly string[] = grant.scopes;
	const scopeParam = form.get("scope");
	if (scopeParam !== null && scopeParam.trim() !== "") {
		const asked = [...new Set(scopeParam.trim().split(/ +/))];
		const has = effectiveScopes(grant.scopes, d.config.scopes.includes);
		if (!asked.every((s) => has.has(s))) throw new TokenError("invalid_scope", "scope beyond the grant");
		scopes = asked;
	}
	if (!(await accountHolds(d, grant.sub, grant.person))) {
		await d.store.grantRevoke(grant.id, REVOKE_REASONS.account, d.now);
		throw new TokenError("invalid_grant", "account not active", 400, { type: "grant.revoked", reason: REVOKE_REASONS.account, ...ids(grant) });
	}
	const upstream = d.upstreamCheck ? await d.upstreamCheck(grant) : "ok";
	if (upstream === "revoked") {
		await d.store.grantRevoke(grant.id, REVOKE_REASONS.upstream, d.now);
		throw new TokenError("invalid_grant", "access revoked at the provider", 400, { type: "upstream.revoked", ...ids(grant) });
	}
	if (upstream === "outage-blocked") throw new TokenError("invalid_grant", "the provider could not be asked for too long", 400, { type: "upstream.failed", ...ids(grant) });

	const next = randomValue(32);
	const rotate = (version: number) => d.store.grantRotate(grant.id, { refreshHash: hash, version },
		{ refreshHash: hashValue(next), now: d.now, idleExpires: idleUntil(d, grant.maxExpires) }, d.config.replayRing);
	let turned = await rotate(grant.version);
	let lostRace = false;
	if (!turned) {
		const current = await d.store.grantGet(grant.id);
		if (current && current.status === "active" && current.refreshHash === hash) {
			// only the version changed: once more with the fresh one
			turned = await rotate(current.version);
		} else if (current && current.status === "active" && current.refreshRing.includes(hash)) {
			// a parallel refresh with the same token was faster: a replay
			await d.store.grantRevoke(grant.id, REVOKE_REASONS.refreshReplay, d.now);
			lostRace = true;
		}
	}
	if (!turned) throw new TokenError("invalid_grant", "refresh token no longer valid", 400, lostRace ? { type: "refresh.replay", ...ids(grant) } : undefined);
	await markClientUsed(client, d);
	return tokenAnswer(d, turned, scopes, next);
}

/** `POST /oauth/token`; exactly one event per refusal. */
export async function tokenRequest(request: Request, d: TokenDeps): Promise<Response> {
	const known: { clientId?: string } = {};
	const refused = (reason: string, error: string) => emit(d.event, d.now, { type: "token.rejected", reason: reason.slice(0, 200), error, ...known });
	if (request.method !== "POST") { refused("method", "invalid_request"); return emptyResponse(405, { allow: "POST" }); }
	if (!d.settings.mcpOn) { refused("mcp-off", "unauthorized_client"); return jsonResponse(400, { error: "unauthorized_client", error_description: "MCP is off in this instance" }); }
	try {
		const form = await readForm(request);
		const given = form.get("client_id");
		if (given && given.length <= 512) known.clientId = given;
		const kind = form.get("grant_type");
		if (!kind) throw new TokenError("invalid_request", "grant_type missing");
		if (kind !== "authorization_code" && kind !== "refresh_token") throw new TokenError("unsupported_grant_type", `not offered: ${kind.slice(0, 100)}`);
		const client = await authenticateClient(request, form, d);
		known.clientId = client.clientId;
		return kind === "authorization_code" ? await exchangeCode(form, client, d) : await refresh(form, client, d);
	} catch (e) {
		if (e instanceof TokenError) {
			if (e.report) emit(d.event, d.now, e.report); else refused(e.message, e.error);
			return jsonResponse(e.status, { error: e.error, error_description: e.message });
		}
		if (e instanceof ClientAuthError) return clientAuthAnswer(e, d, known, refused);
		throw e;
	}
}

/** The answer to a failed client authentication (token and revocation endpoints). */
export function clientAuthAnswer(e: ClientAuthError, d: Pick<TokenDeps, "event" | "now">, known: { clientId?: string }, refused: (reason: string, error: string) => void): Response {
	if (e.reason === "cimd-fetch" || e.reason === "cimd-document") {
		emit(d.event, d.now, { type: "cimd.rejected", reason: e.reason, ...known });
		return jsonResponse(401, { error: "invalid_client", error_description: e.message }, e.basic ? { "www-authenticate": 'Basic realm="oauth"' } : {});
	}
	if (e.reason === "not-allowed") { refused(e.reason, "unauthorized_client"); return jsonResponse(400, { error: "unauthorized_client", error_description: e.message }); }
	if (e.reason === "several-methods") { refused(e.reason, "invalid_request"); return jsonResponse(400, { error: "invalid_request", error_description: e.message }); }
	refused(e.reason, "invalid_client");
	return jsonResponse(401, { error: "invalid_client", error_description: e.message }, e.basic ? { "www-authenticate": 'Basic realm="oauth"' } : {});
}
