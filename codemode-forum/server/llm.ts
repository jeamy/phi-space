// The models of the forum, called by the model process only. Off unless FORUM_LLM=1 and credentials exist (environment
// keys or ~/.pi/agent/auth.json, as the --live examples resolve them). Guards, taken over from codemode-chat: the
// models an admin allowed (before that: those FORUM_MODELS names, else none), at most two calls in flight per process
// (more wait for a slot), FORUM_LLM_PER_MIN (default 20) per minute (a full minute waits for the next) and
// FORUM_LLM_PER_DAY (default 500) per UTC day, shared by every model process through the space (setCallGate,
// quota.ts); an administrator may set lower ones on the page (settings.ts, setCallLimits). Every call names its model:
// a run is made of several, there is no default one.
// The credentials are kept in a file of this process's own (FORUM_AUTH_FILE, default .local/auth/credentials.json;
// fileModels in spaces/agent/src/live-models.ts), filled once from the pi CLI's auth.json (FORUM_AUTH_SEED; empty:
// none) and changed by the logins of the page (provider-host.ts). The providers are there whether FORUM_LLM is on or
// not: logging in calls no model.
import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { ROOT } from "./env.ts";
import { DAY_BUDGET_USED, MODELS_OFF } from "./limits.ts";

const CALLS_PER_MIN = Number(process.env.FORUM_LLM_PER_MIN ?? 20);
const CALLS_PER_DAY = Number(process.env.FORUM_LLM_PER_DAY ?? 500);
let setLimits: { perMin?: number; perDay?: number } = {};
/** The administrator's limits (already within the environment's, settings.ts); {} keeps the environment's. */
export const setCallLimits = (l: { perMin?: number; perDay?: number }) => { setLimits = l; };
/** The calls per minute and per day every model process shares (the model process admits them through the space). */
export const callLimits = () => ({ perMin: Math.min(CALLS_PER_MIN, setLimits.perMin ?? Infinity), perDay: Math.min(CALLS_PER_DAY, setLimits.perDay ?? Infinity) });
let dayStart = 0, dayCalls = 0;
/** Admits a call against limits shared with other processes (set by the model process); without one, this process
 *  counts its own calls. */
let callGate: ((owner: string | null) => Promise<void>) | null = null;
export const setCallGate = (gate: ((owner: string | null) => Promise<void>) | null) => { callGate = gate; };
/** A person's own access (own-access.ts): their Models in place of the operator's. */
export type Own = { owner: string; models: any };
type Shared = { models: any };
let shared: Promise<Shared | null> | null = null;
let withProviders: Promise<any | null> | null = null;
let on = true, windowStart = 0, calls = 0;
/** The calls in flight by whose access pays ("": the operator's), two each. */
const slots = new Map<string, { n: number; waiting: Array<() => void> }>();

/** `images`: the model takes pictures (pi-ai: its `input` includes "image"). */
/** `usdPerM`: the model's list price per million tokens, blended as a run's calls are made of input mostly (4 to 1);
 *  a guide only, and not what is paid when the access is a subscription. */
export type LlmInfo = { enabled: boolean; on: boolean; models: { id: string; label: string; images?: boolean; usdPerM?: number; subscription?: boolean }[] };
export type AdminModels = { enabled: boolean; on: boolean; models: Array<{ label: string; provider: string; id: string; name: string }>; allowed: string[]; custom: boolean;
	/** Models a subscription's sign-in does not reach (its reach check, ProviderReach), each with the cause. */
	unreachable?: Array<{ label: string; cause: string; error: string }> };

/** The models an admin allowed (labels `provider/id`); null: the choice of FORUM_MODELS. */
let allowedLabels: Set<string> | null = null;
const labelOf = (m: any) => `${m.provider}/${m.id}`;
/** Whether a model of pi-ai takes pictures. */
const takesImages = (m: any) => Array.isArray(m?.input) && m.input.includes("image");
/** FORUM_MODELS: parts of model ids, comma-separated; a model whose id contains one of them may take part. */
const named = () => (process.env.FORUM_MODELS ?? "").split(",").map((p) => p.trim().toLowerCase()).filter(Boolean);

/** Models a sign-in does not reach, by label (the reach check of a subscription, ProviderReach): never a member's. */
let unreachable = new Map<string, { cause: string; error: string }>();
export function setUnreachable(m: Map<string, { cause: string; error: string }>): void { unreachable = m; }

/** The models that may take part: what an admin allowed, else those FORUM_MODELS names, else none; never one the
 *  sign-in does not reach. */
const whitelist = (avail: readonly any[]): any[] => {
	const reach = avail.filter((m) => !unreachable.has(labelOf(m)));
	if (allowedLabels) return reach.filter((m) => allowedLabels!.has(labelOf(m)));
	const parts = named();
	return parts.length ? reach.filter((m) => parts.some((p) => String(m.id).toLowerCase().includes(p))) : [];
};

/** Sets the allowed models (labels; null: back to the choice of FORUM_MODELS). */
export function setAllowedModels(labels: string[] | null): void { allowedLabels = labels ? new Set(labels) : null; }
/** The admin's switch: off, no model is called. */
export function setLlmOn(value: boolean): void { on = value; }

/** Whether model calls are on in this process (FORUM_LLM). */
export const llmEnabled = () => ["1", "true", "on"].includes((process.env.FORUM_LLM ?? "").toLowerCase());

/** The operator's credential file. */
export const authFile = () => process.env.FORUM_AUTH_FILE || join(ROOT, ".local", "auth", "credentials.json");

/** This installation's ID, a UUID made on first use and kept beside the credential file (`device-id`, mode 600): a
 *  sign-in that names its installation (Sign in with ChatGPT, since Pi 1.6.1) gets the same one every time. */
export function deviceId(): string {
	const file = join(dirname(authFile()), "device-id");
	if (existsSync(file)) {
		const id = readFileSync(file, "utf8").trim();
		if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return id;
	}
	mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
	const id = randomUUID();
	writeFileSync(file, `${id}\n`, { mode: 0o600 });
	return id;
}

/** The providers of FORUM_PROVIDER_MODULE (tests only, FORUM_TEST=1). */
export async function extraProviders(): Promise<unknown[]> {
	const extra = process.env.FORUM_PROVIDER_MODULE;
	if (extra && process.env.FORUM_TEST !== "1") throw new Error("FORUM_PROVIDER_MODULE is for tests only (FORUM_TEST=1)");
	return extra ? (await import(pathToFileURL(join(ROOT, extra)).href)).providers() : [];
}

/** pi-ai's Models with this process's credential file, whether model calls are on or not (null: they could not be
 *  made). FORUM_PROVIDER_MODULE (tests only, FORUM_TEST=1) adds the providers its `providers()` returns. */
export function providerModels(): Promise<any | null> {
	withProviders ??= (async () => {
		try {
			// loaded only here: a process that calls no real model (the web process) needs no pi-ai
			const { fileModels } = await import("../../spaces/agent/src/live-models.ts");
			const providers = await extraProviders();
			const seed = process.env.FORUM_AUTH_SEED;
			return fileModels(authFile(), { providers, ...(seed === undefined ? {} : { seedFrom: seed || null }) });
		} catch (e) { console.error("[model] the providers could not be loaded:", (e as Error).message); return null; }
	})();
	return withProviders;
}

function sharedModel(): Promise<Shared | null> {
	shared ??= (async () => {
		if (!llmEnabled()) return null;
		const models = await providerModels();
		return models ? { models } : null;
	})();
	return shared;
}

/** One model asked for a word, within the shared limits and with the options a run's call has (a model that must think
 *  gets room for it): what it used, or the error. */
async function pingModel(s: Shared, model: any, owner: string | null = null): Promise<{ tokens: number; costUsd: number }> {
	if (callGate) await callGate(owner);
	const mustThink = model.reasoning === true && model.thinkingLevelMap?.off === null;
	const res: any = await s.models.completeSimple(model, { systemPrompt: "Answer with the single word OK.", messages: [{ role: "user", content: "Are you there?", timestamp: Date.now() }] }, { ...(mustThink ? { reasoning: "low", maxTokens: 16 + THINKING_ROOM } : { maxTokens: 16 }), signal: AbortSignal.timeout(mustThink ? 120_000 : 45_000) });
	const u = usageOf(res);
	const text = (res?.content ?? []).filter((x: any) => x?.type === "text").map((x: any) => x.text).join("");
	if (!text.trim()) throw Object.assign(new Error(String(res?.errorMessage ?? "empty answer")), { usage: u });
	return { tokens: u.total, costUsd: u.costUsd };
}
const priceOf = (m: any) => num(m.cost?.input) + num(m.cost?.output);

/** The test call of the page: a model of `provider` asked for a word, within the shared limits. The models an admin
 *  allowed come first, then the others, the cheapest first each, and none the reach check found out of reach; a model
 *  that does not answer is noted and the next is tried, at most four. What answered, what all the calls used, and the
 *  models that did not answer with their errors. `own`: with a person's own access, within their limits. */
export async function providerTest(provider: string, own?: Own): Promise<{ model: string; tokens: number; costUsd: number; failed: string[] }> {
	const operator = await sharedModel();
	if (!operator) throw new Error("model calls are off (FORUM_LLM)");
	const s: Shared = own ? { models: own.models } : operator;
	const avail: any[] = [...(await s.models.getAvailable(provider))];
	if (!avail.length) throw new Error("no model of this provider answers with these credentials");
	const allowed = new Set(own ? [] : whitelist(avail).map(labelOf)), out = (m: any) => !own && unreachable.has(labelOf(m));
	const order = avail.sort((a, b) => Number(out(a)) - Number(out(b)) || Number(allowed.has(labelOf(b))) - Number(allowed.has(labelOf(a))) || priceOf(a) - priceOf(b)).slice(0, 4);
	const failed: string[] = [];
	let tokens = 0, costUsd = 0;
	for (const model of order) {
		try {
			const u = await pingModel(s, model, own?.owner ?? null);
			tokens += u.tokens; costUsd += u.costUsd;
			return { model: labelOf(model), tokens, costUsd, failed };
		} catch (e) {
			const u = (e as { usage?: Usage }).usage; if (u) { tokens += u.total; costUsd += u.costUsd; }
			failed.push(`${labelOf(model)}: ${String((e as Error).message ?? e).slice(0, 160)}`);
		}
	}
	throw new Error(failed.join("; ").slice(0, 300));
}

/** The reach of a sign-in (docs/forum-bedienung-plan-2026-11-29.en.md, 4.1): every model of the provider's catalog
 *  asked for a word, the cheapest first, one after the other; which answered, and which did not with the error. */
export async function reachCheck(provider: string): Promise<{ reached: string[]; refused: Array<{ label: string; error: string }>; tokens: number; costUsd: number }> {
	const s = await sharedModel();
	if (!s) throw new Error("model calls are off (FORUM_LLM)");
	const avail: any[] = [...(await s.models.getAvailable(provider))].sort((a, b) => priceOf(a) - priceOf(b));
	const reached: string[] = [], refused: Array<{ label: string; error: string }> = [];
	let tokens = 0, costUsd = 0;
	for (const model of avail) {
		try { const u = await pingModel(s, model); tokens += u.tokens; costUsd += u.costUsd; reached.push(labelOf(model)); }
		catch (e) {
			const u = (e as { usage?: Usage }).usage; if (u) { tokens += u.total; costUsd += u.costUsd; }
			refused.push({ label: labelOf(model), error: String((e as Error).message ?? e).slice(0, 300) });
		}
	}
	return { reached, refused, tokens, costUsd };
}

/** Whether `provider`'s credentials here are a subscription's sign-in (pi-ai's isSubscription, e.g. ChatGPT). */
export async function isSubscription(provider: string): Promise<boolean> {
	const s = await sharedModel();
	if (!s) return false;
	const p = (s.models as any).getProviders?.().find((x: any) => x.id === provider);
	if (!p?.auth?.oauth?.isSubscription) return false;
	try { return (await (s.models as any).checkAuth(provider))?.type === "oauth"; } catch { return false; }
}

/** Every model with credentials, for the admin's choice: label, provider, id, name; and what is allowed now. */
export async function adminModels(): Promise<AdminModels> {
	const s = await sharedModel();
	if (!s) return { enabled: false, on: false, models: [], allowed: [], custom: false };
	const avail: any[] = await s.models.getAvailable();
	return {
		enabled: true, on, custom: allowedLabels !== null,
		models: avail.map((m) => ({ label: labelOf(m), provider: String(m.provider), id: String(m.id), name: String(m.name ?? m.id) })).sort((a, b) => a.provider.localeCompare(b.provider) || a.id.localeCompare(b.id)),
		allowed: whitelist(avail).map(labelOf),
		...(unreachable.size ? { unreachable: [...unreachable].filter(([l]) => avail.some((m) => labelOf(m) === l)).map(([label, r]) => ({ label, ...r })) } : {}),
	};
}

/** What the page needs of a model: whether it takes pictures, its blended price (LlmInfo). */
export type ModelFacts = { id: string; label: string; name: string; images?: boolean; usdPerM?: number };
export function modelFacts(m: any): ModelFacts {
	const blended = 0.8 * num(m.cost?.input) + 0.2 * num(m.cost?.output);
	return { id: String(m.id), label: labelOf(m), name: String(m.name ?? m.id), ...(takesImages(m) ? { images: true } : {}), ...(blended > 0 ? { usdPerM: Math.round(blended * 1000) / 1000 } : {}) };
}

export async function llmInfo(): Promise<LlmInfo> {
	const s = await sharedModel();
	if (!s) return { enabled: false, on: false, models: [] };
	const models = whitelist(await s.models.getAvailable());
	// a subscription's models: their list price is a guide, not a bill
	const subs = new Set<string>();
	for (const p of new Set(models.map((m) => String(m.provider)))) if (await isSubscription(p)) subs.add(p);
	return { enabled: true, on, models: models.map((m) => { const { name: _name, ...facts } = modelFacts(m); return { ...facts, ...(subs.has(String(m.provider)) ? { subscription: true } : {}) }; }) };
}

/** Labels (`provider/id`) of the models that may take part in a run. */
export async function llmModels(): Promise<string[]> {
	const s = await sharedModel();
	return s && on ? whitelist(await s.models.getAvailable()).map(labelOf) : [];
}

/** Tokens and cost of one model call as pi-ai reports them; the cost is the model's catalog (list) price in US
 *  dollars, a guide only when the access is a subscription. */
export type Usage = { input: number; output: number; cacheRead: number; cacheWrite: number; total: number; costUsd: number };
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
/** pi-ai's usage of an answer, reduced to plain numbers (zeros when the provider reported none). */
export function usageOf(res: any): Usage {
	const u = res?.usage ?? {};
	const input = num(u.input), output = num(u.output), cacheRead = num(u.cacheRead), cacheWrite = num(u.cacheWrite);
	return { input, output, cacheRead, cacheWrite, total: num(u.totalTokens) || input + output + cacheRead + cacheWrite, costUsd: num(u.cost?.total) };
}
/** Usages added up. */
export const addUsage = (a: Usage, b: Usage): Usage => ({ input: a.input + b.input, output: a.output + b.output, cacheRead: a.cacheRead + b.cacheRead, cacheWrite: a.cacheWrite + b.cacheWrite, total: a.total + b.total, costUsd: a.costUsd + b.costUsd });
export const NO_USAGE: Usage = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0, costUsd: 0 };

/** The stop signal of the work in progress (`metered`), for a model team that is not the real models (tests). */
export const callSignal = (): AbortSignal | undefined => meter.getStore()?.signal;

/** What the model calls inside `metered` used, added up as they are answered: also the calls of work that fails
 *  afterwards (an empty answer), which are paid all the same. */
const meter = new AsyncLocalStorage<{ usage: Usage; signal?: AbortSignal }>();
/** `signal`: the work is no longer wanted (its run was stopped): a call waiting to start does not start, a call in
 *  progress is aborted at the provider. */
export async function metered<T>(fn: () => Promise<T>, signal?: AbortSignal): Promise<{ value?: T; error?: unknown; usage: Usage }> {
	const m = { usage: NO_USAGE, ...(signal ? { signal } : {}) };
	try { return { value: await meter.run(m, fn), usage: m.usage }; }
	catch (error) { return { error, usage: m.usage }; }
}

/** Output tokens a model that must think gets on top of its answer's budget. */
const THINKING_ROOM = 4_000;

/** What one call asks of a model. */
/** `images`: pictures sent with the message (base64), only to a model that takes them; any other gets the text alone. */
export type TextCall = { model: string; system: string; user: string; maxTokens: number; images?: Array<{ data: string; mimeType: string }> };
export type TextAnswer = { text: string; model: string; usage?: Usage };

/** Whether an administrator has model calls switched off (or FORUM_LLM has). */
export const llmOff = () => !llmEnabled() || !on;

/** One guarded model call (allowed models, day budget, minute window, two in flight): the answer text and the model
 *  label. A full minute window waits for the next one. `own`: with a person's own access and any model it reaches,
 *  never the operator's; its calls per minute and day are admitted before (model-host.ts), and it has slots of its own. */
export async function llmText(c: TextCall, own?: Own): Promise<TextAnswer> {
	const s = await sharedModel();
	if (!s || !on) throw new Error(MODELS_OFF);
	const models = own ? own.models : s.models, avail: any[] = await models.getAvailable();
	const model = (own ? avail : whitelist(avail)).find((m) => labelOf(m) === c.model);
	if (!model) throw new Error(`model ${c.model} is not allowed`);
	const stopSignal = meter.getStore()?.signal;
	if (own) { /* admitted */ }
	else if (callGate) await callGate(null);
	else for (;;) {
		if (Date.now() - windowStart >= 60_000) { windowStart = Date.now(); calls = 0; }
		if (Date.now() - dayStart >= 86_400_000) { dayStart = Date.now(); dayCalls = 0; }
		if (dayCalls >= CALLS_PER_DAY) throw new Error(DAY_BUDGET_USED);
		if (calls < CALLS_PER_MIN) break;
		await new Promise((ok) => setTimeout(ok, Math.max(250, windowStart + 60_000 - Date.now())));
	}
	if (!own) { calls++; dayCalls++; }
	const payer = own?.owner ?? "", slot = slots.get(payer) ?? { n: 0, waiting: [] };
	slots.set(payer, slot);
	if (slot.n >= 2) await new Promise<void>((ok) => slot.waiting.push(ok)); // wait for a free slot instead of failing
	if (stopSignal?.aborted) { slot.waiting.shift()?.(); throw new Error("the run is over"); } // not started: nothing paid
	slot.n++;
	// A model that cannot turn its thinking off spends output tokens on it first: within `maxTokens` alone it may think
	// to the limit and give no text. Such a model thinks at effort "low" and gets room for it on top, and more time.
	const mustThink = model.reasoning === true && model.thinkingLevelMap?.off === null;
	// a long answer takes longer: 60 s (thinking: 180 s) and 25 ms for every output token beyond 2000
	const timeout = AbortSignal.timeout((mustThink ? 180_000 : 60_000) + 25 * Math.max(0, c.maxTokens - 2000));
	try {
		const res: any = await models.completeSimple(model, {
			systemPrompt: c.system,
			messages: [{ role: "user", content: c.images?.length && takesImages(model) ? [{ type: "text", text: c.user }, ...c.images.map((x) => ({ type: "image", data: x.data, mimeType: x.mimeType }))] : c.user, timestamp: Date.now() }],
		}, { ...(mustThink ? { reasoning: "low", maxTokens: c.maxTokens + THINKING_ROOM } : { maxTokens: c.maxTokens }), signal: stopSignal ? AbortSignal.any([timeout, stopSignal]) : timeout });
		const m = meter.getStore();
		if (m) m.usage = addUsage(m.usage, usageOf(res)); // paid, whatever happens with the answer
		const text = (res?.content ?? []).filter((x: any) => x?.type === "text").map((x: any) => x.text).join("");
		if (!text.trim()) throw new Error(res?.errorMessage ?? "empty answer");
		return { text, model: labelOf(model), usage: usageOf(res) };
	} finally { slot.n--; slot.waiting.shift()?.(); if (!slot.n && !slot.waiting.length) slots.delete(payer); }
}
