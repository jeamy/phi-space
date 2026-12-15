// A spaces-files service in memory with both doors an outside MCP client and an agent host need, for a test of a
// project that writes files over FILES' MCP endpoint while FORUM reads the same folders through its agent socket
// (codemode-forum/tests/transit-harness.ts starts this file as a process; transitsieve's batch test, T8). The tenant
// `acme` has the administrator `adm` and the person `lea`; `lea` owns the workspace `transit` with the folders `input`
// and `output`. The agent socket stands for the host peer `forum-host`; the HTTPS server serves the MCP endpoint with
// clients that register themselves (DCR), signed in through a development IdP of its own.
//
//   node --experimental-strip-types tests/support/mcp-host-fixture.ts <socket path> <cert file to write>
//
// It prints `{"ready":true,"origin":…,"ca":…}` once both listen, then answers one JSON line on stdin with one JSON line
// on stdout (`{ok, value}` or `{ok:false, message}`):
//   {op:"agent", id}        register an agent of forum-host with editor on the workspace transit
//   {op:"approve", url}     lea's browser on a client's authorization URL: the sign-in, the consent with the workspace
//                           transit and write access; the value is the redirect location (the code for the client)
//   {op:"list", path}       what lea sees in a folder of transit: [{name, kind}]
import { writeFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { FilesService } from "../../server/service.ts";
import { serveAgentSocket } from "../../server/agent-socket.ts";
import { serveHttp } from "../../server/http.ts";
import { startDevIdp } from "../../server/dev-idp.ts";
import { OidcClient } from "../../server/oidc.ts";
import { Browser, freePort, testCert } from "./browser.ts";

const [socketPath, certFile] = process.argv.slice(2);
if (!socketPath || !certFile) { console.error("usage: mcp-host-fixture.ts <socket path> <cert file>"); process.exit(2); }
const HOST = "forum-host", TENANT = "acme", WS = "transit";

const port = await freePort();
const origin = `https://localhost:${port}`;
const idp = await startDevIdp({ clients: [{ clientId: "files-harness", redirectUris: [`${origin}/auth/callback`] }] });
const iss = idp.issuer;
const svc = await FilesService.open({ dataDir: null, stateDir: null, blobDir: null });
await svc.createTenant(TENANT, { actorId: "adm", homeName: "adm", issuer: iss, subject: "adm" });
const ADM = { actorKind: "user" as const, actorId: "adm" };
await svc.provisionActor(TENANT, ADM, "user", "lea", "lea", { issuer: iss, subject: "lea" });
const login = async (s: string) => (await svc.login(TENANT, "user", { issuer: iss, subject: s })).handle;
const adm = await login("adm"), lea = await login("lea");
const id = async (h: string) => (await svc.issueOperationIds(h, 1))[0]!;
await svc.createWorkspace(adm, WS, { kind: "user", id: "lea" }, await id(adm));
await svc.mkdir(lea, WS, "input", await id(lea));
await svc.mkdir(lea, WS, "output", await id(lea));
await svc.rebuildLoginIndex();
const agents = await serveAgentSocket(svc, { path: socketPath, hostPeerId: HOST, tenantId: TENANT });
const oidc = new OidcClient({ issuer: iss, clientId: "files-harness", redirectUri: `${origin}/auth/callback` });
const tls = testCert();
writeFileSync(certFile, tls.cert);
const http = await serveHttp(svc, { listen: { host: "127.0.0.1", port }, tls, origin, oidc, mcp: { dcr: true } });

const FORM = { "content-type": "application/x-www-form-urlencoded" };
/** lea's browser from a client's authorization URL to the redirect that carries the code. */
async function approve(url: string): Promise<string> {
	const u = new URL(url);
	if (u.origin !== origin) throw new Error(`not this server's authorization URL: ${u.origin}`);
	const b = new Browser(origin);
	const a = await b.request("GET", u.pathname + u.search);
	if (a.status !== 302) throw new Error(`authorize answered ${a.status}: ${a.body.slice(0, 300)}`);
	const toIdp = await b.request("GET", String(a.headers.location));
	const cb = new URL(await idp.authorize(new URL(String(toIdp.headers.location)).searchParams, "lea"));
	const signed = await b.request("GET", cb.pathname + cb.search);
	const next = /url=([^"]+)"/.exec(signed.body)?.[1]?.replace(/&#47;/g, "/");
	if (!next) throw new Error(`no resume after the sign-in: ${signed.status} ${signed.body.slice(0, 300)}`);
	const page = await b.request("GET", next);
	if (page.status === 302) return String(page.headers.location); // an existing connection covers it
	const csrf = /name="csrf" value="([^"]+)"/.exec(page.body)?.[1];
	if (!csrf) throw new Error(`no consent page: ${page.status} ${page.body.slice(0, 300)}`);
	const body = new URLSearchParams({ csrf, folder: WS, access: "write", decision: "allow" }).toString();
	const r = await b.request("POST", `/oauth/consent/${next.split("/").pop()}`, { body, headers: FORM });
	if (r.status !== 302) throw new Error(`the consent was refused: ${r.status} ${r.body.slice(0, 300)}`);
	return String(r.headers.location);
}

type Cmd = { op: string; id?: string; url?: string; path?: string };
async function run(c: Cmd): Promise<unknown> {
	switch (c.op) {
		case "agent": {
			await svc.provisionActor(TENANT, ADM, "agent", c.id!, c.id!, { enrolledHostPeerId: HOST, agentId: c.id! });
			return (svc as any).grant(lea, WS, ".", "editor", { kind: "agent", id: c.id! }, await id(lea));
		}
		case "approve": return approve(c.url!);
		case "list": return (await svc.list(lea, WS, c.path ?? ".")).map((e: { name: string; kind: string }) => ({ name: e.name, kind: e.kind }));
		default: throw new Error(`unknown op ${c.op}`);
	}
}

process.stdout.write(JSON.stringify({ ready: true, origin, ca: certFile }) + "\n");
for await (const line of createInterface({ input: process.stdin })) {
	if (!line.trim()) continue;
	try { process.stdout.write(JSON.stringify({ ok: true, value: (await run(JSON.parse(line) as Cmd)) ?? null }) + "\n"); }
	catch (e) { process.stdout.write(JSON.stringify({ ok: false, message: String((e as Error)?.message ?? e) }) + "\n"); }
}
await http.close();
await agents.close();
await idp.close();
await svc.close();
process.exit(0);
