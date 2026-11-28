// spaces-files in memory with one agent socket (spaces-files/tests/support/agent-host-fixture.ts, started as a
// process), for the tests that link a room to it: `cmd` sends one fixture command and returns its answer, `must` the
// value of one that has to succeed, `env` the variables of a sources process that reaches it. With `net`, the fixture
// also serves its TLS listener under a certificate made here with openssl, and `netEnv` reaches it as the enrolled
// agent host `forum-net` (FORUM_FILES_NET; the key is enrolled by the test).
import assert from "node:assert/strict";
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { chmodSync, mkdtempSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";

const FIXTURE = fileURLToPath(new URL("../../../spaces-files/tests/support/agent-host-fixture.ts", import.meta.url));

export type FilesService = Awaited<ReturnType<typeof filesService>>;
export async function filesService(o: { net?: boolean } = {}) {
	const dir = mkdtempSync(join(tmpdir(), "ff-"));
	chmodSync(dir, 0o700);
	const socket = join(dir, "agent.sock");
	const tls = o.net ? [join(dir, "cert.pem"), join(dir, "key.pem")] : [];
	if (o.net) execFileSync("openssl", ["req", "-x509", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:P-256", "-nodes", "-keyout", "key.pem", "-out", "cert.pem",
		"-days", "2", "-subj", "/CN=localhost", "-addext", "subjectAltName=DNS:localhost,IP:127.0.0.1"], { cwd: dir, stdio: "ignore" });
	const child: ChildProcess = spawn(process.execPath, ["--no-warnings", "--experimental-strip-types", FIXTURE, socket, ...tls], { stdio: ["pipe", "pipe", "inherit"] });
	const lines = createInterface({ input: child.stdout! })[Symbol.asyncIterator]();
	const ready = JSON.parse(String((await lines.next()).value)) as { ready: boolean; net?: number };
	assert.equal(ready.ready, true);
	let chain = Promise.resolve() as Promise<unknown>;
	const cmd = (c: Record<string, unknown>): Promise<{ ok: boolean; value?: any; code?: string; message?: string }> => {
		const next = chain.then(async () => { child.stdin!.write(JSON.stringify(c) + "\n"); return JSON.parse(String((await lines.next()).value)); });
		chain = next.catch(() => {});
		return next as Promise<any>;
	};
	const must = async (c: Record<string, unknown>) => { const r = await cmd(c); assert.ok(r.ok, `${JSON.stringify(c)}: ${r.message}`); return r.value; };
	const netEnv: Record<string, string> = ready.net ? { FORUM_FILES_NET: `127.0.0.1:${ready.net}`, FORUM_FILES_TENANT: "acme", FORUM_FILES_HOST: "forum-net", FORUM_FILES_KEY: join(dir, "host.key"), FORUM_FILES_CA: tls[0], FORUM_FILES_SERVERNAME: "localhost" } : {};
	return { socket, cmd, must, netEnv, env: { FORUM_FILES_SOCKET: socket, FORUM_FILES_TENANT: "acme", FORUM_FILES_HOST: "forum-host" },
		async close() { child.stdin!.end(); await new Promise((r) => { child.once("exit", r); setTimeout(r, 3000); }); child.kill("SIGKILL"); await rm(dir, { recursive: true, force: true }); } };
}
