// The MCP endpoint as a web handler `(Request) => Response` (docs/mcp-contract.en.md, section 3): stateless, POST only,
// every answer one JSON object. The checks in their order: method, `Host`, `Origin`, token and grant (`access`), rate
// limit, body size, JSON, protocol (protocol.ts), the tool's scope (step-up), the tool with its schema and the
// application's own refusals.
import { checkOrigin, corsPreflight, withCors, type OriginRule } from "./cors.ts";
import type { RateLimitResult } from "./limits.ts";
import { dispatch, RPC, rpcError, type ServerInfo, type Visibility } from "./protocol.ts";
import { allowed, effectiveScopes, type ContextFor, type McpContext, type McpTool, type ScopeIncludes } from "./tools.ts";

/** The outcome of the token and grant check; `checkAccess` of `phi-spaces/mcp/auth` gives it. */
export type AccessResult = { ok: true; ctx: McpContext } | { ok: false; response: Response };

/** Events of the runtime; the authorization server adds its own types (phase 2). */
export type McpEvent = { type: "ratelimit.hit"; time: number; reason: "grant"; clientId: string; grantId: string; sub: string };

/** Whether a missing scope can be granted to this person at this client; by default yes. */
export type Grantable = (scope: string, ctx: McpContext) => boolean | Promise<boolean>;

export type McpHandlerOptions<C> = {
	server: ServerInfo;
	tools: readonly McpTool<any, C>[];
	contextFor: ContextFor<C>;
	/** `issuer` (the instance's origin), `resource` (the canonical MCP address), `host`, and which scope includes which */
	config: { issuer: string; resource: string; host: string; includes?: ScopeIncludes };
	access: (request: Request) => Promise<AccessResult>;
	/** the instance's further browser origins; its own origin is always allowed */
	allowedOrigins: readonly string[] | (() => readonly string[] | Promise<readonly string[]>);
	grantable?: Grantable;
	rateLimit?: (ctx: McpContext) => RateLimitResult | Promise<RateLimitResult>;
	event?: (e: McpEvent) => void;
	error?: (e: Error) => void;
	/** 4 MiB by default */
	maxBodyBytes?: number;
	now?: () => number;
};

const NO_STORE = { "cache-control": "no-store" };

const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
	new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...NO_STORE, ...headers } });

/** `Host` against the configured host: case and the default port do not matter. */
export function hostMatches(request: Request, expected: string): boolean {
	const host = request.headers.get("host") ?? new URL(request.url).host;
	const plain = (h: string) => h.toLowerCase().replace(/:(443|80)$/, "");
	return plain(host) === plain(expected);
}

/** The protected resource metadata address of a resource (RFC 9728): the well-known prefix before its path. */
export function resourceMetadataUrl(issuer: string, resource: string): string {
	const path = new URL(resource).pathname;
	return `${new URL(issuer).origin}/.well-known/oauth-protected-resource${path === "/" ? "" : path}`;
}

/** The full scope set of a step-up: the missing scope and the granted ones it does not include. */
export function stepUpScopes(missing: string, ctx: Pick<McpContext, "scopes">, includes: ScopeIncludes = {}): [string, ...string[]] {
	const inside = effectiveScopes([missing], includes);
	return [missing, ...ctx.scopes.filter((s) => !inside.has(s))];
}

/** What happens with a tool for this context. */
export async function visibilityOf(tool: Pick<McpTool, "kind" | "scope">, ctx: McpContext, includes: ScopeIncludes, grantable?: Grantable): Promise<Visibility> {
	const a = allowed(tool, ctx, includes);
	if (a === "yes") return { kind: "yes" };
	if (a === "readOnly") return { kind: "hidden", reason: "readOnly" };
	if (grantable && !(await grantable(tool.scope, ctx))) return { kind: "hidden", reason: "scope" };
	return { kind: "stepUp", scopes: stepUpScopes(tool.scope, ctx, includes) };
}

/** The body as text, or null when it is larger than `max` (by its length header or as it streams). */
async function readBody(request: Request, max: number): Promise<string | null> {
	if (Number(request.headers.get("content-length") ?? "0") > max) return null;
	if (!request.body) return "";
	const reader = request.body.getReader(), parts: Uint8Array[] = [];
	let size = 0;
	for (;;) {
		const { done, value } = await reader.read();
		if (done) break;
		size += value.byteLength;
		if (size > max) { await reader.cancel().catch(() => {}); return null; }
		parts.push(value);
	}
	return Buffer.concat(parts).toString("utf8");
}

export type McpHandler = (request: Request) => Promise<Response>;

export function mcpHandler<C>(o: McpHandlerOptions<C>): McpHandler {
	const max = o.maxBodyBytes ?? 4 * 1024 * 1024, includes = o.config.includes ?? {};
	const now = o.now ?? Date.now;
	const metadata = resourceMetadataUrl(o.config.issuer, o.config.resource);
	return async (request) => {
		const rule: OriginRule = { ownOrigin: o.config.issuer, allowedOrigins: typeof o.allowedOrigins === "function" ? await o.allowedOrigins() : o.allowedOrigins };
		const cors = (r: Response) => withCors(r, request, "mcp", rule);
		const method = request.method.toUpperCase();
		if (method === "OPTIONS") return corsPreflight(request, "mcp", rule);
		if (method !== "POST") return cors(json(405, rpcError(null, -32000, "Method not allowed."), { allow: "POST, OPTIONS" }));
		if (!hostMatches(request, o.config.host)) return cors(json(400, rpcError(null, -32000, "Bad Request: invalid Host header")));
		const foreign = checkOrigin(request, rule);
		if (foreign) return foreign;

		const access = await o.access(request);
		if (!access.ok) return cors(access.response);
		const ctx = access.ctx;
		if (o.rateLimit) {
			const wait = await o.rateLimit(ctx);
			if (wait !== null) {
				try { o.event?.({ type: "ratelimit.hit", time: now(), reason: "grant", clientId: ctx.clientId, grantId: ctx.grant, sub: ctx.person.subject }); } catch { /* never breaks the answer */ }
				return cors(json(429, rpcError(null, -32000, "Too many requests"), { "retry-after": String(Math.max(1, Math.ceil(wait))) }));
			}
		}
		const text = await readBody(request, max);
		if (text === null) return cors(json(413, rpcError(null, -32000, "Payload too large")));
		let msg: unknown;
		try { msg = JSON.parse(text); } catch { return cors(json(400, rpcError(null, RPC.parse, "Parse error"))); }

		const seen = new Map<string, Visibility>();
		for (const t of o.tools) seen.set(t.name, await visibilityOf(t, ctx, includes, o.grantable));
		let made: Promise<C> | null = null;
		const r = await dispatch(msg, {
			server: o.server, tools: o.tools, headers: request.headers, error: o.error,
			visibility: (t) => seen.get(t.name)!,
			run: async (t, input) => t.run(input, await (made ??= Promise.resolve(o.contextFor(ctx)))),
		});
		if (r.stepUp) {
			const challenge = `Bearer error="insufficient_scope", scope="${r.stepUp.join(" ")}", resource_metadata="${metadata}"`;
			return cors(json(403, r.body, { "www-authenticate": challenge }));
		}
		return cors(r.body === null ? new Response(null, { status: 202, headers: NO_STORE }) : json(r.status, r.body));
	};
}
