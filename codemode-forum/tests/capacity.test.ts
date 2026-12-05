// The space's capacities (server/space-host.ts persistentSpaceLimits; rust/forum-space the same): the entries hold
// FORUM_MAX_SPACE_MIB together (default 256, the core's default is 64), the document claims, entries and a reserve; a
// document too small for them is refused at the start, and a write beyond the entries' limit is refused, in memory and
// in the store on disk (with FORUM_SPACE_SERVER: on the Rust forum-space).
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { memorySpaceLimits, persistentSpaceLimits } from "../server/space-host.ts";
import { startStack } from "./stack.ts";

const MiB = 1024 * 1024;

test("the capacities from the environment: entries 256 MiB by default, the document derived, one too small refused", () => {
	const l = persistentSpaceLimits({});
	assert.deepEqual([l.maxClaimBytes, l.maxSpaceBytes, l.maxDocBytes].map((b) => b / MiB), [1024, 256, 1536]);
	const big = persistentSpaceLimits({ FORUM_MAX_SPACE_MIB: "512" });
	assert.deepEqual([big.maxSpaceBytes, big.maxDocBytes].map((b) => b / MiB), [512, 1792]);
	assert.throws(() => persistentSpaceLimits({ FORUM_MAX_DOC_MIB: "1280" }), /at least FORUM_MAX_CLAIM_MIB \+ FORUM_MAX_SPACE_MIB \+ 64/);
	for (const v of ["0", "1.5", "x"]) assert.throws(() => persistentSpaceLimits({ FORUM_MAX_SPACE_MIB: v }), /FORUM_MAX_SPACE_MIB must be a positive safe integer/, v);
	// in memory (FORUM_MEM=1): a small cap leaves the core's 128 MiB document, a large one raises it too
	assert.deepEqual(memorySpaceLimits({}), {});
	assert.deepEqual(memorySpaceLimits({ FORUM_MAX_SPACE_MIB: "1" }), { maxSpaceBytes: 1 * MiB });
	assert.deepEqual(memorySpaceLimits({ FORUM_MAX_SPACE_MIB: "256" }), { maxSpaceBytes: 256 * MiB, maxDocBytes: 352 * MiB });
});

for (const where of ["memory", "disk"] as const) test(`a write beyond FORUM_MAX_SPACE_MIB is refused (${where})`, async (t) => {
	const dir = mkdtempSync(join(tmpdir(), "forum-capacity-"));
	const before = process.env.FORUM_MAX_SPACE_MIB;
	process.env.FORUM_MAX_SPACE_MIB = "1";
	let stack;
	try { stack = await startStack({ agents: false, model: false, checker: false, ...(where === "disk" ? { dbPath: join(dir, "forum-space.sqlite") } : {}) }); }
	finally { if (before === undefined) delete process.env.FORUM_MAX_SPACE_MIB; else process.env.FORUM_MAX_SPACE_MIB = before; }
	t.after(async () => { await stack!.close(); rmSync(dir, { recursive: true, force: true }); });
	const data = "x".repeat(60_000);
	let written = 0, refused: Error | null = null;
	for (let i = 0; i < 40 && !refused; i++) {
		try { await stack.space.write({ type: "Filler", fields: { i, data } }, null, 3600_000); written++; }
		catch (e) { refused = e as Error; }
	}
	assert.ok(refused, `${written} writes of 60 kB, none refused`);
	assert.match(refused!.message, /exceed 1048576 bytes/);
	assert.ok(written >= 15 && written <= 17, `${written} written before the refusal`);
});
