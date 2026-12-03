// The checked configuration of the authorization server (docs/mcp-contract.en.md, section 5): canonical issuer and
// resource, the keys, the scope contract and the lifetimes, as the template's `mcpAuthKonfiguration`.
import { createPrivateKey } from "node:crypto";
import type { Lifetimes, McpAuthConfig, McpAuthConfigInput, ScopeContract } from "./types.ts";

export class McpAuthConfigError extends Error {
	constructor(message: string) { super(message); this.name = "McpAuthConfigError"; }
}

const DAY = 24 * 60 * 60;

export const DEFAULT_LIFETIMES: Lifetimes = {
	accessToken: 15 * 60,
	code: 60,
	parked: 10 * 60,
	grantIdle: 30 * DAY,
	grantMax: 90 * DAY,
	cimdCache: DAY,
	dcrIdle: 30 * DAY,
};

export const DEFAULT_REPLAY_RING = 5;

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** The canonical form of an origin: scheme and host in lower case, no default port, no path, query or fragment. */
export function canonicalOrigin(value: string, local = false): URL {
	let url: URL;
	try { url = new URL(value); } catch { throw new McpAuthConfigError(`origin invalid: ${value}`); }
	if (url.username || url.password) throw new McpAuthConfigError("origin with credentials");
	if (url.pathname !== "/" || url.search || url.hash) throw new McpAuthConfigError(`origin with a path, query or fragment: ${value}`);
	const isLocal = LOCAL_HOSTS.has(url.hostname);
	if (url.protocol === "http:" ? !(local && isLocal) : url.protocol !== "https:") throw new McpAuthConfigError(`origin must be https: ${value}`);
	return url;
}

/** The canonical address of an endpoint (RFC 8707): origin and path, no trailing slash, no query or fragment. */
export function canonicalResource(origin: URL, path: string): string {
	if (!path.startsWith("/") || path.includes("?") || path.includes("#") || path.includes("//")) throw new McpAuthConfigError(`path invalid: ${path}`);
	const plain = path.length > 1 ? path.replace(/\/+$/, "") : path;
	if (plain === "/") throw new McpAuthConfigError("the MCP path cannot be the root");
	return `${origin.origin}${plain}`;
}

/** RFC 6749 scope-token */
const SCOPE = /^[\x21\x23-\x5b\x5d-\x7e]+$/;

function checkScopes(s: ScopeContract): ScopeContract {
	const all = new Set(s.offered);
	if (all.size === 0) throw new McpAuthConfigError("no scopes offered");
	for (const x of s.offered) if (!SCOPE.test(x)) throw new McpAuthConfigError(`scope invalid: ${x}`);
	for (const [name, list] of [["default", s.default], ["readOnly", s.readOnly]] as const) {
		if (list.length === 0) throw new McpAuthConfigError(`scopes ${name} empty`);
		for (const x of list) if (!all.has(x)) throw new McpAuthConfigError(`scope ${name} not offered: ${x}`);
	}
	for (const [x, inside] of Object.entries(s.includes)) {
		if (!all.has(x)) throw new McpAuthConfigError(`scope in includes not offered: ${x}`);
		for (const y of inside) if (!all.has(y)) throw new McpAuthConfigError(`scope in includes not offered: ${y}`);
	}
	return s;
}

/** Checks the application's input and sets the defaults; throws `McpAuthConfigError`. */
export function mcpAuthConfig(e: McpAuthConfigInput): McpAuthConfig {
	const origin = canonicalOrigin(e.origin, e.local === true);
	const resource = canonicalResource(origin, e.mcpPath ?? "/api/mcp");

	if (e.signing.length === 0) throw new McpAuthConfigError("no signing key");
	const kids = new Set<string>();
	for (const k of e.signing) {
		if (!k.kid) throw new McpAuthConfigError("signing key without kid");
		if (kids.has(k.kid)) throw new McpAuthConfigError(`kid twice: ${k.kid}`);
		kids.add(k.kid);
		if (k.privateJwk.kty !== "EC" || k.privateJwk.crv !== "P-256" || !k.privateJwk.d) {
			throw new McpAuthConfigError(`signing key ${k.kid}: ES256 needs a private EC key on P-256`);
		}
		try { createPrivateKey({ key: k.privateJwk as never, format: "jwk" }); } catch { throw new McpAuthConfigError(`signing key ${k.kid}: not a valid key`); }
	}

	if (e.sealing.length === 0) throw new McpAuthConfigError("no sealing key");
	const skids = new Set<string>();
	for (const k of e.sealing) {
		if (!k.kid || !/^[A-Za-z0-9_-]{1,64}$/.test(k.kid)) throw new McpAuthConfigError("sealing key without a valid kid");
		if (skids.has(k.kid)) throw new McpAuthConfigError(`kid twice: ${k.kid}`);
		skids.add(k.kid);
		if (k.key.byteLength !== 32) throw new McpAuthConfigError(`sealing key ${k.kid}: 32 bytes needed`);
	}

	const lifetimes = { ...DEFAULT_LIFETIMES, ...e.lifetimes };
	for (const [name, value] of Object.entries(lifetimes)) {
		if (!Number.isInteger(value) || value <= 0) throw new McpAuthConfigError(`lifetime ${name} invalid`);
	}
	if (lifetimes.grantIdle > lifetimes.grantMax) throw new McpAuthConfigError("idle lifetime longer than the maximum");
	if (lifetimes.cimdCache < 60) throw new McpAuthConfigError("CIMD cache shorter than 60 s");

	const replayRing = e.replayRing ?? DEFAULT_REPLAY_RING;
	if (!Number.isInteger(replayRing) || replayRing < 1 || replayRing > 50) throw new McpAuthConfigError("replayRing must be between 1 and 50");

	return {
		issuer: origin.origin,
		resource,
		host: origin.host,
		signing: e.signing,
		sealing: e.sealing,
		scopes: checkScopes(e.scopes),
		lifetimes,
		replayRing,
	};
}
