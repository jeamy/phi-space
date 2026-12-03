// Client authentication at the token and revocation endpoints (docs/mcp-contract.en.md, section 5), as the template's
// clientAuth.ts: exactly the registered method, exactly one method per request. `none` (public, PKCE),
// `client_secret_basic`/`_post` (DCR only, hashes compared in constant time), `private_key_jwt` (keys through
// `jwks_uri` with SSRF protection, `iss` = `sub` = the client, `aud` the token endpoint or the issuer, RS256/ES256,
// `exp` at most 10 minutes ahead, `jti` once). The JWT is checked by `node:crypto` (crypto.ts), no library.
import { timingSafeEqual } from "node:crypto";
import { ClientError, resolveClient, type ClientDeps } from "./clients.ts";
import { hashValue, parseJwt, publicKeyFromJwk, verifyWith, type Jwt } from "./crypto.ts";
import { ASSERTION_ALGS, OAUTH_PATHS } from "./metadata.ts";
import { SafeFetchError, safeFetchJson } from "./safe-fetch.ts";
import type { ClientAuthMethod, Jwk, McpClientEntry } from "./types.ts";

export const ASSERTION_TYPE = "urn:ietf:params:oauth:client-assertion-type:jwt-bearer";
export const ASSERTION_MAX_SECONDS = 600;
export const CLOCK_TOLERANCE = 60;

export type ClientAuthReason = "no-client" | "several-methods" | "wrong-method" | "secret" | "assertion" | "jti-repeated" | "jwks" | ClientError["reason"];

export class ClientAuthError extends Error {
	readonly reason: ClientAuthReason;
	/** the client signed in by HTTP Basic (answer 401 with `WWW-Authenticate: Basic`) */
	readonly basic: boolean;
	constructor(reason: ClientAuthReason, message: string, basic = false) { super(message); this.reason = reason; this.basic = basic; this.name = "ClientAuthError"; }
}

type Given = { clientId: string; method: ClientAuthMethod; secret?: string; assertion?: string };

function readBasic(header: string | null): { id: string; secret: string } | null {
	if (!header || !/^basic /i.test(header)) return null;
	const raw = Buffer.from(header.slice(6).trim(), "base64").toString("utf8");
	const i = raw.indexOf(":");
	if (i < 0) return null;
	try { return { id: decodeURIComponent(raw.slice(0, i)), secret: decodeURIComponent(raw.slice(i + 1)) }; } catch { return null; }
}

/** Which method the request uses: exactly one; a `client_id` in the form must match. */
function readGiven(request: Request, form: URLSearchParams): Given {
	const basic = readBasic(request.headers.get("authorization"));
	const formId = form.get("client_id"), formSecret = form.get("client_secret");
	const assertionType = form.get("client_assertion_type"), assertion = form.get("client_assertion");
	const count = (basic ? 1 : 0) + (formSecret !== null ? 1 : 0) + (assertion !== null || assertionType !== null ? 1 : 0);
	if (count > 1) throw new ClientAuthError("several-methods", "more than one authentication method", basic !== null);
	if (basic) {
		if (formId !== null && formId !== basic.id) throw new ClientAuthError("no-client", "client_id does not match", true);
		return { clientId: basic.id, method: "client_secret_basic", secret: basic.secret };
	}
	if (formSecret !== null) {
		if (!formId) throw new ClientAuthError("no-client", "client_id missing");
		return { clientId: formId, method: "client_secret_post", secret: formSecret };
	}
	if (assertion !== null || assertionType !== null) {
		if (assertionType !== ASSERTION_TYPE || !assertion) throw new ClientAuthError("assertion", "client_assertion invalid");
		const jwt = parseJwt(assertion);
		if (!jwt) throw new ClientAuthError("assertion", "client_assertion invalid");
		const id = formId ?? (typeof jwt.payload.iss === "string" ? jwt.payload.iss : null);
		if (!id) throw new ClientAuthError("no-client", "client_id missing");
		return { clientId: id, method: "private_key_jwt", assertion };
	}
	if (!formId) throw new ClientAuthError("no-client", "client_id missing");
	return { clientId: formId, method: "none" };
}

function same(a: string, b: string): boolean {
	const x = Buffer.from(a), y = Buffer.from(b);
	return x.length === y.length && timingSafeEqual(x, y);
}

/** Whether a key of the set verifies the JWT: by `kid` when it names one, else every key of its type. */
function verifiedBySet(keys: readonly Jwk[], jwt: Jwt, alg: "RS256" | "ES256"): boolean {
	const kty = alg === "RS256" ? "RSA" : "EC";
	const kid = typeof jwt.header.kid === "string" ? jwt.header.kid : undefined;
	const candidates = keys.filter((k) => k && typeof k === "object" && k.kty === kty && (kid === undefined || k.kid === kid)
		&& (k.use === undefined || k.use === "sig") && (k.alg === undefined || k.alg === alg));
	for (const k of candidates) {
		const key = publicKeyFromJwk(k);
		if (key && verifyWith(alg, key, jwt)) return true;
	}
	return false;
}

async function checkAssertion(client: McpClientEntry, assertion: string, d: ClientDeps): Promise<void> {
	const jwt = parseJwt(assertion);
	if (!jwt) throw new ClientAuthError("assertion", "client_assertion invalid");
	const alg = jwt.header.alg;
	if (typeof alg !== "string" || !(ASSERTION_ALGS as readonly string[]).includes(alg)) throw new ClientAuthError("assertion", `assertion algorithm not allowed: ${String(alg)}`);
	const uri = client.metadata.jwks_uri;
	if (!uri) throw new ClientAuthError("jwks", "client without jwks_uri");
	let keys: Jwk[];
	try {
		const { json } = await safeFetchJson(uri, d.fetch);
		if (!Array.isArray(json.keys)) throw new SafeFetchError("format", "keys missing");
		keys = json.keys as Jwk[];
	} catch (e) {
		if (e instanceof SafeFetchError) throw new ClientAuthError("jwks", `JWKS fetch refused: ${e.message}`);
		throw e;
	}
	const invalid = () => new ClientAuthError("assertion", "client_assertion not valid");
	if (!verifiedBySet(keys, jwt, alg as "RS256" | "ES256")) throw invalid();
	const p = jwt.payload, now = Math.floor(d.now / 1000);
	const audiences = [`${d.config.issuer}${OAUTH_PATHS.token}`, d.config.issuer];
	const aud = typeof p.aud === "string" ? [p.aud] : Array.isArray(p.aud) ? p.aud : [];
	if (p.iss !== client.clientId || p.sub !== client.clientId || !aud.some((a) => audiences.includes(a as string))) throw invalid();
	if (typeof p.exp !== "number" || p.exp <= now - CLOCK_TOLERANCE) throw invalid();
	if (p.nbf !== undefined && (typeof p.nbf !== "number" || p.nbf > now + CLOCK_TOLERANCE)) throw invalid();
	if (p.iat !== undefined && typeof p.iat !== "number") throw invalid();
	if (typeof p.jti !== "string" || p.jti === "") throw invalid();
	if (p.exp > now + ASSERTION_MAX_SECONDS + CLOCK_TOLERANCE) throw new ClientAuthError("assertion", "exp too far ahead");
	if (p.jti.length > 256) throw new ClientAuthError("assertion", "jti too long");
	const fresh = await d.store.codeCreate({ kind: "jti", hash: hashValue(`${client.clientId} ${p.jti}`), clientId: client.clientId, expires: (p.exp + CLOCK_TOLERANCE) * 1000 });
	if (!fresh) throw new ClientAuthError("jti-repeated", "jti used before");
}

/**
 * Resolves the client and checks its authentication; throws `ClientAuthError` (answer `401 invalid_client`, for a
 * client not allowed `400 unauthorized_client`).
 */
export async function authenticateClient(request: Request, form: URLSearchParams, d: ClientDeps): Promise<McpClientEntry> {
	const g = readGiven(request, form);
	const basic = g.method === "client_secret_basic";
	let client: McpClientEntry;
	try { client = await resolveClient(g.clientId, d); } catch (e) {
		if (e instanceof ClientError) throw new ClientAuthError(e.reason, e.message, basic);
		throw e;
	}
	if (client.metadata.token_endpoint_auth_method !== g.method) throw new ClientAuthError("wrong-method", `the client authenticates with ${client.metadata.token_endpoint_auth_method}`, basic);
	if (g.method === "client_secret_basic" || g.method === "client_secret_post") {
		if (!client.secretHash || !same(hashValue(g.secret ?? ""), client.secretHash)) throw new ClientAuthError("secret", "secret wrong", basic);
	}
	if (g.method === "private_key_jwt") await checkAssertion(client, g.assertion!, d);
	return client;
}
