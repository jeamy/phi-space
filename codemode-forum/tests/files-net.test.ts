// The sources process as an agent host of spaces-files over TLS (server/files-net.ts; docs/forum-seite-plan-2026-11-26.en.md,
// phase 12), against a real spaces-files with its listener (spaces-files/tests/support/agent-host-fixture.ts): the host
// enrolls its key with the operator's one-time token through the CLI, keeps the key and its ID at mode 600; lea's
// consent (phase 11) makes the room's agent, and the room checks, links, copies and uploads over the one proven
// connection; a revocation refuses the next copy; and a host that is not enrolled says so instead of starting a connection.
import test from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import type { Snapshot } from "../server/hub.ts";
import type { PlanSource } from "../server/sources.ts";
import { startServer } from "./stack.ts";
import { filesService } from "./support/files-service.ts";

const BRIEF = "Plan an app that shows the starry sky at a time and place.";
const CLI = fileURLToPath(new URL("../server/files-net.ts", import.meta.url));
const room = (s: string) => `${s}-n${process.pid}-${Date.now() % 100000}`;
const post = async (url: string, path: string, body: unknown) => {
	const r = await fetch(url + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
	return { status: r.status, body: (await r.json()) as Record<string, any> };
};
const getJson = async (url: string, path: string) => (await (await fetch(url + path)).json()) as any;
async function until<T>(what: string, fn: () => Promise<T | null | undefined | false>, ms = 40_000): Promise<T> {
	for (const end = Date.now() + ms; ; ) {
		const v = await fn();
		if (v) return v;
		if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
		await new Promise((r) => setTimeout(r, 100));
	}
}

test("over TLS: enrolled by the CLI, consented by the owner, the room checks, links, copies, uploads, and a revocation ends it", async (t) => {
	const f = await filesService({ net: true });
	const srv = await startServer();
	t.after(async () => { await srv.close(); await f.close(); });
	const env = { ...process.env, ...f.netEnv, FORUM_TEST: "1" };

	// not enrolled yet: the room's check says so, no copy or upload is tried
	const early = await srv.stack.sources({ env: f.netEnv });
	const id = room("netlink"), agent = `room-${id}`;
	await until("the sources process to offer spaces-files", async () => (await getJson(srv.url, `/api/rooms/${id}/link`)).files);
	assert.deepEqual((await getJson(srv.url, `/api/rooms/${id}/link`)).files, { tenant: "acme", host: "forum-net" });
	assert.match((await post(srv.url, `/api/rooms/${id}/link`, { action: "check" })).body.error, /not enrolled yet/);
	await srv.stack.kill(early);

	const { token } = await f.must({ op: "invite" });
	const out = (await promisify(execFile)(process.execPath, ["--no-warnings", "--experimental-strip-types", CLI, "enroll", token], { env })).stdout;
	assert.match(out, /enrolled as forum-net, key \S+, tenants acme/);
	for (const file of [f.netEnv.FORUM_FILES_KEY, `${f.netEnv.FORUM_FILES_KEY}.id`]) assert.equal(statSync(file).mode & 0o777, 0o600, file);
	await assert.rejects(promisify(execFile)(process.execPath, ["--no-warnings", "--experimental-strip-types", CLI, "enroll", token], { env }), "a token is spent");

	await srv.stack.sources({ env: f.netEnv });
	assert.match((await post(srv.url, `/api/rooms/${id}/link`, { action: "check" })).body.error, /not registered in spaces-files.*\(unauthenticated\)/);
	await f.must({ op: "workspace", name: "ref" });
	await f.must({ op: "workspace", name: "sky" });
	await f.must({ op: "write", ws: "ref", path: "catalogue.csv", text: "id,name\nM31,Andromeda Galaxy\n" });
	await f.must({ op: "write", ws: "sky", path: "plan/needs.md", text: "# Needs\nEvery Messier object.\n" });
	// the owner's consent (phase 11) creates the agent with exactly these two grants
	assert.deepEqual(await f.must({ op: "consent", agent, grants: [{ workspace: "ref", path: ".", relation: "viewer" }, { workspace: "sky", path: ".", relation: "editor" }] }), { status: "created", actorId: agent });
	const folders = { read: { workspace: "ref" }, project: { workspace: "sky", path: "plan" } };
	const checked = await post(srv.url, `/api/rooms/${id}/link`, { action: "check", ...folders });
	assert.deepEqual(checked.body.check.workspaces, ["ref", "sky"]);
	assert.equal((await post(srv.url, `/api/rooms/${id}/link`, { action: "link", ...folders })).status, 200);
	assert.equal((await post(srv.url, `/api/rooms/${id}/task`, { brief: BRIEF, files: true })).status, 200);
	const block = ((await getJson(srv.url, `/api/rooms/${id}`)) as Snapshot).blocks[0]!;
	const src = block.sources[0] as PlanSource;
	assert.deepEqual([src.kind, src.files, src.tenant], ["files", 2, "acme"]);
	const up = await fetch(`${srv.url}/api/rooms/${id}/upload?id=netupload1&name=photo-notes.md`, { method: "POST", headers: { "content-type": "application/octet-stream" }, body: new TextEncoder().encode("seen from the balcony") });
	const upBody = (await up.json()) as any;
	assert.deepEqual(upBody.upload,  { workspace: "sky", path: "plan/material/photo-notes.md", version: 1, kind: "text", bytes: 21 }, JSON.stringify(upBody));
	assert.equal(Buffer.from((await f.must({ op: "read", ws: "sky", path: "plan/material/photo-notes.md" })).base64, "base64").toString(), "seen from the balcony");

	await f.must({ op: "revoke", ws: "ref", path: ".", relation: "viewer", agent });
	const after = await post(srv.url, `/api/rooms/${id}/task`, { brief: BRIEF, files: true });
	assert.equal(after.status, 400, JSON.stringify(after.body));
	assert.match(after.body.error, /ref.*cannot see it|notFound/);
});
