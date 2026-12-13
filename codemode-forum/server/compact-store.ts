// Rewrites the space's SQLite file of a stopped space process (docs/forum-verschluesselung-plan-2026-11-29.en.md,
// phase D). After a room with contents was encrypted (room-keys.ts sealRoom), its plain entries are gone from the
// space, but their bytes remain
//   - in the space's change log (the core keeps the newest 4 MiB of changes: `maxLogBytes`),
//   - in the answers of decided calls, kept for a retried call (24 h: `claimResultMs`),
//   - and in the file's free pages and its WAL.
// The first two are live rows of the space's state, which only time and later writes remove; no compaction may drop
// them (a call retried after the restart must find its answer). So this first looks for plain fields of an encrypted
// room in the file (`residue`) and refuses while there are any; once there are none, the file is rewritten with
// secure_delete (VACUUM), the WAL emptied and the integrity checked (phi-spaces/erasure-sqlite). The store's owner lock
// refuses a file a space process still holds.
// On nano: `npm --prefix codemode-forum run docker:nano:compact` (stops the space container, runs this, starts it again).
//   node --experimental-strip-types server/compact-store.ts <file> [--force]
import { DatabaseSync } from "node:sqlite";
import { compactErasedSqlite } from "phi-spaces/erasure-sqlite";
import { PLAIN } from "./sealed-space.ts";

export type Residue = { entries: number; log: number; answers: number; oldestLogAt: number | null };

/** The rows of the file that still hold fields of an encrypted room in plain: its entries (a migration not finished:
 *  it goes on at the next unlock), the change log and the kept answers. */
export function residue(file: string): Residue {
	const db = new DatabaseSync(file, { readOnly: true });
	try {
		const rows = (part: string) => db.prepare("SELECT value FROM parts WHERE part = ?").all(part) as { value: string }[];
		const rooms = new Set<string>();
		for (const { value } of rows("entries")) {
			const e = JSON.parse(value) as { type?: string; fields?: { session?: unknown } };
			if (e.type === "RoomCrypt" && typeof e.fields?.session === "string") rooms.add(e.fields.session);
		}
		/** Whether a JSON value holds an entry of an encrypted room with a field that is sealed there. */
		const plain = (v: unknown): boolean => {
			if (Array.isArray(v)) return v.some(plain);
			if (!v || typeof v !== "object") return false;
			const o = v as Record<string, unknown>;
			const keep = typeof o.type === "string" ? PLAIN[o.type] : undefined;
			const f = o.fields as Record<string, unknown> | undefined;
			if (keep && f && typeof f === "object" && typeof f.session === "string" && rooms.has(f.session)
				&& !("_sealed" in f) && Object.keys(f).some((k) => !keep.includes(k))) return true;
			return Object.values(o).some(plain);
		};
		const count = (part: string) => rows(part).filter(({ value }) => plain(JSON.parse(value))).length;
		const oldest = db.prepare("SELECT value FROM parts WHERE part = 'stream.log' ORDER BY ord LIMIT 1").get() as { value: string } | undefined;
		return { entries: count("entries"), log: count("stream.log"), answers: count("rpc.claims"), oldestLogAt: oldest ? Number((JSON.parse(oldest.value) as { at?: number }).at ?? 0) || null : null };
	} finally { db.close(); }
}

export async function compactStore(file: string, o: { force?: boolean } = {}): Promise<{ pagesBefore: number; pagesAfter: number; residue: Residue }> {
	const left = residue(file);
	if (!o.force && left.entries + left.log + left.answers > 0) {
		throw new Error(`plain text of encrypted rooms is still in the space's live rows (${left.entries} entries, ${left.log} change batches, ${left.answers} kept answers): `
			+ "unlock the room once to finish rewriting its entries; the change log keeps the newest 4 MiB of changes and an answer is kept 24 h. Compact after they are gone (--force compacts anyway)");
	}
	// the space process is stopped by the caller; the store's owner lock is the check that it is
	const r = await compactErasedSqlite(file, async () => {});
	return { pagesBefore: r.pagesBefore, pagesAfter: r.pagesAfter, residue: left };
}

if (import.meta.url === `file://${process.argv[1]}`) {
	const file = process.argv[2];
	if (!file || file.startsWith("--")) { console.error("usage: compact-store.ts <the space's SQLite file> [--force]"); process.exit(2); }
	try {
		const r = await compactStore(file, { force: process.argv.includes("--force") });
		console.log(`[compact] ${file}: ${r.pagesBefore} pages before, ${r.pagesAfter} after`);
	} catch (e) { console.error(`[compact] ${(e as Error).message}`); process.exit(1); }
}
