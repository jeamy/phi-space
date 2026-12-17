// Single model calls of a client over MCP (forum_model_call, forum_model_result): the prompt a client wrote itself, with
// pictures of a task of the room, answered by the model process like any other call (calls.ts, kind `direct`) and paid
// like a run the same person starts: by their own model access, an administrator's by the installation's. Made for
// transitsieve's arm B (its implementation plan, T7), which ranks a pool of plot sheets in groups through one model.
//
//   DirectCall  what the client asked: its prompt, the pictures by their ids, the model, the most it may answer, who asked;
//               the call's id is the client's, so a start repeated after a lost reply finds the call it made and pays
//               nothing again
//   DirectDone  the answer, kept for the client to fetch again (a result is taken once from the space)
//
// Each call's worst case is booked against the MCP client's daily cap before the call (mcp.ts bookBudget, as a run's
// budget): the prompt's characters over three plus each picture at its bound, all at the input price, and the most it
// may answer at the output price, both bounded from above by the blended list price of the catalog (llm.ts modelFacts:
// 0.8 input + 0.2 output, so input <= 1.25 and output <= 5 times it). A model without a price cannot be capped and is
// refused. The model process books what the call used as a Spend of kind `direct`.
import type { SpaceLike } from "phi-spaces";
import type { LlmCall, LlmResultEntry } from "./calls.ts";
import type { Usage } from "./llm.ts";
import { callType, type Client } from "./payer.ts";

export const DIRECT = {
	/** characters of the system text and of the prompt (one DirectCall stays under the space's 64 KiB, sealed or not) */
	systemChars: 4_000, userChars: 40_000,
	/** pictures a call carries, and the bound of one picture's input tokens (a 1568-pixel side: about 1,650) */
	pictures: 42, pictureTokens: 1_800,
	/** the most a call may answer */
	maxTokens: 8_000,
	/** how long a call waits for a model process, how long its answer is kept */
	callMs: 15 * 60_000, keepMs: 3 * 24 * 3600_000,
	/** the longest a client waits in one forum_model_result */
	waitMs: 25_000,
	/** calls a room takes per minute */
	perMinute: 30,
	/** the calls of a task the page lists, newest first */
	listed: 300,
};
export const CALL_ID = /^[A-Za-z0-9_-]{8,64}$/;

export type DirectCall = {
	callId: string; session: string; blockId: string; owner: string; model: string;
	system: string; user: string; pictures: string[]; maxTokens: number;
	/** the worst case booked against the client's cap, in dollars */
	worstUsd: number;
	/** the access is a subscription's sign-in (the installation's): not billed per token */
	subscription?: true;
	client: Client; ts: number;
};
/** A call as the page shows it (hub.directCalls): no prompt, no answer. */
export type DirectView = { callId: string; model: string; ts: number; pictures: number; worstUsd: number; state: "answered" | "failed" | "waiting" | "lost"; subscription?: true; tokensIn?: number; tokensOut?: number; costUsd?: number };
export type DirectDone = { callId: string; session: string; owner: string; ok: boolean; text?: string; model?: string; usage?: Usage; error?: string; ts: number };

/** The worst case of a call in dollars, from the catalog's blended price per million tokens. */
export function worstUsd(usdPerM: number, chars: number, pictures: number, maxTokens: number): number {
	const tokensIn = Math.ceil(chars / 3) + pictures * DIRECT.pictureTokens + 64;
	return ((tokensIn * 1.25 + maxTokens * 5) * usdPerM) / 1e6;
}

export async function directOf(space: SpaceLike, callId: string, txn?: string): Promise<DirectCall | null> {
	return ((await space.readAll({ type: "DirectCall", fields: { callId } }, { limit: 2, ...(txn ? { txn } : {}) }))[0]?.fields as unknown as DirectCall | undefined) ?? null;
}
export async function doneOf(space: SpaceLike, callId: string): Promise<DirectDone | null> {
	return ((await space.readAll({ type: "DirectDone", fields: { callId } }, { limit: 2 }))[0]?.fields as unknown as DirectDone | undefined) ?? null;
}

/** The call entry the model process takes (kind `direct`, references only). */
export const callOf = (d: DirectCall): LlmCall => ({ callId: d.callId, session: d.session, kind: "direct", agent: 0, model: d.model, lang: "en", client: d.client, ts: d.ts });

/** The answer of a call: kept already, or taken now from the space (waiting up to `waitMs`) and kept in the same
 *  transaction, so an answer is never lost between the two; "pending" while a model process may still answer, "lost"
 *  when none took the call in time (a new call, under a new id, is the client's choice). */
export async function directAnswer(space: SpaceLike, d: DirectCall, waitMs: number): Promise<{ state: "done"; done: DirectDone } | { state: "pending" | "lost" }> {
	const kept = await doneOf(space, d.callId);
	if (kept) return { state: "done", done: kept };
	const t = await space.createTransaction(waitMs + 15_000);
	try {
		const r = (await space.take({ type: "LlmResult", fields: { callId: d.callId } }, waitMs, { txn: t.id }))?.fields as unknown as LlmResultEntry | undefined;
		if (!r) {
			await space.abort(t.id).catch(() => {});
			const again = await doneOf(space, d.callId); // another waiter took it meanwhile
			if (again) return { state: "done", done: again };
			const waiting = await space.readAll({ type: callType(callOf(d)), fields: { callId: d.callId } }, { limit: 1 });
			return { state: waiting.length || Date.now() - d.ts < DIRECT.callMs ? "pending" : "lost" };
		}
		const v = (r.value ?? {}) as { text?: string; model?: string; usage?: Usage };
		const usage = v.usage ?? r.usage;
		const done: DirectDone = { callId: d.callId, session: d.session, owner: d.owner, ok: r.ok, ...(r.ok ? { text: String(v.text ?? ""), model: String(v.model ?? d.model) } : { error: String(r.error ?? "the call failed") }), ...(usage ? { usage } : {}), ts: Date.now() };
		await space.write({ type: "DirectDone", fields: done as never }, t.id, DIRECT.keepMs);
		await space.commit(t.id);
		return { state: "done", done };
	} catch (e) {
		await space.abort(t.id).catch(() => {});
		throw e;
	}
}
