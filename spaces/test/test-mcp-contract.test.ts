// The export lists of docs/mcp-contract.en.md, 1.1, equal to the modules of the MCP layer, and the subpaths in the
// package's exports (as the template's tests/contract.test.ts holds its lists).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const doc = readFileSync(new URL("../../docs/mcp-contract.en.md", import.meta.url), "utf8");

/** The backticked names after a line that starts with `label`, up to the next blank line. */
function listed(label: string): string[] {
	const at = doc.indexOf(label);
	assert.ok(at >= 0, `the contract lists ${label}`);
	const block = doc.slice(at + label.length, doc.indexOf("\n\n", at));
	const head = block.split(/; types:/)[0]!;
	return [...head.matchAll(/`([A-Za-z0-9_]+)`/g)].map((m) => m[1]!).sort();
}

test("the values of phi-spaces/mcp are the contract's", async () => {
	const m = await import("../src/mcp/index.ts");
	assert.deepEqual(Object.keys(m).sort(), listed("`phi-spaces/mcp` values:"));
});

test("the values of phi-spaces/mcp/stdio are the contract's", async () => {
	const m = await import("../src/mcp/stdio.ts");
	assert.deepEqual(Object.keys(m).sort(), listed("`phi-spaces/mcp/stdio` values:"));
});

test("the values of phi-spaces/mcp/auth are the contract's", async () => {
	const m = await import("../src/mcp/auth/index.ts");
	assert.deepEqual(Object.keys(m).sort(), listed("`phi-spaces/mcp/auth` values:"));
});

test("the values of phi-spaces/mcp/testing are the contract's", async () => {
	const m = await import("../src/mcp/testing.ts");
	assert.deepEqual(Object.keys(m).sort(), listed("`phi-spaces/mcp/testing` values:"));
});

test("the package exports the subpaths of phases 1 and 2", () => {
	const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { exports: Record<string, string> };
	assert.equal(pkg.exports["./mcp"], "./src/mcp/index.ts");
	assert.equal(pkg.exports["./mcp/stdio"], "./src/mcp/stdio.ts");
	assert.equal(pkg.exports["./mcp/auth"], "./src/mcp/auth/index.ts");
	assert.equal(pkg.exports["./mcp/testing"], "./src/mcp/testing.ts");
});
