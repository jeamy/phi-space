// `phi-spaces/mcp/auth`: the authorization server of the MCP layer (docs/mcp-contract.en.md, sections 5 and 6).
export { canonicalOrigin, canonicalResource, DEFAULT_LIFETIMES, DEFAULT_REPLAY_RING, mcpAuthConfig, McpAuthConfigError } from "./config.ts";
export { deriveKeys, hashValue, jwks, newSigningJwk, open, publicJwk, randomValue, seal } from "./crypto.ts";
export { emit } from "./events.ts";
export type { EventHook, EventWithoutTime, McpAuthEvent, McpAuthEventType } from "./events.ts";
export { KNOWN_CLIENTS, knownClient, slugFor } from "./known-clients.ts";
export type { KnownClient } from "./known-clients.ts";
export {
	ASSERTION_ALGS, authorizationServerMetadata, CLIENT_AUTH_METHODS, metadataResponses, OAUTH_PATHS, protectedResourceMetadata,
	protectedResourceMetadataUrl, wwwAuthenticate,
} from "./metadata.ts";
export type { BearerError } from "./metadata.ts";
export { addressBlocked, checkFetchUrl, dnsResolver, FETCH_DEFAULTS, httpsTransport, safeFetch, safeFetchJson, SafeFetchError, safeLookup } from "./safe-fetch.ts";
export type { FetchReason, ResolvedAddress, Resolver, SafeFetchOptions, SafeFetchResult, Transport, TransportResponse } from "./safe-fetch.ts";
export {
	checkCimdDocument, CIMD_MIN_CACHE, cimdCacheUntil, clientAllowed, ClientError, DCR_MAX_BYTES, DCR_PREFIX, isAdmissibleRedirect,
	isCimdClientId, isLoopback, markClientUsed, redirectMatches, register, registerRequest, resolveClient,
} from "./clients.ts";
export type { ClientDeps, ClientErrorReason, ClientMetadata } from "./clients.ts";
export { afterSignIn, authorize, checkAppData, consent, consentHistory, parkCookieName, parkIdFromNext, RESUME_PATH, resume, scopesFromRequest, weakerMethod } from "./authorize.ts";
export type { AuthorizeDeps, AuthorizePageError, AuthorizeResult, ConsentDecision, ConsentView, SignInResult } from "./authorize.ts";
export { ASSERTION_MAX_SECONDS, ASSERTION_TYPE, authenticateClient, CLOCK_TOLERANCE, ClientAuthError } from "./client-auth.ts";
export type { ClientAuthReason } from "./client-auth.ts";
export { ACCESS_TOKEN_TYPE, issueAccessToken, readForm, REVOKE_REASONS, TOKEN_MAX_BYTES, TokenError, tokenRequest } from "./token.ts";
export type { AccessTokenContent, TokenDeps, UpstreamResult } from "./token.ts";
export { ACCESS_TOKEN_TOLERANCE, bearerToken, checkAccess, readAccessToken, USE_WRITE_EVERY } from "./verify.ts";
export type { AccessTokenClaims, VerifyDeps, VerifyReason, VerifyResult } from "./verify.ts";
export { afterSignOut, connections, REVOCATION_REASONS, revokeClientGrants, revokeConnection, revokeConnectionAsAdmin, revokeRequest } from "./revoke.ts";
export type { Connection } from "./revoke.ts";
export { UPSTREAM_INTERVAL, UPSTREAM_OUTAGE_GRACE, UPSTREAM_OUTAGE_PAUSE, upstreamChecker } from "./upstream.ts";
export type { UpstreamAnswer, UpstreamChecker, UpstreamCheckerOptions } from "./upstream.ts";
export { MCP_ENTRY_TYPES, spaceAuthStore } from "./space-store.ts";
export type { SpaceAuthStoreOptions } from "./space-store.ts";
export type {
	AppData, ClientAuthMethod, ClientKind, CodeKind, GrantStatus, InstanceSettings, Jwk, Lifetimes, McpAccount, McpAccounts, McpAuthConfig,
	McpAuthConfigInput, McpAuthStore, McpClientEntry, McpCodeEntry, McpGrantEntry, NewGrant, ParkedSignIn, RefreshHit, ScopeContract,
	Sealed, SealingKey, SigningKey, UpstreamAccess,
} from "./types.ts";
