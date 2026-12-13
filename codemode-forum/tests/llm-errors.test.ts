// The sorting of a provider's failure (server/llm-errors.ts, docs/forum-bedienung-plan-2026-11-29.en.md, 4.1): messages
// as providers send them (without keys or account data), each to its cause and light; what it does not know is red.
import test from "node:test";
import assert from "node:assert/strict";
import { classify, lightOf, oneLine } from "../server/llm-errors.ts";

test("messages as providers send them, each to its cause", () => {
	const cases: Array<[string, string, number?]> = [
		["You exceeded your current quota, please check your plan and billing details.", "quota"],
		["Your credit balance is too low to access the Anthropic API. Please go to Plans & Billing to upgrade or purchase credits.", "quota"],
		["429 You exceeded your current quota, please check your plan and billing details.", "quota"],
		["You have hit your ChatGPT usage limit (plus plan). Try again in ~38 min.", "quota"],
		["429 Too Many Requests", "rate"],
		["Rate limit reached for gpt-4.1 in organization on tokens per min (TPM): Limit 30000. Please try again in 1.2s.", "rate"],
		["Overloaded", "rate"],
		["Service tier capacity exceeded for this model.", "other"],
		["anything", "rate", 429],
		["Unsupported parameter: 'reasoning_effort' is not supported with this model.", "param"],
		["Unsupported value: 'temperature' does not support 0.2 with this model. Only the default (1) value is supported.", "param"],
		["Unrecognized request argument supplied: reasoning", "param"],
		["The 'gpt-5.1-codex-max' model is not supported when using Codex with a ChatGPT account.", "catalog"],
		["The model `gpt-x` does not exist or you do not have access to it.", "catalog"],
		["Invalid model: mistral-large-latest is not available for your plan", "catalog"],
		["model fake/x is not allowed", "catalog"],
		["404 page not found", "catalog", 404],
		["Incorrect API key provided: sk-…. You can find your API key at https://platform.openai.com/account/api-keys.", "auth"],
		["401 Unauthorized", "auth"],
		["invalid x-api-key", "auth"],
		["Your refresh token has expired. Please sign in again.", "auth"],
		["the model process did not answer in time", "timeout"],
		["socket hang up", "timeout"],
		["empty answer", "other"],
		["", "other"],
	];
	for (const [message, cause, status] of cases) assert.equal(classify(message, status), cause, message);
});

test("the light: green answered, yellow a 429, red every other failure; the message cut to a line", () => {
	assert.equal(lightOf(true), "green");
	assert.equal(lightOf(false, "rate"), "yellow");
	for (const c of ["quota", "param", "catalog", "auth", "timeout", "other"] as const) assert.equal(lightOf(false, c), "red");
	assert.equal(oneLine("a\n  b\tc"), "a b c");
	assert.equal(oneLine("x".repeat(300), 10), `${"x".repeat(9)}…`);
});
