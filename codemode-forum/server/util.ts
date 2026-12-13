// Small helpers the server modules share. Each was written out in several modules before (code audit 2026-11-30,
// duplicate code of 3.4 and 3.5).
import type { SpaceLike, Template } from "phi-spaces";

/** `s` cut to `n` characters, with an ellipsis where it was cut. */
export const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s);

/** The fields that name one table of a task: what its entries are looked up by. */
export const tableKey = (d: { session: string; blockId: string; table: string }) => ({ session: d.session, blockId: d.blockId, table: d.table });

/** The row with the latest `ts`. */
export const newest = <T extends { ts: number }>(rows: readonly T[]): T | undefined => [...rows].sort((a, b) => b.ts - a.ts)[0];

/** The fields of the newest of the first `limit` entries of `t` (null: none). Reads list the oldest entries first, so
 *  this is the newest only where no more than `limit` are kept. */
export async function newestOf<T extends { ts: number }>(space: SpaceLike, t: Template, limit: number, txn: string | null = null): Promise<T | null> {
	return newest((await space.readAll(t, { limit, txn })).map((e) => e.fields as unknown as T)) ?? null;
}
