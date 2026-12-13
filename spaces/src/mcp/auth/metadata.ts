// The metadata documents (RFC 9728, RFC 8414) and the `WWW-Authenticate` challenge of the MCP endpoint
// (docs/mcp-contract.en.md, section 5), as the template's metadata.ts.
import { resourceMetadataUrl } from "../handler.ts";
import { jwks } from "./crypto.ts";
import type { InstanceSettings, McpAuthConfig } from "./types.ts";

/** The paths of the authorization server; the application binds its routes exactly here. */
export const OAUTH_PATHS = {
	authorize: "/oauth/authorize",
	token: "/oauth/token",
	register: "/oauth/register",
	revoke: "/oauth/revoke",
	jwks: "/oauth/jwks",
	authorizationServerMetadata: "/.well-known/oauth-authorization-server",
	protectedResourceMetadata: "/.well-known/oauth-protected-resource",
} as const;

export const CLIENT_AUTH_METHODS = ["none", "private_key_jwt", "client_secret_basic", "client_secret_post"] as const;

/** the algorithms of `private_key_jwt` assertions (ChatGPT signs with RS256) */
export const ASSERTION_ALGS = ["RS256", "ES256"] as const;

export function protectedResourceMetadataUrl(config: Pick<McpAuthConfig, "issuer" | "resource">): string {
	return resourceMetadataUrl(config.issuer, config.resource);
}

/** RFC 9728, for `/.well-known/oauth-protected-resource<mcpPath>` and, as a fallback, its root. */
export function protectedResourceMetadata(config: McpAuthConfig, options: { name?: string } = {}) {
	return {
		resource: config.resource,
		authorization_servers: [config.issuer],
		scopes_supported: [...config.scopes.offered],
		bearer_methods_supported: ["header"],
		...(options.name ? { resource_name: options.name } : {}),
	};
}

/** RFC 8414, for `/.well-known/oauth-authorization-server`. */
export function authorizationServerMetadata(config: McpAuthConfig, settings: Pick<InstanceSettings, "dcrOn">) {
	const url = (path: string) => `${config.issuer}${path}`;
	return {
		issuer: config.issuer,
		authorization_endpoint: url(OAUTH_PATHS.authorize),
		token_endpoint: url(OAUTH_PATHS.token),
		jwks_uri: url(OAUTH_PATHS.jwks),
		revocation_endpoint: url(OAUTH_PATHS.revoke),
		...(settings.dcrOn ? { registration_endpoint: url(OAUTH_PATHS.register) } : {}),
		scopes_supported: [...config.scopes.offered],
		response_types_supported: ["code"],
		response_modes_supported: ["query"],
		grant_types_supported: ["authorization_code", "refresh_token"],
		code_challenge_methods_supported: ["S256"],
		token_endpoint_auth_methods_supported: [...CLIENT_AUTH_METHODS],
		token_endpoint_auth_signing_alg_values_supported: [...ASSERTION_ALGS],
		revocation_endpoint_auth_methods_supported: [...CLIENT_AUTH_METHODS],
		revocation_endpoint_auth_signing_alg_values_supported: [...ASSERTION_ALGS],
		client_id_metadata_document_supported: true,
		authorization_response_iss_parameter_supported: true,
	};
}

const PUBLIC = { "content-type": "application/json", "cache-control": "public, max-age=300", "access-control-allow-origin": "*" };

/** The three documents as responses (GET), readable from any origin. */
export const metadataResponses = {
	protectedResource: (config: McpAuthConfig, options: { name?: string } = {}) => new Response(JSON.stringify(protectedResourceMetadata(config, options)), { headers: PUBLIC }),
	authorizationServer: (config: McpAuthConfig, settings: Pick<InstanceSettings, "dcrOn">) => new Response(JSON.stringify(authorizationServerMetadata(config, settings)), { headers: PUBLIC }),
	jwks: (config: McpAuthConfig) => new Response(JSON.stringify(jwks(config)), { headers: PUBLIC }),
};

export type BearerError =
	| { error: "invalid_token"; description?: string }
	| { error: "insufficient_scope"; scope: readonly string[]; description?: string };

/** A quoted-string after RFC 9110 (backslash and quote escaped, control characters dropped). */
function quoted(value: string): string {
	return `"${value.replace(/[\x00-\x1f\x7f]/g, "").replace(/["\\]/g, "\\$&")}"`;
}

/** `WWW-Authenticate` of `/api/mcp` (RFC 6750, RFC 9728): without an error the default scope, else the error. */
export function wwwAuthenticate(config: McpAuthConfig, error?: BearerError): string {
	const parts = [`resource_metadata=${quoted(protectedResourceMetadataUrl(config))}`];
	if (!error) parts.push(`scope=${quoted(config.scopes.default.join(" "))}`);
	else {
		parts.push(`error=${quoted(error.error)}`);
		if (error.error === "insufficient_scope") parts.push(`scope=${quoted(error.scope.join(" "))}`);
		if (error.description) parts.push(`error_description=${quoted(error.description)}`);
	}
	return `Bearer ${parts.join(", ")}`;
}
