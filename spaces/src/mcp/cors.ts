// CORS and the `Origin` check of the MCP and OAuth routes (docs/mcp-contract.en.md, 3.5). Never credentials, always
// `Vary: Origin`, `Access-Control-Max-Age: 600`. CORS does not replace the `Origin` check.

/** `mcp`: the MCP endpoint; `oauth`: token, register, revoke; `public`: JWKS and the well-known metadata. */
export type CorsRoute = "mcp" | "oauth" | "public";

/** The instance's own origin (always allowed) and the further browser origins it allows. */
export type OriginRule = { ownOrigin: string; allowedOrigins: readonly string[] };

export const CORS_MAX_AGE = 600;
export const MCP_ALLOWED_HEADERS = ["Authorization", "Content-Type", "Accept", "MCP-Protocol-Version", "Mcp-Method", "Mcp-Name"] as const;
const OAUTH_ALLOWED_HEADERS = ["Authorization", "Content-Type", "Accept"] as const;

function normal(origin: string): string | null {
	try {
		const u = new URL(origin);
		return u.protocol === "https:" || u.protocol === "http:" ? u.origin : null;
	} catch { return null; }
}

/** Is this `Origin` allowed? The text `null` never is; only exact origins (no path) count. */
export function originAllowed(origin: string, rule: OriginRule): boolean {
	if (origin === "null") return false;
	const o = normal(origin);
	if (!o || o !== origin.toLowerCase().replace(/\/$/, "")) return false;
	return o === normal(rule.ownOrigin) || rule.allowedOrigins.some((a) => normal(a) === o);
}

/** `403` without `WWW-Authenticate` when an `Origin` is present and not allowed; otherwise null (servers send none). */
export function checkOrigin(request: Request, rule: OriginRule): Response | null {
	const origin = request.headers.get("origin");
	if (origin === null || originAllowed(origin, rule)) return null;
	return new Response(JSON.stringify({ error: "origin_not_allowed" }), { status: 403, headers: { "content-type": "application/json", "cache-control": "no-store", vary: "Origin" } });
}

/** The CORS headers of an answer: reflected for an allowed origin on `mcp`/`oauth`, `*` on `public`. */
export function corsHeaders(request: Request, route: CorsRoute, rule: OriginRule): Headers {
	const h = new Headers({ vary: "Origin" });
	if (route === "public") {
		h.set("access-control-allow-origin", "*");
		h.set("access-control-allow-methods", "GET, OPTIONS");
		h.set("access-control-allow-headers", "MCP-Protocol-Version");
		h.set("access-control-max-age", String(CORS_MAX_AGE));
		return h;
	}
	const origin = request.headers.get("origin");
	if (origin === null || !originAllowed(origin, rule)) return h;
	h.set("access-control-allow-origin", origin);
	h.set("access-control-allow-methods", "POST, OPTIONS");
	h.set("access-control-allow-headers", (route === "oauth" ? OAUTH_ALLOWED_HEADERS : MCP_ALLOWED_HEADERS).join(", "));
	h.set("access-control-max-age", String(CORS_MAX_AGE));
	if (route === "mcp") h.set("access-control-expose-headers", "WWW-Authenticate, Retry-After");
	return h;
}

/** The answer to a preflight: `204` with the route's CORS headers. */
export const corsPreflight = (request: Request, route: CorsRoute, rule: OriginRule) => new Response(null, { status: 204, headers: corsHeaders(request, route, rule) });

/** Adds the route's CORS headers to an answer, without replacing its own (but `Vary`, which is merged). */
export function withCors(response: Response, request: Request, route: CorsRoute, rule: OriginRule): Response {
	const headers = new Headers(response.headers);
	for (const [name, value] of corsHeaders(request, route, rule)) {
		if (name === "vary") {
			const was = headers.get("vary");
			if (!was) headers.set("vary", value);
			else if (!was.split(",").some((v) => v.trim().toLowerCase() === "origin")) headers.set("vary", `${was}, ${value}`);
		} else if (!headers.has(name)) headers.set(name, value);
	}
	return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}
