// The store of the MCP authorization server in the deployment state (docs/mcp-plan-2026-12-03.en.md, decision D4;
// docs/mcp-contract.en.md, section 6): four tables of the state's SQLite beside the sessions, so the standby gets
// every change with the state's own transactions and a backup of the state holds them. Each row keeps the whole entry
// as JSON (`body`) and the fields the methods ask for as columns, both written together. node:sqlite is synchronous
// and this process is the state's only writer, so every method is atomic by running in one transaction; reads run
// outside one (a read is no change for the standby).
//
// After a restore (`advanceEpoch`) `afterRestore` runs in the same transaction: every grant revoked, every code gone.
import type { DatabaseSync } from "node:sqlite";
import { randomValue } from "phi-spaces/mcp/auth";
import type { McpAuthStore, McpClientEntry, McpCodeEntry, McpGrantEntry, RefreshHit } from "phi-spaces/mcp/auth";

export const MCP_SCHEMA = `
CREATE TABLE IF NOT EXISTS mcp_clients (client_id TEXT PRIMARY KEY, expires INTEGER NOT NULL, body TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS mcp_codes (hash TEXT PRIMARY KEY, kind TEXT NOT NULL, used INTEGER NOT NULL, expires INTEGER NOT NULL, body TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS mcp_grants (id TEXT PRIMARY KEY, status TEXT NOT NULL, person TEXT NOT NULL, sub TEXT NOT NULL, client_id TEXT NOT NULL,
	refresh_hash TEXT NOT NULL, version INTEGER NOT NULL, max_expires INTEGER NOT NULL, body TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS mcp_grants_refresh ON mcp_grants (refresh_hash);
CREATE INDEX IF NOT EXISTS mcp_grants_person ON mcp_grants (person, status);
CREATE TABLE IF NOT EXISTS mcp_refresh_used (hash TEXT PRIMARY KEY, grant_id TEXT NOT NULL);
`;

/** How the store reaches the state's database: `read` outside a transaction, `write` inside one of the state's. */
export type McpDb = { read<T>(f: (db: DatabaseSync) => T): T; write<T>(f: (db: DatabaseSync) => T): T };

const ID = /^[A-Za-z0-9_-]{1,128}$/;
const HASH = /^[A-Za-z0-9_-]{16,128}$/;
/** Rows past their own expiry by this much are removed by `prune` (the entries count as absent at their expiry). */
const SLACK_MS = 24 * 3600_000;

const plain = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

function putGrant(db: DatabaseSync, g: McpGrantEntry): void {
	db.prepare(`INSERT INTO mcp_grants (id, status, person, sub, client_id, refresh_hash, version, max_expires, body) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
		ON CONFLICT(id) DO UPDATE SET status = excluded.status, person = excluded.person, sub = excluded.sub, client_id = excluded.client_id,
		refresh_hash = excluded.refresh_hash, version = excluded.version, max_expires = excluded.max_expires, body = excluded.body`)
		.run(g.id, g.status, g.person, g.sub, g.clientId, g.refreshHash, g.version, g.maxExpires, JSON.stringify(g));
}
const grantRow = (db: DatabaseSync, id: string) => {
	const r = db.prepare("SELECT body FROM mcp_grants WHERE id = ?").get(id) as { body: string } | undefined;
	return r ? JSON.parse(r.body) as McpGrantEntry : null;
};
const codeRow = (db: DatabaseSync, hash: string) => {
	const r = db.prepare("SELECT used, body FROM mcp_codes WHERE hash = ?").get(hash) as { used: number; body: string } | undefined;
	return r ? { used: r.used === 1, entry: JSON.parse(r.body) as McpCodeEntry } : null;
};
const putCode = (db: DatabaseSync, e: McpCodeEntry, used: boolean) =>
	db.prepare("INSERT INTO mcp_codes (hash, kind, used, expires, body) VALUES (?, ?, ?, ?, ?) ON CONFLICT(hash) DO UPDATE SET kind = excluded.kind, used = excluded.used, expires = excluded.expires, body = excluded.body")
		.run(e.hash, e.kind, used ? 1 : 0, e.expires, JSON.stringify(e));

/** Revokes every active grant (a filter of SQL on the columns), in the caller's transaction; the count. */
function revokeWhere(db: DatabaseSync, where: string, args: Array<string | number>, reason: string, now: number): number {
	const rows = db.prepare(`SELECT body FROM mcp_grants WHERE status = 'active'${where}`).all(...args) as Array<{ body: string }>;
	for (const r of rows) putGrant(db, { ...(JSON.parse(r.body) as McpGrantEntry), status: "revoked", revokedAt: now, revokeReason: reason });
	return rows.length;
}

/** Revokes every active grant (the operator's `mcp revoke-all`), in the caller's transaction; the count. */
export function revokeAll(db: DatabaseSync, reason: string, now: number): number { return revokeWhere(db, "", [], reason, now); }

/** `afterRestore` inside a transaction of the state (deployment.ts, `advanceEpoch`). */
export function revokeAllAfterRestore(db: DatabaseSync, now: number): { grants: number; codes: number } {
	const grants = revokeWhere(db, "", [], "restore", now);
	const codes = Number(db.prepare("DELETE FROM mcp_codes").run().changes);
	return { grants, codes };
}

/** Removes rows a day past their own expiry; the count. */
export function pruneMcp(db: DatabaseSync, now: number): number {
	const t = now - SLACK_MS;
	let n = Number(db.prepare("DELETE FROM mcp_clients WHERE expires <= ?").run(t).changes);
	n += Number(db.prepare("DELETE FROM mcp_codes WHERE expires <= ?").run(t).changes);
	const gone = db.prepare("SELECT id FROM mcp_grants WHERE max_expires <= ?").all(t) as Array<{ id: string }>;
	for (const g of gone) db.prepare("DELETE FROM mcp_refresh_used WHERE grant_id = ?").run(g.id);
	n += Number(db.prepare("DELETE FROM mcp_grants WHERE max_expires <= ?").run(t).changes);
	return n;
}

export function sqliteAuthStore(s: McpDb): McpAuthStore {
	return {
		async clientGet(clientId, now) {
			if (typeof clientId !== "string" || clientId.length > 2048) return null;
			const r = s.read((db) => db.prepare("SELECT body FROM mcp_clients WHERE client_id = ?").get(clientId) as { body: string } | undefined);
			const c = r ? JSON.parse(r.body) as McpClientEntry : null;
			return c && c.expires > now ? c : null;
		},
		async clientPut(entry) {
			const e = plain(entry);
			s.write((db) => db.prepare("INSERT INTO mcp_clients (client_id, expires, body) VALUES (?, ?, ?) ON CONFLICT(client_id) DO UPDATE SET expires = excluded.expires, body = excluded.body")
				.run(e.clientId, e.expires, JSON.stringify(e)));
		},
		async clientUsed(clientId, now, expires) {
			s.write((db) => {
				const r = db.prepare("SELECT body FROM mcp_clients WHERE client_id = ?").get(clientId) as { body: string } | undefined;
				if (!r) return;
				const c = JSON.parse(r.body) as McpClientEntry;
				if (c.expires <= now) return;
				const next = { ...c, lastUsed: now, ...(expires !== undefined ? { expires } : {}) };
				db.prepare("UPDATE mcp_clients SET expires = ?, body = ? WHERE client_id = ?").run(next.expires, JSON.stringify(next), clientId);
			});
		},

		async codeCreate(entry) {
			const e = plain({ ...entry, usedAt: null });
			return s.write((db) => {
				if (codeRow(db, e.hash)) return false;
				putCode(db, e, false);
				return true;
			});
		},
		async codeConsume(kind, hash, now) {
			if (!HASH.test(hash)) return null;
			return s.write((db) => {
				const r = codeRow(db, hash);
				if (!r || r.used || r.entry.kind !== kind || r.entry.expires <= now) return null;
				const used = { ...r.entry, usedAt: now };
				putCode(db, used, true);
				return used;
			});
		},
		async codeGet(kind, hash, now) {
			if (!HASH.test(hash)) return null;
			const r = s.read((db) => codeRow(db, hash));
			return r && !r.used && r.entry.kind === kind && r.entry.expires > now ? r.entry : null;
		},
		async codeConsumedGet(kind, hash, now) {
			if (!HASH.test(hash)) return null;
			const r = s.read((db) => codeRow(db, hash));
			return r && r.used && r.entry.kind === kind && r.entry.expires > now ? r.entry : null;
		},
		async codeSetGrant(hash, grant) {
			if (!HASH.test(hash)) return;
			s.write((db) => {
				const r = codeRow(db, hash);
				if (r) putCode(db, { ...r.entry, grant }, r.used);
			});
		},
		async parkedSignIn(hash, signIn, now) {
			if (!HASH.test(hash)) return false;
			return s.write((db) => {
				const r = codeRow(db, hash);
				if (!r || r.used || r.entry.kind !== "parked" || r.entry.expires <= now) return false;
				const { upstream: _old, ...rest } = r.entry;
				putCode(db, plain({ ...rest, person: signIn.person, sub: signIn.sub, ...(signIn.upstream ? { upstream: signIn.upstream } : {}) }), false);
				return true;
			});
		},

		async grantCreate(neu) {
			const g: McpGrantEntry = plain({ ...neu, id: `g_${randomValue(18)}`, status: "active" as const, refreshRing: [], version: 0 });
			s.write((db) => {
				if (grantRow(db, g.id)) throw new Error("grant id collision");
				putGrant(db, g);
			});
			return g;
		},
		async grantGet(id) {
			if (typeof id !== "string" || !ID.test(id)) return null;
			return s.read((db) => grantRow(db, id));
		},
		async grantByRefresh(refreshHash): Promise<RefreshHit | null> {
			if (!HASH.test(refreshHash)) return null;
			return s.read((db) => {
				const cur = db.prepare("SELECT body FROM mcp_grants WHERE refresh_hash = ?").get(refreshHash) as { body: string } | undefined;
				if (cur) return { kind: "current", grant: JSON.parse(cur.body) as McpGrantEntry };
				const used = db.prepare("SELECT grant_id FROM mcp_refresh_used WHERE hash = ?").get(refreshHash) as { grant_id: string } | undefined;
				const g = used ? grantRow(db, used.grant_id) : null;
				return g && g.refreshRing.includes(refreshHash) ? { kind: "used", grant: g } : null;
			});
		},
		async grantRotate(id, expected, next, ring) {
			if (!ID.test(id)) return null;
			return s.write((db) => {
				const g = grantRow(db, id);
				if (!g || g.status !== "active" || g.refreshHash !== expected.refreshHash || g.version !== expected.version) return null;
				const longRing = [g.refreshHash, ...g.refreshRing];
				const turned: McpGrantEntry = { ...g, refreshHash: next.refreshHash, refreshRing: longRing.slice(0, ring), version: g.version + 1, lastUsed: next.now, idleExpires: next.idleExpires };
				putGrant(db, turned);
				db.prepare("INSERT OR REPLACE INTO mcp_refresh_used (hash, grant_id) VALUES (?, ?)").run(g.refreshHash, id);
				for (const gone of longRing.slice(ring)) db.prepare("DELETE FROM mcp_refresh_used WHERE hash = ?").run(gone);
				return turned;
			});
		},
		async upstreamSet(id, upstream) {
			if (typeof id !== "string" || !ID.test(id)) return false;
			return s.write((db) => {
				const g = grantRow(db, id);
				if (!g || g.status !== "active") return false;
				putGrant(db, plain({ ...g, upstream }));
				return true;
			});
		},
		async grantUsed(id, now, idleExpires) {
			if (!ID.test(id)) return;
			s.write((db) => {
				const g = grantRow(db, id);
				if (g && g.status === "active") putGrant(db, { ...g, lastUsed: now, idleExpires });
			});
		},
		async grantRevoke(id, reason, now) {
			if (typeof id !== "string" || !ID.test(id)) return false;
			return s.write((db) => revokeWhere(db, " AND id = ?", [id], reason, now) === 1);
		},
		async grantsRevokeFor(filter, reason, now) {
			return s.write((db) => "sub" in filter ? revokeWhere(db, " AND sub = ?", [filter.sub], reason, now) : revokeWhere(db, " AND client_id = ?", [filter.clientId], reason, now));
		},
		async grantsList(filter) {
			return s.read((db) => {
				const where: string[] = ["status = 'active'"], args: string[] = [];
				if (filter.person !== undefined) { where.push("person = ?"); args.push(filter.person); }
				if (filter.clientId !== undefined) { where.push("client_id = ?"); args.push(filter.clientId); }
				return (db.prepare(`SELECT body FROM mcp_grants WHERE ${where.join(" AND ")} ORDER BY id`).all(...args) as Array<{ body: string }>).map((r) => JSON.parse(r.body) as McpGrantEntry);
			});
		},

		async afterRestore(now) {
			return s.write((db) => revokeAllAfterRestore(db, now));
		},
	};
}
