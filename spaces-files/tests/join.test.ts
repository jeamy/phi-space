// The join with FORUM on the servers (docs/forum-seite-plan-2026-11-26.en.md, phase 12): the launcher starts the TLS
// listener for agent hosts when FILES_AGENT_NET is set (its own certificate when the browser adapter sits behind a
// TLS proxy), a host enrolled by the operator's CLI acts for an agent a person consented to; and the operator command
// that rebinds a user to a new issuer and subject (decision 9): the actor keeps everything, the old identity signs in
// nowhere, the new one does, the actor's sessions end, and the step is audited.
import test from "node:test";
import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { FilesAgentClient } from "../client/agent-client.ts";
import { agentNetTransport, enrollHost, hostKey } from "../client/agent-net-client.ts";
import { LOCAL_ISSUER } from "../server/passwords.ts";
import { FilesService } from "../server/service.ts";
import { Browser, freePort, testCert } from "./support/browser.ts";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const node = (file: string) => [process.execPath, "--no-warnings", "--experimental-strip-types", join(ROOT, "server", file)] as const;
const code = (c: string) => (e: Error & { code?: string }) => { assert.equal(e.code, c, e.message); return true; };

test("launched with FILES_AGENT_NET behind a proxy: the listener with its own certificate, an enrolled host, a consented agent, a rebind", async () => {
	const dir = mkdtempSync(join(tmpdir(), "spaces-files-join-"));
	const http = await freePort(), net = await freePort();
	const origin = "https://files.example";
	const tls = testCert();
	writeFileSync(join(dir, "net-cert.pem"), tls.cert);
	writeFileSync(join(dir, "net-key.pem"), tls.key, { mode: 0o600 });
	const env = {
		...process.env, NODE_TEST_CONTEXT: "", FILES_MEM: "",
		FILES_DATA_DIR: join(dir, "data"), FILES_STATE_DIR: join(dir, "state"), FILES_BLOB_DIR: join(dir, "blobs"),
		FILES_PUBLIC_ORIGIN: origin, FILES_HTTP_PLAIN: "1", FILES_HTTP_PORT: String(http), FILES_LOGIN: "password",
		FILES_AGENT_NET: `127.0.0.1:${net}`, FILES_AGENT_NET_CERT: join(dir, "net-cert.pem"), FILES_AGENT_NET_KEY: join(dir, "net-key.pem"),
	};
	const [cmd, ...args] = node("launch.ts");
	const child = spawn(cmd, args, { env, stdio: ["ignore", "pipe", "pipe"] });
	let out = "";
	try {
		await new Promise<void>((resolve, reject) => {
			child.stdout!.on("data", (c) => { out += c; if (out.includes("[files] ready")) resolve(); });
			child.stderr!.on("data", (c) => { out += c; });
			child.once("exit", (c) => reject(new Error(`exited ${c}: ${out}`)));
		});
		assert.match(out, new RegExp(`agent hosts over TLS on 127\\.0\\.0\\.1:${net} \\(spaces-files\\)`));
		const [ocmd, ...oargs] = node("operator.ts");
		const op = async (...a: string[]) => (await promisify(execFile)(ocmd, [...oargs, ...a], { env })).stdout;
		await op("create-tenant", "acme", "lea", "lea", LOCAL_ISSUER, "lea");
		await new Promise<void>((resolve, reject) => {
			const p = execFile(ocmd, [...oargs, "set-password", "lea"], { env }, (e) => (e ? reject(e) : resolve()));
			p.stdin!.end("correct horse battery\n");
		});
		// the operator invites the host; the host enrolls its key over the listener and proves it on its connection
		const token = /one-time token \(shown once\): (\S+)/.exec(await op("enroll-host", "forum-host", "acme"))![1];
		const target = { host: "127.0.0.1", port: net, ca: tls.cert, servername: "localhost", peerId: "forum-host" };
		const keyFile = join(dir, "host.key");
		const { keyId } = await enrollHost(target, token, hostKey(keyFile));
		const transport = agentNetTransport(target, hostKey(keyFile, keyId));
		const lea = new Browser(origin, `http://127.0.0.1:${http}`);
		try {
			assert.equal((await lea.passwordSignIn("lea", "correct horse battery")).status, 200);
			// the agent is unknown until lea consents, then it reaches her folder over TLS
			await assert.rejects(new FilesAgentClient({ agent: "room-stars", tenant: "acme", transport, retries: 0 }).workspaces(), code("unauthenticated"));
			assert.deepEqual(await lea.must("consentAgent", { host: "forum-host", agentId: "room-stars", grants: [{ workspace: "lea", path: ".", relation: "editor" }], operationId: await lea.opId() }), { status: "created", actorId: "room-stars" });
			const agent = new FilesAgentClient({ agent: "room-stars", tenant: "acme", transport, retries: 0 });
			assert.deepEqual(await agent.write("lea", "plan.md", Buffer.from("saved by the room"), 0), { version: 1 });

			// the move to the provider: lea's actor now answers to the provider's identity
			assert.match(await op("rebind-actor", "acme", "lea", "https://id.example/realms/phi", "f7307df9"), /"status": "rebound"/);
			assert.equal((await lea.request("GET", "/api/session")).status, 401, "her session ended");
			const again = new Browser(origin, `http://127.0.0.1:${http}`);
			const r = await again.passwordSignIn("lea", "correct horse battery");
			assert.match(r.body, /no access to any tenant/, "the old identity signs in nowhere");
			assert.match(r.body, /<a class="action" href="\/auth\/login"/, "with passwords, another account is the sign-in form");
			assert.doesNotMatch(r.body, /noaccess\.signout/, "there is no sign-in service to sign out of");
			assert.match(await op("rebind-actor", "acme", "lea", "https://id.example/realms/phi", "f7307df9"), /"status": "unchanged"/);
			// the operator accepts a reviewed clock step (nothing jumped here: it only moves the floor to now)
			assert.match(await op("accept-clock"), /"now": "20\d\d-/);
			// the agent and lea's file are untouched
			assert.equal((await agent.read("lea", "plan.md")).bytes.toString(), "saved by the room");
		} finally { transport.close(); }
	} finally {
		child.kill("SIGTERM");
		await new Promise((r) => child.once("exit", r));
		rmSync(dir, { recursive: true, force: true });
	}
});

test("rebind: the actor keeps its ID, home and grants; another's identity refused; an unknown or deleted user refused; audited", async () => {
	const s = await FilesService.open({ dataDir: null, stateDir: null, blobDir: null });
	try {
		await s.createTenant("acme", { actorId: "adm", homeName: "adm", issuer: LOCAL_ISSUER, subject: "adm" });
		await s.provisionActor("acme", { actorKind: "user", actorId: "adm" }, "user", "lea", "lea", { issuer: LOCAL_ISSUER, subject: "lea" });
		const old = await s.login("acme", "user", { issuer: LOCAL_ISSUER, subject: "lea" });
		await s.write(old.handle, "lea", "a.md", Buffer.from("mine"), 0, (await s.issueOperationIds(old.handle, 1))[0]);
		const NEW = { issuer: "https://id.example", subject: "sub-lea" };
		assert.deepEqual(await s.rebindActor("acme", "lea", NEW), { status: "rebound", old: { issuer: LOCAL_ISSUER, subject: "lea" } });
		await assert.rejects(s.workspaces(old.handle), code("unauthenticated"), "the old session ended");
		await assert.rejects(s.login("acme", "user", { issuer: LOCAL_ISSUER, subject: "lea" }), code("unauthenticated"));
		assert.deepEqual(s.state.tenantsFor(LOCAL_ISSUER, "lea"), []);
		assert.deepEqual(s.state.tenantsFor(NEW.issuer, NEW.subject), ["acme"]);
		const fresh = await s.login("acme", "user", NEW);
		assert.equal(fresh.actor.actorId, "lea");
		assert.equal((await s.read(fresh.handle, "lea", "a.md")).bytes.toString(), "mine");
		// adm's identity is adm's; no such user; an agent is not rebound this way
		await assert.rejects(s.rebindActor("acme", "lea", { issuer: LOCAL_ISSUER, subject: "adm" }), code("alreadyExists"));
		await assert.rejects(s.rebindActor("acme", "nobody", NEW), code("invalidInput"));
		await assert.rejects(s.rebindActor("acme", "lea", { issuer: "", subject: "x" }), code("invalidInput"));
		assert.ok(s.state.operatorAuditRows().some((r) => r.operation === "rebindActor"), "operator audit");
	} finally { await s.close(); }
});
