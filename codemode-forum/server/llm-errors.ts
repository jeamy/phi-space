// A provider's failure in plain terms (docs/forum-bedienung-plan-2026-11-29.en.md, 4.1): the check of the models
// before a run and the reach of a sign-in sort each error into a cause the page names in a sentence of its own, and a
// light. Pure: tests/llm-errors.test.ts holds it to messages as providers send them. A message this does not know is
// `other`, red, never green.
export type Cause = "quota" | "rate" | "param" | "catalog" | "auth" | "timeout" | "other";
export type Light = "green" | "yellow" | "red" | "grey";

export function classify(message: string, status?: number): Cause {
	const e = String(message ?? "");
	// too many requests now: worth another try in a moment
	if (status === 429 || /\b429\b|rate.?limit|too many requests|overloaded|try again (later|in)|slow down/i.test(e)) {
		// a 429 that says the quota is gone is the quota
		if (/quota|insufficient_quota|billing|credit balance|usage limit|spend(ing)? limit|exceeded your (current )?(quota|plan)/i.test(e)) return "quota";
		return "rate";
	}
	if (status === 402 || /quota|insufficient_quota|billing|credit balance|usage limit|spend(ing)? limit|exceeded your (current )?(quota|plan)|budget|payment required/i.test(e)) return "quota";
	if (/unsupported (parameter|value)|invalid.*param|not supported with this model|does not support|reasoning_effort|temperature.*(not|unsupported)|unrecognized request argument/i.test(e)) return "param";
	if (status === 404 || /not (found|available|supported) (when using|for|with)|model.*(not found|does not exist|not available|is not supported)|unknown model|no such model|not in (the|your) (catalog|plan)|not allowed|you do not have access to (the )?model/i.test(e)) return "catalog";
	if (status === 401 || status === 403 || /unauthori[sz]ed|invalid (api[ _-]?key|x-api-key|token|credentials)|incorrect api key|authentication|forbidden|permission denied|expired (token|credential)|(token|credential|session) (has )?expired|sign in again|log ?in again|\b40[13]\b/i.test(e)) return "auth";
	if (/too late|timed? ?out|did not answer|deadline exceeded|ETIMEDOUT|ECONNRESET|socket hang up/i.test(e)) return "timeout";
	return "other";
}

/** The light of a check: green answered; yellow a 429 (check again soon); red everything else. */
export const lightOf = (ok: boolean, cause?: Cause): Light => (ok ? "green" : cause === "rate" ? "yellow" : "red");

/** The provider's message cut to one line, for the page beside the sentence. */
export const oneLine = (e: string, n = 200): string => { const s = String(e ?? "").replace(/\s+/g, " ").trim(); return s.length > n ? `${s.slice(0, n - 1)}…` : s; };
