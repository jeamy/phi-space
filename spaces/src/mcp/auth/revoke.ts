// Revocation (docs/mcp-contract.en.md, section 5), as the template's revoke.ts: `POST /oauth/revoke` after RFC 7009 for
// refresh and access tokens (both revoke the whole grant), and the helpers of the application: the list of a person's
// connections, revocation by the person, by an administrator, at sign-out, and when a client leaves the settings.
import { ClientAuthError, authenticateClient } from "./client-auth.ts";
import { DCR_PREFIX } from "./clients.ts";
import { hashValue } from "./crypto.ts";
import { emit, type EventHook } from "./events.ts";
import { emptyResponse, jsonResponse } from "./http.ts";
import { KNOWN_CLIENTS } from "./known-clients.ts";
import { clientAuthAnswer, readForm, TokenError, type TokenDeps } from "./token.ts";
import { readAccessToken } from "./verify.ts";
import type { McpAuthStore, McpGrantEntry } from "./types.ts";

export const REVOCATION_REASONS = {
	client: "client-revocation",
	person: "person",
	admin: "admin",
	signOut: "sign-out",
	settings: "settings",
} as const;

/** The grant of a token of this client (a refresh token, also from the ring, or an own access token). */
async function grantOfToken(token: string, hint: string | null, clientId: string, d: TokenDeps): Promise<McpGrantEntry | null> {
	const asRefresh = async () => (await d.store.grantByRefresh(hashValue(token)))?.grant ?? null;
	const asAccess = async () => {
		const claims = readAccessToken(d.config, token, d.now);
		return claims ? d.store.grantGet(claims.grant) : null;
	};
	for (const find of hint === "access_token" ? [asAccess, asRefresh] : [asRefresh, asAccess]) {
		const g = await find();
		if (g) return g.clientId === clientId ? g : null;
	}
	return null;
}

/**
 * `POST /oauth/revoke`: 200 also for unknown, expired or foreign tokens (RFC 7009, 2.2; it tells nothing); 401 only
 * when the client's authentication fails. Revoking works also with MCP off or a client no longer allowed.
 */
export async function revokeRequest(request: Request, d: TokenDeps): Promise<Response> {
	const known: { clientId?: string } = {};
	const refused = (reason: string, error: string) => emit(d.event, d.now, { type: "revoke.rejected", reason: reason.slice(0, 200), error, ...known });
	if (request.method !== "POST") { refused("method", "invalid_request"); return emptyResponse(405, { allow: "POST" }); }
	try {
		const form = await readForm(request);
		const token = form.get("token");
		if (!token) { refused("token missing", "invalid_request"); return jsonResponse(400, { error: "invalid_request", error_description: "token missing" }); }
		const open = { ...d, settings: { ...d.settings, mcpOn: true, allowedClients: KNOWN_CLIENTS.map((c) => c.clientId), otherCimdClients: true, dcrOn: true } };
		const client = await authenticateClient(request, form, open);
		known.clientId = client.clientId;
		const grant = await grantOfToken(token, form.get("token_type_hint"), client.clientId, d);
		if (grant && grant.status === "active" && (await d.store.grantRevoke(grant.id, REVOCATION_REASONS.client, d.now))) {
			emit(d.event, d.now, { type: "grant.revoked", reason: REVOCATION_REASONS.client, clientId: grant.clientId, grantId: grant.id, sub: grant.sub });
		}
		return emptyResponse(200);
	} catch (e) {
		if (e instanceof TokenError) { refused(e.message, e.error); return jsonResponse(e.status, { error: e.error, error_description: e.message }); }
		if (e instanceof ClientAuthError) return clientAuthAnswer(e, d, known, refused);
		throw e;
	}
}

// ---------------------------------------------------------------------------
// Helpers of the application

/** A connection as the person or an administrator sees it: no hashes, no upstream. */
export type Connection = {
	grantId: string;
	clientId: string;
	/** the host of the `client_id` (CIMD) or of the redirect (DCR, "not checked") */
	host: string;
	unchecked: boolean;
	slug: string;
	person: string;
	scopes: readonly string[];
	readOnly: boolean;
	consentAt: number;
	lastUsed: number;
	maxExpires: number;
};

function asConnection(g: McpGrantEntry): Connection {
	const dcr = g.clientId.startsWith(DCR_PREFIX);
	let host: string;
	try { host = new URL(dcr ? (g.redirectUri ?? "") : g.clientId).host || g.clientId; } catch { host = dcr ? "unknown" : g.clientId; }
	return { grantId: g.id, clientId: g.clientId, host, unchecked: dcr, slug: g.slug, person: g.person, scopes: g.scopes, readOnly: g.readOnly, consentAt: g.consentAt, lastUsed: g.lastUsed, maxExpires: g.maxExpires };
}

/** The active, unexpired connections of a person (or, without `person`, of all; the administrators' view). */
type ConnectionFilter = { person?: string; clientId?: string };
export function connections(store: McpAuthStore, filter: ConnectionFilter, now: number): Promise<Connection[]>;
export function connections<T>(store: McpAuthStore, filter: ConnectionFilter, now: number, project: (c: Connection, g: McpGrantEntry) => T): Promise<T[]>;
export async function connections<T>(store: McpAuthStore, filter: ConnectionFilter, now: number, project?: (c: Connection, g: McpGrantEntry) => T): Promise<(T | Connection)[]> {
	return (await store.grantsList(filter))
		.filter((g) => g.status === "active" && g.idleExpires > now && g.maxExpires > now)
		.sort((a, b) => b.lastUsed - a.lastUsed)
		.map(g => project ? project(asConnection(g), g) : asConnection(g));
}

/** Revocation by the person: only their own grant; false when it is not theirs or already revoked. */
export async function revokeConnection(store: McpAuthStore, person: string, grantId: string, now: number, event?: EventHook): Promise<boolean> {
	const g = await store.grantGet(grantId);
	if (!g || g.person !== person) return false;
	const ok = await store.grantRevoke(grantId, REVOCATION_REASONS.person, now);
	if (ok) emit(event, now, { type: "grant.revoked", reason: REVOCATION_REASONS.person, clientId: g.clientId, grantId, sub: g.sub });
	return ok;
}

/** Revocation by an administrator (the application checks the role). */
export async function revokeConnectionAsAdmin(store: McpAuthStore, grantId: string, now: number, event?: EventHook): Promise<boolean> {
	const ok = await store.grantRevoke(grantId, REVOCATION_REASONS.admin, now);
	if (ok) emit(event, now, { type: "grant.revoked", reason: REVOCATION_REASONS.admin, grantId });
	return ok;
}

/** A sign-out at the provider (back channel): every grant of this `sub`. */
export async function afterSignOut(store: McpAuthStore, sub: string, now: number, event?: EventHook): Promise<number> {
	const n = await store.grantsRevokeFor({ sub }, REVOCATION_REASONS.signOut, now);
	if (n > 0) emit(event, now, { type: "grant.revoked", reason: REVOCATION_REASONS.signOut, sub });
	return n;
}

/** A client removed from the allowed clients, or DCR switched off: its grants. */
export async function revokeClientGrants(store: McpAuthStore, clientId: string, now: number, event?: EventHook): Promise<number> {
	const n = await store.grantsRevokeFor({ clientId }, REVOCATION_REASONS.settings, now);
	if (n > 0) emit(event, now, { type: "grant.revoked", reason: REVOCATION_REASONS.settings, clientId });
	return n;
}
