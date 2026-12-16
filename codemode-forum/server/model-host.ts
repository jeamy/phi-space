// The model process: the only process that calls models (and holds the credentials). It takes an LlmCall from the shared
// space under a transaction, builds the call's prompt from the space (calls.ts), calls the model, and writes the
// LlmResult in the same transaction. A process that dies lets its transaction lapse and the call comes back.
// It publishes what models there are (ModelInfo), follows the admin's choices kept in the space (ForumAdmin), and books
// every paid call in the space (a Spend entry per call; a visitor's count against the day's allowance of the address).
// Taken over from codemode-chat/server/model-host.ts.
// Calls on a person's own access (own-access.ts, payer.ts) are OwnCall entries in a queue of their own, with workers of
// their own: at most two of a person at once, and one whose minute is full (FORUM_OWN_PER_MIN) leaves their calls in the
// space until the next, so nobody waits behind somebody else's calls and the operator's wait behind nobody's.
//
//   FORUM_SPACE=unix:/tmp/codemode-forum-space.sock   (default) or tcp:host:4180
//   FORUM_MODEL_PARALLEL=2                            model calls this process makes at once
//   FORUM_OWN_PARALLEL=6                              the same for calls on persons' own access
//   FORUM_OWN_PER_MIN=20  FORUM_OWN_PER_DAY=500       each person's calls on their own access, a guard against a run
//                                                     that gets out of hand (0: none)
//   FORUM_LLM_MODULE=tests/fakes.ts                   tests only (FORUM_TEST=1): fake models instead of real ones
// It also serves the providers of the page (provider-host.ts): their state, the logins, removing a credential, the
// test call; and it applies the administrator's limits (settings.ts).
import { ROOT } from "./env.ts";
import { checkBlobDir } from "./blobs.ts";
import { pathToFileURL } from "node:url";
import { randomBytes } from "node:crypto";
import { join } from "node:path";
import { FOREVER, NO_WAIT, peek, TransactionError, type SpaceLike } from "phi-spaces";
import { hostname } from "node:os";
import { classify } from "./llm-errors.ts";
import type { ProviderReach } from "./providers.ts";
import { adminModels, callLimits, deviceId, llmEnabled, llmInfo, llmModels, llmOff, llmText, metered, providerModels, providerTest, reachCheck, setAllowedModels, setUnreachable, setCallGate, setCallLimits, setLlmOn, type TextAnswer, type TextCall, type Usage } from "./llm.ts";
import { blockedProviders, owners, ownModels, ownProviders, ownReach, refuseToken } from "./own-access.ts";
import { bookedOn, packOwn, payerOf, type OwnAccess } from "./payer.ts";
import { startProviderHost } from "./provider-host.ts";
import { effectiveLimits, readLimits } from "./settings.ts";
import { packModels, spentToday, type ModelInfoView, type Spend } from "./models.ts";
import { callPrompt, type LlmCall } from "./calls.ts";
import { runType } from "./run.ts";
import { awaitQuota, takeQuota } from "./quota.ts";
import { today, ADDRESS_BUDGET_USED, DAY_BUDGET_USED, MODELS_OFF } from "./limits.ts";
import { announce, awaitWork, connectSpace, DEFAULT_SPACE, keepAlive, readExisting } from "./space.ts";
import { Storage } from "./storage.ts";
import { LOOK_LIMIT, RoomLocked, takeOpen } from "./sealed-space.ts";

/** What the model process can be asked for; a test module may stand in for the real models. `text` gets the call it
 *  answers beside the prompt. */
export type ModelApi = { models: () => Promise<string[]>; text: (c: TextCall, call: LlmCall) => Promise<TextAnswer> };
/** The fake models of the tests: picked per room, with a log that writes FakeCall entries. */
type FakeModule = { models: () => Promise<string[]>; imageModels?: () => Promise<string[]>; prices?: () => Promise<Record<string, number>>; subscriptions?: () => Promise<string[]>; llmFor: (session: string, o: { space: SpaceLike; log: (e: Record<string, unknown>) => Promise<void> }) => Partial<ModelApi> };

/** A call's transaction lease, renewed while the model answers: a model process that dies holds its call this long. */
const CALL_LEASE_MS = 30_000;
/** How often a call in progress looks whether its run is still there. */
const RUN_WATCH_MS = 2_000;
/** How long an answer waits to be fetched (an agent that died leaves it behind). */
const RESULT_LEASE_MS = 10 * 60_000;
/** The largest answer (its JSON) one `LlmResult` takes: the space holds an entry of 64 KiB, with room for the other
 *  fields and, in an encrypted room, the seal. Exported for the tests. */
export const MAX_ANSWER_BYTES = 60_000;
const SPEND_LEASE_MS = 26 * 3600_000;

const envCount = (name: string, dflt: number) => { const n = Number(process.env[name] || dflt); return Number.isFinite(n) && n >= 0 ? Math.floor(n) : dflt; };
/** What a person's calls on their own access are held to. */
const ownLimits = () => ({ perMin: process.env.FORUM_OWN_PER_MIN === "0" ? 0 : envCount("FORUM_OWN_PER_MIN", 20), perDay: process.env.FORUM_OWN_PER_DAY === "0" ? 0 : envCount("FORUM_OWN_PER_DAY", 500) });
const OWN_DAY = `${DAY_BUDGET_USED} (your own access, FORUM_OWN_PER_DAY)`;
/** A person's calls in progress at once. */
const OWN_AT_ONCE = 2;

const real: ModelApi = { models: llmModels, text: (c) => llmText(c) };

async function loadFakes(): Promise<FakeModule | null> {
	const path = process.env.FORUM_LLM_MODULE;
	if (!path) return null;
	if (process.env.FORUM_TEST !== "1") throw new Error("FORUM_LLM_MODULE is for tests only (FORUM_TEST=1)");
	return (await import(pathToFileURL(join(ROOT, path)).href)) as FakeModule;
}

/** The tokens a person's runs may use per day, as the administrator set it within FORUM_TOKENS_PER_IP_DAY (0: none). */
let personTokensPerDay = 0;
/** The administrator's limits, within the environment's: calls per minute and day, a person's tokens per day. */
async function applyLimits(space: SpaceLike): Promise<void> {
	const l = effectiveLimits(await readLimits(space));
	setCallLimits({ perMin: l.perMin, perDay: l.perDay });
	personTokensPerDay = l.personTokensPerDay;
}

/** The admin's choices kept in the space, applied to the real models: the allowed models, on/off. */
async function applyAdmin(space: SpaceLike): Promise<void> {
	const models = (await peek(space, { type: "ForumAdmin", fields: { key: "models" } }))?.fields as { allowed?: unknown } | undefined;
	setAllowedModels(Array.isArray(models?.allowed) ? models!.allowed.map(String) : null);
	const llm = (await peek(space, { type: "ForumAdmin", fields: { key: "llm" } }))?.fields as { on?: unknown } | undefined;
	setLlmOn(typeof llm?.on === "boolean" ? llm.on : true);
}

export async function startModelHost(o: { space?: string; parallel?: number } = {}) {
	// the pictures' folder (blobs.ts), when set: the calls read the pictures from there
	await checkBlobDir();
	const conn = connectSpace(o.space);
	const space = conn.space;
	const presence = announce(space, "model");
	const fakes = await loadFakes();
	const log = (session: string) => async (e: Record<string, unknown>) => { await space.write({ type: "FakeCall", fields: { session, seq: Date.now() + Math.random(), ...e } as never }, null, 600_000); };
	// a fake answers only what it defines: anything else is an error, not a call to the real models
	const apiFor = (session: string): ModelApi => (fakes ? { models: fakes.models, text: async () => { throw new Error(`the fake models of room ${session} have no text`); }, ...fakes.llmFor(session, { space, log: log(session) }) } : real);
	const open = new Set<string>();
	let stopping = false;
	const halt = new AbortController();
	// the limits every model process shares: calls per minute and per UTC day (quota.ts)
	setCallGate((owner) => (owner ? awaitQuota(space, `llm:${owner}`, ownLimits(), OWN_DAY) : awaitQuota(space, "llm", callLimits(), DAY_BUDGET_USED)));

	/** ModelInfo: what the page and the web process need to know about this process's models (renewed every 10 s). */
	const procId = randomBytes(6).toString("hex");
	let infoLease: string | null = null, lastInfo = "";
	const publish = async () => {
		try {
			await applyLimits(space);
			if (!fakes) await applyAdmin(space);
			const info: ModelInfoView = fakes
				? await (async () => { const labels = await fakes.models(), img = new Set(await fakes.imageModels?.() ?? []), price = await fakes.prices?.() ?? {}, sub = new Set(await fakes.subscriptions?.() ?? []); return { info: { enabled: true, on: true, models: labels.map((l) => ({ id: l.split("/")[1] ?? l, label: l, ...(img.has(l) ? { images: true } : {}), ...(price[l] ? { usdPerM: price[l] } : {}), ...(sub.has(l) ? { subscription: true } : {}) })) }, admin: { enabled: true, on: true, models: labels.map((l) => ({ label: l, provider: l.split("/")[0] ?? "", id: l.split("/")[1] ?? l, name: l })), allowed: labels, custom: false } }; })()
				: { info: await llmInfo(), admin: await adminModels() };
			const text = JSON.stringify(info);
			if (text === lastInfo && infoLease) { try { await space.renew(infoLease, 30_000); return; } catch { infoLease = null; } }
			// this process's own entry (the web process merges those of every model process): replaced when it changes
			if (infoLease) await space.cancel(infoLease).catch(() => {});
			const fields = { procId, info: info.info, admin: { ...info.admin, models: packModels(info.admin.models) }, ts: Date.now() };
			infoLease = (await space.write({ type: "ModelInfo", fields: fields as never }, null, 30_000)).id;
			lastInfo = text;
		} catch (e) { if (!stopping) console.error("[model] publishing the models failed", (e as Error).message); }
	};
	// what this host's subscriptions reach (ProviderReach, kept across restarts): their other models are nobody's choice
	const host = process.env.FORUM_HOST_NAME || hostname();
	const applyReach = async () => {
		const rows = (await space.readAll({ type: "ProviderReach", fields: { host } }, { limit: 50 })).map((e) => e.fields as unknown as ProviderReach);
		setUnreachable(new Map(rows.flatMap((r) => r.refused.map((x) => [x.label, { cause: x.cause, error: x.error }] as const))));
	};
	if (!fakes) await applyReach().catch((e) => console.error("[model] reading the reach failed", (e as Error).message));
	const reach = async (provider: string, by: string) => {
		const r = await reachCheck(provider);
		if (r.tokens > 0) await space.write({ type: "Spend", fields: { ip: by, admin: true, day: today(), tokens: r.tokens, costUsd: r.costUsd, model: provider, kind: "reach", session: "", ts: Date.now() } satisfies Spend as never }, null, SPEND_LEASE_MS);
		const entry: ProviderReach = { host, provider, reached: r.reached, refused: r.refused.map((x) => ({ ...x, cause: classify(x.error) })), ts: Date.now() };
		const t = await space.createTransaction(30_000);
		try {
			while (await space.take({ type: "ProviderReach", fields: { host, provider } }, NO_WAIT, { txn: t.id })) { /* the last check */ }
			await space.write({ type: "ProviderReach", fields: entry as never }, t.id, FOREVER);
			await space.commit(t.id);
		} catch (e) { await space.abort(t.id).catch(() => {}); throw e; }
		await applyReach();
		await publish();
		return { reached: r.reached.length, refused: r.refused.length };
	};
	// what each person with a key here reaches (OwnAccess, one per provider): written anew at the start (the catalog may
	// be another), after each key and each removal; that of a person whose file is gone is removed. Not by the fake
	// models alone: a process without providers knows nobody's access.
	const ownHost = !fakes || !!process.env.FORUM_PROVIDER_MODULE;
	const publishing = new Map<string, Promise<void>>();
	const publishOwn = (owner: string): Promise<void> => {
		const now = (publishing.get(owner) ?? Promise.resolve()).catch(() => {}).then(async () => {
			const reach = await ownReach(owner), t = await space.createTransaction(30_000);
			try {
				while (await space.take({ type: "OwnAccess", fields: { owner, host } }, NO_WAIT, { txn: t.id })) { /* what was */ }
				for (const r of reach) await space.write({ type: "OwnAccess", fields: { owner, host, provider: r.provider, models: packOwn(r.provider, r.models), ts: Date.now() } satisfies OwnAccess as never }, t.id, FOREVER);
				await space.commit(t.id);
			} catch (e) { await space.abort(t.id).catch(() => {}); throw e; }
		});
		publishing.set(owner, now);
		void now.catch(() => {}).finally(() => { if (publishing.get(owner) === now) publishing.delete(owner); });
		return now;
	};
	if (ownHost) {
		for (const [id, vars] of Object.entries(blockedProviders())) console.error(`[model] persons cannot use ${id} with a key of their own while ${vars.join(", ")} is set here`);
		try {
			const known = (await space.readAll({ type: "OwnAccess", fields: { host } }, { limit: 10_000 })).map((e) => String((e.fields as { owner?: unknown }).owner));
			for (const owner of new Set([...owners(), ...known])) await publishOwn(owner).catch((e) => console.error("[model] publishing a person's access failed", (e as Error).message));
		} catch (e) { console.error("[model] reading the persons' access failed", (e as Error).message); }
	}
	const testOwn = async (owner: string, provider: string) => {
		const r = await providerTest(provider, { owner, models: await ownModels(owner) });
		if (r.tokens > 0) await space.write({ type: "Spend", fields: { ip: `own:${owner}`, admin: false, day: today(), tokens: r.tokens, costUsd: r.costUsd, model: r.model, kind: "test", session: "", ts: Date.now() } satisfies Spend as never }, null, SPEND_LEASE_MS);
		return r;
	};
	await publish();
	// the providers of the page: logins, removals and test calls addressed to this process
	const providers = startProviderHost({
		space, procId, models: providerModels, llmOn: llmEnabled, test: (p) => providerTest(p), deviceId, reach,
		own: { providers: ownProviders, models: ownModels, refuse: refuseToken, test: testOwn, publish: publishOwn },
		onTestSpend: async (u) => { if (u.tokens > 0) await space.write({ type: "Spend", fields: { ip: u.by, admin: true, day: today(), tokens: u.tokens, costUsd: u.costUsd, model: u.model, kind: "test", session: "", ts: Date.now() } satisfies Spend as never }, null, SPEND_LEASE_MS); },
	});
	await providers.publish().catch((e) => console.error("[model] publishing the providers failed", (e as Error).message));
	const beat = setInterval(() => { void publish(); void providers.publish().catch(() => {}); }, 10_000); beat.unref?.();
	const runOf = (call: LlmCall) => ({ type: runType(call.runId!), fields: { session: call.session, runId: call.runId! } });

	const storage = new Storage(space);
	/** Each person's calls in progress here, and until when those whose minute is full wait. */
	const busy = new Map<string, number>(), fullUntil = new Map<string, number>();
	const ownerOf = (f: Record<string, unknown>) => payerOf((f as { client?: LlmCall["client"] }).client) ?? "";
	const mayTake = (f: Record<string, unknown>) => { const o = ownerOf(f); return (busy.get(o) ?? 0) < OWN_AT_ONCE && (fullUntil.get(o) ?? 0) <= Date.now(); };

	/** One call: taken, answered and the answer written in one transaction. `OwnCall`: with the person's own access. */
	const answerOne = async (type: "LlmCall" | "OwnCall"): Promise<boolean> => {
		if (!(await awaitWork(space, { type }, halt.signal))) return false; // idle: waiting holds nothing
		const t = await space.createTransaction(CALL_LEASE_MS);
		open.add(t.id);
		const stop = keepAlive(space, t.id, CALL_LEASE_MS);
		let mine: string | null = null; // the person whose slot this call holds
		try {
			// (one of a room this process cannot read now stays for another: sealed-space.ts takeOpen)
			const e = await takeOpen(space, { type }, t.id, LOOK_LIMIT, type === "OwnCall" ? mayTake : undefined);
			if (!e) { await space.abort(t.id); await new Promise((r) => setTimeout(r, 300)); return false; }
			const call = e.fields as unknown as LlmCall;
			const owner = payerOf(call.client);
			if (type === "OwnCall" && owner) {
				// (two workers may have chosen at the same moment: the second puts its call back)
				if (!mayTake(e.fields)) { await space.abort(t.id); await new Promise((r) => setTimeout(r, 300)); return false; }
				mine = owner; busy.set(owner, (busy.get(owner) ?? 0) + 1);
			}
			let result: { ok: boolean; value?: Record<string, unknown>; error?: string }, usage: Usage | undefined;
			try {
				await applyLimits(space);
				if (!fakes) await applyAdmin(space);
				// a call of a run that is over (stopped, ended) is not made: nobody waits for its answer
				if (call.runId && !(await readExisting(space, runOf(call)).catch(() => true))) throw new Error("the run is over");
				// a signed-in person who is not an administrator never runs on the installation's credentials, nor anyone else
				// on a person's (plan docs/forum-byo-keys-plan-2026-11-29.en.md, decision 1): the queue must fit the payer
				if (type === "LlmCall" && owner) throw new Error("Runs on this installation's models are for its administrators");
				if (type === "OwnCall" && !owner) throw new Error("This call names nobody whose access it could use");
				const visitor = !owner && call.client && !call.client.admin ? call.client.ip : null;
				if (visitor && personTokensPerDay > 0 && (await spentToday(space, visitor)) >= personTokensPerDay) throw new Error(`${ADDRESS_BUDGET_USED} (FORUM_TOKENS_PER_IP_DAY)`);
				const api = apiFor(call.session);
				// on a person's own access: a model their key reaches now (the file is read again), never the operator's
				const own = owner ? { owner, models: await ownModels(owner) } : null;
				if (own) {
					if (!fakes && llmOff()) throw new Error(MODELS_OFF);
					const reach: any[] = await own.models.getAvailable();
					if (!reach.some((m) => `${m.provider}/${m.id}` === call.model)) throw new Error(`model ${call.model} is not allowed: no model access of your own reaches it`);
				} else if (!(await api.models()).includes(call.model)) throw new Error(`model ${call.model} is not allowed`);
				// what a run writes rests on its calls: in a room whose storage is full none is made, and the run ends
				const full = own && call.store ? await storage.full(call.store) : null;
				if (full) throw new Error(full);
				const prompt = await callPrompt(space, call);
				if (own) {
					const q = await takeQuota(space, `llm:${own.owner}`, ownLimits());
					if (!q.ok && "day" in q) throw new Error(OWN_DAY);
					if (!q.ok) { fullUntil.set(own.owner, Date.now() + q.retryMs); await space.abort(t.id); return true; } // back in the space until then
					fullUntil.delete(own.owner);
				}
				// a call of a run is stopped with it: while the model works, the run is looked for every 2 s
				const cut = new AbortController();
				const cancel = () => cut.abort();
				halt.signal.addEventListener("abort", cancel, { once: true });
				const watch = call.runId ? setInterval(() => { void readExisting(space, runOf(call)).then((r) => { if (!r) cut.abort(); }, () => {}); }, RUN_WATCH_MS) : undefined;
				// every paid call counts, also when the work fails after it: the meter of the real models, else what the
				// answer (or a fake's error) reports
				const m = await metered(() => (own && !fakes ? llmText(prompt, own) : api.text(prompt, call)), cut.signal).finally(() => { clearInterval(watch); halt.signal.removeEventListener("abort", cancel); });
				const said = m.value?.usage ?? (m.error as { usage?: Usage } | undefined)?.usage;
				usage = m.usage.total > 0 || m.usage.costUsd > 0 ? m.usage : said;
				if (m.error !== undefined) throw cut.signal.aborted ? new Error("the run is over") : m.error;
				result = { ok: true, value: { text: m.value!.text, model: m.value!.model, ...(usage ? { usage } : {}) } };
				// an answer the space would refuse as one entry is a failed call: written as such, the call is booked once
				// (a refused write aborted the transaction, and the next worker paid the call again; code audit 3.6)
				const bytes = Buffer.byteLength(JSON.stringify(result.value));
				if (bytes > MAX_ANSWER_BYTES) result = { ok: false, error: `the model's answer has ${bytes} bytes; at most ${MAX_ANSWER_BYTES} are taken` };
			} catch (err) { if (err instanceof RoomLocked) throw err; result = { ok: false, error: String((err as Error).message ?? err).slice(0, 300) }; }
			// the usage rides along on a failure too: the agent books it on the run when it takes the result
			await space.write({ type: "LlmResult", fields: { callId: call.callId, session: call.session, ...(call.itemId ? { itemId: call.itemId } : {}), ...result, ...(usage && !result.ok ? { usage } : {}), ts: Date.now() } as never }, t.id, RESULT_LEASE_MS);
			if (usage && usage.total > 0) {
				const spend: Spend = { ip: bookedOn(call.client), admin: call.client ? call.client.admin : true, day: today(), tokens: usage.total, costUsd: usage.costUsd, model: call.model, kind: call.kind, session: call.session, ts: Date.now() };
				await space.write({ type: "Spend", fields: spend as never }, t.id, SPEND_LEASE_MS);
			}
			await space.commit(t.id);
			return true;
		} catch (e) {
			await space.abort(t.id).catch(() => {});
			if (e instanceof TransactionError) return true; // a limit of the space is ResourceExhausted, not a TransactionError
			throw e;
		} finally {
			stop(); open.delete(t.id);
			if (mine) { const n = (busy.get(mine) ?? 1) - 1; if (n > 0) busy.set(mine, n); else busy.delete(mine); }
		}
	};
	const worker = async (type: "LlmCall" | "OwnCall") => {
		while (!stopping) {
			try { await answerOne(type); }
			catch (e) { if (stopping) return; console.error("[model] call failed", (e as Error).message); await new Promise((r) => setTimeout(r, 1000)); }
		}
	};
	const loops = Array.from({ length: Math.max(1, o.parallel ?? Number(process.env.FORUM_MODEL_PARALLEL ?? 2)) }, () => worker("LlmCall"));
	if (ownHost) loops.push(...Array.from({ length: Math.max(1, envCount("FORUM_OWN_PARALLEL", 6)) }, () => worker("OwnCall")));
	return {
		async close() {
			stopping = true; halt.abort(); clearInterval(beat);
			await providers.close();
			await Promise.allSettled([...open].map((id) => space.abort(id)));
			await Promise.race([Promise.allSettled(loops), new Promise((r) => setTimeout(r, 3000))]);
			if (infoLease) await space.cancel(infoLease).catch(() => {});
			await presence.stop(); conn.close();
		},
	};
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
	const host = await startModelHost();
	const shutdown = async () => { setTimeout(() => process.exit(0), 4000).unref(); await host.close(); process.exit(0); };
	process.on("SIGINT", () => void shutdown());
	process.on("SIGTERM", () => void shutdown());
	// the tests wait for this line; it comes after the handlers, since whoever reads it may signal at once
	console.log(`[model] answering from ${process.env.FORUM_SPACE || DEFAULT_SPACE}`);
}
