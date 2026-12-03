// The MCP store in the deployment state (server/mcp-store.ts; docs/mcp-plan-2026-12-03.en.md, D4): held to the
// contract of phi-spaces/mcp/testing in memory and on a state directory; a restore (advanceEpoch) revokes every grant
// and removes every code in the transaction that ends the sessions; the standby gets the MCP changes; a reopened state
// keeps them.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { hashValue } from "phi-spaces/mcp/auth";
import { storeContractTests } from "phi-spaces/mcp/testing";
import { DeploymentState } from "../server/deployment.ts";

storeContractTests(async (t) => {
	const s = await DeploymentState.open({ dir: null });
	t.after(() => s.close());
	return s.mcpStore();
}, { name: "deployment state in memory: " });

storeContractTests(async (t) => {
	const dir = mkdtempSync(join(tmpdir(), "spaces-files-mcp-"));
	const s = await DeploymentState.open({ dir: join(dir, "state") });
	t.after(() => { s.close(); rmSync(dir, { recursive: true, force: true }); });
	return s.mcpStore();
}, { name: "deployment state on disk: " });

const T0 = Date.parse("2026-12-03T10:00:00Z");
const grant = (rt: string) => ({
	person: "acme/lea", sub: "lea", clientId: "https://claude.ai/oauth/mcp-oauth-client-metadata", slug: "claude", resource: "https://files.example/api/mcp",
	scopes: ["files:read"], readOnly: true, consentAt: T0, refreshHash: hashValue(rt), lastUsed: T0, idleExpires: T0 + 86_400_000, maxExpires: T0 + 90 * 86_400_000,
	appData: { agent: "mcp-a1" },
});

test("a restore revokes every grant and removes every code with the sessions; a reopened state keeps the grants", async () => {
	const dir = mkdtempSync(join(tmpdir(), "spaces-files-mcp-"));
	try {
		let s = await DeploymentState.open({ dir });
		const st = s.mcpStore();
		const g = await st.grantCreate(grant("rt0"));
		assert.equal(await st.codeCreate({ kind: "code", hash: hashValue("c1"), clientId: "c", expires: T0 + 60_000 }), true);
		s.close();
		s = await DeploymentState.open({ dir });
		const again = s.mcpStore();
		assert.deepEqual(await again.grantGet(g.id), g, "kept across a restart");
		s.advanceEpoch();
		const after = await again.grantGet(g.id);
		assert.equal(after?.status, "revoked");
		assert.equal(after?.revokeReason, "restore");
		assert.equal(await again.codeGet("code", hashValue("c1"), T0), null);
		assert.deepEqual(await again.grantsList({ person: "acme/lea" }), []);
		s.close();
	} finally { rmSync(dir, { recursive: true, force: true }); }
});

test("the standby gets the MCP changes as transactions of the state", async () => {
	const units: number[] = [];
	const replica = { seed: () => {}, accept: (u: { n: number; changeset: Uint8Array }) => { units.push(u.changeset.length); } };
	const dir = mkdtempSync(join(tmpdir(), "spaces-files-mcp-"));
	try {
		const s = await DeploymentState.open({ dir, replica: replica as never });
		const before = units.length;
		const g = await s.mcpStore().grantCreate(grant("rt0"));
		await s.mcpStore().grantRevoke(g.id, "person", T0);
		assert.equal(units.length - before, 2, "one transaction each");
		assert.ok(units.slice(before).every((n) => n > 0), "each with a changeset");
		s.close();
	} finally { rmSync(dir, { recursive: true, force: true }); }
});
