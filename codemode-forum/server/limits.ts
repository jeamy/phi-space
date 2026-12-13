// Limits every process reads from the environment (the same .env everywhere). Taken over from codemode-chat, cut down
// to what the forum has.
const envNumber = (name: string, dflt: number) => { const raw = process.env[name]; const n = raw === undefined || raw.trim() === "" ? dflt : Number(raw); return Number.isFinite(n) && n >= 0 ? n : dflt; };
/** A run names at least three models and at most five (docs/gemeinsame-planung-plan-2026-11-22.en.md, section 5). */
export const MIN_MODELS = 3, MAX_MODELS = 5;
/** Agents per model in a run: more of them make a model faster, not stronger. */
export const MAX_AGENTS_PER_MODEL = 3;
/** A visitor's run budget in tokens (FORUM_RUN_BUDGET_TOKENS, default 1 000 000; 0 = none): the default when the run
 *  names none, and the most a visitor may ask for. An admin's run names its own budget. */
export const runBudgetTokens = () => Math.floor(envNumber("FORUM_RUN_BUDGET_TOKENS", 1_000_000));
/** Tokens the runs one client (IP) starts may use per day together (FORUM_TOKENS_PER_IP_DAY, default 1 000 000;
 *  0 = no limit), so one visitor cannot use up the day's model calls of everyone. Admin runs do not count. */
export const ipTokensPerDay = () => Math.floor(envNumber("FORUM_TOKENS_PER_IP_DAY", 1_000_000));
/** A member's largest run budget in dollars (FORUM_RUN_BUDGET_USD, default 0 = none), at list prices. */
export const runBudgetUsd = () => envNumber("FORUM_RUN_BUDGET_USD", 0);
/** Dollars at list prices the runs of one client (IP) may use per day together (FORUM_USD_PER_IP_DAY, 0 = none). */
export const ipUsdPerDay = () => envNumber("FORUM_USD_PER_IP_DAY", 0);
/** How long an agent waits for the answer of a model call (FORUM_MODEL_WAIT_S, default 600 s): longer than the
 *  model process's worst case (a full minute window, the queue of calls, the call itself). */
export const modelWaitMs = () => Math.round(envNumber("FORUM_MODEL_WAIT_S", 600) * 1000);
/** How long a model has to reply to what the table addressed to it before the run goes on without its reply
 *  (FORUM_REPLY_WAIT_S, default 300 s). */
export const replyWaitMs = () => Math.round(envNumber("FORUM_REPLY_WAIT_S", 300) * 1000);
/** How long a model has for its turn at table A, and then for each section it revises in it, before the turn passes
 *  on without it (FORUM_TURN_WAIT_S, default 600 s). */
export const turnWaitMs = () => Math.round(envNumber("FORUM_TURN_WAIT_S", 600) * 1000);
/** How long the table waits for the person's answers to the questions addressed to them, after the kickoff and when it
 *  is stuck (FORUM_PERSON_WAIT_S, default 300 s; 0: not at all). What is not answered by then becomes an assumption. */
export const personWaitMs = () => Math.round(envNumber("FORUM_PERSON_WAIT_S", 300) * 1000);
/** The longest wait for the person a room's owner may set (FORUM_PERSON_WAIT_MAX_S, default 3600 s; never below
 *  FORUM_PERSON_WAIT_S). */
export const personWaitMaxS = () => Math.max(Math.round(personWaitMs() / 1000), Math.round(envNumber("FORUM_PERSON_WAIT_MAX_S", 3600)));
/** The messages of refusals after which no model call of a run can succeed. They are thrown with these texts (more may
 *  follow), and FATAL_LLM knows them by these texts: one place, so a changed wording cannot turn a fatal refusal into
 *  one that is tried again (code audit 3.2). */
export const DAY_BUDGET_USED = "daily model budget used up";
export const MODELS_OFF = "model agents are off";
export const ADDRESS_BUDGET_USED = "The model budget of today for your address is used up";
/** The storage refusals (storage.ts); the model process's also ends the run it happens in. */
export const OWNER_FULL = "The storage of this room's owner is full";
export const SPACE_FULL = "The forum's storage for people's rooms is full";
/** Errors of a model call after which no call of the run can succeed: the run ends as over budget. */
export const FATAL_LLM = new RegExp([DAY_BUDGET_USED, MODELS_OFF, ADDRESS_BUDGET_USED, OWNER_FULL, SPACE_FULL].map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|"), "i");
/** Today (UTC), as the key of the per-address allowance. */
export const today = () => new Date().toISOString().slice(0, 10);
