// The operator's repair paths (code audit 2026-11-30, 2.2): a tenant closed for its security reserve is reopened, and
// the commits of unknown outcome are resolved, over the operator socket, each in the operator audit.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { socketTransport } from "phi-spaces";
import { OPERATOR_SOCKET, serveOperator } from "../server/operator.ts";
import { FilesService } from "../server/service.ts";

test("closed-tenants, reopen-tenant and resolve-outcomes over the operator socket", async () => {
	const dir = mkdtempSync(join(tmpdir(), "spaces-files-op-"));
	const stateDir = join(dir, "state");
	const svc = await FilesService.open({ dataDir: join(dir, "data"), stateDir, blobDir: join(dir, "blobs") });
	const server = await serveOperator(svc, stateDir);
	const t = socketTransport({ path: join(stateDir, OPERATOR_SOCKET) });
	const call = async (op: string, args: Record<string, unknown> = {}) => JSON.parse(await t.request(JSON.stringify({ op, args }))) as { ok: boolean; value?: unknown; error?: { message: string } };
	try {
		await svc.createTenant("acme", { actorId: "adm", homeName: "adm", issuer: "i", subject: "adm" });
		assert.deepEqual((await call("closedTenants")).value, []);
		const notClosed = await call("reopenTenant", { tenantId: "acme" });
		assert.equal(notClosed.ok, false);
		assert.match(notClosed.error!.message, /not closed/);
		svc.state.closeTenant("acme", "securityReserve", { revoke: "x" });
		svc.admission.suspend("acme", "securityReserve");
		assert.deepEqual((await call("closedTenants")).value, [{ tenantId: "acme", reason: "securityReserve", action: { revoke: "x" } }]);
		assert.deepEqual((await call("reopenTenant", { tenantId: "acme" })).value, { tenantId: "acme", reopened: true });
		assert.deepEqual(svc.state.closedTenants(), []);
		assert.equal((await svc.health()).status, "ok");
		assert.deepEqual((await call("resolveOutcomes")).value, { resolved: 0 });
		const ops = svc.state.operatorAuditRows().map((r) => r.operation);
		assert.ok(ops.includes("reopenTenant") && ops.includes("resolveOutcomes"), ops.join(","));
	} finally { t.close(); await server.close(); await svc.close(); rmSync(dir, { recursive: true, force: true }); }
});
