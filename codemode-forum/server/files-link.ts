// The chat's link to FILES (docs/forum-chat-plan-2026-12-04.en.md, phase 2): FORUM's web process as an MCP client of
// FILES, one connection per person. FORUM names itself by a client metadata document of its own (CIMD,
// `/chat/files/client.json`), so FILES' consent page names FORUM by its host; the person signs in at FILES and chooses
// the folders there, in a window of its own (FILES' pages refuse to be framed). The code is exchanged here with PKCE
// and a state bound to the person and used once. Access and refresh token are kept sealed (AES-256-GCM under a key
// derived from FORUM_MCP_SECRET, which only the web process holds) in one `ChatFilesLink` per person, refreshed when
// they run out; a refresh FILES refuses (the person ended the connection there) removes the link.
// The tools are FILES' own (`tools/list`), called with the person's token: FILES checks every call as any client's.
//
//   FORUM_FILES_URL   FILES' origin, https (e.g. https://spaces-files.eibrain.org); unset: no link
import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes } from "node:crypto";
import { NO_WAIT, peek, type SpaceLike } from "phi-spaces";
import { PROTOCOL_2026 } from "phi-spaces/mcp";
import { rawSpace } from "./sealed-space.ts";

export const FILES_COOKIE = "forum_files_bind";
export const FILES_CONNECT = "/chat/files/connect", FILES_CALLBACK = "/chat/files/callback", FILES_CLIENT_DOC = "/chat/files/client.json";
const START_MS = 10 * 60_000, LINK_MS = 90 * 24 * 3600_000, TOOLS_MS = 5 * 60_000, CALL_MS = 60_000;
const SCOPE = "files:read files:write";

export type FilesTool = { name: string; title?: string; description: string; inputSchema: Record<string, unknown>; annotations?: { readOnlyHint?: boolean } };
export type FilesCallResult = { ok: boolean; text: string };
type Tokens = { access: string; refresh?: string; exp: number; scope: string };
type Link = { owner: string; sealed: string; files: string; ts: number };
type Start = { state: string; owner: string; verifier: string; bind: string; ts: number };

export class FilesLinkError extends Error {}

export type FilesLinkOptions = {
	/** FILES' origin */
	files: string;
	/** FORUM's public origin (its client document and redirect live there) */
	origin: string;
	space: SpaceLike;
	/** FORUM_MCP_SECRET */
	secret: Uint8Array;
	/** tests: the network to FILES */
	fetch?: typeof fetch;
	now?: () => number;
};

/** FORUM_FILES_URL, checked: an https origin (http only for a loopback host). */
export function filesUrlFromEnv(env: Record<string, string | undefined> = process.env): string | null {
	const raw = (env.FORUM_FILES_URL ?? "").trim().replace(/\/+$/, "");
	if (!raw) return null;
	let u: URL;
	try { u = new URL(raw); } catch { throw new Error(`FORUM_FILES_URL is not an address: ${raw}`); }
	const loop = ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname);
	if (u.protocol !== "https:" && !(loop && u.protocol === "http:")) throw new Error("FORUM_FILES_URL must be https");
	if (u.pathname !== "/" || u.search || u.hash) throw new Error("FORUM_FILES_URL is an origin, without a path");
	return u.origin;
}

export function filesLink(o: FilesLinkOptions) {
	const raw = rawSpace(o.space), now = o.now ?? Date.now, net = o.fetch ?? fetch;
	const key = Buffer.from(hkdfSync("sha256", o.secret, Buffer.alloc(0), "phi-spaces-forum files-link v1", 32));
	const clientId = `${o.origin}${FILES_CLIENT_DOC}`, redirect = `${o.origin}${FILES_CALLBACK}`;
	const seal = (t: Tokens, owner: string) => {
		const iv = randomBytes(12), c = createCipheriv("aes-256-gcm", key, iv);
		c.setAAD(Buffer.from(`files-link|${owner}|${o.files}`));
		const body = Buffer.concat([c.update(JSON.stringify(t)), c.final()]);
		return Buffer.concat([iv, c.getAuthTag(), body]).toString("base64");
	};
	const unseal = (s: string, owner: string): Tokens => {
		const b = Buffer.from(s, "base64"), d = createDecipheriv("aes-256-gcm", key, b.subarray(0, 12));
		d.setAAD(Buffer.from(`files-link|${owner}|${o.files}`));
		d.setAuthTag(b.subarray(12, 28));
		return JSON.parse(Buffer.concat([d.update(b.subarray(28)), d.final()]).toString()) as Tokens;
	};
	const linkOf = async (owner: string) => ((await peek(raw, { type: "ChatFilesLink", fields: { owner } }))?.fields as unknown as Link | undefined) ?? null;
	const pending = new Map<string, Promise<unknown>>();
	const ordered = async <T>(owner: string, f: () => Promise<T>): Promise<T> => {
		const previous = pending.get(owner) ?? Promise.resolve();
		const mine = previous.catch(() => {}).then(f);
		pending.set(owner, mine);
		try { return await mine; } finally { if (pending.get(owner) === mine) pending.delete(owner); }
	};
	// Replace precisely the encrypted record read by the caller. A delayed 401 cannot drop a newer login.
	const record = (owner: string, t: Tokens): Link => ({ owner, sealed: seal(t, owner), files: o.files, ts: now() });
	const replace = async (owner: string, old: Link | null, next?: Link, revoke = false) => {
		const tx = await raw.createTransaction(10_000);
		try {
			if (old && !(await raw.takeIfExists({ type: "ChatFilesLink", fields: { owner, sealed: old.sealed } }, 0, { txn: tx.id }))) {
				await raw.abort(tx.id);
				return false;
			}
			if (revoke && old && old.files === o.files) await raw.write({ type: "ChatFilesRevoke", fields: { ...old } }, tx.id, LINK_MS);
			if (next) await raw.write({ type: "ChatFilesLink", fields: { ...next } }, tx.id, LINK_MS, old ? {} : { unique: ["owner"] });
			await raw.commit(tx.id);
			tools.delete(owner);
			return true;
		} catch (e) { await raw.abort(tx.id).catch(() => {}); throw e; }
	};
	const form = async (path: string, body: Record<string, string>) => {
		const r = await net(`${o.files}${path}`, { method: "POST", redirect: "error", headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" }, body: new URLSearchParams(body).toString(), signal: AbortSignal.timeout(CALL_MS) });
		const json = (await r.json().catch(() => ({}))) as Record<string, unknown>;
		return { status: r.status, json };
	};
	const tokensFrom = (j: Record<string, unknown>, old?: Tokens): Tokens => {
		if (typeof j.access_token !== "string") throw new FilesLinkError("FILES gave no access token");
		return { access: j.access_token, ...(typeof j.refresh_token === "string" ? { refresh: j.refresh_token } : old?.refresh ? { refresh: old.refresh } : {}), exp: now() + Math.max(60, Number(j.expires_in ?? 600)) * 1000, scope: String(j.scope ?? old?.scope ?? "") };
	};
	/** The person's access token, refreshed when it runs out; null: no link (or FILES ended it). */
	const access = (owner: string) => ordered(owner, async () => {
		const l = await linkOf(owner);
		if (!l || l.files !== o.files) return null;
		let t: Tokens;
		try { t = unseal(l.sealed, owner); } catch { await replace(owner, l); return null; }
		if (t.exp - 30_000 > now()) return { token: t.access, link: l };
		if (!t.refresh) { await replace(owner, l); return null; }
		const r = await form("/oauth/token", { grant_type: "refresh_token", refresh_token: t.refresh, client_id: clientId });
		if (r.status === 400 && r.json.error === "invalid_grant") { await replace(owner, l); return null; } // the connection was ended at FILES
		if (r.status !== 200) throw new FilesLinkError(`FILES did not renew the connection (${r.status})`);
		const fresh = tokensFrom(r.json, t);
		const saved = record(owner, fresh);
		return await replace(owner, l, saved) ? { token: fresh.access, link: saved } : null;
	});
	let rpc = 0;
	const call = async (owner: string, method: string, params: Record<string, unknown>, name?: string): Promise<Record<string, unknown>> => {
		const token = await access(owner);
		if (!token) throw new FilesLinkError("FILES is not connected (or the connection was ended there): connect it again in the chat");
		const r = await net(`${o.files}/api/mcp`, {
			method: "POST", redirect: "error", signal: AbortSignal.timeout(CALL_MS),
			headers: { authorization: `Bearer ${token.token}`, "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": PROTOCOL_2026, "mcp-method": method, ...(name ? { "mcp-name": name } : {}) },
			body: JSON.stringify({ jsonrpc: "2.0", id: ++rpc, method, params: { ...params, _meta: { "io.modelcontextprotocol/protocolVersion": PROTOCOL_2026, "io.modelcontextprotocol/clientCapabilities": {} } } }),
		});
		if (r.status === 401) { await ordered(owner, () => replace(owner, token.link)); throw new FilesLinkError("FILES ended the connection: connect it again in the chat"); }
		const j = (await r.json().catch(() => null)) as { result?: Record<string, unknown>; error?: { message?: string } } | null;
		if (!j || j.error || !j.result) throw new FilesLinkError(`FILES refused the call: ${j?.error?.message ?? r.status}`);
		return j.result;
	};
	const tools = new Map<string, { at: number; list: FilesTool[] }>();

	// Keep failed revocations sealed across outages and restarts. Only this configured FILES origin receives them.
	let draining: Promise<void> | undefined;
	const drain = () => draining ??= (async () => {
		const rows = await raw.readAll({ type: "ChatFilesRevoke", fields: { files: o.files } });
		for (const row of rows) {
			const link = row.fields as unknown as Link;
			try {
				const t = unseal(link.sealed, link.owner);
				const r = await form("/oauth/revoke", { token: t.refresh ?? t.access, client_id: clientId });
				if (r.status === 200) await raw.takeIfExists({ type: "ChatFilesRevoke", fields: { owner: link.owner, sealed: link.sealed } }, 0);
			} catch { /* retry on the next sweep */ }
		}
	})().catch(() => {}).finally(() => { draining = undefined; });
	const sweep = setInterval(() => void drain(), 60_000);
	sweep.unref();
	void drain();

	return {
		files: o.files, clientId, redirect, close: () => clearInterval(sweep),
		/** FORUM's client metadata document. */
		clientDocument: () => ({ client_id: clientId, client_name: "FORUM chat", client_uri: o.origin, redirect_uris: [redirect], grant_types: ["authorization_code", "refresh_token"], response_types: ["code"], token_endpoint_auth_method: "none", scope: SCOPE }),
		/** Where the person's window goes to connect: FILES' authorize, with a state of theirs used once, and the binding
		 *  the window keeps as a cookie: the answer is taken only in the browser that began it (so nobody can have
		 *  somebody else's consent land in their own account). */
		async start(owner: string): Promise<{ location: string; binding: string }> {
			const state = randomBytes(18).toString("base64url"), verifier = randomBytes(32).toString("base64url"), binding = randomBytes(24).toString("base64url");
			await raw.write({ type: "ChatFilesStart", fields: { state, owner, verifier, bind: createHash("sha256").update(binding).digest("base64url"), ts: now() } satisfies Start as never }, null, START_MS);
			const q = new URLSearchParams({ response_type: "code", client_id: clientId, redirect_uri: redirect, code_challenge: createHash("sha256").update(verifier).digest("base64url"), code_challenge_method: "S256", state, resource: `${o.files}/api/mcp`, scope: SCOPE });
			return { location: `${o.files}/oauth/authorize?${q}`, binding };
		},
		/** FILES sent the window back: the code becomes the link of the person who began it (in this browser). */
		async finish(q: URLSearchParams, binding: string): Promise<string> {
			const state = q.get("state") ?? "";
			const started = state && await peek(raw, { type: "ChatFilesStart", fields: { state } });
			if (!started) throw new FilesLinkError("This connection request has expired");
			return ordered(String(started.fields.owner), async () => {
				const e = await raw.take({ type: "ChatFilesStart", fields: { state } }, NO_WAIT);
				const s = e?.fields as unknown as Start | undefined;
				const same = !!s && !!binding && createHash("sha256").update(binding).digest("base64url") === s.bind;
				if (!s || !same || now() - s.ts > START_MS) throw new FilesLinkError("This connection request has expired or was begun in another browser: start it again from the chat");
				const owner = s.owner;
				if (q.get("error")) throw new FilesLinkError(q.get("error") === "access_denied" ? "You declined the connection at FILES" : `FILES refused: ${q.get("error")}`);
				const iss = q.get("iss");
				if (iss !== null && iss !== o.files) throw new FilesLinkError("The answer did not come from FILES");
				const code = q.get("code");
				if (!code) throw new FilesLinkError("FILES sent no code");
				const r = await form("/oauth/token", { grant_type: "authorization_code", code, code_verifier: s.verifier, redirect_uri: redirect, client_id: clientId });
				if (r.status !== 200) throw new FilesLinkError(`FILES did not accept the code (${String(r.json.error ?? r.status)})`);
				if (!await replace(owner, await linkOf(owner), record(owner, tokensFrom(r.json)), true)) throw new FilesLinkError("Connection changed: start again");
				void drain();
				return owner;
			});
		},
		async linked(owner: string): Promise<boolean> { const l = await linkOf(owner); return !!l && l.files === o.files; },
		/** Ends the link here and at FILES. */
		async disconnect(owner: string): Promise<void> {
			await ordered(owner, async () => {
				while (await raw.takeIfExists({ type: "ChatFilesStart", fields: { owner } }, 0)) { /* cancel pending browser callbacks */ }
				const l = await linkOf(owner);
				if (l) await replace(owner, l, undefined, true);
			});
			await drain();
		},
		/** FILES' tools for this person (kept a few minutes); [] without a link. */
		async toolsOf(owner: string): Promise<FilesTool[]> {
			const had = tools.get(owner);
			if (had && now() - had.at < TOOLS_MS) return had.list;
			if (!(await linkOf(owner))) return [];
			const r = await call(owner, "tools/list", {});
			const list = (Array.isArray(r.tools) ? r.tools : []).filter((t: any) => typeof t?.name === "string" && /^files_[a-z_]{1,40}$/.test(t.name)) as FilesTool[];
			tools.set(owner, { at: now(), list });
			return list;
		},
		async callTool(owner: string, name: string, args: Record<string, unknown>): Promise<FilesCallResult> {
			const r = await call(owner, "tools/call", { name, arguments: args }, name);
			const text = (Array.isArray(r.content) ? r.content : []).map((c: any) => (c?.type === "text" ? String(c.text ?? "") : c?.type === "image" ? "(a picture)" : "")).join("\n");
			return { ok: r.isError !== true, text };
		},
	};
}
export type FilesLink = ReturnType<typeof filesLink>;
