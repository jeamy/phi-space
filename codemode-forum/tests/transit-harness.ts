// A local FORUM and FILES for an outside MCP client, as transitsieve's batch orchestrator needs them (its implementation
// plan, T8: "one batch end to end against a local FORUM, with FORUM's fake models"). Not part of the suite; transitsieve's
// tests/test_batch_live.py starts it:
//
//   node --experimental-strip-types tests/transit-harness.ts            (from codemode-forum/)
//
// It starts FORUM's processes with the fake models (the room's name picks the scenario `transit` of tests/fakes.ts), its
// web part on http://localhost:4100 (the origin FORUM's tests sign in at, so that port must be free) with MCP open to
// clients that register themselves, and FILES as spaces-files/tests/support/mcp-host-fixture.ts (its MCP endpoint over
// HTTPS, its agent socket for FORUM's sources process). The person `lea` signs in at both through development IdPs, adds
// her own access through the fake provider with the fake models, creates the room and links it to the workspace
// `transit` (read folder `input`, project folder `output`): the owner's steps on the page, done here as her browser.
//
// It prints one JSON line when ready: the two MCP endpoints, the CA file of FILES' certificate, the room, workspace and
// folders, the models, and `approve`: a URL on 127.0.0.1 that takes a client's authorization URL (`?url=…`) and answers
// `{location}`, the redirect with the code, after lea's sign-in and consent (FORUM: write access, a daily cap of $5;
// FILES: the workspace transit). It runs until stdin closes.
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import http from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { loginConfig } from "../server/auth.ts";
import { startServer, startStack } from "./stack.ts";
import { startDevIdp } from "./support/dev-idp.ts";
import { Browser, ORIGIN } from "./support/browser.ts";

const FIXTURE = fileURLToPath(new URL("../../spaces-files/tests/support/mcp-host-fixture.ts", import.meta.url));
const MODELS = ["fake/alpha", "fake/beta", "fake/gamma"];
const ROOM = `transit-${process.pid}`;
const dir = mkdtempSync(join(tmpdir(), "transit-harness-"));
const until = async <T>(what: string, fn: () => Promise<T | undefined | null | false>, ms = 60_000): Promise<T> => {
	for (const end = Date.now() + ms; ;) {
		const v = await fn();
		if (v) return v;
		if (Date.now() > end) throw new Error(`waited in vain for ${what}`);
		await new Promise((r) => setTimeout(r, 200));
	}
};

// FILES
const child = spawn(process.execPath, ["--no-warnings", "--experimental-strip-types", FIXTURE, join(dir, "agent.sock"), join(dir, "files-ca.pem")], { stdio: ["pipe", "pipe", "inherit"] });
const lines = createInterface({ input: child.stdout! })[Symbol.asyncIterator]();
const files = JSON.parse(String((await lines.next()).value)) as { ready: boolean; origin: string; ca: string };
let chain: Promise<unknown> = Promise.resolve();
const filesCmd = (c: Record<string, unknown>): Promise<any> => {
	const next = chain.then(async () => {
		child.stdin!.write(JSON.stringify(c) + "\n");
		const r = JSON.parse(String((await lines.next()).value));
		if (!r.ok) throw new Error(`FILES ${c.op}: ${r.message}`);
		return r.value;
	});
	chain = next.catch(() => {});
	return next;
};

// FORUM
const stack = await startStack({ dbPath: join(dir, "space.sqlite"), model: false, agents: true });
await stack.checker();
await stack.model({ fakes: MODELS, providers: true, authFile: join(dir, "auth", "credentials.json"), env: { FORUM_LLM: "1", FORUM_MODELS: "" } });
await stack.sources({ env: { FORUM_FILES_SOCKET: join(dir, "agent.sock"), FORUM_FILES_TENANT: "acme", FORUM_FILES_HOST: "forum-host" } });
const idp = await startDevIdp({ clients: [{ clientId: "forum-harness", clientSecret: "s3cret", redirectUris: [`${ORIGIN}/auth/callback`] }] });
const srv = await startServer({
	stack, port: Number(new URL(ORIGIN).port),
	login: loginConfig({ FORUM_LOGIN: "oidc", FORUM_PUBLIC_ORIGIN: ORIGIN, FORUM_OIDC_ISSUER: idp.issuer, FORUM_OIDC_CLIENT_ID: "forum-harness", FORUM_OIDC_CLIENT_SECRET: "s3cret", FORUM_ADMINS: "" }),
	mcp: { secret: randomBytes(32), maxCapUsd: 20, otherCimdClients: true, dcr: true },
} as Parameters<typeof startServer>[0]);

// lea at FORUM: signed in, her own access with the fake models, the room linked to FILES
const lea = new Browser(srv.url);
await lea.signIn(idp, "lea");
const procId = await until("a model process", async () => (await lea.request("GET", "/api/me/access")).json.procs[0]?.procId as string | undefined);
const job = await lea.post("/api/me/access/job", { procId, provider: "fake", kind: "login" });
const q = await until("the key's question", async () => ((await lea.request("GET", "/api/me/access")).json.logins as any[]).find((l) => l.loginId === job.json.jobId)?.prompts?.find((p: any) => p.prompt));
await lea.post("/api/me/access/answer", { loginId: job.json.jobId, promptId: q.promptId, value: "sk-fake-lea" });
await until("lea's models", async () => { const v = (await lea.request("GET", "/api/me/access")).json; return MODELS.every((l) => v.models?.some((m: { label: string }) => m.label === l)); });
await lea.post("/api/me/access/models", { models: MODELS });
const created = await lea.post("/api/rooms", { room: ROOM });
if (created.status !== 200) throw new Error(`room: ${created.status} ${created.body}`);
const agent = await until("the sources process to offer FILES", async () => { const r = (await lea.request("GET", `/api/rooms/${ROOM}/link`)).json; return r?.files ? (r.agent as string) : null; });
await filesCmd({ op: "agent", id: agent });
const linked = await lea.post(`/api/rooms/${ROOM}/link`, { action: "link", read: { workspace: "transit", path: "input" }, project: { workspace: "transit", path: "output" } });
if (linked.status !== 200) throw new Error(`link: ${linked.status} ${linked.body}`);

// lea's browser for a client's authorization URL at FORUM
/** A form posted with the browser's cookies (its request sends JSON). */
function postForm(b: Browser, path: string, body: string): Promise<{ status: number; headers: http.IncomingHttpHeaders; body: string }> {
	const u = new URL(path, b.base);
	const headers: Record<string, string> = { origin: ORIGIN, "content-type": "application/x-www-form-urlencoded", ...(b.jar.size ? { cookie: [...b.jar].map(([k, v]) => `${k}=${v}`).join("; ") } : {}) };
	return new Promise((ok, fail) => {
		const req = http.request(u, { method: "POST", headers }, (res) => { let s = ""; res.on("data", (c) => (s += c)); res.on("end", () => ok({ status: res.statusCode ?? 0, headers: res.headers, body: s })); });
		req.on("error", fail);
		req.end(body);
	});
}
async function approveForum(url: string): Promise<string> {
	const u = new URL(url);
	const b = new Browser(srv.url);
	const a = await b.request("GET", u.pathname + u.search, { origin: null });
	if (a.status !== 302) throw new Error(`authorize answered ${a.status}: ${a.body.slice(0, 300)}`);
	const login = await b.request("GET", String(a.headers.location), { origin: null });
	const cb = new URL(await idp.authorize(new URL(String(login.headers.location)).searchParams, "lea"));
	const signed = await b.request("GET", cb.pathname + cb.search, { origin: null });
	const next = /url=([^"]+)"/.exec(signed.body)?.[1]?.replace(/&#47;/g, "/");
	if (!next) throw new Error(`no resume after the sign-in: ${signed.status}`);
	const page = await b.request("GET", next, { origin: null });
	if (page.status === 302) return String(page.headers.location);
	const csrf = /name="csrf" value="([^"]+)"/.exec(page.body)?.[1];
	if (!csrf) throw new Error(`no consent page: ${page.status} ${page.body.slice(0, 300)}`);
	const r = await postForm(b, `/oauth/consent/${next.split("/").pop()}`, new URLSearchParams({ csrf, access: "write", cap: "5", decision: "allow" }).toString());
	if (r.status !== 302) throw new Error(`the consent was refused: ${r.status} ${r.body.slice(0, 300)}`);
	return String(r.headers.location);
}

const approver = http.createServer(async (req, res) => {
	try {
		const url = new URL(req.url ?? "/", "http://127.0.0.1").searchParams.get("url") ?? "";
		const location = new URL(url).origin === files.origin ? await filesCmd({ op: "approve", url }) : await approveForum(url);
		res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ location }));
	} catch (e) {
		res.writeHead(500, { "content-type": "application/json" }).end(JSON.stringify({ error: String((e as Error)?.message ?? e) }));
	}
});
await new Promise<void>((r) => approver.listen(0, "127.0.0.1", r));
const port = (approver.address() as { port: number }).port;

process.stdout.write(JSON.stringify({
	ready: true, forum: `${ORIGIN}/api/mcp`, files: `${files.origin}/api/mcp`, filesCa: files.ca, room: ROOM, workspace: "transit",
	readFolder: "input", projectFolder: "output", models: MODELS, approve: `http://127.0.0.1:${port}/approve`,
}) + "\n");

for await (const _ of createInterface({ input: process.stdin })) { /* until stdin closes */ }
approver.close();
await srv.close();
await idp.close();
await stack.close();
child.stdin!.end();
await new Promise((r) => { child.once("exit", r); setTimeout(r, 3000); });
rmSync(dir, { recursive: true, force: true });
process.exit(0);
