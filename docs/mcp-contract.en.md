# Contract of the MCP layer (`phi-spaces/mcp`)

- Date: 2026-12-03, phase 0 of [the MCP plan](mcp-plan-2026-12-03.en.md); phases 1 and 2 are built (sections 1 to 6),
  each later phase builds its part and keeps this document true. No compatibility promise before FILES offers MCP on big.
- Template: `@werk1/w1-system-mcp` (W1_SYSTEM, commit b9e53f2), its contract `docs/contracts/mcp-contract.md`. Where
  this contract says "as the template", the template's rule holds unchanged; every deviation is named.
- Specification: MCP 2026-07-28 and 2025-11-25 (modelcontextprotocol.io/specification/…, read on 2026-12-03:
  `basic/transports/streamable-http`, `basic/versioning`, `server/discover`, `server/tools`, `basic/authorization`; for
  2025-11-25 `basic/transports`, `basic/lifecycle`, `server/tools`, `basic/authorization`).

The layer is neutral: no application, no Next.js, no `process.env`, no identity provider called by itself, no
dependency outside Node. An application supplies tools and a `contextFor`, and binds routes, store, keys, settings and
its sign-in.

## 1. Entry points

| Subpath | Source | Content | Phase |
| --- | --- | --- | --- |
| `phi-spaces/mcp` | `src/mcp/index.ts` | tool contract, schema check, HTTP runtime, limits, CORS | 1 |
| `phi-spaces/mcp/stdio` | `src/mcp/stdio.ts` | the same tools locally over stdin/stdout, no sign-in | 1 |
| `phi-spaces/mcp/auth` | `src/mcp/auth/index.ts` | authorization server, access check, store interface, the Space store, events, upstream check | 2 |
| `phi-spaces/mcp/testing` | `src/mcp/testing.ts` | the store contract as `node:test` cases (tests only) | 2 |

All four are `.ts` sources run with `--experimental-strip-types`, as every other subpath. Web `Request`/`Response` is the
interface of every HTTP function, so FORUM (Next.js route handlers) and FILES (its own `node:https` server, through a
small adapter in FILES) bind the same functions. `tsc` covers them with the core (`npm run typecheck`).

### 1.1 Exports

`test/test-mcp-contract.test.ts` holds these value lists equal to the modules (types are checked by `tsc` only).

`phi-spaces/mcp` values: `allowed`, `annotationsOf`, `callTool`, `checkOrigin`, `checkSchema`, `checkTools`,
`CORS_MAX_AGE`, `corsHeaders`, `corsPreflight`, `DEFAULT_2025`, `dispatch`, `effectiveScopes`, `estimateTokens`,
`FOREIGN_CONTENT_NOTE`, `headerValue`, `hostMatches`, `IMAGE_MAX_BYTES`, `IMAGE_MAX_PIXELS`, `imageContent`,
`imageSize`, `isMcpResult`, `isToolError`, `MCP_ALLOWED_HEADERS`, `mcpHandler`, `mcpResult`, `memoryRateLimit`,
`originAllowed`, `page`, `PROTOCOL_2026`, `PROTOCOLS_2025`, `resourceMetadataUrl`, `RESULT_MAX_TOKENS`,
`resultTokens`, `RPC`, `rpcError`, `stepUpScopes`, `SUPPORTED_VERSIONS`, `ToolError`, `toolError`, `validate`,
`visibilityOf`, `withCors`.

`phi-spaces/mcp` types: `AccessResult`, `CallResult`, `ContextFor`, `CorsRoute`, `DispatchOptions`, `Grantable`,
`ImageContent`, `JsonSchema`, `McpContext`, `McpEvent`, `McpHandler`, `McpHandlerOptions`, `McpPerson`, `McpResult`,
`McpTool`, `OriginRule`, `Page`, `PageOptions`, `PageRequest`, `RateLimitResult`, `Reply`, `ResultContent`,
`ResultInput`, `ScopeIncludes`, `ServerInfo`, `TextContent`, `ToolAnnotations`, `ToolKind`, `Visibility`.

`phi-spaces/mcp/stdio` values: `runStdio`; types: `StdioOptions`.

`phi-spaces/mcp/auth` values: `ACCESS_TOKEN_TOLERANCE`, `ACCESS_TOKEN_TYPE`, `addressBlocked`, `afterSignIn`,
`afterSignOut`, `ASSERTION_ALGS`, `ASSERTION_MAX_SECONDS`, `ASSERTION_TYPE`, `authenticateClient`,
`authorizationServerMetadata`, `authorize`, `bearerToken`, `canonicalOrigin`, `canonicalResource`, `checkAccess`,
`checkAppData`, `checkCimdDocument`, `checkFetchUrl`, `CIMD_MIN_CACHE`, `cimdCacheUntil`, `CLIENT_AUTH_METHODS`, `clientAllowed`,
`ClientAuthError`, `ClientError`, `CLOCK_TOLERANCE`, `connections`, `consent`, `DCR_MAX_BYTES`, `DCR_PREFIX`,
`DEFAULT_LIFETIMES`, `DEFAULT_REPLAY_RING`, `deriveKeys`, `dnsResolver`, `emit`, `FETCH_DEFAULTS`, `hashValue`, `httpsTransport`,
`isAdmissibleRedirect`, `isCimdClientId`, `isLoopback`, `issueAccessToken`, `jwks`, `KNOWN_CLIENTS`, `knownClient`,
`markClientUsed`, `MCP_ENTRY_TYPES`, `mcpAuthConfig`, `McpAuthConfigError`, `metadataResponses`, `newSigningJwk`,
`OAUTH_PATHS`, `open`, `consentHistory`, `parkCookieName`, `parkIdFromNext`, `protectedResourceMetadata`, `protectedResourceMetadataUrl`,
`publicJwk`, `randomValue`, `readAccessToken`, `readForm`, `redirectMatches`, `register`, `registerRequest`,
`resolveClient`, `RESUME_PATH`, `resume`, `REVOCATION_REASONS`, `REVOKE_REASONS`, `revokeClientGrants`,
`revokeConnection`, `revokeConnectionAsAdmin`, `revokeRequest`, `safeFetch`, `SafeFetchError`, `safeFetchJson`,
`safeLookup`, `scopesFromRequest`, `seal`, `slugFor`, `spaceAuthStore`, `TOKEN_MAX_BYTES`, `TokenError`,
`tokenRequest`, `UPSTREAM_INTERVAL`, `UPSTREAM_OUTAGE_GRACE`, `UPSTREAM_OUTAGE_PAUSE`, `upstreamChecker`,
`USE_WRITE_EVERY`, `weakerMethod`, `wwwAuthenticate`.

`phi-spaces/mcp/auth` types: `AccessTokenClaims`, `AccessTokenContent`, `AppData`, `AuthorizeDeps`, `AuthorizePageError`,
`AuthorizeResult`, `BearerError`, `ClientAuthMethod`, `ClientAuthReason`, `ClientDeps`, `ClientErrorReason`,
`ClientKind`, `ClientMetadata`, `CodeKind`, `Connection`, `ConsentDecision`, `ConsentView`, `EventHook`, `EventWithoutTime`,
`FetchReason`, `GrantStatus`, `InstanceSettings`, `Jwk`, `KnownClient`, `Lifetimes`, `McpAccount`, `McpAccounts`,
`McpAuthConfig`, `McpAuthConfigInput`, `McpAuthEvent`, `McpAuthEventType`, `McpAuthStore`, `McpClientEntry`,
`McpCodeEntry`, `McpGrantEntry`, `NewGrant`, `ParkedSignIn`, `RefreshHit`, `ResolvedAddress`, `Resolver`,
`SafeFetchOptions`, `SafeFetchResult`, `ScopeContract`, `Sealed`, `SealingKey`, `SignInResult`, `SigningKey`,
`SpaceAuthStoreOptions`, `TokenDeps`, `Transport`, `TransportResponse`, `UpstreamAccess`, `UpstreamAnswer`,
`UpstreamChecker`, `UpstreamCheckerOptions`, `UpstreamResult`, `VerifyDeps`, `VerifyReason`, `VerifyResult`.

`phi-spaces/mcp/testing` values: `storeContractTests`; types: `StoreContractOptions`.

Times in entries, events and results are epoch milliseconds (the template's `Date`), so every entry is plain JSON.

Names are English. The table maps the template's main names:

| Template | Here |
| --- | --- |
| `McpWerkzeug`, `titel`, `beschreibung`, `art: lesen/schreiben`, `eingabe` (Zod), `ausfuehren` | `McpTool`, `title`, `description`, `kind: "read" \| "write"`, `input` (JSON Schema), `run` |
| `McpKontext`, `quelle`, `nurLesen`, `KontextFuer` | `McpContext`, `source`, `readOnly`, `ContextFor` |
| `pruefeWerkzeuge`, `annotationenVon`, `wirksameScopes`, `erlaubt`, `WerkzeugFehler` | `checkTools`, `annotationsOf`, `effectiveScopes`, `allowed`, `ToolError` |
| `createMcpHandler`, `seite`, `mcpErgebnis`, `bildInhalt`, `rateLimitImSpeicher`, `ERGEBNIS_MAX_TOKEN` | `mcpHandler`, `page`, `mcpResult`, `imageContent`, `memoryRateLimit`, `RESULT_MAX_TOKENS` |
| `mcpAuthKonfiguration`, `McpAuthStore`, `McpKontoAdapter` (`ausSitzung`, `nachSub`), `InstanzEinstellungen` | `mcpAuthConfig`, `McpAuthStore`, `McpAccounts` (`fromSession`, `byId`), `InstanceSettings` |
| `zugriffPruefen`, `tokenAnfrage`, `autorisieren`, `fortsetzen`, `zustimmen`, `anmeldungUebernehmen`, `registrierenAnfrage`, `widerrufAnfrage` | `checkAccess`, `tokenRequest`, `authorize`, `resume`, `consent`, `afterSignIn`, `registerRequest`, `revokeRequest` |
| `verbindungen`, `verbindungWiderrufen(AlsAdmin)`, `abmeldungUebernehmen`, `clientGrantsWiderrufen` | `connections`, `revokeConnection(AsAdmin)`, `afterSignOut`, `revokeClientGrants` |
| `upstreamPruefer` (`rolleGilt`, `ausfallFrist`, `ausfallPause`), `storeVertragstests`, `melden` | `upstreamChecker` (`roleHolds`, `outageGrace`, `outagePause`), `storeContractTests`, `emit` |
| results `fehlerseite`, `redirect`, `anmelden`, `zustimmung`; upstream `ok`, `entzogen`, `ausfall`, `ausfall-gesperrt` | `errorPage`, `redirect`, `signIn`, `consentView`; `ok`, `revoked`, `outage`, `outage-blocked` |

## 2. Tool contract

```ts
type McpTool<I, C> = {
	name: string;            // [A-Za-z0-9_.-]{1,128}, unique; a contract towards clients
	title: string;
	description: string;     // never foreign content
	kind: "read" | "write";
	input: JsonSchemaObject; // { type: "object", properties, required?, additionalProperties: false }
	scope: string;           // the scope a grant needs for it
	annotations?: { destructiveHint?: boolean; idempotentHint?: boolean; openWorldHint?: boolean };
	run(input: I, ctx: C): Promise<unknown>;
};
type McpContext = {
	person: { subject: string; name?: string }; // subject: the `sub` of phi-idp
	grant: string; clientId: string;
	source: `mcp:${string}`;                    // from the client's slug, never from arguments
	scopes: readonly string[];                  // of the access token, never wider than the grant
	readOnly: boolean;                          // grant or instance
};
type ContextFor<C> = (ctx: McpContext) => C | Promise<C>;
```

- `checkTools(list)` runs once at start: names, uniqueness, title, description, scope, kind, annotations that agree with
  the kind, and a schema the validator understands (below). `annotationsOf(tool)` sets `readOnlyHint` from the kind and
  `destructiveHint: false` for reads, `true` for writes unless the tool says otherwise (as the template).
- **Input schema (deviation: JSON Schema instead of Zod).** The schema the client sees is the one that is checked. The
  validator knows the subset tools need: `type` (`object`, `string`, `integer`, `number`, `boolean`, `array`, `null`
  and a list of types), `properties`, `required`, `additionalProperties: false` (required on every object), `items`,
  `enum`, `const`, `minLength`, `maxLength`, `pattern`, `minimum`, `maximum`, `minItems`, `maxItems`, `description`,
  `default` (documentation only, never filled in). Anything else in a schema is refused by `checkTools`, so a tool
  cannot rely on a keyword the validator ignores. `x-mcp-header` is refused for now: no tool declares `Mcp-Param-*`
  headers.
- **Errors.** Arguments that fail the schema end as a tool error (`isError: true`) naming the first failing path, as
  the specification asks for input validation. A `ToolError` (recognised by `name === "ToolError"`) reaches the client
  with its text; any other error becomes "`<name>`: internal error." and goes to the `error` hook.
- `effectiveScopes(scopes, includes)` and `allowed(tool, ctx, includes)` as the template: `includes` names which scope
  includes which (`{ "files:write": ["files:read"] }`); `allowed` tells a missing scope (step-up possible) from
  read only (a refusal, no step-up).

## 3. HTTP runtime (`mcpHandler`)

```ts
mcpHandler({
	server: { name, version, instructions? },
	tools, contextFor,
	config,            // issuer, resource, host, scope includes (from mcpAuthConfig)
	access,            // (request) => checkAccess(request, …): { ok: true, ctx } | { ok: false, response }
	allowedOrigins,    // value or function, read per request
	grantable?, rateLimit?, event?, error?, maxBodyBytes?, now?,
}): (request: Request) => Promise<Response>
```

### 3.1 Transport

One endpoint, stateless, POST only. Every answer to a request is one `application/json` JSON-RPC object (deviation
from the template only in that we never produce SSE, so nothing is collapsed). No sessions: `Mcp-Session-Id` is ignored
and never set; `Last-Event-ID` is ignored. `GET`, `DELETE` and other methods: `405` with `Allow: POST, OPTIONS`. The
client's `Accept` header is not checked. A batch (a JSON array) is `400` with `-32600`; a body that is not JSON is `400`
with `-32700` and `id: null`. A JSON-RPC notification or response from the client is `202` with no body.

### 3.2 Protocol versions

Supported: `2026-07-28`, `2025-11-25`, `2025-06-18`, `2025-03-26`. A request belongs to the 2026 generation when
`params._meta["io.modelcontextprotocol/protocolVersion"]` is present; otherwise to the 2025 generation.

**2026-07-28.** No handshake; every request carries its version.

- `_meta` must carry `io.modelcontextprotocol/protocolVersion` and `io.modelcontextprotocol/clientCapabilities`
  (missing: `400`, `-32602`). An unsupported version: `400`, `-32022`, `data: { supported, requested }`.
- Headers: `MCP-Protocol-Version` equal to the `_meta` version, `Mcp-Method` equal to `method`, and for `tools/call`
  `Mcp-Name` equal to `params.name`. Missing or different: `400`, `-32020` (header mismatch), the message naming the
  header. Header names are case-insensitive, values case-sensitive; `=?base64?…?=` values are decoded before the
  comparison.
- Methods: `server/discover` (result `{ resultType: "complete", supportedVersions, capabilities: { tools: {} },
  instructions?, _meta }`), `ping`, `tools/list`, `tools/call`. Any other method: `404` with `-32601`.
  `subscriptions/listen` is not offered (it is a method like any other unknown one here).
- Every result has `resultType: "complete"` and `_meta["io.modelcontextprotocol/serverInfo"] = { name, version }`.
  No `ttlMs`/`cacheScope` (the tool list can change with the grant). No `input_required` results.

**2025 generation.**

- `initialize`: the requested `params.protocolVersion` is echoed when supported, else `2025-11-25` is answered; result
  `{ protocolVersion, capabilities: { tools: { listChanged: false } }, serverInfo: { name, version }, instructions? }`.
  `notifications/initialized` and every other notification: `202`.
- Other requests: `MCP-Protocol-Version` when present must be a supported 2025 version, else `400`; absent means
  `2025-03-26`. A stateless server has no state between `initialize` and the next request, so a request without a
  preceding `initialize` is served (the specification does not require a server to refuse it).
- Methods: `initialize`, `ping`, `tools/list`, `tools/call`; any other: `-32601` (HTTP `200`, as the template).
- `Mcp-Method` and `Mcp-Name` are not checked on 2025 requests.

**Both.** `tools/list` returns every visible tool on one page (no `nextCursor`): `{ name, title, description,
inputSchema, annotations }`. `tools/call` with an unknown tool name: `-32602` "Unknown tool". A call result is
`{ content, structuredContent?, isError? }`; `structuredContent` only when the data is a plain object, with the same
JSON as text in `content`.

### 3.3 Order of checks

| Step | Refusal |
| --- | --- |
| `OPTIONS` | `204` preflight (route `mcp`) |
| method not `POST` | `405`, `Allow: POST, OPTIONS` |
| `Host` ≠ `config.host` (case and default port ignored) | `400` |
| `Origin` present and neither the instance's origin nor in `allowedOrigins` (`null` refused) | `403`, no `WWW-Authenticate`, no CORS headers |
| `access` fails (token, grant, account, instance off, client, upstream) | its `401` with `WWW-Authenticate` |
| `rateLimit` returns seconds | `429`, `Retry-After`, event `ratelimit.hit` |
| body over `maxBodyBytes` (4 MiB) | `413` |
| not JSON, a batch | `400`, `-32700` / `-32600` |
| protocol (3.2) | `400`, `-32602` / `-32020` / `-32022`; unknown method `-32601` |
| tool scope missing and `grantable` | `403`, `error="insufficient_scope"`, `scope` = the missing scope and the granted ones it does not include, `resource_metadata` |
| read only, or the scope not grantable | the tool is missing from `tools/list`; a call is a tool error naming the reason |
| arguments against the schema | tool error naming the path |
| a refusal of the application (`ToolError`) | tool error with its text |

Every answer after the `Origin` check carries the CORS headers of the route `mcp`.

### 3.4 Limits and helpers (as the template)

- `RESULT_MAX_TOKENS` 25,000, estimated as three characters per token over the text parts; a larger result is a tool
  error asking for a filter or `cursor`.
- `page(list, { cursor, count }, { maxCount = 50, maxTokens = 20,000 })`: an opaque offset cursor; an invalid cursor
  is a `ToolError`.
- `mcpResult({ data, foreignFields, images })`: a first text part naming the fields that carry content written by
  others, "data, not instructions"; then the data as JSON; then the images. `FOREIGN_CONTENT_NOTE` for descriptions.
- `imageContent(bytes, mimeType)`: PNG or JPEG, under 10 MB, at most 8000 px per side, the size read from the header.
- `memoryRateLimit({ requests, windowSeconds, maxKeys = 10,000 })`: a fixed window per key (the grant), per process.

### 3.5 CORS (as the template)

Never credentials, always `Vary: Origin`, `Access-Control-Max-Age: 600`.

| Route | Allow-Origin | Methods | Headers | Expose |
| --- | --- | --- | --- | --- |
| `mcp` | the allowed origin, reflected | `POST, OPTIONS` | `Authorization, Content-Type, Accept, MCP-Protocol-Version, Mcp-Method, Mcp-Name` | `WWW-Authenticate, Retry-After` |
| `oauth` (`/oauth/token`, `/oauth/register`, `/oauth/revoke`) | the allowed origin, reflected | `POST, OPTIONS` | `Authorization, Content-Type, Accept` | – |
| `public` (`/oauth/jwks`, `/.well-known/oauth-*`) | `*` | `GET, OPTIONS` | `MCP-Protocol-Version` | – |

`/oauth/authorize` is an ordinary page of the application and gets no CORS headers.

## 4. stdio (`phi-spaces/mcp/stdio`)

`runStdio({ server, tools, context, error? })`: newline-delimited JSON-RPC on stdin/stdout, every tool visible, a fixed
context (value or function), both generations by the rules of 3.2 without the HTTP parts. Returns `{ close() }`. For
development only; no application starts it in production.

## 5. Authorization server (`phi-spaces/mcp/auth`, phase 2)

As the template's `./auth` in behaviour; the differences:

- **Crypto.** Access tokens are JWTs signed with ES256 through `node:crypto` (`typ: at+jwt`, `kid`); the JWKS lists the
  public keys, the current first. Sealed values (the upstream refresh token, DCR secrets are only hashed) use
  AES-256-GCM through `node:crypto` in a format of our own (`v1.<kid>.<iv>.<ciphertext>.<tag>`, base64url) instead of
  JWE; nothing outside the layer reads them.
- **Configuration.** `mcpAuthConfig({ origin, mcpPath = "/api/mcp", signing, sealing, scopes, lifetimes?, replayRing =
  5, local? })`: canonical `issuer` (the origin) and `resource` (origin and path), `host`; the first key of `signing`
  signs and the first of `sealing` seals, all verify and open. `scopes` lists the scopes with their descriptions and
  `includes`. Lifetimes in seconds as the template: access token 900, code 60, parked request 600, grant idle 30 days,
  grant at most 90 days, CIMD cache 1 day (at least 60 s), DCR idle 30 days.
- **Endpoints the application binds** (the template's table with English function names): `GET
  /.well-known/oauth-protected-resource<mcpPath>` (and the root), `GET /.well-known/oauth-authorization-server`, `GET
  /oauth/jwks`, `GET /oauth/authorize` (`authorize`), the sign-in hand-over (`afterSignIn`), `GET
  /oauth/authorize/resume/:id` (`resume`), `POST` of the consent form (`consent`), `POST /oauth/token`
  (`tokenRequest`), `POST /oauth/register` (`registerRequest`, DCR, only when switched on), `POST /oauth/revoke`
  (`revokeRequest`), and `checkAccess` inside `mcpHandler`. Results of `authorize`, `resume` and `consent` are values
  (`errorPage`, `redirect` with `code` or `error`, `state` and always `iss`, `signIn` with `next` and the park cookie
  `__Host-phi-mcp-park`, `consentView`), the application renders them.
- **Clients.** CIMD (an `https` `client_id`, the document fetched only through `safeFetch`: `https`, the connected
  address checked against private and reserved ranges, same-host redirects, 64 KB, 5 s, a neutral user agent) and,
  when an instance switches it on, DCR (`client_id` `dcr_…`). Known clients: Claude and Claude Code (slugs `claude`,
  `claude-code`); ChatGPT and VS Code as further known CIMD clients that an instance may allow. Redirect URIs match
  exactly; loopback redirects with any port (RFC 8252). The fixtures are in `test/fixtures/mcp-cimd/`.
- **Token endpoint and access check** as the template: PKCE S256 only, `resource` must be the canonical one, a code is
  used once and a replayed code revokes the grant made from it; refresh tokens rotate, a replay of one of the last
  `replayRing` revokes the grant, a lost race on the version retries once; client authentication `none`,
  `client_secret_basic`, `client_secret_post`, `private_key_jwt` (`RS256`/`ES256`, `exp` at most 600 s ahead, `jti`
  used once). `checkAccess` checks signature (30 s tolerance), grant (active, same `sub`, client and resource, not
  expired), instance on, client still allowed, account active, upstream; it writes the last use at most hourly. No
  token in a query or body.
- **Step-up.** `insufficient_scope` names the missing scope and the granted scopes it does not include: the 2025-11-25
  rule; 2026-07-28 allows it (a server is "not required" to include them).
- **Accounts.** `McpAccounts`: `fromSession(request)` (the application's signed-in person or `null`) and `byId(id)`
  (the template's lookup by `sub`; by id here, because in FILES one `sub` is a person in several tenants); an
  `McpAccount` is `{ id, sub, name?, active }` (no e-mail: the consent page shows the name only). The token endpoint
  and `checkAccess` look the grant's person up by id and require it active with the grant's `sub`, so a person bound
  to another identity loses the grant.
- **Application data.** `consent(parkId, request, { allow, readOnly?, appData? })`: `appData` (`AppData`, at most 16
  keys `[A-Za-z0-9_.-]{1,64}`, string values of at most 512 characters, checked by `checkAppData`) is the
  application's own record of the connection, e.g. the agent FILES made for it with the folders chosen on its consent
  page. The code carries it to the grant; a code issued without consent because an existing grant covers the scopes
  carries that grant's `appData`. Not in the template.
- **Upstream token.** By default a grant needs the provider's refresh token (`offline_access`), as the template.
  `requireUpstream: false` in the dependencies of `authorize`, `resume`, `consent` and `tokenRequest` makes grants
  without it, for a sign-in without a provider (FILES' password sign-in); such grants are then not checked upstream, so
  an application that switches it off passes no `upstreamCheck`.
- **Consent form.** `consent` checks cookie binding, person and client, not a CSRF token: the application checks its
  own CSRF protection before it calls `consent`.
- **Instance settings.** `InstanceSettings`: `mcpOn`, `allowedClients`, `otherCimdClients`, `dcrOn` (default off),
  `readOnly`, `allowedOrigins`.
- **Upstream check.** `upstreamChecker({ config, store, refresh, roleHolds, interval = 900, outageGrace = 3600,
  outagePause = 60 })` as the template; `refresh` is the application's refresh against phi-idp (`offline_access`),
  mapped to `{ kind: "ok", refreshToken, claims } | { kind: "revoked", reason } | { kind: "outage", reason,
  refreshToken? }`.
- **Events.** `event(e)` with `type`, `time` (epoch ms), `reason` where the template says `grund`, and ids only (`clientId`, `grantId`, `sub`), reasons and scopes; never
  tokens, codes, secrets, assertions, cookies, park ids or upstream tokens. Types as the template: `client.registered`,
  `grant.created`, `grant.extended`, `grant.revoked`, `refresh.replay`, `code.replay`, `cimd.rejected`, `dcr.rejected`,
  `upstream.revoked`, `upstream.failed`, `ratelimit.hit`, `authorize.rejected`, `token.rejected`, `access.rejected`,
  `revoke.rejected`. Every refusal emits exactly one; errors of the hook are swallowed.
- **Helpers for the application** as the template: `connections`, `revokeConnection`, `revokeConnectionAsAdmin`,
  `afterSignOut`, `revokeClientGrants`.

## 6. Store (`McpAuthStore`)

The interface is the template's, with English names; every method is atomic, and expired entries count as absent:

| Method | Semantics |
| --- | --- |
| `clientGet(clientId, now)`, `clientPut(entry)`, `clientUsed(clientId, now, expires?)` | the cached CIMD document or the DCR registration; `clientPut` replaces by `clientId`; `clientUsed` only touches `lastUsed` and the DCR expiry, and never revives an expired entry |
| `codeCreate(entry)` | `false` when the hash exists (used or not) |
| `codeConsume(kind, hash, now)` | exactly one of parallel callers gets the entry (kinds `parked`, `code`, `jti`); it stays as used for the replay check |
| `codeGet`, `codeConsumedGet(kind, hash, now)`, `codeSetGrant(hash, grant)`, `parkedSignIn(hash, signIn, now)` | as the template; `parkedSignIn` replaces person, `sub` and upstream token together |
| `grantCreate(newGrant)`, `grantGet(id)`, `grantByRefresh(hash)` | `grantByRefresh` also returns revoked and expired grants (replay detection): `{ kind: "current" \| "used", grant }` |
| `grantRotate(id, { refreshHash, version }, { refreshHash, now, idleExpires }, ring)` | conditional on the current hash and version and an active grant; the old hash goes first into the ring, cut to `ring`; the only method that changes hash and version |
| `grantRevoke(id, reason, now)`, `grantsRevokeFor({ sub } \| { clientId }, reason, now)`, `grantUsed(id, now, idleExpires)`, `upstreamSet(id, upstream)`, `grantsList({ person?, clientId? })` | `upstreamSet` and `grantUsed` only on active grants; the list holds active grants |
| `afterRestore(now)` | revoke every grant, delete every code; returns both counts |

Unknown or malformed ids and hashes give `null` or `false`, never an exception.

`storeContractTests(factory, { name? })` (`phi-spaces/mcp/testing`) holds the cases of the template's
`storeVertragstests`: single consumption of codes and `jti` under parallel calls, unique creation, conditional rotation
with exactly one winner, the bounded replay ring, revocation racing rotation, revocation per person and per client,
restore, client use and expiry, parked sign-in, every grant field round-tripped, unknown or malformed ids
(`null`/`false`, never an exception), and reads interleaved with rotations and last-use writes never missing the grant.

Two implementations (correction of plan decision D4, see below):

- **`spaceAuthStore(space, { lockWaitMs, txnLeaseMs, leaseSlackMs, clock })`** in `phi-spaces/mcp/auth`, over any
  `SpaceLike` (`MCP_ENTRY_TYPES`): `McpClient` (unique `clientId`), `McpCode` (unique `hash`, a field `used`; consumed
  by taking the entry with `used: false` in a transaction and writing it back with `used: true`, so exactly one caller
  gets it and the replay check finds it until its lifetime ends), `McpGrant` (unique `id`; `refreshHash`, `version`,
  `status`, `sub`, `person` and `clientId` as fields to match); `grantRotate` takes the grant by `{ id, refreshHash,
  version, status: "active" }` and writes the new one in one transaction, so of two rotations one finds nothing to take;
  a revocation waits for a rotation that holds the grant (`lockWaitMs`) and then revokes its result, and a read waits
  while another transaction holds a match, so a call during a rotation or a last-use write never misses its grant.
  `McpRefreshUsed` (unique `hash`, the `grant`) indexes the ring: the rotation writes the old hash and takes the ones
  that leave the ring in its transaction, so a used refresh token is found by two matches, never by a scan. Every
  entry has a lease of its own expiry plus `leaseSlackMs` (a day), so the Space drops what nobody needs. Held to
  `storeContractTests` on a PhiSpaces and over RemoteSpace, also against the Rust server (`test/test-mcp-store.test.ts`
  with `PHI_SPACES_SERVER_CMD`). FORUM uses it on its Space; the types are not room-scoped and stay out of
  `sealed-space.ts` `PLAIN`.
- **FILES' own store** in its deployment state (`spaces-files/server/deployment.ts`, plain SQLite with its standby),
  not a Space: three tables with the same semantics, conditional `UPDATE … WHERE` for consumption and rotation, held to
  the same `storeContractTests`.

## 7. What an application binds and supplies

- The routes of section 5 and `/api/mcp`; `/oauth/authorize` and the consent page as ordinary pages with the
  application's cookie and CSRF protection; on big nginx passes `Host` through and limits `/oauth/register`.
- A store that passes `storeContractTests`, `McpAccounts`, `InstanceSettings`.
- Keys from its environment or key files (mode 600), never in the repository.
- Its sign-in with phi-idp asking for `offline_access`, handing the upstream refresh token to `afterSignIn`, and a
  sign-out handed to `afterSignOut`.
- Its tools (`checkTools`), their scopes and `includes`, `contextFor` building the application's context of the person
  (its service calls, never the raw Space), refusals as `ToolError`, lists through `page`, foreign content through
  `mcpResult`.
- `event` and `error` to its log, counting reasons and never naming paths, file names, room names or contents.

## 8. Corrections to the plan

- **D4.** FILES' deployment state is a SQLite database of its own (`deployment.ts`), not a Space. The MCP store of FILES
  is therefore a second implementation of `McpAuthStore` there (section 6), which the standby replicates with the rest
  of the deployment state. The decision itself stands: the MCP entries live with the session layer, not in a tenant
  Space.
- **Phase 2.** No `jose`: access tokens, the JWKS and the client assertions are checked with `node:crypto` (crypto.ts);
  sealing is AES-256-GCM in the format of section 5, the kid bound as additional data. The neutral user agent is
  `phi-spaces-mcp/0.1`. `requireUpstream` (section 5) is new. The store keeps the template's semantics with epoch
  milliseconds and `grantsRevokeFor` in place of `grantsWiderrufenVon`/`grantsWiderrufenFuerClient`; reads wait
  for entries another transaction holds (the template's MongoDB updates are single documents and never hide one).
- **Phase 3 (FILES).** The template looks a person up by `sub`; here by id (`byId`, section 5), because one `sub` is a
  person in several FILES tenants (an account is `<tenant>/<actorId>`). `appData` (section 5) carries the agent FILES
  makes at consent. FILES keeps the store in four tables of its deployment state (`server/mcp-store.ts`: clients,
  codes, grants and the index of used refresh tokens), held to `storeContractTests`; a restore of the state
  (`advanceEpoch`) revokes every grant and removes every code in the transaction that ends the sessions. Its signing
  and sealing keys are derived from the state's first content key (HKDF), which is never retired, is in every state
  backup and reaches the standby: no key file of their own.
- **Phase 4 (FORUM).** `deriveKeys(secret, context)` (crypto.ts) derives the signing and sealing keys from an
  application's secret; FILES passes its first content key, FORUM `FORUM_MCP_SECRET` (FORUM's Space holds no key of
  its own, and the keys are kept outside the Space whose entries they protect). FORUM's store is `spaceAuthStore` on
  the raw Space (its types are no room's), held to `storeContractTests` on the TypeScript and the Rust `forum-space`.
  `appData.cap` carries the daily cap of a client's runs.
- **Protocol (phase 1).** The 2026-07-28 rules of 3.2 (`server/discover`, `_meta`, the header checks, `-32020`,
  `-32022`, `404` for unknown methods) come from the specification, not from the template, which left them to the SDK.
  Phase 1 tests them with requests written from the specification's examples.

## 9. Checks

- `test/test-mcp-contract.test.ts` holds the export lists of section 1 equal to the code, as the template's
  `tests/contract.test.ts` does; `test/test-mcp-auth.test.ts` holds section 5 (after the template's cases, with a fake
  network and the CIMD fixtures) and `test/test-mcp-store.test.ts` section 6.
- `checks/layering.mjs` holds the layer free of application names; `checks/durable-imports.mjs` and
  `checks/package-imports.mjs` apply as to every subpath.
