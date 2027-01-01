// What the trade panel (TradePanel.tsx) makes of the boards' lists: the same offer of one seller once, sorted so that one finds it. Pure.
import type { TradeView } from "../../shared/frames.ts";

type Listing = NonNullable<TradeView["listings"]>[number];
export type Stall = Listing & { /** how many such offers hang there */ times: number };
/** The listings of others, each offer of a seller once with how often it hangs there: by name, the cheapest piece first. `query`: only what is called so. */
export function stalls(listings: readonly Listing[], query = ""): Stall[] {
	const q = query.trim().toLowerCase(), by = new Map<string, Stall>();
	for (const l of listings) {
		if (l.mine || (q && !l.itemName.toLowerCase().includes(q))) continue;
		const key = [l.itemName, l.count, l.price, l.sellerName].join("|"), had = by.get(key);
		if (had) had.times++; else by.set(key, { ...l, times: 1 });
	}
	return [...by.values()].sort((a, b) => a.itemName.localeCompare(b.itemName, "de") || a.price / a.count - b.price / b.count);
}

export type Tab = "kaufen" | "verkaufen" | "auftraege" | "tausch";
/** The parts there is something in: buying and selling need a board here, jobs a board, an order or the village, swapping somebody. */
export function tabsOf(trade: TradeView, swap: boolean): Tab[] {
	const jobs = trade.orders || trade.myOrder || trade.feast || trade.stock || trade.care.length > 0;
	return [...(trade.listings ? (["kaufen", "verkaufen"] as const) : []), ...(jobs ? (["auftraege"] as const) : []), ...(swap ? (["tausch"] as const) : [])];
}
/** What waits for the player in a part, as the number on its tab: offers to answer, notices one can deliver, an order taken. */
export function waiting(tab: Tab, trade: TradeView, has: (name: string) => number): number {
	return tab === "tausch" ? trade.offersIn.length : tab === "verkaufen" ? (trade.wanted ?? []).filter((w) => !w.mine && has(w.protoName) >= w.count).length : tab === "auftraege" ? (trade.myOrder ? 1 : 0) + trade.care.filter((k) => k.taken).length : 0;
}
