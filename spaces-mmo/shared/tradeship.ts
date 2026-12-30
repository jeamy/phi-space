// The trade ship and the winter store (docs/handel-plan-2026-12-29.en.md): when the ship calls where, what it seeks there and
// what both pay. Pure functions of the real time and the world definition, so every region and both engines agree without
// an entry of the space (rust/mmo-engine/src/tradeship.rs is the same). The week runs in real time as the players live it:
// days of Central European time, with its summer time, Monday first.
import type { DepotDef, TradeShipDef } from "./world-def.ts";

const DAY = 86_400_000, HOUR = 3600_000;
/** The last Sunday of `month` (0-based, of 31 days) of `year`, 01:00 UTC: when the summer time of Central Europe turns. */
const turn = (year: number, month: number) => { const last = Date.UTC(year, month, 31, 1); return last - new Date(last).getUTCDay() * DAY; };
/** The day at `ms` (days since 1970-01-01 in Central European time), its weekday (0 Monday … 6 Sunday) and its week. */
export function dayOf(ms: number): { day: number; weekday: number; week: number } {
	const year = new Date(ms).getUTCFullYear();
	const summer = ms >= turn(year, 2) && ms < turn(year, 9);
	const day = Math.floor((ms + (summer ? 2 : 1) * HOUR) / DAY);
	return { day, weekday: (day + 3) % 7, week: Math.floor((day + 3) / 7) };
}
export const WEEKDAYS = ["Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag", "Sonntag"];

/** The ship's next call at `room` (today's counts): in how many days, and in which week. Null where it never calls. */
export function nextCall(d: TradeShipDef, room: string, ms: number): { inDays: number; week: number; weekday: number } | null {
	const call = d.calls.find((x) => x.room === room);
	if (!call) return null;
	const now = dayOf(ms), inDays = (call.weekday - now.weekday + 7) % 7;
	return { inDays, week: now.week + (now.weekday + inDays >= 7 ? 1 : 0), weekday: call.weekday };
}
/** What it seeks at `room` in `week`: `wanted` things in turn, others at every call. */
export function wantsAt(d: TradeShipDef, room: string, week: number): string[] {
	const i = d.calls.findIndex((x) => x.room === room);
	return Array.from({ length: Math.min(d.wanted, d.wants.length) }, (_, k) => d.wants[(week * d.wanted + i * 5 + k) % d.wants.length]!);
}

/** The base price of a thing: the store's own list, else the department store's; 0: neither deals in it. */
export const basePrice = (w: { depot?: DepotDef; shop?: { prices: Record<string, number> } }, proto: string): number => w.depot?.prices[proto] ?? w.shop?.prices[proto] ?? 0;
/** What `n` more pieces bring when `had` were sold there this week: `full` pieces a week at `share` of the base price,
 *  the rest at `late` of that. Halves are carried over, not lost: the whole week is rounded down, not each sale. */
export function payFor(base: number, share: number, full: number, late: number, had: number, n: number): number {
	const sum = (k: number) => Math.floor(base * share * (Math.min(k, full) + late * Math.max(0, k - full)));
	return sum(had + n) - sum(had);
}
