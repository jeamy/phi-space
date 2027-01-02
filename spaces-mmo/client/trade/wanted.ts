// The player's own wanted notices on the page: what is new about them, and what has been seen of that (kept in the browser).
import { useCallback, useState } from "react";
import type { TradeView } from "../../shared/frames.ts";

type Mine = Pick<TradeView, "myWanted" | "wantedDone">;
const KEY = "mmo.wantedSeen", KEPT = 200;
/** What one knows an answer, or the end of a notice, by. */
export const replyKey = (id: string, r: { name: string; ask: number }) => `${id}:${r.name}:${r.ask}`;
export const doneKey = (id: string) => `${id}:done`;
/** The answers and ends the player has not looked at yet. */
export function newsOf(t: Mine | null, seen: ReadonlySet<string>): { replies: string[]; done: TradeView["wantedDone"] } {
	return { replies: (t?.myWanted ?? []).flatMap((w) => w.replies.map((r) => replyKey(w.id, r))).filter((k) => !seen.has(k)), done: (t?.wantedDone ?? []).filter((d) => !seen.has(doneKey(d.id))) };
}
/** The least anyone would deliver for who asks more than is offered, null where nobody does. */
export const raiseTo = (w: TradeView["myWanted"][number]): number | null => { const asks = w.replies.map((r) => r.ask).filter((a) => a > w.price); return asks.length ? Math.min(...asks) : null; };

export function useWantedSeen(): [ReadonlySet<string>, (keys: string[]) => void] {
	const [seen, setSeen] = useState<ReadonlySet<string>>(() => { try { return new Set(JSON.parse(localStorage.getItem(KEY) ?? "[]") as string[]); } catch { return new Set(); } });
	const mark = useCallback((keys: string[]) => setSeen((old) => {
		if (keys.every((k) => old.has(k))) return old;
		const all = [...new Set([...old, ...keys])].slice(-KEPT);
		try { localStorage.setItem(KEY, JSON.stringify(all)); } catch { /* private window: for this page */ }
		return new Set(all);
	}), []);
	return [seen, mark];
}
