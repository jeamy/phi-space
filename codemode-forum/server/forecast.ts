// The cost of a run before it starts (docs/forum-bedienung-plan-2026-11-29.en.md, 4.2): how many model calls its way of
// working makes, at least and at most, times what a call of each kind used in this installation lately (the Spend
// entries of the last day), else a default; in dollars at the models' list prices where the catalog has one. A guide:
// how often the table revises depends on what the models find.
import type { CallKind } from "./calls.ts";

/** Tokens of one call of a kind when the installation has no recent calls of it. Draft, revise and review as a live run
 *  of table B measured them (2026-11-29: the website brief with its 3.4 kB document, 8 sections, three models; a review
 *  and a revision read the whole document). */
export const DEFAULT_TOKENS: Record<CallKind, number> = { ping: 30, rollcall: 300, describe: 2_000, kickoff: 2_000, reply: 1_500, outline: 2_000, pick: 2_500, draft: 5_000, revise: 14_000, review: 13_500, turn: 7_000, compare: 9_000, chat: 6_000, direct: 40_000 };

/** The sections a document gets when the task names no outline and the installation has no finished run to go by
 *  (the live run of 2026-11-29 wrote 8). */
export const DEFAULT_SECTIONS = 8;

/** The sections to expect of a task without an outline: the average of the documents the installation's last runs
 *  wrote (the newest 20 that wrote any), else the default. */
export function sectionsGuess(written: readonly number[]): number {
	const xs = written.filter((n) => Number.isFinite(n) && n > 0).slice(0, 20);
	return xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : DEFAULT_SECTIONS;
}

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
	/** The models by label, with their price (none: unknown) and whether their access is a subscription. */
	priced?: Array<{ label: string; usdPerM?: number; subscription?: boolean }>;
	/** The limits the run is held to: its budget and, for a member, the largest the operator allows. */
	limits?: { tokens?: number; usd?: number };
};
export type ModelShare = { label: string; tokens: { low: number; high: number }; usd?: { low: number; high: number }; subscription?: true; unknown?: true };
export type Forecast = { calls: { low: number; high: number }; tokens: { low: number; high: number }; usd?: { low: number; high: number }; measured: boolean;
	/** Each model's share: about the same number of calls each. */
	perModel?: ModelShare[];
	/** Some models have no price: the dollars count only those that have one. */
	usdPartial?: true;
	/** The limit that ends the run before its high estimate, and about where in the other unit. */
	binding?: { by: "tokens" | "usd"; tokens: number; usd?: number } };

type Calls = Partial<Record<CallKind, number>>;
const add = (a: Calls, b: Calls): Calls => { const o = { ...a }; for (const [k, v] of Object.entries(b) as Array<[CallKind, number]>) o[k] = (o[k] ?? 0) + v; return o; };

/** The calls of one table, at least (every round's ballots, few revisions, agreed early) and at most (every round, every
 *  section revised in each, the closing ballots). Table B also talks: each model answers the kickoff (at least), and at
 *  most two more kickoffs each and an answer each in every round, the closing one too (the live run: 8 kickoffs, 7
 *  answers for three models and 2 rounds). */
function table(t: "A" | "B", i: ForecastInput, rounds: number): { low: Calls; high: Calls } {
	const n = i.models, s = i.sections;
	const start: Calls = i.written ? {} : t === "B" ? { kickoff: n, outline: n, pick: n, draft: s } : { kickoff: n, outline: 1, draft: s };
	const one = Math.max(1, rounds);
	const low: Calls = add(start, t === "B" ? { review: n, revise: Math.ceil(s * 0.3), reply: n } : { turn: n - 1, revise: Math.ceil(s * 0.3), review: n });
	const high: Calls = add(start, t === "B" ? { review: n * (one + 1), revise: s * one, kickoff: 2 * n, reply: n * (one + 1) } : { turn: n * one, revise: s * one, review: n * one });
	return { low, high };
}

/** Whether the figure rests on measured calls: a kind of work this run makes (not the roll call, not a check's ping)
 *  was measured. A few checks of the models alone leave the estimate a guess. */
const measuredFor = (calls: Calls, m: ForecastInput["measured"]) => (Object.keys(calls) as CallKind[]).some((k) => k !== "rollcall" && k !== "ping" && m?.[k] !== undefined);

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
	const out: Forecast = { calls: { low: count(low), high: count(high) }, tokens, ...(price ? { usd: { low: (tokens.low * price) / 1e6, high: (tokens.high * price) / 1e6 } } : {}), measured: measuredFor(high, i.measured)};
	if (!i.priced?.length) return out;
	// by model: an equal share of the tokens, at its own price
	const share = { low: Math.round(tokens.low / i.priced.length), high: Math.round(tokens.high / i.priced.length) };
	out.perModel = i.priced.map((m) => ({ label: m.label, tokens: share, ...(m.usdPerM ? { usd: { low: (share.low * m.usdPerM) / 1e6, high: (share.high * m.usdPerM) / 1e6 } } : { unknown: true as const }), ...(m.subscription ? { subscription: true as const } : {}) }));
	const known = out.perModel.filter((m) => m.usd);
	if (known.length) out.usd = { low: known.reduce((a, m) => a + m.usd!.low, 0), high: known.reduce((a, m) => a + m.usd!.high, 0) };
	else delete out.usd;
	if (known.length && known.length < out.perModel.length) out.usdPartial = true;
	// the limit reached first on the way to the high estimate
	const usdPerToken = out.usd && tokens.high > 0 ? out.usd.high / tokens.high : 0;
	const atTokens = i.limits?.tokens && i.limits.tokens < tokens.high ? i.limits.tokens : Infinity;
	const atUsd = i.limits?.usd && usdPerToken && i.limits.usd < out.usd!.high ? i.limits.usd / usdPerToken : Infinity;
	if (atTokens < Infinity || atUsd < Infinity) out.binding = atTokens <= atUsd ? { by: "tokens", tokens: atTokens, ...(usdPerToken ? { usd: atTokens * usdPerToken } : {}) } : { by: "usd", tokens: Math.round(atUsd), usd: i.limits!.usd! };
	return out;
}
