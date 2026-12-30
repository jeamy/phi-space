// Services to the community: what a figure does that benefits others, counted for its reputation beside the wood laid
// into a beacon (Contribution) and the parks it tended (ParkCare). One Deed per account and kind in the region's space,
// written in the command's transaction, so a refused command counts nothing.
import { FOREVER, NO_WAIT, type SpaceLike } from "phi-spaces";
import { fieldsOf, type DeedFields } from "../model.ts";
import type { CommandCtx } from "./context.ts";
import { dayOf } from "../../shared/tradeship.ts";
import { timeNow } from "./source.ts";

export type DeedKind = DeedFields["kind"];

/** The most points a real day gives an account for these together (in a region), so nobody gains reputation by going in
 *  circles with a friend. Large orders are bounded by themselves: one a board for days. */
const DAY_MOST = 15, CAPPED: ReadonlySet<DeedKind> = new Set<DeedKind>(["pflege", "lohn", "vorrat", "wiese"]);
/** `n` more of `kind` for an account, whoever's command or job it is. */
export async function creditFor(space: SpaceLike, txn: string | null, accountId: string, charName: string, kind: DeedKind, n = 1): Promise<void> {
	const key = { accountId, kind }, o = txn ? { txn } : {}, day = dayOf(timeNow()).day;
	if (CAPPED.has(kind)) {
		const today = (await space.readAll({ type: "Deed", fields: { accountId } }, o)).map((e) => fieldsOf<DeedFields>(e)).reduce((m, d) => m + (d.day === day ? d.today ?? 0 : 0), 0);
		n = Math.min(n, DAY_MOST - today);
		if (n <= 0) return;
	}
	const held = await space.takeIfExists({ type: "Deed", fields: key }, NO_WAIT, o);
	const had = held ? fieldsOf<DeedFields>(held) : null;
	const f: DeedFields = { ...key, charName, points: (had?.points ?? 0) + n, lastAt: timeNow(), ...(CAPPED.has(kind) ? { day, today: (had?.day === day ? had.today ?? 0 : 0) + n } : {}) };
	await space.write({ type: "Deed", fields: f as never }, txn, FOREVER);
}
/** One more of `kind` for the actor's account. */
export async function creditDeed(c: CommandCtx, kind: DeedKind): Promise<void> {
	if (c.account) await creditFor(c.space, c.txn, c.account.accountId, c.actor.name, kind);
}

/** An account's deeds by kind, summed over the given spaces (one per region). */
export async function deedsOf(spaces: Iterable<SpaceLike>, accountId: string): Promise<Record<DeedKind, number>> {
	const out: Record<DeedKind, number> = { beet: 0, bau: 0, tiere: 0, schiff: 0, pflege: 0, lohn: 0, vorrat: 0, fest: 0, natur: 0, wiese: 0 };
	for (const space of spaces) {
		const rows = await space.readAll({ type: "Deed", fields: { accountId } }).catch(() => []);
		for (const e of rows) { const d = fieldsOf<DeedFields>(e); if (d.kind in out) out[d.kind] += Number(d.points) || 0; }
	}
	return out;
}

/** "3× am Gemeinschaftsbeet, 1× ausgebessert" (empty without any). */
export function deedText(d: Record<DeedKind, number>): string {
	return [d.beet ? `${d.beet}× am Gemeinschaftsbeet` : "", d.bau ? `${d.bau}× fremde Bauten ausgebessert` : "", d.tiere ? `${d.tiere}× fremde Tiere gefüttert` : "", d.schiff ? `${d.schiff}× an Bord des großen Schiffs gearbeitet` : "", d.pflege ? `${d.pflege} Punkte für gepflegte Höfe` : "", d.lohn ? `${d.lohn} Punkte für vergebene Arbeit` : "", d.vorrat ? `${d.vorrat} Punkte für den Dorfvorrat` : "", d.fest ? `${d.fest} Punkte für große Bestellungen` : "", d.natur ? `${d.natur} Punkte für das Naturbuch` : "", d.wiese ? `${d.wiese} Punkte für neuen Lebensraum` : ""].filter(Boolean).join(", ");
}
