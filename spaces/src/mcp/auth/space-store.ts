// `spaceAuthStore` (docs/mcp-contract.en.md, section 6): the store of the authorization server over any `SpaceLike`.
//
// - `McpClient` (unique `clientId`): the cached CIMD document or the DCR registration.
// - `McpCode` (unique `hash`, a field `used`): parked requests, codes and assertion ids. Consumption takes the entry
//   with `used: false` in a transaction and writes it back with `used: true` for the replay check, so exactly one of
//   parallel callers gets it.
// - `McpGrant` (unique `id`; `refreshHash` and `version` as fields): rotation takes the grant by `{ id, refreshHash,
//   version, status: "active" }` and writes the new one in one transaction, so of two rotations one finds nothing to
//   take.
// - `McpRefreshUsed` (unique `hash`, the `grant`): the index of the ring, written and trimmed in the rotation's
//   transaction, so a used refresh token is found by two matches, never a scan.
//
// Every entry is written with a lease a little longer than its own expiry, so the Space drops what nobody needs; the
// expiry the methods check is the entry's own (`expires`, `maxExpires`), measured by the caller's `now`.
import { NO_WAIT, type Fields, type SpaceLike, type Taken } from "../../client.ts";
import { UniqueConflict } from "../../core.ts";
import { randomValue } from "./crypto.ts";
import type { McpAuthStore, McpClientEntry, McpCodeEntry, McpGrantEntry, NewGrant, RefreshHit, UpstreamAccess } from "./types.ts";

export const MCP_ENTRY_TYPES = { client: "McpClient", code: "McpCode", grant: "McpGrant", refreshUsed: "McpRefreshUsed" } as const;

export type SpaceAuthStoreOptions = {
	/** how long a take waits for an entry another transaction holds (ms); 5000 */
	lockWaitMs?: number;
	/** the lease of a transaction (ms); 10000 */
	txnLeaseMs?: number;
	/** added to every entry's own expiry for its lease (ms); one day */
	leaseSlackMs?: number;
	/** the clock of the leases; `Date.now` */
	clock?: () => number;
};

const ID = /^[A-Za-z0-9_-]{1,128}$/;
const HASH = /^[A-Za-z0-9_-]{16,128}$/;

/** A JSON copy without undefined fields. */
const plain = <T>(v: T): Fields => JSON.parse(JSON.stringify(v)) as Fields;

export function spaceAuthStore(space: SpaceLike, o: SpaceAuthStoreOptions = {}): McpAuthStore {
	const wait = o.lockWaitMs ?? 5000, txnLease = o.txnLeaseMs ?? 10_000, slack = o.leaseSlackMs ?? 24 * 3600 * 1000;
	const clock = o.clock ?? Date.now;
	const T = MCP_ENTRY_TYPES;
	/** the lease of an entry that the caller's clock (`now`) says expires at `expires` */
	const lease = (expires: number, now: number) => Math.max(1000, expires - now) + slack;

	/** Runs `body` in a transaction; commits when it returns a value, aborts on null or an error. */
	async function inTxn<R>(body: (txn: string) => Promise<R | null>): Promise<R | null> {
		const txn = (await space.createTransaction(txnLease)).id;
		let r: R | null;
		try { r = await body(txn); } catch (e) { await space.abort(txn).catch(() => {}); throw e; }
		if (r === null) { await space.abort(txn).catch(() => {}); return null; }
		await space.commit(txn);
		return r;
	}
	const take = (type: string, fields: Fields, txn: string) => space.takeIfExists({ type, fields }, wait, { txn });
	/** A read waits only while another transaction holds a match (a rotation, a last-use write): never a false miss. */
	const read = (type: string, fields: Fields) => space.readIfExists({ type, fields }, wait);

	const asClient = (t: Taken) => t.fields as unknown as McpClientEntry;
	const asCode = (t: Taken) => { const { used: _used, ...e } = t.fields as unknown as McpCodeEntry & { used: boolean }; return e as McpCodeEntry; };
	const asGrant = (t: Taken) => t.fields as unknown as McpGrantEntry;
	const codeFields = (e: McpCodeEntry, used: boolean) => ({ ...plain(e), used });

	async function writeGrant(g: McpGrantEntry, txn: string | null, now: number, unique = false): Promise<void> {
		await space.write({ type: T.grant, fields: plain(g) }, txn, lease(g.maxExpires, now), unique ? { unique: ["id"] } : {});
	}

	async function revokeOne(fields: Fields, reason: string, now: number): Promise<McpGrantEntry | null> {
		return inTxn(async (txn) => {
			const t = await take(T.grant, { ...fields, status: "active" }, txn);
			if (!t) return null;
			const g = asGrant(t);
			await writeGrant({ ...g, status: "revoked", revokedAt: now, revokeReason: reason }, txn, now);
			return g;
		});
	}

	return {
		async clientGet(clientId, now) {
			if (typeof clientId !== "string" || clientId.length > 2048) return null;
			const t = await read(T.client, { clientId });
			const c = t ? asClient(t) : null;
			return c && c.expires > now ? c : null;
		},
		async clientPut(entry) {
			const put = () => inTxn(async (txn) => {
				// a taken entry still holds its key until the commit: unique only for a first write
				const had = await take(T.client, { clientId: entry.clientId }, txn);
				await space.write({ type: T.client, fields: plain(entry) }, txn, lease(entry.expires, clock()), had ? {} : { unique: ["clientId"] });
				return true;
			});
			// two first writes of the same client: the loser replaces the winner's entry
			try { await put(); } catch (e) { if (!(e instanceof UniqueConflict)) throw e; await put(); }
		},
		async clientUsed(clientId, now, expires) {
			await inTxn(async (txn) => {
				const t = await take(T.client, { clientId }, txn);
				if (!t) return null;
				const c = asClient(t);
				if (c.expires <= now) return null;
				const next = { ...c, lastUsed: now, ...(expires !== undefined ? { expires } : {}) };
				await space.write({ type: T.client, fields: plain(next) }, txn, lease(next.expires, now));
				return true;
			});
		},

		async codeCreate(entry) {
			try {
				await space.write({ type: T.code, fields: codeFields({ ...entry, usedAt: null }, false) }, null, lease(entry.expires, clock()), { unique: ["hash"] });
				return true;
			} catch (e) { if (e instanceof UniqueConflict) return false; throw e; }
		},
		async codeConsume(kind, hash, now) {
			if (!HASH.test(hash)) return null;
			return inTxn(async (txn) => {
				const t = await take(T.code, { hash, used: false }, txn);
				if (!t) return null;
				const c = asCode(t);
				if (c.kind !== kind || c.expires <= now) return null;
				const used = { ...c, usedAt: now };
				await space.write({ type: T.code, fields: codeFields(used, true) }, txn, lease(c.expires, now));
				return used;
			});
		},
		async codeGet(kind, hash, now) {
			if (!HASH.test(hash)) return null;
			const t = await read(T.code, { hash, used: false });
			const c = t ? asCode(t) : null;
			return c && c.kind === kind && c.expires > now ? c : null;
		},
		async codeConsumedGet(kind, hash, now) {
			if (!HASH.test(hash)) return null;
			const t = await read(T.code, { hash, used: true });
			const c = t ? asCode(t) : null;
			return c && c.kind === kind && c.expires > now ? c : null;
		},
		async codeSetGrant(hash, grant) {
			if (!HASH.test(hash)) return;
			await inTxn(async (txn) => {
				const t = await take(T.code, { hash }, txn);
				if (!t) return null;
				const used = (t.fields as { used?: boolean }).used === true;
				const c = asCode(t);
				await space.write({ type: T.code, fields: codeFields({ ...c, grant }, used) }, txn, lease(c.expires, clock()));
				return true;
			});
		},
		async parkedSignIn(hash, signIn, now) {
			if (!HASH.test(hash)) return false;
			const r = await inTxn(async (txn) => {
				const t = await take(T.code, { hash, used: false }, txn);
				if (!t) return null;
				const c = asCode(t);
				if (c.kind !== "parked" || c.expires <= now) return null;
				const { upstream: _old, ...rest } = c;
				const next: McpCodeEntry = { ...rest, person: signIn.person, sub: signIn.sub, ...(signIn.upstream ? { upstream: signIn.upstream } : {}) };
				await space.write({ type: T.code, fields: codeFields(next, false) }, txn, lease(c.expires, now));
				return true;
			});
			return r === true;
		},

		async grantCreate(neu: NewGrant) {
			const g: McpGrantEntry = { ...neu, id: `g_${randomValue(18)}`, status: "active", refreshRing: [], version: 0 };
			await writeGrant(g, null, neu.lastUsed, true);
			return JSON.parse(JSON.stringify(g)) as McpGrantEntry;
		},
		async grantGet(id) {
			if (typeof id !== "string" || !ID.test(id)) return null;
			const t = await read(T.grant, { id });
			return t ? asGrant(t) : null;
		},
		async grantByRefresh(refreshHash): Promise<RefreshHit | null> {
			if (!HASH.test(refreshHash)) return null;
			const t = await read(T.grant, { refreshHash });
			if (t) return { kind: "current", grant: asGrant(t) };
			const used = await read(T.refreshUsed, { hash: refreshHash });
			const id = used?.fields.grant;
			if (typeof id !== "string") return null;
			const g = await read(T.grant, { id });
			return g && asGrant(g).refreshRing.includes(refreshHash) ? { kind: "used", grant: asGrant(g) } : null;
		},
		async grantRotate(id, expected, next, ring) {
			if (!ID.test(id)) return null;
			return inTxn(async (txn) => {
				const t = await take(T.grant, { id, refreshHash: expected.refreshHash, version: expected.version, status: "active" }, txn);
				if (!t) return null;
				const g = asGrant(t);
				const longRing = [g.refreshHash, ...g.refreshRing];
				const turned: McpGrantEntry = {
					...g, refreshHash: next.refreshHash, refreshRing: longRing.slice(0, ring),
					version: g.version + 1, lastUsed: next.now, idleExpires: next.idleExpires,
				};
				await writeGrant(turned, txn, next.now);
				// the index of used refresh tokens: the old one in, the ones that leave the ring out
				await space.write({ type: T.refreshUsed, fields: { hash: g.refreshHash, grant: id } }, txn, lease(g.maxExpires, next.now), { unique: ["hash"] });
				for (const gone of longRing.slice(ring)) await take(T.refreshUsed, { hash: gone }, txn);
				return turned;
			});
		},
		async upstreamSet(id, upstream: UpstreamAccess) {
			if (typeof id !== "string" || !ID.test(id)) return false;
			const r = await inTxn(async (txn) => {
				const t = await take(T.grant, { id, status: "active" }, txn);
				if (!t) return null;
				await writeGrant({ ...asGrant(t), upstream }, txn, clock());
				return true;
			});
			return r === true;
		},
		async grantUsed(id, now, idleExpires) {
			if (!ID.test(id)) return;
			await inTxn(async (txn) => {
				const t = await take(T.grant, { id, status: "active" }, txn);
				if (!t) return null;
				await writeGrant({ ...asGrant(t), lastUsed: now, idleExpires }, txn, now);
				return true;
			});
		},
		async grantRevoke(id, reason, now) {
			if (typeof id !== "string" || !ID.test(id)) return false;
			return (await revokeOne({ id }, reason, now)) !== null;
		},
		async grantsRevokeFor(filter, reason, now) {
			const fields: Fields = "sub" in filter ? { sub: filter.sub } : { clientId: filter.clientId };
			let n = 0;
			while (await revokeOne(fields, reason, now)) n++;
			return n;
		},
		async grantsList(filter) {
			const fields: Fields = { status: "active", ...(filter.person !== undefined ? { person: filter.person } : {}), ...(filter.clientId !== undefined ? { clientId: filter.clientId } : {}) };
			return (await space.readAll({ type: T.grant, fields })).map(asGrant);
		},

		async afterRestore(now) {
			let grants = 0;
			while (await revokeOne({}, "restore", now)) grants++;
			let codes = 0;
			while (await space.takeIfExists({ type: T.code }, NO_WAIT)) codes++;
			return { grants, codes };
		},
	};
}

