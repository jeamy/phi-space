// The refusals that end a run are known by their texts (server/limits.ts FATAL_LLM): the texts are written once, where
// the regex is built from them, so a changed wording cannot make a fatal refusal one that is tried again (code audit 3.2).
import test from "node:test";
import assert from "node:assert/strict";
import { ADDRESS_BUDGET_USED, DAY_BUDGET_USED, FATAL_LLM, MODELS_OFF, OWNER_FULL, SPACE_FULL } from "../server/limits.ts";
import * as storage from "../server/storage.ts";

test("every fatal refusal is known as fatal, with whatever follows it", () => {
	for (const t of [DAY_BUDGET_USED, MODELS_OFF, ADDRESS_BUDGET_USED, OWNER_FULL, SPACE_FULL]) {
		assert.ok(FATAL_LLM.test(t), t);
		assert.ok(FATAL_LLM.test(`Error: ${t} (FORUM_SOMETHING); try again tomorrow`), t);
	}
	assert.ok(!FATAL_LLM.test("rate limited by the provider"));
	assert.equal(storage.OWNER_FULL, OWNER_FULL);
	assert.equal(storage.SPACE_FULL, SPACE_FULL);
});
