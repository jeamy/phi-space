// The sources process as an agent host of spaces-files on another machine (docs/forum-seite-plan-2026-11-26.en.md,
// phase 12): instead of a unix socket (FORUM_FILES_SOCKET) it reaches spaces-files' TLS listener (FILES_AGENT_NET)
// and proves the host key it enrolled; every room's agent rides on that one connection, each call naming the tenant.
//
//   FORUM_FILES_NET=host:port            spaces-files' listener for agent hosts
//   FORUM_FILES_HOST=forum-big           this host's peer ID, as the operator enrolled it (operator enroll-host)
//   FORUM_FILES_TENANT=acme              the tenant its rooms' agents act in
//   FORUM_FILES_KEY=/keys/host.key       the host key (Ed25519, PKCS#8 PEM, mode 600, made on first use); its key ID
//                                        beside it in <key>.id, written by the enrollment
//   FORUM_FILES_CA=/keys/files-ca.pem    the certificate (or CA) that signed spaces-files' listener
//   FORUM_FILES_SERVERNAME, FORUM_FILES_SERVICE_ID   the name the certificate carries (default: the host), the
//                                        service ID the challenge must name (default "spaces-files")
//
// Enrolling, once, with the operator's one-time token (it is shown once and lives five minutes):
//   node --experimental-strip-types server/files-net.ts enroll <token>
import "./env.ts";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { agentNetTransport, enrollHost, hostKey, type AgentNetTarget } from "./files-net-client.ts";

export type FilesTransport = { request(text: string): Promise<string>; close(): void };

const PEER = /^[A-Za-z0-9_.:-]{1,128}$/;

/** The target FORUM_FILES_* name, or null when FORUM_FILES_NET is unset. A setting that is there but wrong throws. */
export function netTarget(env: Readonly<Record<string, string | undefined>> = process.env): (Omit<AgentNetTarget, "ca"> & { keyFile: string; caFile: string; tenant: string }) | null {
	const spec = env.FORUM_FILES_NET ?? "";
	if (!spec) return null;
	const m = /^(\[[0-9a-fA-F:]+\]|[^:\s]+):(\d{1,5})$/.exec(spec.trim());
	if (!m) throw new Error(`FORUM_FILES_NET: "${spec}" is not host:port`);
	const need = (k: string) => { const v = env[k]; if (!v) throw new Error(`FORUM_FILES_NET needs ${k}`); return v; };
	const peerId = need("FORUM_FILES_HOST");
	if (!PEER.test(peerId)) throw new Error("FORUM_FILES_HOST must be 1 to 128 characters of A-Z a-z 0-9 _ . : -");
	const host = m[1].replace(/^\[|\]$/g, "");
	return {
		host, port: Number(m[2]), peerId, tenant: need("FORUM_FILES_TENANT"), keyFile: need("FORUM_FILES_KEY"),
		caFile: need("FORUM_FILES_CA"), servername: env.FORUM_FILES_SERVERNAME || host,
		...(env.FORUM_FILES_SERVICE_ID ? { gateHostId: env.FORUM_FILES_SERVICE_ID } : {}),
	};
}

/** The enrolled key's ID, kept beside the key; null before the enrollment. */
export const keyIdOf = (keyFile: string): string | null => (existsSync(`${keyFile}.id`) ? readFileSync(`${keyFile}.id`, "utf8").trim() || null : null);

/** The target with the certificate it trusts, read when it is used: a container may get the file after its start. */
const withCa = (t: NonNullable<ReturnType<typeof netTarget>>): AgentNetTarget => {
	if (!existsSync(t.caFile)) throw new Error(`the certificate spaces-files is trusted by, ${t.caFile}, is not there yet`);
	return { ...t, ca: readFileSync(t.caFile) };
};

/** One proven connection for all rooms' agents; a client's close() leaves it open. Throws before the enrollment. */
export function netTransport(t: NonNullable<ReturnType<typeof netTarget>>): FilesTransport {
	const keyId = keyIdOf(t.keyFile);
	if (!keyId) throw new Error(`the host key ${t.keyFile} is not enrolled yet: run server/files-net.ts enroll <token>`);
	return agentNetTransport(withCa(t), hostKey(t.keyFile, keyId));
}

/** Enrolls this host's key with the operator's token and keeps the key ID beside the key. */
export async function enroll(token: string, env: Readonly<Record<string, string | undefined>> = process.env): Promise<{ keyId: string; tenants: string[] }> {
	const t = netTarget(env);
	if (!t) throw new Error("FORUM_FILES_NET is not set");
	const r = await enrollHost(withCa(t), token, hostKey(t.keyFile));
	writeFileSync(`${t.keyFile}.id`, `${r.keyId}\n`, { mode: 0o600 });
	return r;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
	const [cmd, token] = process.argv.slice(2);
	if (cmd !== "enroll" || !token) { console.error("usage: files-net.ts enroll <token>"); process.exit(2); }
	try {
		const r = await enroll(token);
		console.log(`[files-net] enrolled as ${netTarget()!.peerId}, key ${r.keyId}, tenants ${r.tenants.join(", ") || "(none)"}`);
	} catch (e) { console.error(`[files-net] ${(e as Error).message}`); process.exit(1); }
}
