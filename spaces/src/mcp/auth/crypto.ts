// Crypto of the authorization server through `node:crypto` only (docs/mcp-contract.en.md, section 5): hashes and
// random values, sealing with AES-256-GCM in a format of our own, ES256 JWTs for the access tokens, the JWKS, and the
// verification of signed JWTs of clients (`private_key_jwt`, RS256 and ES256).
import { createCipheriv, createDecipheriv, createECDH, createHash, createPrivateKey, createPublicKey, generateKeyPairSync, hkdfSync, randomBytes, sign, verify, type KeyObject } from "node:crypto";
import type { Jwk, McpAuthConfig, Sealed, SealingKey, SigningKey } from "./types.ts";

/** SHA-256 of a value as base64url: codes, refresh tokens, parked ids and `jti` are kept only so. */
export function hashValue(value: string): string {
	return createHash("sha256").update(value, "utf8").digest("base64url");
}

/** A random value of `bytes` bytes (at least 16) as base64url. */
export function randomValue(bytes = 32): string {
	if (!Number.isInteger(bytes) || bytes < 16) throw new RangeError("at least 16 bytes");
	return randomBytes(bytes).toString("base64url");
}

// ---------------------------------------------------------------------------
// Sealing: `v1.<kid>.<iv>.<ciphertext>.<tag>`, the kid as additional data.

/** Seals a text with the first key of the ring. */
export function seal(ring: readonly SealingKey[], text: string): Sealed {
	const k = ring[0];
	if (!k) throw new Error("no sealing key");
	const iv = randomBytes(12);
	const c = createCipheriv("aes-256-gcm", k.key, iv);
	c.setAAD(Buffer.from(`v1.${k.kid}`));
	const body = Buffer.concat([c.update(text, "utf8"), c.final()]);
	const b = (x: Buffer) => x.toString("base64url");
	return { kid: k.kid, value: `v1.${k.kid}.${b(iv)}.${b(body)}.${b(c.getAuthTag())}` };
}

/** Opens a sealed value with the ring's key of its kid; a missing key or a changed value throws. */
export function open(ring: readonly SealingKey[], s: Sealed): string {
	const parts = s.value.split(".");
	if (parts.length !== 5 || parts[0] !== "v1" || parts[1] !== s.kid) throw new Error("sealed value malformed");
	const k = ring.find((x) => x.kid === s.kid);
	if (!k) throw new Error(`key ${s.kid} not in the ring`);
	const [iv, body, tag] = parts.slice(2).map((p) => Buffer.from(p, "base64url"));
	if (iv!.length !== 12 || tag!.length !== 16) throw new Error("sealed value malformed");
	const d = createDecipheriv("aes-256-gcm", k.key, iv!);
	d.setAAD(Buffer.from(`v1.${k.kid}`));
	d.setAuthTag(tag!);
	return Buffer.concat([d.update(body!), d.final()]).toString("utf8");
}

/**
 * A signing key (ES256) and a sealing key derived from a secret of the application (HKDF-SHA-256; `context` names the
 * application, e.g. "phi-spaces-files mcp"): the same on every start, so tokens and sealed upstream tokens survive a
 * restart without a key file. The secret has at least 32 bytes and is kept outside what it protects where possible.
 */
export function deriveKeys(secret: Uint8Array, context: string): { signing: SigningKey; sealing: SealingKey } {
	if (secret.length < 32) throw new RangeError("the secret has at least 32 bytes");
	const okm = (label: string) => Buffer.from(hkdfSync("sha256", secret, Buffer.alloc(0), `${context} ${label}`, 32));
	const ecdh = createECDH("prime256v1");
	let d: Buffer | null = null;
	// a scalar outside [1, n-1] (probability about 2^-32) takes the next label
	for (let i = 0; d === null; i++) { const c = okm(`signing v1 ${i}`); try { ecdh.setPrivateKey(c); d = c; } catch { if (i > 8) throw new Error("no signing key"); } }
	const pub = ecdh.getPublicKey();
	const x = pub.subarray(1, 33), y = pub.subarray(33, 65);
	const kid = createHash("sha256").update(pub).digest("base64url").slice(0, 16);
	return {
		signing: { kid, privateJwk: { kty: "EC", crv: "P-256", x: x.toString("base64url"), y: y.toString("base64url"), d: d.toString("base64url") } },
		sealing: { kid: "s1", key: okm("sealing v1") },
	};
}

// ---------------------------------------------------------------------------
// Signing keys and the JWKS

const PRIVATE_FIELDS = new Set(["d", "p", "q", "dp", "dq", "qi", "oth", "k", "key_ops", "ext"]);

/** The public part of a signing key with `kid`, `alg` and `use`. */
export function publicJwk(k: SigningKey): Jwk {
	const out: Jwk = { kty: k.privateJwk.kty };
	for (const [name, value] of Object.entries(k.privateJwk)) if (!PRIVATE_FIELDS.has(name)) out[name] = value;
	return { ...out, kid: k.kid, alg: "ES256", use: "sig" };
}

/** The instance's JWKS (`/oauth/jwks`): every signing key, the current one first. */
export function jwks(config: Pick<McpAuthConfig, "signing">): { keys: Jwk[] } {
	return { keys: config.signing.map(publicJwk) };
}

const privateKeys = new WeakMap<SigningKey, KeyObject>();
function privateKeyOf(k: SigningKey): KeyObject {
	let key = privateKeys.get(k);
	if (!key) { key = createPrivateKey({ key: k.privateJwk as never, format: "jwk" }); privateKeys.set(k, key); }
	return key;
}
const publicKeys = new WeakMap<SigningKey, KeyObject>();
function publicKeyOf(k: SigningKey): KeyObject {
	let key = publicKeys.get(k);
	if (!key) { key = createPublicKey(privateKeyOf(k)); publicKeys.set(k, key); }
	return key;
}

/** A fresh P-256 signing key as a JWK (for tests and for the application's key setup). */
export function newSigningJwk(): Jwk {
	return generateKeyPairSync("ec", { namedCurve: "P-256" }).privateKey.export({ format: "jwk" }) as Jwk;
}

// ---------------------------------------------------------------------------
// JWTs

const b64 = (v: unknown) => Buffer.from(JSON.stringify(v)).toString("base64url");

/** Signs a JWT with ES256 and the first signing key. */
export function signJwt(config: Pick<McpAuthConfig, "signing">, header: Record<string, unknown>, payload: Record<string, unknown>): string {
	const k = config.signing[0];
	if (!k) throw new Error("no signing key");
	const input = `${b64({ ...header, alg: "ES256", kid: k.kid })}.${b64(payload)}`;
	const sig = sign("sha256", Buffer.from(input), { key: privateKeyOf(k), dsaEncoding: "ieee-p1363" });
	return `${input}.${sig.toString("base64url")}`;
}

export type Jwt = { header: Record<string, unknown>; payload: Record<string, unknown>; input: string; signature: Buffer };

/** Splits a compact JWS; null when it is not one. */
export function parseJwt(token: string): Jwt | null {
	if (token.length > 16384) return null;
	const parts = token.split(".");
	if (parts.length !== 3 || parts.some((p) => !/^[A-Za-z0-9_-]*$/.test(p))) return null;
	try {
		const header = JSON.parse(Buffer.from(parts[0]!, "base64url").toString("utf8"));
		const payload = JSON.parse(Buffer.from(parts[1]!, "base64url").toString("utf8"));
		if (!header || typeof header !== "object" || Array.isArray(header) || !payload || typeof payload !== "object" || Array.isArray(payload)) return null;
		return { header, payload, input: `${parts[0]}.${parts[1]}`, signature: Buffer.from(parts[2]!, "base64url") };
	} catch { return null; }
}

/** Checks a JWT of the instance's own signing keys (by `kid`, ES256 only). */
export function verifyOwnJwt(config: Pick<McpAuthConfig, "signing">, jwt: Jwt): boolean {
	if (jwt.header.alg !== "ES256" || typeof jwt.header.kid !== "string") return false;
	const k = config.signing.find((x) => x.kid === jwt.header.kid);
	if (!k) return false;
	return verifyWith("ES256", publicKeyOf(k), jwt);
}

/** Checks a signature with a public key for `RS256` or `ES256`. */
export function verifyWith(alg: "RS256" | "ES256", key: KeyObject, jwt: Jwt): boolean {
	try {
		if (alg === "ES256") {
			if (key.asymmetricKeyType !== "ec" || key.asymmetricKeyDetails?.namedCurve !== "prime256v1") return false;
			return verify("sha256", Buffer.from(jwt.input), { key, dsaEncoding: "ieee-p1363" }, jwt.signature);
		}
		if (key.asymmetricKeyType !== "rsa" || (key.asymmetricKeyDetails?.modulusLength ?? 0) < 2048) return false;
		return verify("sha256", Buffer.from(jwt.input), key, jwt.signature);
	} catch { return false; }
}

/** A public key from a client's JWK; null when it is none `node:crypto` reads or carries private fields. */
export function publicKeyFromJwk(jwk: Jwk): KeyObject | null {
	if (jwk.d !== undefined) return null;
	try { return createPublicKey({ key: jwk as never, format: "jwk" }); } catch { return null; }
}
