// The cost of a run before it starts (docs/forum-bedienung-plan-2026-11-29.en.md, 4.2): how many model calls its way of
// working makes, at least and at most, times what a call of each kind used in this installation lately (the Spend
// entries of the last day), else a default; in dollars at the models' list prices where the catalog has one. A guide:
// how often the table revises depends on what the models find.
import type { CallKind } from "./calls.ts";

/** Tokens of one call of a kind when the installation has no recent calls of it. */
export const DEFAULT_TOKENS: Record<CallKind, number> = { ping: 30, rollcall: 300, describe: 2_000, kickoff: 2_000, reply: 1_500, outline: 2_000, pick: 2_500, draft: 3_500, revise: 5_000, review: 7_000, turn: 7_000, compare: 9_000 };

export type ForecastInput = {
	models: number; way: "both" | "parallel" | "turns"; rounds: number; vote?: boolean;
	/** The sections of the document: the task's outline, else the table's document, else a guess. */
	sections: number;
	/** The chosen table has a document already: no kickoff, outline or drafts. */
	written: boolean;
	/** Average tokens of a call by kind, measured; missing kinds take the default. */
	measured?: Partial<Record<CallKind, number>>;
	/** The models' blended list prices per million tokens (none: no dollar figure). */
	usdPerM?: number[];
};
export type Forecast = { calls: { low: number; high: number }; tokens: { low: number; high: number }; usd?: { low: number; high: number }; measured: boolean };

type Calls = Partial<Record<CallKind, number>>;
const add = (a: Calls, b: Calls): Calls => { const o = { ...a }; for (const [k, v] of Object.entries(b) as Array<[CallKind, number]>) o[k] = (o[k] ?? 0) + v; return o; };

/** The calls of one table, at least (every round's ballots, few revisions, agreed early) and at most (every round, every
 *  section revised in each, the closing ballots). */
function table(t: "A" | "B", i: ForecastInput, rounds: number): { low: Calls; high: Calls } {
	const n = i.models, s = i.sections;
	const start: Calls = i.written ? {} : t === "B" ? { kickoff: n, outline: n, pick: n, draft: s } : { kickoff: n, outline: 1, draft: s };
	const one = Math.max(1, rounds);
	const low: Calls = add(start, t === "B" ? { review: n, revise: Math.ceil(s * 0.3) } : { turn: n - 1, revise: Math.ceil(s * 0.3), review: n });
	const high: Calls = add(start, t === "B" ? { review: n * (one + 1), revise: s * one } : { turn: n * one, revise: s * one, review: n * one });
	return { low, high };
}

export function forecast(i: ForecastInput): Forecast {
	const n = i.models;
	let low: Calls = { rollcall: n }, high: Calls = { rollcall: n };
	if (i.vote) { low = add(low, { review: n }); high = add(high, { review: n }); }
	else if (i.way === "both") {
		const a = table("A", i, i.rounds), b = table("B", i, i.rounds);
		low = add(add(low, a.low), b.low); high = add(add(high, a.high), b.high);
		// the comparison, and at most a final round on the base: ballots and the revisions it takes over
		low = add(low, { compare: n }); high = add(high, { compare: n, review: n * 2, revise: i.sections });
	} else {
		const x = table(i.way === "parallel" ? "B" : "A", i, i.rounds);
		low = add(low, x.low); high = add(high, x.high);
	}
	const per = (k: CallKind) => i.measured?.[k] ?? DEFAULT_TOKENS[k];
	const sum = (c: Calls) => (Object.entries(c) as Array<[CallKind, number]>).reduce((t, [k, v]) => t + v * per(k), 0);
	const count = (c: Calls) => Object.values(c).reduce((t, v) => t + (v ?? 0), 0);
	const tokens = { low: Math.round(sum(low)), high: Math.round(sum(high)) };
	const prices = (i.usdPerM ?? []).filter((x) => x > 0);
	// every model makes about the same share of the calls: the average of their prices
	const price = prices.length === n && n > 0 ? prices.reduce((a, b) => a + b, 0) / n : 0;
	return { calls: { low: count(low), high: count(high) }, tokens, ...(price ? { usd: { low: (tokens.low * price) / 1e6, high: (tokens.high * price) / 1e6 } } : {}), measured: !!i.measured && Object.keys(i.measured).length > 0 };
}
