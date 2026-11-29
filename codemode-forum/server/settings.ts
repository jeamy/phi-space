// What the page sets, within what the operator allows (docs/forum-seite-plan-2026-11-26.en.md, sections 8 and 9). The
// environment is the ceiling: a value above it is refused when it is written, and a value that was saved below a ceiling
// the operator lowered later is cut to it when it is used. Kept as ForumSetting entries, one per key, for good:
//
//   key "limits"        an administrator's: calls per minute and per day (all model processes together), the tokens a
//                       person's runs may use per day, the largest budget of a run
//   key "room:<room>"   the room owner's defaults: models (three to five) or a set of models, agents per model,
//                       rounds, the way of working, the run budget (also the most a member's run may ask for), how long
//                       the table waits for the person
//   key "own:<userId>"  the models a person chose among those their own access reaches (payer.ts)
//   key "sets"          an administrator's sets of models ("Stark", "Günstig"), each in place of the one the page makes
//                       (client/lib/model-sets.ts)
//
// Every change writes a line a later reader can follow (an AdminAudit entry, a line in the room).
import { FOREVER, NO_WAIT, type SpaceLike } from "phi-spaces";
import { audit } from "./providers.ts";
import { ipTokensPerDay, ipUsdPerDay, MAX_AGENTS_PER_MODEL, MAX_MODELS, MIN_MODELS, personWaitMaxS, runBudgetTokens, runBudgetUsd } from "./limits.ts";
import { MAX_ROUNDS } from "./run.ts";
import { takeExisting } from "./space.ts";
import { SET_IDS, type SetId } from "../client/lib/model-sets.ts";

export type AdminLimits = { perMin?: number; perDay?: number; personTokensPerDay?: number; runBudgetTokens?: number; personUsdPerDay?: number; runBudgetUsd?: number };
export type Way = "both" | "parallel" | "turns";
export type RoomDefaults = { models?: string[];
	/** A set of models (model-sets.ts) for a run whose request names none; the room's models come first. */
	set?: SetId; perModel?: number; rounds?: number; way?: Way; budgetTokens?: number; budgetUsd?: number; personWaitS?: number;
	/** Save a task's document to the project folder when a version is accepted (off unless set). */
	saveOnAccept?: boolean;
	/** The models may search the web (research.ts), if the administrator switched research on (off unless set). */
	research?: boolean };

const envNum = (name: string, dflt: number) => { const n = Number(process.env[name] ?? dflt); return Number.isFinite(n) && n >= 0 ? n : dflt; };
/** The operator's ceilings; 0 for the token ones means none. */
export const ceilings = () => ({
	perMin: envNum("FORUM_LLM_PER_MIN", 20), perDay: envNum("FORUM_LLM_PER_DAY", 500),
	personTokensPerDay: ipTokensPerDay(), runBudgetTokens: runBudgetTokens(),
	personUsdPerDay: ipUsdPerDay(), runBudgetUsd: runBudgetUsd(),
	personWaitS: personWaitMaxS(),
});
export type Ceilings = ReturnType<typeof ceilings>;

const whole = (v: unknown, name: string, min: number): number | undefined => {
	if (v === undefined || v === null || v === "") return undefined;
	const n = Number(v);
	if (!Number.isInteger(n) || n < min) throw new Error(`${name}: a whole number from ${min}`);
	return n;
};
/** Dollars: a positive amount, to the cent. */
const money = (v: unknown, name: string): number | undefined => {
	if (v === undefined || v === null || v === "") return undefined;
	const n = Number(v);
	if (!Number.isFinite(n) || n < 0.01) throw new Error(`${name}: an amount of dollars from 0.01`);
	return Math.round(n * 100) / 100;
};
/** `ceiling` 0 means none (the token values); `name` says which field. */
const within = (n: number | undefined, ceiling: number, name: string, noneIsZero: boolean): number | undefined => {
	if (n === undefined) return undefined;
	if ((ceiling > 0 || !noneIsZero) && n > ceiling) throw new Error(`${name} ${n} is above the operator's ceiling ${ceiling}`);
	return n;
};
const cut = (n: number | undefined, ceiling: number, noneIsZero: boolean) => n === undefined ? undefined : (noneIsZero && ceiling === 0 ? n : Math.min(n, ceiling));

/** An administrator's limits checked against the ceilings (refused above them). */
export function checkLimits(b: Record<string, unknown>, c = ceilings()): AdminLimits {
	const l: AdminLimits = {};
	const set = <K extends keyof AdminLimits>(k: K, v: number | undefined) => { if (v !== undefined) l[k] = v; };
	set("perMin", within(whole(b.perMin, "Calls per minute", 1), c.perMin, "Calls per minute", false));
	set("perDay", within(whole(b.perDay, "Calls per day", 1), c.perDay, "Calls per day", false));
	set("personTokensPerDay", within(whole(b.personTokensPerDay, "Tokens per person and day", 1000), c.personTokensPerDay, "Tokens per person and day", true));
	set("runBudgetTokens", within(whole(b.runBudgetTokens, "Largest run budget", 1000), c.runBudgetTokens, "Largest run budget", true));
	set("personUsdPerDay", within(money(b.personUsdPerDay, "Dollars per person and day"), c.personUsdPerDay, "Dollars per person and day", true));
	set("runBudgetUsd", within(money(b.runBudgetUsd, "Largest run budget in dollars"), c.runBudgetUsd, "Largest run budget in dollars", true));
	return l;
}

/** The limits in force: the administrator's, cut to the ceilings of now. */
export function effectiveLimits(l: AdminLimits, c = ceilings()) {
	return {
		perMin: cut(l.perMin, c.perMin, false) ?? c.perMin,
		perDay: cut(l.perDay, c.perDay, false) ?? c.perDay,
		personTokensPerDay: cut(l.personTokensPerDay, c.personTokensPerDay, true) ?? c.personTokensPerDay,
		runBudgetTokens: cut(l.runBudgetTokens, c.runBudgetTokens, true) ?? c.runBudgetTokens,
		personUsdPerDay: cut(l.personUsdPerDay, c.personUsdPerDay, true) ?? c.personUsdPerDay,
		runBudgetUsd: cut(l.runBudgetUsd, c.runBudgetUsd, true) ?? c.runBudgetUsd,
	};
}

/** A room owner's defaults checked: the models among those allowed now, the budget within the largest a run may have. */
export function checkRoom(b: Record<string, unknown>, o: { allowed: string[]; runCeiling: number; usdCeiling?: number; c?: Ceilings }): RoomDefaults {
	const c = o.c ?? ceilings();
	const d: RoomDefaults = {};
	if (b.models !== undefined && b.models !== null) {
		const models = [...new Set(Array.isArray(b.models) ? b.models.map(String) : [])];
		if (models.length && (models.length < MIN_MODELS || models.length > MAX_MODELS)) throw new Error(`The room's models: ${MIN_MODELS} to ${MAX_MODELS}, or none`);
		for (const m of models) if (!o.allowed.includes(m)) throw new Error(`Model not available: ${m}`);
		if (models.length) d.models = models;
	}
	if (b.set !== undefined && b.set !== null && b.set !== "") {
		if (!SET_IDS.includes(b.set as SetId)) throw new Error(`The room's set: ${SET_IDS.join(" or ")}`);
		d.set = b.set as SetId;
	}
	const perModel = whole(b.perModel, "Agents per model", 1);
	if (perModel !== undefined) { if (perModel > MAX_AGENTS_PER_MODEL) throw new Error(`Agents per model: at most ${MAX_AGENTS_PER_MODEL}`); d.perModel = perModel; }
	const rounds = whole(b.rounds, "Rounds", 0);
	if (rounds !== undefined) { if (rounds > MAX_ROUNDS) throw new Error(`Rounds: at most ${MAX_ROUNDS}`); d.rounds = rounds; }
	if (b.way !== undefined && b.way !== null && b.way !== "") { if (b.way !== "both" && b.way !== "parallel" && b.way !== "turns") throw new Error("The way: both, parallel or turns"); d.way = b.way; }
	const budget = within(whole(b.budgetTokens, "Run budget", 1000), o.runCeiling, "Run budget", true);
	if (budget !== undefined) d.budgetTokens = budget;
	const usd = within(money(b.budgetUsd, "Run budget in dollars"), o.usdCeiling ?? 0, "Run budget in dollars", true);
	if (usd !== undefined) d.budgetUsd = usd;
	const wait = within(whole(b.personWaitS, "Waiting for the person", 0), c.personWaitS, "Waiting for the person (s)", false);
	if (wait !== undefined) d.personWaitS = wait;
	if (b.saveOnAccept === true) d.saveOnAccept = true;
	if (b.research === true) d.research = true;
	return d;
}

export async function readSetting<T>(space: SpaceLike, key: string): Promise<T | null> {
	const e = await space.readIfExists({ type: "ForumSetting", fields: { key } }, NO_WAIT);
	return e ? ((e.fields as { value?: T }).value ?? null) : null;
}
/** Replaces the setting `key` in one transaction (the entry is unique per key). */
export async function writeSetting(space: SpaceLike, key: string, value: unknown, by: string): Promise<void> {
	const t = await space.createTransaction(30_000);
	try {
		await takeExisting(space, { type: "ForumSetting", fields: { key } }, { txn: t.id });
		await space.write({ type: "ForumSetting", fields: { key, value, by, ts: Date.now() } as never }, t.id, FOREVER);
		await space.commit(t.id);
	} catch (e) { await space.abort(t.id).catch(() => {}); throw e; }
}

/** An administrator's sets of models: each three to five different allowed models, or none (the page makes it). */
export type AdminSets = Partial<Record<SetId, string[]>>;
export function checkSets(b: Record<string, unknown>, allowed: string[]): AdminSets {
	const out: AdminSets = {};
	for (const id of SET_IDS) {
		const v = b[id];
		if (v === undefined || v === null || v === "") continue;
		const models = [...new Set((Array.isArray(v) ? v : String(v).split(/[\s,]+/)).map((x) => String(x).trim()).filter(Boolean))];
		if (!models.length) continue;
		if (models.length < MIN_MODELS || models.length > MAX_MODELS) throw new Error(`The set ${id}: ${MIN_MODELS} to ${MAX_MODELS} different models, or none`);
		for (const m of models) if (!allowed.includes(m)) throw new Error(`The set ${id}: model not allowed: ${m}`);
		out[id] = models;
	}
	return out;
}
export const readSets = async (space: SpaceLike): Promise<AdminSets> => (await readSetting<AdminSets>(space, "sets")) ?? {};
export async function saveSets(space: SpaceLike, by: string, s: AdminSets): Promise<void> {
	await writeSetting(space, "sets", s, by);
	await audit(space, by, "sets", JSON.stringify(s));
}

export const readLimits = async (space: SpaceLike): Promise<AdminLimits> => (await readSetting<AdminLimits>(space, "limits")) ?? {};
export async function saveLimits(space: SpaceLike, by: string, l: AdminLimits): Promise<void> {
	await writeSetting(space, "limits", l, by);
	await audit(space, by, "limits", JSON.stringify(l));
}
export const readRoom = async (space: SpaceLike, room: string): Promise<RoomDefaults> => (await readSetting<RoomDefaults>(space, `room:${room}`)) ?? {};
export const saveRoom = (space: SpaceLike, room: string, by: string, d: RoomDefaults) => writeSetting(space, `room:${room}`, d, by);
