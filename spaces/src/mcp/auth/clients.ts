// Resolving clients (docs/mcp-contract.en.md, section 5), as the template's clients.ts: CIMD (an address as the
// `client_id`, its document fetched through safeFetch, checked and cached in the store) and DCR (`/oauth/register`,
// only when the instance switches it on). The rate limit per address of DCR is nginx's (`limit_req`).
import { emit, type EventHook } from "./events.ts";
import { hashValue, randomValue } from "./crypto.ts";
import { emptyResponse, jsonResponse, readAtMost } from "./http.ts";
import { knownClient, slugFor } from "./known-clients.ts";
import { checkFetchUrl, SafeFetchError, safeFetchJson, type FetchReason, type SafeFetchOptions } from "./safe-fetch.ts";
import type { ClientAuthMethod, ClientKind, InstanceSettings, McpAuthConfig, McpAuthStore, McpClientEntry } from "./types.ts";

export type ClientErrorReason = "client-id" | "not-allowed" | "unknown" | "cimd-fetch" | "cimd-document" | "dcr-off" | "dcr-metadata" | "dcr-redirect";

export class ClientError extends Error {
	readonly reason: ClientErrorReason;
	/** with `cimd-fetch`: the reason of the fetch */
	readonly fetch?: FetchReason;
	constructor(reason: ClientErrorReason, message: string, fetch?: FetchReason) {
		super(message); this.reason = reason; if (fetch) this.fetch = fetch; this.name = "ClientError";
	}
	get oauthError(): "invalid_client" | "unauthorized_client" | "invalid_client_metadata" | "invalid_redirect_uri" {
		switch (this.reason) {
			case "not-allowed": return "unauthorized_client";
			case "dcr-metadata": return "invalid_client_metadata";
			case "dcr-redirect": return "invalid_redirect_uri";
			default: return "invalid_client";
		}
	}
}

export type ClientMetadata = McpClientEntry["metadata"];

// ---------------------------------------------------------------------------
// Addresses

const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);

export const isLoopback = (url: URL) => url.protocol === "http:" && LOOPBACK.has(url.hostname);

/** An admissible CIMD `client_id`: `https`, a path, no query, fragment or credentials, already canonical. */
export function isCimdClientId(value: string): boolean {
	let url: URL;
	try { url = new URL(value); } catch { return false; }
	return url.protocol === "https:" && url.href === value && url.pathname !== "/" && !url.search && !url.hash
		&& !url.username && !url.password && !value.includes("#") && !value.includes("?");
}

/** An admissible redirect: `https`, or `http` on a loopback host, without fragment and credentials. */
export function isAdmissibleRedirect(value: string): boolean {
	let url: URL;
	try { url = new URL(value); } catch { return false; }
	if (url.hash || value.includes("#") || url.username || url.password) return false;
	return url.protocol === "https:" || isLoopback(url);
}

/** Exact match; on loopback any port (RFC 8252, 7.3), host, path and query still equal. */
export function redirectMatches(registered: readonly string[], requested: string): boolean {
	if (registered.includes(requested)) return true;
	let a: URL;
	try { a = new URL(requested); } catch { return false; }
	if (!isLoopback(a) || a.hash || a.username || a.password) return false;
	return registered.some((r) => {
		let u: URL;
		try { u = new URL(r); } catch { return false; }
		return isLoopback(u) && u.hostname === a.hostname && u.pathname === a.pathname && u.search === a.search;
	});
}

// ---------------------------------------------------------------------------
// Checking metadata

const CONTROL = /[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁦-⁩]/g;

/** A display name without control and direction characters, at most 100 characters. */
function cleanName(value: unknown): string | undefined {
	if (typeof value !== "string") return undefined;
	return value.replace(CONTROL, "").trim().slice(0, 100) || undefined;
}

const stringList = (value: unknown): string[] | null => Array.isArray(value) && value.every((x) => typeof x === "string") ? value as string[] : null;

function checkMetadata(doc: Record<string, unknown>, methods: readonly ClientAuthMethod[], fallback: ClientAuthMethod, fail: (kind: "metadata" | "redirect", text: string) => ClientError): ClientMetadata {
	const redirects = stringList(doc.redirect_uris);
	if (!redirects || redirects.length === 0 || redirects.length > 20) throw fail("redirect", "redirect_uris missing or invalid");
	for (const r of redirects) if (r.length > 2000 || !isAdmissibleRedirect(r)) throw fail("redirect", "redirect_uri not allowed (https or http://localhost)");

	const method = doc.token_endpoint_auth_method ?? fallback;
	if (typeof method !== "string" || !(methods as readonly string[]).includes(method)) throw fail("metadata", `token_endpoint_auth_method not allowed: ${String(method)}`);

	let jwksUri: string | undefined;
	if (method === "private_key_jwt") {
		if (typeof doc.jwks_uri !== "string") throw fail("metadata", "private_key_jwt needs jwks_uri");
		try { jwksUri = checkFetchUrl(doc.jwks_uri).href; } catch { throw fail("metadata", "jwks_uri invalid"); }
	}
	const grantTypes = doc.grant_types === undefined ? ["authorization_code"] : stringList(doc.grant_types);
	if (!grantTypes || !grantTypes.includes("authorization_code")) throw fail("metadata", "grant_types without authorization_code");
	if (doc.response_types !== undefined) {
		const rt = stringList(doc.response_types);
		if (!rt || !rt.includes("code")) throw fail("metadata", "response_types without code");
	}
	const name = cleanName(doc.client_name);
	return {
		redirect_uris: redirects,
		...(name ? { client_name: name } : {}),
		token_endpoint_auth_method: method as ClientAuthMethod,
		...(jwksUri ? { jwks_uri: jwksUri } : {}),
		// only what the server offers
		grant_types: grantTypes.filter((g) => g === "authorization_code" || g === "refresh_token"),
	};
}

/** Checks a CIMD document: `client_id` equal to the address, redirects, `none` or `private_key_jwt` (no shared secrets). */
export function checkCimdDocument(clientId: string, doc: Record<string, unknown>): ClientMetadata {
	if (doc.client_id !== clientId) throw new ClientError("cimd-document", "client_id of the document differs from its address");
	if ("client_secret" in doc || "client_secret_expires_at" in doc) throw new ClientError("cimd-document", "CIMD document with a secret");
	return checkMetadata(doc, ["none", "private_key_jwt"], "none", (_, text) => new ClientError("cimd-document", text));
}

/** the least time in the cache, so not every request fetches again */
export const CIMD_MIN_CACHE = 60;

/** The CIMD cache expiry from `Cache-Control` (`max-age`; `no-store`/`no-cache` give the minimum), at most `maxSeconds`. */
export function cimdCacheUntil(cacheControl: string | null, now: number, maxSeconds: number): number {
	let seconds = maxSeconds;
	if (cacheControl) {
		const parts = cacheControl.toLowerCase().split(",").map((t) => t.trim());
		if (parts.includes("no-store") || parts.includes("no-cache")) seconds = CIMD_MIN_CACHE;
		else {
			const maxAge = parts.find((t) => t.startsWith("max-age="));
			const value = maxAge ? Number(maxAge.slice(8)) : NaN;
			if (Number.isFinite(value) && value >= 0) seconds = Math.max(CIMD_MIN_CACHE, Math.min(value, maxSeconds));
		}
	}
	return now + seconds * 1000;
}

// ---------------------------------------------------------------------------
// Allowed clients

/** Known CIMD clients only from `allowedClients`, other CIMD clients with `otherCimdClients`, DCR with `dcrOn`. */
export function clientAllowed(clientId: string, kind: ClientKind, settings: InstanceSettings): boolean {
	if (!settings.mcpOn) return false;
	if (kind === "dcr") return settings.dcrOn;
	if (settings.allowedClients.includes(clientId)) return true;
	const known = knownClient(clientId);
	if (known) return settings.allowedClients.includes(known.clientId);
	return settings.otherCimdClients;
}

// ---------------------------------------------------------------------------
// Resolving

export type ClientDeps = {
	config: McpAuthConfig;
	store: McpAuthStore;
	settings: InstanceSettings;
	now: number;
	fetch?: SafeFetchOptions;
	event?: EventHook;
};

export const DCR_PREFIX = "dcr_";

/** The client of a `client_id`: from the store, or for CIMD fetched, checked and stored. Throws `ClientError`. */
export async function resolveClient(clientId: string, d: ClientDeps): Promise<McpClientEntry> {
	if (clientId.startsWith(DCR_PREFIX)) {
		if (!clientAllowed(clientId, "dcr", d.settings)) throw new ClientError("not-allowed", "DCR is off in this instance");
		const entry = await d.store.clientGet(clientId, d.now);
		if (!entry || entry.kind !== "dcr") throw new ClientError("unknown", "client unknown");
		return entry;
	}
	if (!isCimdClientId(clientId)) throw new ClientError("client-id", "client_id is neither a CIMD address nor a DCR client");
	if (!clientAllowed(clientId, "cimd", d.settings)) throw new ClientError("not-allowed", "client not allowed in this instance");

	const cached = await d.store.clientGet(clientId, d.now);
	if (cached && cached.kind === "cimd") return cached;

	let fetched: Awaited<ReturnType<typeof safeFetchJson>>;
	try { fetched = await safeFetchJson(clientId, { maxBytes: 64 * 1024, timeMs: 5000, ...d.fetch }); } catch (e) {
		if (e instanceof SafeFetchError) throw new ClientError("cimd-fetch", `CIMD fetch refused: ${e.message}`, e.reason);
		throw e;
	}
	const entry: McpClientEntry = {
		clientId,
		kind: "cimd",
		slug: slugFor(clientId, "cimd"),
		metadata: checkCimdDocument(clientId, fetched.json),
		fetchedAt: d.now,
		expires: cimdCacheUntil(fetched.header("cache-control"), d.now, d.config.lifetimes.cimdCache),
	};
	await d.store.clientPut(entry);
	return entry;
}

/** The use of a client: `lastUsed`; DCR clients expire only `dcrIdle` after their last use. */
export async function markClientUsed(entry: McpClientEntry, d: Pick<ClientDeps, "config" | "store" | "now">): Promise<void> {
	const expires = entry.kind === "dcr" ? d.now + d.config.lifetimes.dcrIdle * 1000 : undefined;
	await d.store.clientUsed(entry.clientId, d.now, expires);
}

// ---------------------------------------------------------------------------
// DCR (RFC 7591)

export const DCR_MAX_BYTES = 16 * 1024;

/** Registers a client; without a method `client_secret_basic` (RFC 7591); a secret is kept only as its hash. */
export async function register(input: unknown, d: ClientDeps): Promise<{ status: number; body: Record<string, unknown> }> {
	if (!d.settings.mcpOn || !d.settings.dcrOn) throw new ClientError("dcr-off", "DCR is off");
	if (!input || typeof input !== "object" || Array.isArray(input)) throw new ClientError("dcr-metadata", "body is not a JSON object");
	const metadata = checkMetadata(input as Record<string, unknown>, ["none", "private_key_jwt", "client_secret_basic", "client_secret_post"], "client_secret_basic",
		(kind, text) => new ClientError(kind === "redirect" ? "dcr-redirect" : "dcr-metadata", text));
	const clientId = `${DCR_PREFIX}${randomValue(16)}`;
	const secret = metadata.token_endpoint_auth_method.startsWith("client_secret_") ? randomValue(32) : undefined;
	await d.store.clientPut({
		clientId, kind: "dcr", slug: slugFor(clientId, "dcr"), metadata,
		...(secret ? { secretHash: hashValue(secret) } : {}),
		fetchedAt: d.now, lastUsed: d.now, expires: d.now + d.config.lifetimes.dcrIdle * 1000,
	});
	return {
		status: 201,
		body: {
			client_id: clientId,
			client_id_issued_at: Math.floor(d.now / 1000),
			...(secret ? { client_secret: secret, client_secret_expires_at: 0 } : {}),
			redirect_uris: metadata.redirect_uris,
			token_endpoint_auth_method: metadata.token_endpoint_auth_method,
			grant_types: metadata.grant_types,
			response_types: ["code"],
			...(metadata.client_name ? { client_name: metadata.client_name } : {}),
			...(metadata.jwks_uri ? { jwks_uri: metadata.jwks_uri } : {}),
		},
	};
}

/** `POST /oauth/register`. DCR off: 404 (as without a route); a wrong type or too large: `400 invalid_client_metadata`. */
export async function registerRequest(request: Request, d: ClientDeps): Promise<Response> {
	const refuse = (reason: string, r: Response) => { emit(d.event, d.now, { type: "dcr.rejected", reason }); return r; };
	const metadataError = (reason: string, text: string) => refuse(reason, jsonResponse(400, { error: "invalid_client_metadata", error_description: text }));
	if (!d.settings.mcpOn || !d.settings.dcrOn) return refuse("dcr-off", emptyResponse(404));
	if (request.method !== "POST") return refuse("method", emptyResponse(405, { allow: "POST" }));
	if (!/^application\/json\s*(;|$)/i.test(request.headers.get("content-type") ?? "")) return metadataError("content-type", "Content-Type must be application/json");
	const text = await readAtMost(request, DCR_MAX_BYTES);
	if (text === null) return metadataError("size", "body too large");
	let input: unknown;
	try { input = JSON.parse(text); } catch { return metadataError("json", "not JSON"); }
	try {
		const r = await register(input, d);
		emit(d.event, d.now, { type: "client.registered", clientId: String(r.body.client_id) });
		return jsonResponse(r.status, r.body);
	} catch (e) {
		if (e instanceof ClientError) {
			if (e.reason === "dcr-off") return refuse("dcr-off", emptyResponse(404));
			return refuse(e.reason, jsonResponse(400, { error: e.oauthError, error_description: e.message }));
		}
		throw e;
	}
}
