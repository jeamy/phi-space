// A world for the tests of the MCP authorization server: a fake network (no sockets; the transport calls the checked
// `lookup` as a socket would), the CIMD fixtures of real clients, a store on a PhiSpaces, accounts, a clock, events,
// and the whole sign-in of a client as one helper.
import { createHash, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import type { LookupFunction } from "node:net";
import { PhiSpaces } from "../../src/index.ts";
import {
	afterSignIn, authorize, consent, mcpAuthConfig, newSigningJwk, randomValue, resume, spaceAuthStore, tokenRequest,
	type AuthorizeDeps, type InstanceSettings, type McpAccount, type McpAuthConfig, type McpAuthEvent, type McpAuthStore,
	type Resolver, type SafeFetchOptions, type Transport, type TransportResponse, type TokenDeps, type VerifyDeps,
} from "../../src/mcp/auth/index.ts";
import { ctx } from "./persistent.ts";
import { openTestHost } from "./host.ts";

export type FakeAnswer = { status?: number; headers?: Record<string, string>; body?: string | Uint8Array[]; delayMs?: number; hang?: boolean };

function connect(lookup: LookupFunction, host: string): Promise<string> {
	return new Promise((resolve, reject) => {
		(lookup as unknown as (h: string, o: object, cb: (e: unknown, a?: string) => void) => void)(host, {}, (e, a) => e ? reject(e) : resolve(a ?? ""));
	});
}

/** A transport without a network: the given `lookup` first, then the answer for the full address. */
export function fakeTransport(answers: Record<string, FakeAnswer>): Transport & { connected: { url: string; address: string; headers: Record<string, string> }[] } {
	const connected: { url: string; address: string; headers: Record<string, string> }[] = [];
	const t: Transport = async (url, o) => {
		const host = url.hostname.startsWith("[") ? url.hostname.slice(1, -1) : url.hostname;
		const address = await connect(o.lookup, host);
		connected.push({ url: url.href, address, headers: o.headers });
		const a = answers[url.href];
		if (!a) throw new Error(`no answer for ${url.href}`);
		if (a.delayMs) await new Promise((r) => setTimeout(r, a.delayMs));
		const parts = typeof a.body === "string" ? [new TextEncoder().encode(a.body)] : (a.body ?? []);
		let cancelled = false;
		const r: TransportResponse = {
			status: a.status ?? 200,
			header: (n) => a.headers?.[n.toLowerCase()] ?? null,
			body: (async function* () {
				for (const p of parts) { if (cancelled) return; yield p; }
				if (a.hang) await new Promise(() => undefined);
			})(),
			cancel: () => { cancelled = true; },
		};
		return r;
	};
	return Object.assign(t, { connected });
}

/** A resolver from a table; a list answers one after another (DNS rebinding). */
export function fakeResolver(table: Record<string, string | string[]>): Resolver & { calls: string[] } {
	const calls: string[] = [], count = new Map<string, number>();
	const f: Resolver = async (host) => {
		calls.push(host);
		const v = table[host];
		if (v === undefined) throw new Error(`ENOTFOUND ${host}`);
		let address: string;
		if (Array.isArray(v)) { const i = count.get(host) ?? 0; count.set(host, i + 1); address = v[Math.min(i, v.length - 1)]!; } else address = v;
		return [{ address, family: address.includes(":") ? 6 : 4 }];
	};
	return Object.assign(f, { calls });
}

export const fixture = (name: string) => readFileSync(new URL(`../fixtures/mcp-cimd/${name}.json`, import.meta.url), "utf8");

export const CLAUDE = "https://claude.ai/oauth/mcp-oauth-client-metadata";
export const CLAUDE_REDIRECT = "https://claude.ai/api/mcp/auth_callback";
export const CLAUDE_CODE = "https://claude.ai/oauth/claude-code-client-metadata";
export const CHATGPT = "https://chatgpt.com/oauth/client.json";
export const VSCODE = "https://vscode.dev/oauth/client-metadata.json";
export const ORIGIN = "https://files.example";
export const PUBLIC_IP = "93.184.216.34";

export const pkce = () => {
	const verifier = randomValue(32);
	return { verifier, challenge: createHash("sha256").update(verifier).digest("base64url") };
};

export type SignInOptions = { clientId?: string; redirectUri?: string; person?: string; scope?: string; upstream?: string | null; readOnly?: boolean; state?: string; appData?: Record<string, string> };

export async function world(o: { settings?: Partial<InstanceSettings>; answers?: Record<string, FakeAnswer>; requireUpstream?: boolean; store?: McpAuthStore } = {}) {
	const config: McpAuthConfig = mcpAuthConfig({
		origin: ORIGIN,
		signing: [{ kid: "k1", privateJwk: newSigningJwk() }],
		sealing: [{ kid: "s1", key: randomBytes(32) }],
		scopes: { offered: ["files:read", "files:write"], default: ["files:read", "files:write"], readOnly: ["files:read"], includes: { "files:write": ["files:read"] } },
	});
	const store = o.store ?? spaceAuthStore(new PhiSpaces(await openTestHost(ctx), ctx));
	const settings: InstanceSettings = { mcpOn: true, allowedClients: [CLAUDE, CLAUDE_CODE, CHATGPT, VSCODE], otherCimdClients: false, dcrOn: false, readOnly: false, allowedOrigins: [], ...o.settings };
	const accounts = new Map<string, McpAccount>([
		["u1", { id: "u1", sub: "sub-1", name: "Ada", active: true }],
		["u2", { id: "u2", sub: "sub-2", name: "Bo", active: true }],
	]);
	const events: McpAuthEvent[] = [];
	const transport = fakeTransport({
		[CLAUDE]: { body: fixture("claude"), headers: { "cache-control": "max-age=3600" } },
		[CLAUDE_CODE]: { body: fixture("claude-code") },
		[CHATGPT]: { body: fixture("chatgpt") },
		[VSCODE]: { body: fixture("vscode") },
		...o.answers,
	});
	const resolver = fakeResolver({ "claude.ai": PUBLIC_IP, "chatgpt.com": PUBLIC_IP, "vscode.dev": PUBLIC_IP, "other.example": PUBLIC_IP });
	const fetch: SafeFetchOptions = { transport, resolver };
	const w = {
		config, store, settings, accounts, events, transport, resolver, fetch,
		now: Date.parse("2026-12-03T10:00:00Z"),
		accountsAdapter: {
			fromSession: async (r: Request) => { const id = r.headers.get("x-session"); return id ? accounts.get(id) ?? null : null; },
			byId: async (id: string) => accounts.get(id) ?? null,
		},
		deps(): AuthorizeDeps & TokenDeps & VerifyDeps {
			return {
				config, store, settings, now: w.now, fetch, event: (e) => events.push(e), accounts: w.accountsAdapter,
				...(o.requireUpstream === false ? { requireUpstream: false } : {}),
			};
		},
		/** A request to the instance. */
		req(path: string, init: { method?: string; cookie?: string; session?: string; headers?: Record<string, string>; body?: string; form?: Record<string, string> } = {}): Request {
			const headers: Record<string, string> = { ...init.headers };
			if (init.cookie) headers.cookie = init.cookie;
			if (init.session) headers["x-session"] = init.session;
			let body = init.body;
			if (init.form) { body = new URLSearchParams(init.form).toString(); headers["content-type"] = "application/x-www-form-urlencoded"; }
			return new Request(`${ORIGIN}${path}`, { method: init.method ?? (body !== undefined ? "POST" : "GET"), headers, ...(body !== undefined ? { body } : {}) });
		},
		authorizeUrl(p: Record<string, string>): string {
			return `/oauth/authorize?${new URLSearchParams({ response_type: "code", code_challenge_method: "S256", resource: `${ORIGIN}/api/mcp`, ...p }).toString()}`;
		},
		/**
		 * The whole sign-in of a client up to the code (and the tokens with `exchange`): authorize, sign-in, resume,
		 * consent. Returns every step's result for the test to look at.
		 */
		async signIn(c: SignInOptions = {}) {
			const clientId = c.clientId ?? CLAUDE, redirectUri = c.redirectUri ?? CLAUDE_REDIRECT, person = c.person ?? "u1";
			const { verifier, challenge } = pkce();
			const a = await authorize(w.req(w.authorizeUrl({ client_id: clientId, redirect_uri: redirectUri, code_challenge: challenge, state: c.state ?? "st-1", ...(c.scope ? { scope: c.scope } : {}) })), w.deps());
			if (a.kind !== "signIn") throw new Error(`authorize: ${JSON.stringify(a)}`);
			const cookie = a.setCookie.split(";")[0]!;
			const parkId = a.next.split("/").pop()!;
			const taken = await afterSignIn({ next: a.next, request: w.req("/cb", { cookie }), account: accounts.get(person)!, upstreamRefreshToken: c.upstream === undefined ? "upstream-rt-1" : c.upstream }, w.deps());
			const r = await resume(parkId, w.req(a.next, { cookie, session: person }), w.deps());
			let redirect = r;
			if (r.kind === "consentView") redirect = await consent(parkId, w.req(`/oauth/consent/${parkId}`, { method: "POST", cookie, session: person }), { allow: true, readOnly: c.readOnly ?? false, ...(c.appData ? { appData: c.appData } : {}) }, w.deps());
			if (redirect.kind !== "redirect") throw new Error(`no redirect: ${JSON.stringify(redirect)}`);
			const url = new URL(redirect.location);
			return { authorize: a, cookie, parkId, taken, resume: r, redirect, code: url.searchParams.get("code"), url, verifier, clientId, redirectUri };
		},
		/** The sign-in and the exchange of its code. */
		async connect(c: SignInOptions = {}) {
			const s = await w.signIn(c);
			if (!s.code) throw new Error(`no code: ${s.url.href}`);
			const res = await tokenRequest(w.req("/oauth/token", { form: { grant_type: "authorization_code", code: s.code, code_verifier: s.verifier, redirect_uri: s.redirectUri, client_id: s.clientId } }), w.deps());
			const body = await res.json() as { access_token: string; refresh_token: string; scope: string; expires_in: number; error?: string };
			if (res.status !== 200) throw new Error(`token: ${JSON.stringify(body)}`);
			return { ...s, ...body };
		},
		refresh(clientId: string, refreshToken: string, extra: Record<string, string> = {}) {
			return tokenRequest(w.req("/oauth/token", { form: { grant_type: "refresh_token", refresh_token: refreshToken, client_id: clientId, ...extra } }), w.deps());
		},
		bearer(token: string, path = "/api/mcp") { return w.req(path, { method: "POST", headers: { authorization: `Bearer ${token}` } }); },
	};
	return w;
}
