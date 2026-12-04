// Starts the filesystem service (docs/zanzibar-agent-filesystem-plan.en.md): the store with its owner lock, the
// reaper, admission, the deployment state, and the adapters: the browser and admin adapter over HTTPS, one agent
// socket per configured host peer and tenant, and the host operator's local socket.
//
//   FILES_DATA_DIR=…/data   (default: spaces-files/.local/data; created with mode 700, refused if others can reach it)
//   FILES_STATE_DIR=…/state (default: spaces-files/.local/state; the deployment state, never inside the data directory)
//   FILES_BLOB_DIR=…/blobs  (default: spaces-files/.local/blobs; the sealed file contents, apart from both)
//   FILES_MEM=1             in memory, throwaway (no operator socket)
//   FILES_LIMITS=…/limits.json  overrides of the filesystem limits (server/limits.ts), checked on start
//   FILES_UPKEEP_MS         how often each tenant's upkeep runs (default 600000; 0 turns it off)
//   FILES_TIME_KEEP_MS      how often the running service persists its time floor (default 3600000; 0: only at start and close)
//   FILES_MOUNTS=…/mounts.json  read-only directory mounts, each the workspace @<name> (server/mounts.ts)
//   FILES_SPACE_SERVER      the Space process (server/store.ts): unset or `ts` runs server/space-host.ts, a path names a
//                           binary with its command line (the Rust one), `inprocess` keeps the store in this process;
//                           its socket is space.sock in the data directory. When it ends, this process ends too (exit
//                           1), so the supervisor restarts both.
//   FILES_STANDBY           `host:port` of the standby (server/standby-host.ts on another machine): every change of the
//                           deployment state and every blob reaches it before it is answered (section 6.7), over mutual
//                           TLS with FILES_STANDBY_CERT / _KEY (this service's client certificate) and FILES_STANDBY_CA
//                           (what signed the standby's); FILES_STANDBY_NAME the name its certificate carries (default:
//                           the host). An unreachable standby closes admission; the next start seeds it anew.
//
//   FILES_PUBLIC_ORIGIN     the browser's origin (default https://localhost:4200); FILES_HTTP_HOST (default 127.0.0.1)
//                           and FILES_HTTP_PORT (default: the origin's port) where it listens
//   FILES_LOGIN=password    sign-in with a username and password (server/passwords.ts, `operator set-password`)
//                           instead of the OpenID provider of FILES_OIDC_*
//   FILES_HTTP_PLAIN=1      plain HTTP on the loopback address FILES_HTTP_HOST, behind a TLS proxy (nginx) that serves
//                           FILES_PUBLIC_ORIGIN; no certificate here
//   FILES_TLS_CERT / _KEY   PEM files (default .local/tls/cert.pem and key.pem, `npm run dev-cert`); without them the
//                           browser adapter stays off
//   FILES_OIDC_ISSUER, FILES_OIDC_CLIENT_ID, FILES_OIDC_CLIENT_SECRET, FILES_OIDC_CA (a PEM file)
//                           the identity provider; default the development IdP (`npm run dev-idp`, http://127.0.0.1:4201)
//   FILES_MCP=1             AI clients connect over MCP (server/mcp.ts; /api/mcp, /oauth/*): only with the provider,
//                           which must allow the scope offline_access for this client; `operator mcp on|off|read-only`
//                           switches it at run time. FILES_MCP_CLIENTS: the allowed CIMD addresses, comma-separated
//                           (default Claude and Claude Code); FILES_MCP_OPEN `cimd` allows every client with a metadata
//                           document of its own too, `dcr` also clients that register themselves (DCR)
//   FILES_CHAT_URL          FORUM's https origin: the page shows FORUM's chat in a panel on the left (a frame of
//                           FORUM's /embed/chat; FORUM_EMBED_ORIGINS there must name this origin)
//   FILES_AGENT_SOCKETS     `hostPeer@tenant=/path/to.sock;…`, one socket per enrolled agent host and tenant
//   FILES_AGENT_NET         `host:port`: agent hosts on other machines over TLS (server/agent-net.ts), with the
//                           certificate of FILES_AGENT_NET_CERT / _KEY (default FILES_TLS_CERT / _KEY; behind a TLS proxy
//                           the browser adapter has none, so the listener names its own); FILES_AGENT_NET_ID the service
//                           ID in each challenge (default "spaces-files"); hosts enroll with
//                           `operator enroll-host <peer> <tenant,…>`
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { SpaceServer } from "phi-spaces";
import { parseAgentSockets, serveAgentSocket } from "./agent-socket.ts";
import { ROOT, loadDotEnv } from "./env.ts";
import { serveHttp, type HttpServer } from "./http.ts";
import { parseListen, serveAgentNet, type AgentNetServer } from "./agent-net.ts";
import { OidcClient } from "./oidc.ts";
import { serveOperator } from "./operator.ts";
import { parseMounts } from "./mounts.ts";
import { parseLimits } from "./limits.ts";
import { FilesService } from "./service.ts";
import { netStandby } from "./standby-net.ts";
import { fileURLToPath } from "node:url";

loadDotEnv();
const env = process.env;
const mem = env.FILES_MEM === "1";
const dataDir = mem ? null : env.FILES_DATA_DIR || join(ROOT, ".local", "data");
const stateDir = mem ? null : env.FILES_STATE_DIR || join(ROOT, ".local", "state");
const blobDir = mem ? null : env.FILES_BLOB_DIR || join(ROOT, ".local", "blobs");

// The handlers come first: whoever reads the ready line may signal at once, before another statement of this file runs.
let service: FilesService | undefined;
const servers: Array<SpaceServer | HttpServer | AgentNetServer> = [];
let stopping = false;
const shutdown = async (code = 0) => {
	if (stopping) return;
	stopping = true;
	setTimeout(() => process.exit(code), 3000).unref();
	for (const s of servers) await s.close().catch(() => {});
	await service?.close().catch(() => {});
	process.exit(code);
};
process.on("SIGINT", () => void shutdown());
process.on("SIGTERM", () => void shutdown());

const notes: string[] = [];
try {
	const limits = env.FILES_LIMITS ? parseLimits(readFileSync(env.FILES_LIMITS, "utf8"), env.FILES_LIMITS) : undefined;
	const mounts = env.FILES_MOUNTS ? parseMounts(readFileSync(env.FILES_MOUNTS, "utf8"), env.FILES_MOUNTS) : undefined;
	const space = env.FILES_SPACE_SERVER || "";
	const spaceProcess = space === "inprocess" ? null
		: space && space !== "ts" ? [space]
		: [process.execPath, "--no-warnings", "--experimental-strip-types", fileURLToPath(new URL("./space-host.ts", import.meta.url))];
	const need = (k: string) => { const v = env[k]; if (!v) throw new Error(`FILES_STANDBY needs ${k}`); return v; };
	const standby = env.FILES_STANDBY ? netStandby({
		...parseListen(env.FILES_STANDBY), servername: env.FILES_STANDBY_NAME || undefined,
		tls: { cert: readFileSync(need("FILES_STANDBY_CERT")), key: readFileSync(need("FILES_STANDBY_KEY")), ca: readFileSync(need("FILES_STANDBY_CA")) },
	}) : undefined;
	service = await FilesService.open({ dataDir, stateDir, blobDir, limits, mounts, spaceProcess, standby, onSpaceLost: () => void shutdown(1) });
	notes.push(`tenant Spaces ${service.store.where === "in-process" ? "in this process" : `in the Space process ${service.store.pid} at ${service.store.where}`}`);
	for (const name of mounts?.keys() ?? []) notes.push(`mount @${name}`);
	if (stateDir) { servers.push(await serveOperator(service, stateDir)); notes.push(`operator ${join(stateDir, "operator.sock")}`); }
	for (const a of parseAgentSockets(env.FILES_AGENT_SOCKETS ?? "")) { servers.push(await serveAgentSocket(service, a)); notes.push(`agents of ${a.hostPeerId} in ${a.tenantId} at ${a.path}`); }
	const origin = env.FILES_PUBLIC_ORIGIN || "https://localhost:4200";
	const cert = env.FILES_TLS_CERT || join(ROOT, ".local", "tls", "cert.pem");
	const key = env.FILES_TLS_KEY || join(ROOT, ".local", "tls", "key.pem");
	if (env.FILES_AGENT_NET) {
		const at = parseListen(env.FILES_AGENT_NET);
		const netCert = env.FILES_AGENT_NET_CERT || cert, netKey = env.FILES_AGENT_NET_KEY || key;
		const net = await serveAgentNet(service, { ...at, cert: readFileSync(netCert), key: readFileSync(netKey), gateHostId: env.FILES_AGENT_NET_ID || undefined });
		servers.push(net);
		notes.push(`agent hosts over TLS on ${at.host}:${net.address().port} (${env.FILES_AGENT_NET_ID || "spaces-files"})`);
	}
	const plain = env.FILES_HTTP_PLAIN === "1", password = env.FILES_LOGIN === "password";
	if (plain || (existsSync(cert) && existsSync(key))) {
		// the development IdP is the default only on this machine: a public origin names its provider (code audit 2.1 S9)
		if (!password && !env.FILES_OIDC_ISSUER && !["localhost", "127.0.0.1", "[::1]"].includes(new URL(origin).hostname))
			throw new Error(`FILES_OIDC_ISSUER is not set for the public origin ${origin}; the default is the development IdP on 127.0.0.1:4201`);
		const oidc = password ? undefined : new OidcClient({
			issuer: env.FILES_OIDC_ISSUER || "http://127.0.0.1:4201",
			clientId: env.FILES_OIDC_CLIENT_ID || "spaces-files-dev",
			clientSecret: env.FILES_OIDC_CLIENT_SECRET || undefined,
			redirectUri: `${new URL(origin).origin}/auth/callback`,
			ca: env.FILES_OIDC_CA ? readFileSync(env.FILES_OIDC_CA, "utf8") : undefined,
		});
		const port = Number(env.FILES_HTTP_PORT || new URL(origin).port || 443);
		const host = env.FILES_HTTP_HOST || "127.0.0.1";
		servers.push(await serveHttp(service, { listen: { host, port }, tls: plain ? undefined : { cert: readFileSync(cert), key: readFileSync(key) }, origin, oidc,
			...(env.FILES_CHAT_URL ? { chat: chatUrl(env.FILES_CHAT_URL) } : {}),
			...(env.FILES_MCP === "1" ? { mcp: { ...(env.FILES_MCP_CLIENTS ? { allowedClients: env.FILES_MCP_CLIENTS.split(",").map((c) => c.trim()).filter(Boolean) } : {}), ...mcpOpen(env.FILES_MCP_OPEN) } } : {}) }));
		notes.push(`browser ${origin} (${oidc ? `identity provider ${oidc.issuer}` : "username and password"}; ${plain ? `plain HTTP on ${host}:${port} behind a TLS proxy` : `HTTPS on ${host}:${port}`})`);
		if (env.FILES_MCP === "1") notes.push(`MCP ${origin}/api/mcp (${service.state.mcpMode()})`);
	} else notes.push(`browser off: no TLS certificate at ${cert} (npm run dev-cert)`);
} catch (e) {
	console.error(`[files] cannot start: ${(e as Error).message}`);
	for (const s of servers) await s.close().catch(() => {});
	await service?.close().catch(() => {});
	process.exit(1);
}
if (stopping) { await service.close(); process.exit(0); }
// keep the process (and the owner lock) alive until a signal, also when nothing listens
setInterval(() => {}, 1 << 30);
// upkeep (plan section 6.2): expired sessions, expired receipts, audit rows past their age and orphaned blobs, in bounded batches inside
// each tenant's queue; a busy or closed tenant is simply tried again next time
const upkeepMs = Number(env.FILES_UPKEEP_MS || 600_000);
if (upkeepMs > 0) setInterval(() => {
	// expired sessions of every tenant first: each sign-in without a logout left its row for good (code audit 2.1 S5)
	try { service!.state.pruneSessions(); } catch { /* tried again next time */ }
	void (async () => { for (const t of await service!.tenants()) await service!.maintainTenant(t).catch(() => {}); })().catch(() => {});
}, upkeepMs).unref();
// the time floor kept while the service runs (plan section 6.2): a restart after quiet days is no clock jump; only a
// step while it was down, or a jump while it runs, still waits for `operator accept-clock`
const keepMs = Number(env.FILES_TIME_KEEP_MS || 3_600_000);
service!.state.keepTime();
if (keepMs > 0) setInterval(() => { try { if (service!.state.keepTime() === null) console.error("[files] the clock jumped ahead; operator accept-clock after review"); } catch { /* tried again next time */ } }, keepMs).unref();
for (const n of notes) console.log(`[files] ${n}`);
// the tests wait for this line
console.log(`[files] ready (store ${service.storePath ?? "memory"})`);

/** FILES_CHAT_URL: FORUM's origin, whose chat the page shows in a panel (https). */
function chatUrl(v: string): string {
	const u = new URL(v.trim());
	if (u.protocol !== "https:" || u.pathname !== "/" || u.search) throw new Error(`FILES_CHAT_URL is FORUM's https origin, got ${v}`);
	return u.origin;
}

/** FILES_MCP_OPEN: `cimd` every client with a metadata document of its own as well, `dcr` also clients that register themselves. */
function mcpOpen(v: string | undefined): { otherCimdClients?: boolean; dcr?: boolean } {
	const open = (v ?? "").trim();
	if (open === "") return {};
	if (open !== "cimd" && open !== "dcr") throw new Error(`FILES_MCP_OPEN must be cimd, dcr or empty, got ${open}`);
	return { otherCimdClients: true, ...(open === "dcr" ? { dcr: true } : {}) };
}
