// The access check of every call of the MCP endpoint (docs/mcp-contract.en.md, section 5), as the template's
// verify.ts: after the signature also grant, account, instance and client, so a revoked grant blocks a still valid
// access token. Its result is the `access` of `mcpHandler`.
import { effectiveScopes, type McpContext } from "../tools.ts";
import { clientAllowed, DCR_PREFIX } from "./clients.ts";
import { parseJwt, verifyOwnJwt } from "./crypto.ts";
import { emit, type EventHook } from "./events.ts";
import { wwwAuthenticate, type BearerError } from "./metadata.ts";
import { ACCESS_TOKEN_TYPE, type UpstreamResult } from "./token.ts";
import type { InstanceSettings, McpAccount, McpAccounts, McpAuthConfig, McpAuthStore, McpGrantEntry } from "./types.ts";

export type VerifyDeps = {
	config: McpAuthConfig;
	store: McpAuthStore;
	settings: InstanceSettings;
	accounts: McpAccounts;
	now: number;
	/** the upstream check when the last one is older than its interval; without it `ok` */
	upstreamCheck?: (grant: McpGrantEntry) => Promise<UpstreamResult>;
	event?: EventHook;
};

export type VerifyReason = "no-token" | "token" | "grant" | "grant-expired" | "account" | "mcp-off" | "client" | "upstream-revoked" | "upstream-outage";

export type VerifyResult =
	| { ok: true; ctx: McpContext; account: McpAccount; grant: McpGrantEntry }
	| { ok: false; reason: VerifyReason; response: Response };

/** `lastUsed` is written at most this often (seconds). */
export const USE_WRITE_EVERY = 60 * 60;
/** the clock tolerance of the own access tokens (seconds) */
export const ACCESS_TOKEN_TOLERANCE = 30;

const SOURCE_SLUG = /^[a-z0-9][a-z0-9.-]{0,62}$/;

function refused(config: McpAuthConfig, reason: VerifyReason, error?: BearerError): VerifyResult {
	return { ok: false, reason, response: new Response(null, { status: 401, headers: { "www-authenticate": wwwAuthenticate(config, error), "cache-control": "no-store" } }) };
}

/** The bearer token of the `Authorization` header (never of the query or the body). */
export function bearerToken(request: Request): string | null {
	const header = request.headers.get("authorization");
	if (!header) return null;
	const m = /^Bearer +([A-Za-z0-9\-._~+/]+=*)$/i.exec(header.trim());
	return m ? m[1]! : null;
}

export type AccessTokenClaims = { sub: string; client_id: string; grant: string; scope: string; exp: number; jti: string };

/** Signature and claims of an own access token; null when invalid. */
export function readAccessToken(config: McpAuthConfig, token: string, now: number): AccessTokenClaims | null {
	const jwt = parseJwt(token);
	if (!jwt || jwt.header.typ !== ACCESS_TOKEN_TYPE || !verifyOwnJwt(config, jwt)) return null;
	const p = jwt.payload, t = Math.floor(now / 1000);
	if (p.iss !== config.issuer) return null;
	const aud = typeof p.aud === "string" ? [p.aud] : Array.isArray(p.aud) ? p.aud : [];
	if (!aud.includes(config.resource)) return null;
	if (typeof p.exp !== "number" || p.exp <= t - ACCESS_TOKEN_TOLERANCE) return null;
	if (p.nbf !== undefined && (typeof p.nbf !== "number" || p.nbf > t + ACCESS_TOKEN_TOLERANCE)) return null;
	if (p.iat !== undefined && (typeof p.iat !== "number" || p.iat > t + ACCESS_TOKEN_TOLERANCE)) return null;
	if (typeof p.sub !== "string" || typeof p.jti !== "string" || typeof p.client_id !== "string" || typeof p.grant !== "string" || typeof p.scope !== "string") return null;
	return p as unknown as AccessTokenClaims;
}

/**
 * Checks a call. No token: 401 with `resource_metadata` and the default scope; an invalid token, a revoked or expired
 * grant, a blocked account, MCP off, a client no longer allowed, access revoked at the provider or not checkable for
 * too long: `401 invalid_token`.
 */
export async function checkAccess(request: Request, d: VerifyDeps): Promise<VerifyResult> {
	const known: { clientId?: string; grantId?: string; sub?: string } = {};
	const r = await checkQuietly(request, d, known);
	if (!r.ok) {
		if (r.reason === "upstream-revoked") emit(d.event, d.now, { type: "upstream.revoked", ...known });
		else if (r.reason === "upstream-outage") emit(d.event, d.now, { type: "upstream.failed", ...known });
		else emit(d.event, d.now, { type: "access.rejected", reason: r.reason, ...known });
	}
	return r;
}

async function checkQuietly(request: Request, d: VerifyDeps, known: { clientId?: string; grantId?: string; sub?: string }): Promise<VerifyResult> {
	const token = bearerToken(request);
	if (!token) return refused(d.config, "no-token");
	const invalid = (reason: VerifyReason) => refused(d.config, reason, { error: "invalid_token" });
	const claims = readAccessToken(d.config, token, d.now);
	if (!claims) return invalid("token");
	known.clientId = claims.client_id; known.grantId = claims.grant; known.sub = claims.sub;
	if (!d.settings.mcpOn) return invalid("mcp-off");

	const grant = await d.store.grantGet(claims.grant);
	if (!grant || grant.status !== "active" || grant.sub !== claims.sub || grant.clientId !== claims.client_id || grant.resource !== d.config.resource) return invalid("grant");
	if (grant.idleExpires <= d.now || grant.maxExpires <= d.now) return invalid("grant-expired");
	if (!clientAllowed(grant.clientId, grant.clientId.startsWith(DCR_PREFIX) ? "dcr" : "cimd", d.settings)) return invalid("client");

	const account = await d.accounts.byId(grant.person);
	if (!account || !account.active || account.id !== grant.person || account.sub !== grant.sub) return invalid("account");

	const upstream = d.upstreamCheck ? await d.upstreamCheck(grant) : "ok";
	if (upstream === "revoked") { await d.store.grantRevoke(grant.id, "upstream-revoked", d.now); return invalid("upstream-revoked"); }
	if (upstream === "outage-blocked") return invalid("upstream-outage");

	if (d.now - grant.lastUsed >= USE_WRITE_EVERY * 1000) {
		await d.store.grantUsed(grant.id, d.now, Math.min(d.now + d.config.lifetimes.grantIdle * 1000, grant.maxExpires));
	}
	const slug = SOURCE_SLUG.test(grant.slug) ? grant.slug : "cimd";
	// the token can be narrower than the grant (refresh with `scope`), never wider
	const has = effectiveScopes(grant.scopes, d.config.scopes.includes);
	const scopes = claims.scope.split(" ").filter((s) => s !== "" && has.has(s));
	return {
		ok: true,
		account,
		grant,
		ctx: {
			person: { subject: grant.sub, ...(account.name ? { name: account.name } : {}) },
			grant: grant.id,
			clientId: grant.clientId,
			source: `mcp:${slug}`,
			scopes,
			readOnly: grant.readOnly || d.settings.readOnly,
		},
	};
}
