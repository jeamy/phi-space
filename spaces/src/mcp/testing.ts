// The store contract of the authorization server as `node:test` cases (docs/mcp-contract.en.md, section 6): the core
// holds `spaceAuthStore` to them, FILES its own store in its deployment state. `factory` gives an empty store for each
// case (it gets the test's context, to close what it opened); the cases run one after another.
import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { hashValue } from "./auth/crypto.ts";
import type { McpAuthStore, McpClientEntry, NewGrant } from "./auth/types.ts";

export type StoreContractOptions = { name?: string };

export function storeContractTests(factory: (t: TestContext) => McpAuthStore | Promise<McpAuthStore>, options: StoreContractOptions = {}): void {
	const n = options.name ?? "";
	const T0 = Date.parse("2026-12-02T10:00:00Z");
	const later = (s: number) => T0 + s * 1000;
	const DAY = 86400;

	function newGrant(rt: string, sub = "sub-1", clientId = "https://claude.ai/oauth/mcp-oauth-client-metadata"): NewGrant {
		return {
			person: "u1", sub, clientId, slug: "claude", resource: "https://files.example/api/mcp", scopes: ["files:read"],
			readOnly: false, consentAt: T0, refreshHash: hashValue(rt), lastUsed: T0, idleExpires: later(30 * DAY), maxExpires: later(90 * DAY),
		};
	}
	const code = (s: McpAuthStore, value: string, seconds = 60) => s.codeCreate({ kind: "code", hash: hashValue(value), clientId: "c", expires: later(seconds) });
	const rotate = (s: McpAuthStore, id: string, from: { refreshHash: string; version: number }, to: string, at: number, ring = 5) =>
		s.grantRotate(id, from, { refreshHash: hashValue(to), now: later(at), idleExpires: later(at + 30 * DAY) }, ring);

	test(`${n}code: consumed in parallel, exactly one winner`, async (t) => {
		const s = await factory(t);
		assert.equal(await code(s, "abc"), true);
		const r = await Promise.all(Array.from({ length: 10 }, () => s.codeConsume("code", hashValue("abc"), later(1))));
		assert.equal(r.filter((e) => e !== null).length, 1);
	});

	test(`${n}code: a second create fails; expired or of another kind counts as absent`, async (t) => {
		const s = await factory(t);
		assert.equal(await code(s, "x"), true);
		assert.equal(await code(s, "x"), false);
		assert.equal(await s.codeConsume("parked", hashValue("x"), later(1)), null);
		assert.equal(await s.codeConsume("code", hashValue("x"), later(61)), null);
	});

	test(`${n}jti: a second one is refused, also in parallel`, async (t) => {
		const s = await factory(t);
		const e = { kind: "jti" as const, hash: hashValue("client jti-1"), clientId: "client", expires: later(300) };
		assert.equal(await s.codeCreate(e), true);
		assert.equal(await s.codeCreate(e), false);
		const p = { ...e, hash: hashValue("client jti-p") };
		const r = await Promise.all(Array.from({ length: 8 }, () => s.codeCreate(p)));
		assert.equal(r.filter(Boolean).length, 1);
	});

	test(`${n}entries keep every field: a code and a grant with the application's data`, async (t) => {
		const s = await factory(t);
		const appData = { agent: "mcp-x", folders: "a/b" };
		const c = { kind: "code" as const, hash: hashValue("full"), clientId: "c", person: "p1", sub: "sub-1", redirectUri: "https://c.example/cb", codeChallenge: "ch", resource: "https://r.example/api/mcp", scopes: ["files:read"], readOnly: true, clientAuthMethod: "none" as const, consentAt: T0, appData, upstream: { kid: "s1", value: "v1.s1.a.b.c" }, expires: later(60) };
		assert.equal(await s.codeCreate(c), true);
		assert.deepEqual({ ...(await s.codeGet("code", c.hash, later(1)))!, usedAt: undefined }, { ...c, usedAt: undefined });
		const g = await s.grantCreate({ ...newGrant("rt-full"), appData, upstream: { refreshToken: { kid: "s1", value: "v1.s1.x.y.z" }, checkedAt: T0, outageSince: null } });
		assert.deepEqual(await s.grantGet(g.id), g);
		assert.deepEqual(g.appData, appData);
	});

	test(`${n}rotation: parallel with the same state, exactly one winner`, async (t) => {
		const s = await factory(t);
		const g = await s.grantCreate(newGrant("rt0"));
		const r = await Promise.all(["a", "b", "c", "d"].map((x) => rotate(s, g.id, { refreshHash: g.refreshHash, version: g.version }, x, 10)));
		const won = r.filter((v) => v !== null);
		assert.equal(won.length, 1);
		assert.equal(won[0]!.version, 1);
		assert.deepEqual(won[0]!.refreshRing, [hashValue("rt0")]);
	});

	test(`${n}rotation: the ring is bounded, the oldest fall out, used ones are found`, async (t) => {
		const s = await factory(t);
		let g = await s.grantCreate(newGrant("rt0"));
		for (let i = 1; i <= 7; i++) {
			const next = await rotate(s, g.id, { refreshHash: g.refreshHash, version: g.version }, `rt${i}`, i);
			assert.ok(next);
			g = next;
		}
		assert.deepEqual(g.refreshRing, ["rt6", "rt5", "rt4", "rt3", "rt2"].map(hashValue));
		assert.equal((await s.grantByRefresh(hashValue("rt7")))?.kind, "current");
		assert.equal((await s.grantByRefresh(hashValue("rt3")))?.kind, "used");
		assert.equal(await s.grantByRefresh(hashValue("rt1")), null);
		assert.equal(await s.grantByRefresh(hashValue("made-up")), null);
	});

	test(`${n}revocation racing rotation: nothing rotates afterwards`, async (t) => {
		const s = await factory(t);
		const g = await s.grantCreate(newGrant("rt0"));
		const [rot, rev] = await Promise.all([
			rotate(s, g.id, { refreshHash: g.refreshHash, version: 0 }, "rt1", 1),
			s.grantRevoke(g.id, "test", later(1)),
		]);
		assert.equal(rev, true);
		assert.equal((await s.grantGet(g.id))?.status, "revoked");
		// had the rotation won first, its new token does not help either
		assert.equal(await rotate(s, g.id, { refreshHash: rot?.refreshHash ?? g.refreshHash, version: rot?.version ?? 0 }, "rt2", 2), null);
		assert.equal(await s.upstreamSet(g.id, { refreshToken: { kid: "k", value: "x" } }), false);
	});

	test(`${n}revocation per sub and per client; the list holds active grants only`, async (t) => {
		const s = await factory(t);
		await s.grantCreate(newGrant("a", "sub-1", "c1"));
		await s.grantCreate(newGrant("b", "sub-1", "c2"));
		await s.grantCreate(newGrant("c", "sub-2", "c1"));
		assert.equal(await s.grantsRevokeFor({ sub: "sub-1" }, "signed-out", T0), 2);
		assert.equal((await s.grantsList({})).length, 1);
		assert.equal(await s.grantsRevokeFor({ clientId: "c1" }, "not allowed", T0), 1);
		assert.equal((await s.grantsList({})).length, 0);
	});

	test(`${n}after a restore: every grant revoked, every code gone`, async (t) => {
		const s = await factory(t);
		await s.grantCreate(newGrant("a"));
		await s.grantCreate(newGrant("b"));
		await code(s, "open");
		assert.deepEqual(await s.afterRestore(T0), { grants: 2, codes: 1 });
		assert.equal((await s.grantByRefresh(hashValue("a")))?.grant.status, "revoked");
		assert.equal(await s.codeConsume("code", hashValue("open"), later(1)), null);
	});

	test(`${n}client: use extends the DCR expiry, without use it expires`, async (t) => {
		const s = await factory(t);
		const entry = (clientId: string): McpClientEntry => ({
			clientId, kind: "dcr", slug: "dcr", metadata: { redirect_uris: ["https://x.example/cb"], token_endpoint_auth_method: "none" },
			fetchedAt: T0, lastUsed: T0, expires: later(30 * DAY),
		});
		await s.clientPut(entry("dcr_used"));
		await s.clientPut(entry("dcr_still"));
		await s.clientUsed("dcr_used", later(29 * DAY), later(59 * DAY));
		assert.equal((await s.clientGet("dcr_used", later(31 * DAY)))?.lastUsed, later(29 * DAY));
		assert.equal(await s.clientGet("dcr_still", later(31 * DAY)), null);
		// expired: use does not revive it
		await s.clientUsed("dcr_still", later(31 * DAY), later(61 * DAY));
		assert.equal(await s.clientGet("dcr_still", later(32 * DAY)), null);
	});

	test(`${n}client: put replaces the entry`, async (t) => {
		const s = await factory(t);
		const e: McpClientEntry = {
			clientId: "https://claude.ai/oauth/mcp-oauth-client-metadata", kind: "cimd", slug: "claude",
			metadata: { redirect_uris: ["https://claude.ai/api/mcp/auth_callback"], token_endpoint_auth_method: "none" }, fetchedAt: T0, expires: later(DAY),
		};
		await s.clientPut(e);
		await s.clientPut({ ...e, metadata: { ...e.metadata, client_name: "Claude" } });
		const c = await s.clientGet(e.clientId, later(1));
		assert.equal(c?.metadata.client_name, "Claude");
		assert.deepEqual(c?.metadata.redirect_uris, ["https://claude.ai/api/mcp/auth_callback"]);
		await Promise.all([s.clientPut({ ...e, slug: "p1" }), s.clientPut({ ...e, slug: "p2" })]);
		assert.ok(["p1", "p2"].includes((await s.clientGet(e.clientId, later(1)))!.slug), "two parallel puts leave one entry");
	});

	test(`${n}parked: read without consuming; a sign-in replaces person and upstream together`, async (t) => {
		const s = await factory(t);
		const hash = hashValue("park-1");
		await s.codeCreate({ kind: "parked", hash, clientId: "c", browserBinding: "b", request: {}, expires: later(600) });
		assert.equal((await s.codeGet("parked", hash, later(1)))?.clientId, "c");
		assert.equal(await s.codeGet("code", hash, later(1)), null);
		assert.equal(await s.parkedSignIn(hash, { person: "A", sub: "sub-a", upstream: { kid: "v1", value: "sealed-a" } }, later(2)), true);
		assert.deepEqual((await s.codeGet("parked", hash, later(3)))?.upstream, { kid: "v1", value: "sealed-a" });
		// a change of account: B without an upstream token never takes over A's
		assert.equal(await s.parkedSignIn(hash, { person: "B", sub: "sub-b" }, later(4)), true);
		const b = await s.codeGet("parked", hash, later(5));
		assert.equal(b?.person, "B");
		assert.equal(b?.sub, "sub-b");
		assert.equal(b?.upstream, undefined);
		// used or expired: no sign-in, no read
		assert.notEqual(await s.codeConsume("parked", hash, later(6)), null);
		assert.equal(await s.parkedSignIn(hash, { person: "A", sub: "sub-a" }, later(7)), false);
		assert.equal(await s.codeGet("parked", hash, later(7)), null);
		const h2 = hashValue("park-2");
		await s.codeCreate({ kind: "parked", hash: h2, clientId: "c", expires: later(600) });
		assert.equal(await s.parkedSignIn(h2, { person: "A", sub: "sub-a" }, later(601)), false);
		assert.equal(await s.codeGet("parked", h2, later(601)), null);
	});

	test(`${n}grant: only rotation changes refreshHash and version`, async (t) => {
		const s = await factory(t);
		const g = await s.grantCreate(newGrant("rt-v"));
		await s.grantUsed(g.id, later(1), later(30 * DAY));
		await s.upstreamSet(g.id, { refreshToken: { kid: "v1", value: "x" }, checkedAt: later(2) });
		const after = await s.grantGet(g.id);
		assert.equal(after?.version, g.version);
		assert.equal(after?.refreshHash, g.refreshHash);
		assert.equal(after?.lastUsed, later(1));
		assert.equal(after?.upstream?.checkedAt, later(2));
		assert.notEqual(await rotate(s, g.id, { refreshHash: g.refreshHash, version: g.version }, "rt-w", 3), null);
	});

	test(`${n}code: read when used, and the grant made from it`, async (t) => {
		const s = await factory(t);
		await code(s, "v");
		assert.equal(await s.codeConsumedGet("code", hashValue("v"), later(1)), null, "not used yet");
		await s.codeConsume("code", hashValue("v"), later(1));
		await s.codeSetGrant(hashValue("v"), "grant-9");
		const v = await s.codeConsumedGet("code", hashValue("v"), later(2));
		assert.equal(v?.grant, "grant-9");
		assert.equal(v?.usedAt, later(1));
		assert.equal(await s.codeConsumedGet("code", hashValue("v"), later(61)), null, "expired");
	});

	test(`${n}grant: unknown or malformed ids give null or false, never an exception`, async (t) => {
		const s = await factory(t);
		assert.equal(await s.grantGet("000000000000000000000000"), null);
		assert.equal(await s.grantGet("no valid key!"), null);
		assert.equal(await s.grantGet(""), null);
		assert.equal(await s.grantRevoke("no valid key!", "x", T0), false);
		assert.equal(await s.upstreamSet("no valid key!", { refreshToken: { kid: "k", value: "x" } }), false);
		assert.equal(await s.grantRotate("no valid key!", { refreshHash: hashValue("a"), version: 0 }, { refreshHash: hashValue("b"), now: T0, idleExpires: T0 }, 5), null);
		assert.equal(await s.codeGet("code", "short", T0), null);
		assert.equal(await s.grantByRefresh("not a hash!"), null);
	});

	test(`${n}grant: reads while a rotation or a last-use write holds it never miss it`, async (t) => {
		const s = await factory(t);
		const g0 = await s.grantCreate(newGrant("rt-r"));
		let done = false, misses = 0, reads = 0;
		const writer = (async () => {
			let g = g0;
			for (let i = 1; i <= 8; i++) {
				g = (await rotate(s, g.id, { refreshHash: g.refreshHash, version: g.version }, `rt-r${i}`, i))!;
				await s.grantUsed(g.id, later(i), later(i + DAY));
			}
			done = true;
		})();
		const reader = async () => {
			while (!done) {
				reads++;
				if (!(await s.grantGet(g0.id))) misses++;
				await new Promise((r) => setImmediate(r));
			}
		};
		await Promise.all([writer, reader(), reader(), reader()]);
		assert.ok(reads > 0);
		assert.equal(misses, 0, `${misses} of ${reads} reads missed the grant`);
	});

	test(`${n}grant: fields come back unchanged; the list per person`, async (t) => {
		const s = await factory(t);
		const upstream = { refreshToken: { kid: "v1", value: "sealed" }, checkedAt: T0, outageSince: null };
		const g = await s.grantCreate({ ...newGrant("f"), redirectUri: "https://claude.ai/api/mcp/auth_callback", clientAuthMethod: "none", upstream });
		const l = await s.grantGet(g.id);
		assert.equal(l?.id, g.id);
		assert.equal(l?.status, "active");
		assert.equal(l?.version, 0);
		assert.deepEqual(l?.refreshRing, []);
		assert.deepEqual(l?.scopes, ["files:read"]);
		assert.equal(l?.redirectUri, "https://claude.ai/api/mcp/auth_callback");
		assert.equal(l?.clientAuthMethod, "none");
		assert.equal(l?.maxExpires, later(90 * DAY));
		assert.deepEqual(l?.upstream, upstream);
		await s.grantCreate({ ...newGrant("f2"), person: "u2" });
		assert.deepEqual((await s.grantsList({ person: "u1" })).map((x) => x.id), [g.id]);
	});
}
