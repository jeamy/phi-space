// Types of the authorization server for MCP clients (docs/mcp-contract.en.md, sections 5 and 6). The layer never reads
// an application's data or `process.env`: store, accounts, keys and settings come from the application. Times are epoch
// milliseconds, so every entry is plain JSON and a Space or SQLite keeps it as it is.
import type { ScopeIncludes } from "../tools.ts";

// ---------------------------------------------------------------------------
// Settings per instance

export type InstanceSettings = {
	/** MCP on. Off: `/api/mcp` answers 401 and `/oauth/authorize` the refusal. */
	mcpOn: boolean;
	/** the allowed known clients by `client_id` (CIMD address) */
	allowedClients: readonly string[];
	/** other CIMD clients allowed as well */
	otherCimdClients: boolean;
	/** dynamic registration (RFC 7591); off by default */
	dcrOn: boolean;
	/** only the read-only scopes can be granted */
	readOnly: boolean;
	/** further browser origins of clients (the instance's own origin is always allowed) */
	allowedOrigins: readonly string[];
};

// ---------------------------------------------------------------------------
// Configuration

/** A public or private EC or RSA key as a JWK (only the fields `node:crypto` reads). */
export type Jwk = { kty: string; crv?: string; x?: string; y?: string; d?: string; n?: string; e?: string; kid?: string; alg?: string; use?: string; [k: string]: unknown };

/** A signing key (ES256, P-256). The first of the list signs; all stay in the JWKS. */
export type SigningKey = { kid: string; privateJwk: Jwk };

/** A sealing key (32 bytes, AES-256-GCM). The first seals, all open. */
export type SealingKey = { kid: string; key: Uint8Array };

/** Lifetimes in seconds. */
export type Lifetimes = {
	accessToken: number;
	code: number;
	parked: number;
	grantIdle: number;
	grantMax: number;
	cimdCache: number;
	dcrIdle: number;
};

export type ScopeContract = {
	/** the offered scopes (`scopes_supported`) */
	offered: readonly string[];
	/** the scopes when a request names none */
	default: readonly string[];
	/** the scopes that can be granted in a read-only instance or connection */
	readOnly: readonly string[];
	/** which scope includes which */
	includes: ScopeIncludes;
	/** a line for the consent page per scope */
	descriptions?: Readonly<Record<string, string>>;
};

export type McpAuthConfigInput = {
	/** the instance's origin, e.g. `https://files.example`; it is the `issuer` as well */
	origin: string;
	/** the MCP endpoint's path, `/api/mcp` by default */
	mcpPath?: string;
	signing: readonly SigningKey[];
	sealing: readonly SealingKey[];
	scopes: ScopeContract;
	lifetimes?: Partial<Lifetimes>;
	/** how many used refresh tokens a grant remembers; 5 by default */
	replayRing?: number;
	/** local operation: `http://localhost`, `127.0.0.1` and `[::1]` allowed as the origin */
	local?: boolean;
};

export type McpAuthConfig = {
	/** the origin without a trailing slash */
	issuer: string;
	/** the canonical MCP address (RFC 8707) */
	resource: string;
	host: string;
	signing: readonly SigningKey[];
	sealing: readonly SealingKey[];
	scopes: ScopeContract;
	lifetimes: Lifetimes;
	replayRing: number;
};

// ---------------------------------------------------------------------------
// Accounts

/** A person as the application knows them. */
export type McpAccount = {
	/** the application's id of the person */
	id: string;
	/** the identity provider's `sub` */
	sub: string;
	name?: string;
	/** blocked or deleted: `false` */
	active: boolean;
};

export type McpAccounts = {
	/** the signed-in person of the browser session, or null */
	fromSession(request: Request): Promise<McpAccount | null>;
	/**
	 * the person of an id (`McpAccount.id`), or null; the layer checks that `sub` and `active` still hold, so a person
	 * bound to another identity at the provider loses every grant
	 */
	byId(id: string): Promise<McpAccount | null>;
};

// ---------------------------------------------------------------------------
// Entries

export type ClientKind = "cimd" | "dcr";
export type ClientAuthMethod = "none" | "private_key_jwt" | "client_secret_basic" | "client_secret_post";

export type McpClientEntry = {
	clientId: string;
	kind: ClientKind;
	/** the short name of `source` (`mcp:<slug>`) */
	slug: string;
	metadata: {
		redirect_uris: readonly string[];
		client_name?: string;
		token_endpoint_auth_method: ClientAuthMethod;
		jwks_uri?: string;
		grant_types?: readonly string[];
	};
	/** DCR with a secret only */
	secretHash?: string;
	fetchedAt: number;
	expires: number;
	lastUsed?: number;
};

export type CodeKind = "parked" | "code" | "jti";

/**
 * The application's own values of a connection (e.g. the agent FILES made for it at consent): set by the consent,
 * carried by the code to the grant, copied to a new grant that an existing one covers. At most 16 keys
 * (`[A-Za-z0-9_.-]{1,64}`), each value a string of at most 512 characters.
 */
export type AppData = Readonly<Record<string, string>>;

/** A sealed value (`v1.<kid>.<iv>.<ciphertext>.<tag>`, base64url) with the key's `kid`. */
export type Sealed = { kid: string; value: string };

export type McpCodeEntry = {
	kind: CodeKind;
	/** SHA-256 (base64url) of the parked id, of the code, or of `clientId|jti` */
	hash: string;
	clientId: string;
	/** the application's id of the person (`code`; `parked` after the sign-in) */
	person?: string;
	sub?: string;
	/** the grant the code was turned into (set after the exchange) */
	grant?: string;
	redirectUri?: string;
	codeChallenge?: string;
	resource?: string;
	scopes?: readonly string[];
	readOnly?: boolean;
	clientAuthMethod?: ClientAuthMethod;
	consentAt?: number;
	appData?: AppData;
	/** the provider's refresh token, sealed */
	upstream?: Sealed;
	/** the hash of the park cookie; `parked` only */
	browserBinding?: string;
	/** the checked parameters of the request; `parked` only */
	request?: Readonly<Record<string, string>>;
	usedAt?: number | null;
	expires: number;
};

/** The sign-in on a parked request; it replaces all three fields. */
export type ParkedSignIn = { person: string; sub: string; upstream?: Sealed };

export type GrantStatus = "active" | "revoked";

export type UpstreamAccess = {
	refreshToken: Sealed;
	checkedAt?: number;
	outageSince?: number | null;
};

export type McpGrantEntry = {
	id: string;
	person: string;
	sub: string;
	clientId: string;
	slug: string;
	resource: string;
	/** the redirect of the consent; when the client drops it, the grant fails */
	redirectUri?: string;
	scopes: readonly string[];
	readOnly: boolean;
	clientAuthMethod?: ClientAuthMethod;
	consentAt: number;
	appData?: AppData;
	status: GrantStatus;
	revokedAt?: number;
	revokeReason?: string;
	/** the hash of the current refresh token */
	refreshHash: string;
	/** the hashes of the last used refresh tokens, newest first */
	refreshRing: readonly string[];
	/** the counter of the conditional rotation */
	version: number;
	lastUsed: number;
	idleExpires: number;
	maxExpires: number;
	upstream?: UpstreamAccess;
};

export type NewGrant = Omit<McpGrantEntry, "id" | "status" | "revokedAt" | "revokeReason" | "refreshRing" | "version">;

export type RefreshHit = { kind: "current"; grant: McpGrantEntry } | { kind: "used"; grant: McpGrantEntry };

// ---------------------------------------------------------------------------
// Store (section 6): every method atomic; expired entries count as absent.

export type McpAuthStore = {
	clientGet(clientId: string, now: number): Promise<McpClientEntry | null>;
	/** creates or replaces (by `clientId`) */
	clientPut(entry: McpClientEntry): Promise<void>;
	/** sets only `lastUsed` and, with `expires`, the DCR expiry; absent or expired: no effect */
	clientUsed(clientId: string, now: number, expires?: number): Promise<void>;

	/** `false` when the hash exists */
	codeCreate(entry: McpCodeEntry): Promise<boolean>;
	/** exactly one of parallel callers gets the entry (not used, not expired, of this kind) */
	codeConsume(kind: CodeKind, hash: string, now: number): Promise<McpCodeEntry | null>;
	/** reads without consuming; used or expired: null */
	codeGet(kind: CodeKind, hash: string, now: number): Promise<McpCodeEntry | null>;
	/** a used entry within its lifetime (replay detection), else null */
	codeConsumedGet(kind: CodeKind, hash: string, now: number): Promise<McpCodeEntry | null>;
	/** remembers on a used code the grant made from it */
	codeSetGrant(hash: string, grant: string): Promise<void>;
	/** the sign-in on a parked request (not used, not expired): replaces person, sub and upstream together */
	parkedSignIn(hash: string, signIn: ParkedSignIn, now: number): Promise<boolean>;

	grantCreate(grant: NewGrant): Promise<McpGrantEntry>;
	/** unknown or malformed ids: null */
	grantGet(id: string): Promise<McpGrantEntry | null>;
	/** also revoked and expired grants (replay detection) */
	grantByRefresh(refreshHash: string): Promise<RefreshHit | null>;
	/** conditional on the current hash and version and an active grant; the only method that changes them */
	grantRotate(id: string, expected: { refreshHash: string; version: number }, next: { refreshHash: string; now: number; idleExpires: number }, ring: number): Promise<McpGrantEntry | null>;
	/** active grants only */
	upstreamSet(id: string, upstream: UpstreamAccess): Promise<boolean>;
	grantUsed(id: string, now: number, idleExpires: number): Promise<void>;
	/** `true` when the grant was active and is revoked now */
	grantRevoke(id: string, reason: string, now: number): Promise<boolean>;
	/** revokes every active grant of a `sub` or of a client; the count */
	grantsRevokeFor(filter: { sub: string } | { clientId: string }, reason: string, now: number): Promise<number>;
	/** the active grants, for the lists of connections */
	grantsList(filter: { person?: string; clientId?: string }): Promise<McpGrantEntry[]>;

	/** after a backup was restored: revoke every grant, delete every code */
	afterRestore(now: number): Promise<{ grants: number; codes: number }>;
};
