// Small input cases of code audit 3.6: an outline heading is kept as a section title is (blanks collapsed), and a numeric
// entity outside Unicode in a search result no longer fails the whole search.
import test from "node:test";
import assert from "node:assert/strict";
import { planTask } from "../server/plantask.ts";
import { plainText } from "../server/search.ts";

test("outline headings collapse their blanks like section titles", () => {
	assert.deepEqual(planTask({ brief: "A plan for the next year of the club.", outline: "Goal  \tscope\n- Next  step" }).outline, ["Goal scope", "Next step"]);
});

test("a numeric entity outside Unicode stays as written", () => {
	assert.equal(plainText("a &#99999999; b &#x41; &#x110000; &amp;"), "a &#99999999; b A &#x110000; &");
});
