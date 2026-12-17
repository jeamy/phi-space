// codemode-forum, the web process: HTTP + WebSocket server around the Next.js app (the API and /ws are served here,
// pages by Next). It holds no data of its own: rooms and runs live in the shared space (space-host.ts), which it
// reaches over FORUM_SPACE; agents and models run in their own processes. `npm run dev` starts them all.
// Taken over from codemode-chat/server/index.ts.
// Run: node --experimental-strip-types codemode-forum/server/index.ts [--dev]
// Env (also read from codemode-forum/.env): PORT (4100), FORUM_BIND (127.0.0.1), FORUM_SPACE (unix:/tmp/codemode-forum-space.sock),
//      FORUM_HOST_NAME (name in the system bar),
//      FORUM_ADMIN_PASSWORD (the admin login; scripts may send it as the header x-admin-token; unset: no admin),
//      FORUM_REQ_PER_MIN (API requests and WebSocket connects per client IP and minute, default 300),
//      FORUM_TTL_HOURS (lifetime of a room's entries in hours, default 8760; 0 = for good),
//      FORUM_LOGIN=oidc with FORUM_PUBLIC_ORIGIN, FORUM_OIDC_*, FORUM_ADMINS (server/auth.ts): every API call and the
//      WebSocket need a signed-in person, a change also our origin and the session's CSRF token; the admin password is
//      then taken only from scripts (x-admin-token), administrators are named by identity.
import http from "node:http";
import https from "node:https";
import { readFileSync } from "node:fs";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { ROOT } from "./env.ts";
import { pathToFileURL } from "node:url";
import { peek } from "phi-spaces";
import { upgradeWebSocket } from "phi-spaces/ws";
import { Auth, SESSION_COOKIE, clear, cookie, cookieOf as cookieIn, loginConfig, page, type LoginConfig, type Who } from "./auth.ts";
import { people } from "./people.ts";
import { askGithub, beginGithub, finishGithub, GITHUB_COOKIE, githubState, START_MS } from "./github.ts";
import { blobDir, checkBlobDir, sweepBlobs } from "./blobs.ts";
import { ForumHub } from "./hub.ts";
import { accessOf, createRoom, enterRoom, MAX_ROOMS, may, roleIn, roomsOf, setRole } from "./rooms.ts";
import { FILES_CALLBACK, FILES_CLIENT_DOC, FILES_CONNECT, FILES_COOKIE, filesLink, filesUrlFromEnv } from "./files-link.ts";
import { ChatError, forumChat } from "./chat.ts";
import { forumMcp, isMcpPath, mcpFromEnv, type ForumMcpSetup } from "./mcp.ts";
import { announce, connectSpace, readExisting, takeAll } from "./space.ts";
import { addsAtMost, Storage } from "./storage.ts";
import { RoomKeeper, roomCryptOf, roomKeyOf, saveUserKey, userKeyOf } from "./room-keys.ts";
import { RoomLocked } from "./sealed-space.ts";
import { answerPrompt, askOwn, askProvider, cancelLogin, ownState, providerState } from "./providers.ts";
import { accessOfPerson, choose, modelsFor, payerOf } from "./payer.ts";
import { IMAGE_LIMITS } from "./images.ts";
import { researchAllowed, searchesPerDay } from "./research.ts";
import { UPLOAD } from "./files.ts";
import { ceilings, checkLimits, checkSets, effectiveLimits, readLimits, readSets, saveLimits, saveSets } from "./settings.ts";

/** The name a downloaded Markdown file gets: the one the page asks for, when it is a plain file name ending in .md, else
 *  plan-<block>.md. */
export const mdName = (asked: string | null, block: string) => (asked && /^[\p{L}\p{N}][\p{L}\p{N} ._-]{0,79}\.md$/u.test(asked) && !asked.includes("..") ? asked : `plan-${block}.md`).replace(/"/g, "");
/** Text for an HTML page. */
const escHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
/** A Content-Disposition for a download: an ASCII name for every browser, the full one (UTF-8) for those that read it. */
export const attachment = (name: string) => `attachment; filename="${name.normalize("NFKD").replace(/[^\x20-\x7e]/g, "").replace(/"/g, "") || "plan.md"}"; filename*=UTF-8''${encodeURIComponent(name)}`;
const ID = /^[a-zA-Z0-9._-]{1,48}$/;

/** Peers whose x-forwarded-for is believed besides the loopback: FORUM_PROXY_PEERS, exact addresses separated by commas.
 *  On big the page is published from a bridge network, so the reverse proxy's connections arrive from the network's
 *  gateway (docker/docker-compose.big.yml), never from the loopback. */
const PROXY_PEERS = new Set((process.env.FORUM_PROXY_PEERS ?? "").split(",").map((s) => s.trim()).filter(Boolean));

/** Whether `peer` is the reverse proxy in front: the loopback, or one of `proxyPeers`. */
export function isProxyPeer(peer: string, proxyPeers: ReadonlySet<string> = PROXY_PEERS): boolean {
	return /^(127\.|::1$|::ffff:127\.)/.test(peer) || proxyPeers.has(peer.replace(/^::ffff:(?=\d+\.\d+\.\d+\.\d+$)/i, ""));
}

/** The client address (its quota key, addressKey): behind the reverse proxy (isProxyPeer) the last x-forwarded-for hop, else the peer. */
export function clientIp(req: Pick<http.IncomingMessage, "socket" | "headers">, proxyPeers: ReadonlySet<string> = PROXY_PEERS): string {
	const peer = req.socket.remoteAddress ?? "local";
	const xff = req.headers["x-forwarded-for"];
	if (!isProxyPeer(peer, proxyPeers) || typeof xff !== "string" || !xff.trim()) return addressKey(peer);
	return addressKey(xff.split(",").at(-1)!.trim() || peer);
}

/** The key of a client address for the quotas: an IPv6 address by its /64 (one host usually holds a whole /64, so
 *  per address it could make up new clients at will), anything else as it is. */
export function addressKey(ip: string): string {
	if (!ip.includes(":") || /^::ffff:\d+\.\d+\.\d+\.\d+$/i.test(ip)) return ip;
	const [head, tail] = ip.split("%")[0]!.toLowerCase().split("::") as [string, string | undefined];
	const h = head ? head.split(":") : [], t = tail === undefined ? [] : tail ? tail.split(":") : [];
	const groups = tail === undefined ? h : [...h, ...Array<string>(Math.max(0, 8 - h.length - t.length)).fill("0"), ...t];
	if (groups.length !== 8 || !groups.every((g) => /^[0-9a-f]{1,4}$/.test(g))) return ip;
	return `${groups.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, "")).join(":")}::/64`;
}

/** At most `limit` hits per key in a sliding window. At most 4096 keys are tracked: when that many are live, the older
 *  half is forgotten (their counts start again), so a flood of new addresses never shuts out a new client. */
function quota(limit: number, windowMs = 60_000): (key: string) => boolean {
	const seen = new Map<string, { at: number; count: number }>();
	return (key) => {
		const now = Date.now();
		if (seen.size >= 4096) for (const [k, v] of seen) if (now - v.at >= windowMs) seen.delete(k);
		if (seen.size >= 4096 && !seen.has(key)) {
			const cut = [...seen.values()].map((v) => v.at).sort((a, b) => a - b)[seen.size >> 1]!;
			for (const [k, v] of seen) if (v.at <= cut) seen.delete(k);
			if (seen.size >= 4096) seen.clear();
		}
		let v = seen.get(key);
		if (!v || now - v.at >= windowMs) { v = { at: now, count: 0 }; seen.set(key, v); }
		return ++v.count <= limit;
	};
}

/** The admin password from .env. */
const adminSecret = (): string | undefined => process.env.FORUM_ADMIN_PASSWORD || undefined;

/** Constant-time check of a presented admin password; without a configured one nobody is admin. */
function tokenOk(got: unknown): boolean {
	const want = adminSecret();
	if (!want || typeof got !== "string") return false;
	const h = (v: string) => createHash("sha256").update(v).digest();
	return timingSafeEqual(h(want), h(got));
}

const ADMIN_COOKIE = "forum_admin";
const ADMIN_TTL_MS = 12 * 3600_000;
const cookieOf = (req: http.IncomingMessage, name: string): string | undefined => {
	for (const part of String(req.headers.cookie ?? "").split(";")) { const i = part.indexOf("="); if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim(); }
	return undefined;
};

/** `space`: the shared space (default FORUM_SPACE, else unix:/tmp/codemode-forum-space.sock). */
/** `login`: the sign-in (default FORUM_LOGIN from the environment; null: open, as for play on one machine). */
/** FORUM_EMBED_ORIGINS: the origins (https) that may frame the chat at /embed/chat, separated by spaces. */
export function embedOriginsFromEnv(env: Record<string, string | undefined> = process.env): string[] {
	return (env.FORUM_EMBED_ORIGINS ?? "").split(/\s+/).filter(Boolean).map((x) => {
		const u = new URL(x);
		if (u.origin !== x.replace(/\/+$/, "") || (u.protocol !== "https:" && u.hostname !== "localhost")) throw new Error(`FORUM_EMBED_ORIGINS: an https origin, got ${x}`);
		return u.origin;
	});
}

/** `mcp`: AI clients over MCP (default FORUM_MCP from the environment; only with a sign-in; mcp.ts). */
export async function startServer(o: { port?: number; bind?: string; space?: string; useNext?: boolean; dev?: boolean; login?: LoginConfig | null; mcp?: ForumMcpSetup | null; /** the chat's link to FILES (default FORUM_FILES_URL; tests: its network and FORUM's public origin) */ files?: { url: string; origin?: string; fetch?: typeof fetch } | null; /** who may frame /embed/chat (default FORUM_EMBED_ORIGINS) */ embedOrigins?: string[]; /** the sign-in's clock (tests) */ now?: () => number; /** PEM files; null: plain HTTP whatever the environment says */ tls?: { cert: string; key: string } | null } = {}) {
	const login = o.login === undefined ? loginConfig() : o.login;
	// the pictures' folder (blobs.ts), when set: it must take a file before the page takes a picture
	await checkBlobDir();
	const conn = connectSpace(o.space);
	const hub = new ForumHub(conn.space);
	const auth = login ? new Auth(login, conn.space, o.now) : null;
	const storage = new Storage(conn.space);
	const presence = announce(conn.space, "web");
	const mcpSetup = o.mcp === undefined ? mcpFromEnv() : o.mcp;
	if (mcpSetup && !auth) throw new Error("FORUM_MCP needs the sign-in (FORUM_LOGIN=oidc)");
	const mcp = mcpSetup && auth ? forumMcp({ ...mcpSetup, space: conn.space, hub, auth, storage }) : null;
	// the chat's link to FILES (files-link.ts): with a sign-in and FORUM_MCP_SECRET, whose key seals the tokens
	const filesSetup: { url: string; origin?: string; fetch?: typeof fetch } | null = o.files === undefined ? (() => { const url = filesUrlFromEnv(); return url ? { url } : null; })() : o.files;
	if (filesSetup && !(auth && mcpSetup)) throw new Error("FORUM_FILES_URL needs the sign-in and FORUM_MCP_SECRET");
	const files = filesSetup && auth && mcpSetup ? filesLink({ files: filesSetup.url, origin: filesSetup.origin ?? auth.config.origin, space: conn.space, secret: mcpSetup.secret, ...(filesSetup.fetch ? { fetch: filesSetup.fetch } : {}) }) : null;
	// who may show the chat in a frame of theirs (FILES' page): exact origins
	const embedOrigins = o.embedOrigins ?? embedOriginsFromEnv();
	// a person's chat with a model (chat.ts): only with a sign-in, on the person's own access
	const chat = auth ? forumChat({ space: conn.space, hub, auth, storage, files }) : null;
	// encrypted rooms (room-keys.ts): only with a sign-in, a room's key is a person's. Open while a page is connected or
	// a run is active (a ForumRun an agent holds counts as one)
	const keeper = auth ? new RoomKeeper(conn.space, async (room) => hub.watching(room) || !!(await readExisting(conn.space, { type: "ForumRun", fields: { session: room } }).catch(() => true))) : null;

	// the pictures' files no entry names, and plain ones beside sealed entries (blobs.ts), every hour
	const sweep = blobDir() ? setInterval(() => void sweepBlobs(conn.space).then((r) => { if (r.removed.length) console.log(`[forum] pictures: ${r.removed.length} files removed`); }, (e) => console.error("[forum] pictures sweep", (e as Error).message)), Number(process.env.FORUM_BLOB_SWEEP_MS || 3600_000)) : null;
	sweep?.unref?.();
	let nextHandler: ((req: http.IncomingMessage, res: http.ServerResponse) => Promise<void>) | null = null;
	let nextUpgrade: ((req: http.IncomingMessage, socket: any, head: Buffer) => void) | null = null;
	if (o.useNext) {
		const mod = await import("next");
		const app = ((mod as any).default ?? mod)({ dev: Boolean(o.dev), dir: ROOT });
		await app.prepare();
		nextHandler = app.getRequestHandler();
		if (typeof app.getUpgradeHandler === "function") nextUpgrade = app.getUpgradeHandler();
	}

	const allowed = quota(Number(process.env.FORUM_REQ_PER_MIN ?? 300));
	// admin sessions after a login with the password (HttpOnly cookie); a POST with the cookie must also carry the header
	// x-forum-admin (a cross-site form cannot set it), or the password itself as x-admin-token (scripts, tests). A session
	// is an AdminSession entry in the space (leased for its lifetime), so every web process knows it and a restart keeps
	// it; the entry holds the hash of the cookie, never the cookie itself
	const sessionKey = (sid: string) => createHash("sha256").update(sid).digest("hex");
	const loginTries = quota(10);
	const OWN_ACCESS = "Runs on this installation's models are for its administrators. Add model access of your own under Settings, My model access.";
	// FORUM_REGISTER=1: the provider lets anyone make an account (the realm's setting), and the sign-in page says so
	const registerOpen = () => process.env.FORUM_REGISTER === "1";
	const isAdmin = async (req: http.IncomingMessage, who?: Who | null): Promise<boolean> => {
		if (tokenOk(req.headers["x-admin-token"])) return true;
		// with a sign-in, administrators are named by identity; the password's browser session is not taken
		if (auth) return !!who?.admin;
		const sid = cookieOf(req, ADMIN_COOKIE);
		if (!sid || !/^[0-9a-f]{48}$/.test(sid)) return false;
		if (!(await peek(conn.space, { type: "AdminSession", fields: { key: sessionKey(sid) } }))) return false;
		return req.method === "GET" || req.headers["x-forum-admin"] === "1";
	};
	const json = (res: http.ServerResponse, status: number, body: unknown) => { res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }); res.end(JSON.stringify(body)); };
	const readBody = (req: http.IncomingMessage, max = 64_000) => new Promise<Record<string, any>>((ok, fail) => {
		let n = 0; const parts: Buffer[] = [];
		req.on("data", (c: Buffer) => { n += c.length; if (n > max) { fail(new Error("Body too large")); req.destroy(); } else parts.push(c); });
		req.on("end", () => { try { ok(parts.length ? JSON.parse(Buffer.concat(parts).toString("utf8")) : {}); } catch { fail(new Error("Invalid JSON")); } });
		req.on("error", fail);
	});

	/** A body of bytes (a picture), refused beyond `max`. */
	const readRaw = (req: http.IncomingMessage, max: number, what = `A picture has at most ${IMAGE_LIMITS.bytes / 1000} kB`) => new Promise<Buffer>((ok, fail) => {
		let n = 0; const parts: Buffer[] = [];
		// beyond the limit the rest is read and dropped, so the answer reaches the page (a cut connection would not); a
		// body far beyond it is cut
		req.on("data", (c: Buffer) => { n += c.length; if (n > 4 * max) req.destroy(); else if (n <= max) parts.push(c); });
		req.on("end", () => (n > max ? fail(new Error(`${what} (this one ${Math.ceil(n / 1000)} kB)`)) : ok(Buffer.concat(parts))));
		req.on("error", fail);
	});

	const MCP_BODY_MAX = 1024 * 1024;
	/** A node request as a web request (the body already read; null: none). */
	const toRequest = (req: http.IncomingMessage, body: Buffer | null): Request => {
		const headers = new Headers();
		for (const [k, v] of Object.entries(req.headers)) if (v !== undefined && !k.startsWith(":")) for (const x of ([] as string[]).concat(v)) headers.append(k, x);
		const method = req.method ?? "GET";
		return new Request(new URL(req.url ?? "/", auth?.origin ?? "http://localhost"), { method, headers, ...(body !== null && method !== "GET" && method !== "HEAD" ? { body: new Uint8Array(body) } : {}) });
	};
	/** A web response to the node one (its own content-security-policy replaces the one set for every answer). */
	const send = async (res: http.ServerResponse, r: Response): Promise<void> => {
		const headers: Record<string, string | string[]> = {};
		r.headers.forEach((v, k) => { if (k !== "set-cookie") headers[k] = v; });
		const cookies = r.headers.getSetCookie();
		if (cookies.length) headers["set-cookie"] = cookies;
		res.writeHead(r.status, headers);
		res.end(Buffer.from(await r.arrayBuffer()));
	};
	if (mcp && auth) auth.afterSignIn = (next, req, user, refreshToken) => mcp.afterSignIn(next, toRequest(req, null), user, refreshToken);

	const handle = async (req: http.IncomingMessage, res: http.ServerResponse) => {
		// what this request may add to a person's room stays reserved until it is done (storage.ts)
		const reserved: Array<() => void> = [];
		// on every answer (a route's own content-security-policy replaces this one): no framing, no plugins, no other
		// base URL, no sniffing, no full referrer to other sites
		// the chat alone (/embed/chat) may be framed by the origins of FORUM_EMBED_ORIGINS, and by nothing else
		const embed = embedOrigins.length > 0 && (req.url ?? "").split("?")[0] === "/embed/chat";
		res.setHeader("content-security-policy", `frame-ancestors ${embed ? embedOrigins.join(" ") : "'none'"}; object-src 'none'; base-uri 'self'`);
		if (!embed) res.setHeader("x-frame-options", "DENY");
		res.setHeader("x-content-type-options", "nosniff");
		res.setHeader("referrer-policy", "same-origin");
		try {
			const url = new URL(req.url ?? "/", "http://localhost");
			const p = url.pathname;
			if (p === "/healthz") return json(res, 200, { ok: true });
			// ---- AI clients over MCP (mcp.ts): before the address limit and the page's sign-in, a bearer token is checked
			// there and every connection has its own limit ----
			if (mcp && isMcpPath(p)) {
				const body = req.method === "GET" || req.method === "HEAD" ? null : await readRaw(req, MCP_BODY_MAX, "A request has at most 1 MB").catch(() => undefined);
				if (body === undefined) return json(res, 413, { error: "A request has at most 1 MB" });
				const r = await mcp.route(toRequest(req, body), cookieIn(req, SESSION_COOKIE) ?? null);
				if (r) return await send(res, r);
			}
			if (p.startsWith("/api/") && !allowed(clientIp(req))) return json(res, 429, { error: "Too many requests; retry in a minute" });
			// ---- the sign-in (server/auth.ts); without FORUM_LOGIN these routes do not exist ----
			if (auth && p === "/auth/login" && req.method === "GET") return await auth.begin(res, registerOpen() && url.searchParams.get("create") === "1", url.searchParams.get("next"));
			if (auth && p === "/auth/callback" && req.method === "GET") return await auth.complete(req, res, url);
			if (auth && p === "/auth/logout" && req.method === "POST") { const r = await auth.logout(req); res.writeHead(r.status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...r.headers }); return res.end(JSON.stringify(r.body)); }
			// ---- the chat's link to FILES (files-link.ts): FORUM's client document, begun in a window of its own, back
			// from FILES as a navigation that carries the binding cookie of the browser that began it ----
			if (files && p === FILES_CLIENT_DOC && req.method === "GET") { res.writeHead(200, { "content-type": "application/json; charset=utf-8", "cache-control": "public, max-age=300", "access-control-allow-origin": "*" }); return res.end(JSON.stringify(files.clientDocument())); }
			if (files && auth && p === FILES_CONNECT && req.method === "GET") {
				const me = await auth.who(req);
				if (!me) { res.writeHead(302, { location: `/auth/login?next=${encodeURIComponent(FILES_CONNECT)}`, "cache-control": "no-store" }); return res.end(); }
				const { location, binding } = await files.start(me.user.userId);
				res.writeHead(302, { location, "cache-control": "no-store", "set-cookie": cookie(FILES_COOKIE, binding, { maxAgeS: 600, sameSite: "Lax" }) });
				return res.end();
			}
			if (files && p === FILES_CALLBACK && req.method === "GET") {
				const gone = { "set-cookie": clear(FILES_COOKIE) };
				try {
					await files.finish(url.searchParams, cookieIn(req, FILES_COOKIE) ?? "");
					return page(res, 200, "FILES connected", `<p>FILES is connected to your chat. You can close this window; the chat sees it at once.</p><p><a href="/">FORUM</a></p>`, gone);
				} catch (e) { return page(res, 400, "FILES", `<p>${escHtml((e as Error).message)}</p><p><a href="/">FORUM</a></p>`, gone); }
			}
			// ---- a person's GitHub connection (github.ts): begun from the page, back from GitHub as a navigation ----
			if (auth && p === "/github/connect" && req.method === "GET") {
				const me = await auth.who(req);
				if (!me) return page(res, 401, "GitHub", `<p>Sign in first.</p><p><a href="/auth/login">Sign in</a></p>`);
				try {
					const { location, binding } = await beginGithub(conn.space, me.user.userId, auth.config.origin, sessionKey(cookieIn(req, SESSION_COOKIE)!));
					res.writeHead(302, { location, "cache-control": "no-store", "set-cookie": cookie(GITHUB_COOKIE, binding, { maxAgeS: START_MS / 1000, sameSite: "Lax" }) });
					return res.end();
				} catch (e) { return page(res, 400, "GitHub", `<p>${escHtml((e as Error).message)}</p><p><a href="/settings#github">Back to the settings</a></p>`); }
			}
			if (auth && p === "/github/callback" && req.method === "GET") {
				const back = `<p><a href="/settings#github">Back to the settings</a></p>`, gone = { "set-cookie": clear(GITHUB_COOKIE) };
				if (url.searchParams.get("error")) return page(res, 400, "GitHub", `<p>GitHub was not connected (${escHtml(url.searchParams.get("error")!.slice(0, 80))}).</p>${back}`, gone);
				try {
					const loginCookie = cookieIn(req, SESSION_COOKIE);
					const { result } = await finishGithub(conn.space, { state: url.searchParams.get("state") ?? "", code: url.searchParams.get("code") ?? "", binding: cookieIn(req, GITHUB_COOKIE) ?? "", ...(loginCookie ? { sessionKey: sessionKey(loginCookie) } : {}) });
					if (!result.ok) return page(res, 400, "GitHub", `<p>${escHtml(result.error ?? "GitHub was not connected")}</p>${back}`, gone);
					return page(res, 200, "GitHub connected", `<p>Connected as ${escHtml(result.login ?? "?")}.</p>${back}`, gone, "/settings#github");
				} catch (e) { return page(res, 400, "GitHub", `<p>${escHtml((e as Error).message)}</p>${back}`, gone); }
			}
			// the owner whose storage a room's entries count on; none without a sign-in and for an administrator's room
			let store: string | undefined;
			const reserve = async (bytes: number, spaceBytes?: number) => { if (store) reserved.push(await storage.admit(store, bytes, spaceBytes)); };
			// who asks: with a sign-in every API call needs a person, and one that changes something also our origin and the
			// session's CSRF token (a script with the admin password as x-admin-token passes as an administrator)
			let who: Who | null = null;
			if (auth && p.startsWith("/api/")) {
				who = req.method === "GET" ? await auth.who(req) : await auth.whoChanging(req);
				if (p === "/api/me" && req.method === "GET") return who ? json(res, 200, { login: true, user: { id: who.user.userId, name: who.user.name }, admin: who.admin, csrf: who.csrf }) : json(res, 401, { login: true, user: null, ...(registerOpen() ? { register: true } : {}) });
				if (!who && !tokenOk(req.headers["x-admin-token"])) return json(res, 401, { error: req.method === "GET" ? "Sign in first" : "Sign in first, from this page" });
			}
			if (p === "/api/me") {
				if (!auth) return req.method === "GET" ? json(res, 200, { login: false }) : json(res, 404, { error: "No sign-in here" });
				if (req.method !== "POST" || !who) return json(res, 405, { error: "POST expected" });
				const b = await readBody(req);
				const u = await auth.rename(who.user.userId, b.name);
				return json(res, 200, { login: true, user: { id: u.userId, name: u.name }, admin: who.admin, csrf: who.csrf });
			}
			// a run's budget is counted per person with a sign-in, per address without (the key of the Spend entries)
			const client = () => ({ ip: who ? `user:${who.user.userId}` : clientIp(req) });
			const by = (b: Record<string, any>) => (who ? who.user.name : b.by);
			// ---- rooms: with a sign-in only the people a room's owner invited enter it (server/rooms.ts) ----
			if (auth && p === "/api/rooms") {
				if (!who) return json(res, 401, { error: "Sign in first" });
				// each with its state for the list (the first 50; a person with more rooms sees the rest without one)
				if (req.method === "GET") return json(res, 200, { rooms: await Promise.all((await roomsOf(conn.space, who.user.userId)).map(async (r, i) => (i < 50 ? { ...r, ...(await hub.summary(r.room).catch(() => ({}))) } : r))) });
				if (req.method !== "POST") return json(res, 405, { error: "GET or POST expected" });
				const room = String((await readBody(req)).room ?? "").trim();
				if (!ID.test(room)) return json(res, 400, { error: "A room's name: 1 to 48 letters, digits, dots, dashes or underscores" });
				await createRoom(conn.space, room, who.user.userId, who.admin ? 0 : MAX_ROOMS);
				return json(res, 200, { room, role: "owner" });
			}
			const inRoom = /^\/api\/(?:rooms|plan)\/([^/]+)/.exec(p)?.[1];
			if (auth && inRoom !== undefined) {
				// a script with the admin password stands for the operator; a person needs a role in the room, and a room
				// they have none in does not exist for them
				const need = req.method === "GET" || /^\/api\/rooms\/[^/]+\/unlock$/.test(p) ? "read" : /\/(access|settings|link|encrypt)$/.test(p) ? "own" : "write";
				const entered = await enterRoom(conn.space, inRoom, who ? who.user.userId : null, need, (id) => auth.isAdminId(id));
				if (!entered.ok) return entered.status === 403 ? json(res, 403, { error: "Your role in this room does not allow this" }) : json(res, 404, { error: "No such room" });
				keeper?.touch(inRoom);
				store = entered.store;
				// what adds to the room needs storage left: by the length of its body (a task adds the documents it copies below).
				// Not what removes, stops or only asks, nor what goes to spaces-files (a room linked to a workspace only)
				if (store && req.method === "POST" && !/\/(access|settings|link|crypt|unlock|lock|encrypt|stop|check|forecast|upload|remove)$|\/save\/[^/]+$/.test(p)) {
					if (req.headers["transfer-encoding"] !== undefined) return json(res, 411, { error: "The request must say its length" });
					const length = Number(req.headers["content-length"] ?? 0);
					// more than any of these takes: refused where its body is read, with the limit it has
					const inFiles = !!blobDir() && /^\/api\/rooms\/[^/]+\/images\/[a-z0-9]{1,40}$/.test(p);
					if (length <= 1_500_000) await reserve(addsAtMost(length, /\/(adopt|load\/[^/]+)$/.test(p) ? 1 : /\/run$/.test(p) ? 4 : 0), inFiles ? addsAtMost(0) : undefined);
				}
			}
			// ---- encrypted rooms (room-keys.ts): a person's key, a room's state and the person's box, unlock, close, encrypt ----
			if (p === "/api/me/key") {
				if (!keeper || !who) return json(res, 404, { error: "Encrypted rooms need a sign-in" });
				if (req.method === "POST") { const k = await saveUserKey(conn.space, who.user.userId, await readBody(req, 4_000)); await keeper.boxOpenRooms(); return json(res, 200, { key: { pub: k.pub, wrapped: k.wrapped, salt: k.salt, iter: k.iter } }); }
				const k = await userKeyOf(conn.space, who.user.userId);
				return json(res, 200, { key: k ? { pub: k.pub, wrapped: k.wrapped, salt: k.salt, iter: k.iter } : null });
			}
			const cr = /^\/api\/rooms\/([^/]+)\/(crypt|unlock|lock|encrypt)$/.exec(p);
			if (cr) {
				const [, room, act] = cr as unknown as [string, string, string];
				if (!keeper || !who) return json(res, 404, { error: "Encrypted rooms need a sign-in" });
				if (act === "crypt" && req.method === "GET") {
					const rc = await roomCryptOf(conn.space, room), mine = rc ? await roomKeyOf(conn.space, room, who.user.userId) : null;
					return json(res, 200, { encrypted: !!rc, open: keeper.isOpen(room), box: mine?.box ?? null });
				}
				if (req.method !== "POST") return json(res, 405, { error: "POST expected" });
				if (act === "unlock") await keeper.unlock(room, (await readBody(req, 2_000)).key);
				else if (act === "lock") await keeper.close(room);
				else if (act === "encrypt") { const done = await hub.inRoom(room, () => keeper.encrypt(room, who.user.userId)); hub.refresh(room); return json(res, 200, { ok: true, encrypted: true, open: true, ...done }); }
				else return json(res, 404, { error: "Not found" });
				hub.refresh(room);
				return json(res, 200, { ok: true, encrypted: true, open: keeper.isOpen(room) });
			}
			const ac = /^\/api\/rooms\/([^/]+)\/access$/.exec(p);
			if (ac) {
				if (!auth) return json(res, 404, { error: "Rooms are open here: there is no sign-in" });
				if (req.method === "POST") {
					const b = await readBody(req), role = b.role === "member" || b.role === "viewer" ? b.role : null;
					await setRole(conn.space, ac[1]!, String(b.userId ?? ""), role);
					// an encrypted room: a person who left loses their box, one who came gets one while the room is open
					if (keeper) await (role ? keeper.boxForPeople(ac[1]!) : keeper.dropPerson(ac[1]!, String(b.userId ?? "")));
				}
				const a = await accessOf(conn.space, ac[1]!);
				if (!a) return json(res, 404, { error: "No such room" });
				const named = async (id: string) => ({ id, name: ((await peek(conn.space, { type: "ForumUser", fields: { userId: id } }))?.fields as { name?: string } | undefined)?.name ?? id });
				return json(res, 200, { owner: await named(a.owner), members: await Promise.all(a.members.map(named)), viewers: await Promise.all(a.viewers.map(named)) });
			}
			// ---- a room's defaults: its owner sets them, its people read them (settings.ts) ----
			const rs = /^\/api\/rooms\/([^/]+)\/settings$/.exec(p);
			if (rs) {
				if (!ID.test(rs[1]!)) return json(res, 400, { error: "Invalid room id" });
				if (req.method === "POST") await hub.saveRoomSettings(rs[1]!, who ? who.user.name : "script", await readBody(req), { ...client(), admin: await isAdmin(req, who) });
				return json(res, 200, await hub.roomSettings(rs[1]!, { ...client(), admin: await isAdmin(req, who) }));
			}
			// ---- a room's link to a spaces-files workspace: its owner makes it, its people see it (files.ts) ----
			const lk = /^\/api\/rooms\/([^/]+)\/link$/.exec(p);
			if (lk) {
				if (!ID.test(lk[1]!)) return json(res, 400, { error: "Invalid room id" });
				if (req.method === "POST") return json(res, 200, await hub.linkRoom(lk[1]!, who ? who.user.name : "script", await readBody(req)));
				return json(res, 200, await hub.roomLink(lk[1]!));
			}
			// the index of a task's workspace copy: every file with its kind and size (files.ts)
			const fx = /^\/api\/rooms\/([^/]+)\/files\/([a-z0-9]{1,40})$/.exec(p);
			if (fx && req.method === "GET") return ID.test(fx[1]!) ? json(res, 200, await hub.filesIndex(fx[1]!, fx[2]!)) : json(res, 400, { error: "Invalid room id" });
			// a picture of the linked folders as it is now, only ever as a picture: no script, no style, no frame of its own
			const pv = /^\/api\/rooms\/([^/]+)\/preview$/.exec(p);
			if (pv && req.method === "GET") {
				if (!ID.test(pv[1]!)) return json(res, 400, { error: "Invalid room id" });
				const got = await hub.preview(pv[1]!, String(url.searchParams.get("path") ?? ""));
				res.writeHead(200, { "content-type": got.type, "cache-control": "private, max-age=600", "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox", "content-disposition": "inline" });
				return res.end(got.bytes);
			}
			// a PDF of the linked folders to download: never shown in the page, the browser's own viewer opens it
			const dl = /^\/api\/rooms\/([^/]+)\/download$/.exec(p);
			if (dl && req.method === "GET") {
				if (!ID.test(dl[1]!)) return json(res, 400, { error: "Invalid room id" });
				const got = await hub.download(dl[1]!, String(url.searchParams.get("path") ?? ""));
				res.writeHead(200, { "content-type": "application/pdf", "cache-control": "private, no-store", "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'; sandbox", "content-disposition": `attachment; filename="${got.name}"` });
				return res.end(got.bytes);
			}
			// the way back: a saved document's file loaded as a new version (hub.load)
			const ld = /^\/api\/rooms\/([^/]+)\/load\/([a-z0-9]{1,40})$/.exec(p);
			if (ld && req.method === "POST") {
				if (!ID.test(ld[1]!)) return json(res, 400, { error: "Invalid room id" });
				const b = await readBody(req, 4_000);
				return json(res, 200, { ok: true, ...(await hub.load(ld[1]!, ld[2]!, { by: by(b) || "person" })) });
			}
			// a member's file into the project folder's material/ (files.ts): the bytes as they are, any kind
			const up = /^\/api\/rooms\/([^/]+)\/upload$/.exec(p);
			if (up && req.method === "POST") { if (!ID.test(up[1]!)) return json(res, 400, { error: "Invalid room id" }); return json(res, 200, await hub.upload(up[1]!, { uploadId: String(url.searchParams.get("id") ?? ""), name: url.searchParams.get("name"), bytes: await readRaw(req, UPLOAD.bytes, `A file has at most ${UPLOAD.bytes / 1024 / 1024} MB`), by: who ? who.user.name : "script" })); }
			// a task's document into the project folder (files.ts `save`): a conflict is 409 with both texts
			const sv = /^\/api\/rooms\/([^/]+)\/save\/([a-z0-9]{1,40})$/.exec(p);
			if (sv && req.method === "POST") {
				if (!ID.test(sv[1]!)) return json(res, 400, { error: "Invalid room id" });
				const b = await readBody(req, 4_000);
				const got = await hub.save(sv[1]!, sv[2]!, { saveId: String(b.id ?? ""), ...(b.name !== undefined ? { name: b.name } : {}), by: who ? who.user.name : "script" });
				return json(res, "conflict" in got ? 409 : 200, got);
			}
			// a task's document onto a forum/ branch of the person's own GitHub repository (hub.githubPush): `preview` first
			const gp = /^\/api\/rooms\/([^/]+)\/github\/([a-z0-9]{1,40})$/.exec(p);
			if (gp && req.method === "POST") {
				if (!ID.test(gp[1]!)) return json(res, 400, { error: "Invalid room id" });
				if (!who) return json(res, 403, { error: "GitHub needs a sign-in" });
				const b = await readBody(req, 4_000);
				return json(res, 200, await hub.githubPush(gp[1]!, gp[2]!, { owner: who.user.userId, by: who.user.name, repo: b.repo, branch: b.branch, folder: b.folder, pushId: b.id, digest: b.digest, publish: b.publish === true, preview: b.preview === true }));
			}
			// a note on a file that has no text to read (files.ts FileNote): its members write it
			const fn = /^\/api\/rooms\/([^/]+)\/filenote$/.exec(p);
			if (fn && req.method === "POST") { if (!ID.test(fn[1]!)) return json(res, 400, { error: "Invalid room id" }); const b = await readBody(req, 8_000); return json(res, 200, await hub.noteFile(fn[1]!, { path: b.path, text: b.text, by: who ? who.user.name : "script" })); }
			// a task's single calls over MCP (direct.ts), for its people: states and costs, no prompts
			const dc = /^\/api\/rooms\/([^/]+)\/direct\/([a-z0-9]{1,40})$/.exec(p);
			if (dc && req.method === "GET") { if (!ID.test(dc[1]!)) return json(res, 400, { error: "Invalid room id" }); return json(res, 200, await hub.directCalls(dc[1]!, dc[2]!)); }
			// ---- a task's pictures for the models (images.ts): its people see them, its members add, describe, remove ----
			const im = /^\/api\/rooms\/([^/]+)\/images\/([a-z0-9]{1,40})(?:\/([a-zA-Z0-9_-]{8,40})(?:\/(note|remove))?)?$/.exec(p);
			if (im) {
				const [, room, block, img, act] = im as unknown as [string, string, string, string | undefined, string | undefined];
				if (!ID.test(room)) return json(res, 400, { error: "Invalid room id" });
				const name = who ? who.user.name : "script";
				if (!img) {
					if (req.method === "GET") return json(res, 200, await hub.images(room, block));
					if (req.method !== "POST") return json(res, 405, { error: "GET or POST expected" });
					if (!/^image\/jpeg\b/i.test(String(req.headers["content-type"] ?? ""))) return json(res, 415, { error: "Send the reduced copy as image/jpeg" });
					return json(res, 200, await hub.addImage(room, block, { imageId: String(url.searchParams.get("id") ?? ""), name: url.searchParams.get("name"), bytes: await readRaw(req, IMAGE_LIMITS.bytes), by: name }));
				}
				if (!act && req.method === "GET") {
					const bytes = await hub.imageBytes(room, block, img);
					if (!bytes) return json(res, 404, { error: "No such picture" });
					res.writeHead(200, { "content-type": "image/jpeg", "cache-control": "private, max-age=3600", "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'; sandbox" });
					return res.end(bytes);
				}
				if (req.method !== "POST") return json(res, 405, { error: "POST expected" });
				if (act === "note") return json(res, 200, await hub.noteImage(room, block, img, (await readBody(req, 16_000)).text, name));
				if (act === "remove") { const done = await hub.removeImage(room, block, img, name); if (store) storage.forget(store); return json(res, 200, done); }
				return json(res, 404, { error: "Not found" });
			}
			// ---- models and providers, limits: administrators only (providers.ts, settings.ts) ----
			// the persons of this installation (people.ts): administrators only, names, times and counts
			if (p === "/api/admin/people" && req.method === "GET") {
				if (!(await isAdmin(req, who))) return json(res, 403, { error: "Only administrators" });
				return json(res, 200, await people(conn.space, (id) => !!auth?.isAdminId(id)));
			}
			if (p.startsWith("/api/admin/providers") || p === "/api/admin/limits" || p === "/api/admin/sets") {
				if (!(await isAdmin(req, who))) return json(res, 403, { error: "Only administrators" });
				const actor = who ? `${who.user.name} (${who.user.userId})` : "script";
				if (p === "/api/admin/limits") {
					if (req.method === "POST") await saveLimits(conn.space, actor, checkLimits(await readBody(req)));
					const l = await readLimits(conn.space);
					return json(res, 200, { limits: l, ceilings: ceilings(), effective: effectiveLimits(l) });
				}
				// the administrator's sets of models, each checked against the models allowed now (settings.ts)
				if (p === "/api/admin/sets") {
					if (req.method === "POST") { const { info } = await hub.modelInfo(); await saveSets(conn.space, actor, checkSets(await readBody(req), info.enabled && info.on ? info.models.map((m) => m.label) : [])); }
					return json(res, 200, { sets: await readSets(conn.space) });
				}
				if (p === "/api/admin/providers" && req.method === "GET") return json(res, 200, await providerState(conn.space));
				if (req.method !== "POST") return json(res, 405, { error: "POST expected" });
				const b = await readBody(req, 16_000);
				if (p === "/api/admin/providers/job") return json(res, 200, { jobId: await askProvider(conn.space, actor, b) });
				if (p === "/api/admin/providers/answer") { await answerPrompt(conn.space, "", b); return json(res, 200, { ok: true }); }
				if (p === "/api/admin/providers/cancel") { await cancelLogin(conn.space, "", String(b.loginId ?? "")); return json(res, 200, { ok: true }); }
				return json(res, 404, { error: "Not found" });
			}
			// ---- a person's connections of AI clients (mcp.ts): listed and ended in the settings ----
			if (p === "/api/me/mcp" || p === "/api/me/mcp/disconnect") {
				if (!mcp || !who) return json(res, 404, { error: "Connections of AI clients are not on here" });
				if (p === "/api/me/mcp/disconnect") {
					if (req.method !== "POST") return json(res, 405, { error: "POST expected" });
					const ok = await mcp.disconnect(who.user.userId, String((await readBody(req, 2_000)).grant ?? ""));
					if (!ok) return json(res, 404, { error: "No such connection" });
				}
				return json(res, 200, { connections: await mcp.connectionsOf(who.user.userId), readOnly: mcp.settings().readOnly, maxCapUsd: mcp.maxCapUsd });
			}
			// ---- a person's chat with a model (chat.ts): only their own chats ----
			if (p === "/api/chat" || p.startsWith("/api/chat/")) {
				if (!chat || !who) return json(res, 404, { error: "The chat needs a sign-in" });
				try {
					if (p === "/api/chat/files") {
						return req.method === "GET" ? json(res, 200, { configured: !!files, ...(files ? { linked: await files.linked(who.user.userId), files: files.files } : {}) }) : json(res, 405, { error: "GET expected" });
					}
					if (p === "/api/chat/files/disconnect") {
						if (!files) return json(res, 404, { error: "FILES is not linked here" });
						if (req.method !== "POST") return json(res, 405, { error: "POST expected" });
						await files.disconnect(who.user.userId);
						return json(res, 200, { linked: false });
					}
					if (p === "/api/chat") return req.method === "GET" ? json(res, 200, await chat.list(who.user, who.admin)) : json(res, 405, { error: "GET expected" });
					if (p === "/api/chat/send") return req.method === "POST" ? json(res, 200, await chat.send(who.user, who.admin, await readBody(req, 16_000))) : json(res, 405, { error: "POST expected" });
					const m = /^\/api\/chat\/([a-z0-9]{1,40})(?:\/(stop|decide|delete))?$/.exec(p);
					if (!m) return json(res, 404, { error: "Not found" });
					if (!m[2]) return req.method === "GET" ? json(res, 200, await chat.turns(who.user, m[1]!)) : json(res, 405, { error: "GET expected" });
					if (req.method !== "POST") return json(res, 405, { error: "POST expected" });
					const b = await readBody(req, 2_000);
					if (m[2] === "stop") await chat.stop(who.user, m[1]!);
					else if (m[2] === "decide") await chat.decide(who.user, who.admin, m[1]!, b.seq, b.state);
					else await chat.remove(who.user, m[1]!);
					return json(res, 200, { ok: true });
				} catch (e) { if (e instanceof ChatError) return json(res, e.status, { error: e.message }); throw e; }
			}
			// ---- model access of a person's own (payer.ts): everyone who signed in, only ever their own ----
			if (p.startsWith("/api/me/access")) {
				if (!who) return json(res, 404, { error: "Model access of one's own needs a sign-in" });
				const owner = who.user.userId;
				if (p === "/api/me/access" && req.method === "GET") return json(res, 200, { ...(await ownState(conn.space, owner)), ...(who.admin ? {} : { storage: await storage.usage(owner) }) });
				if (req.method !== "POST") return json(res, 405, { error: "POST expected" });
				const b = await readBody(req, 16_000);
				if (p === "/api/me/access/job") return json(res, 200, { jobId: await askOwn(conn.space, owner, b) });
				if (p === "/api/me/access/answer") { await answerPrompt(conn.space, owner, b); return json(res, 200, { ok: true }); }
				if (p === "/api/me/access/cancel") { await cancelLogin(conn.space, owner, String(b.loginId ?? "")); return json(res, 200, { ok: true }); }
				if (p === "/api/me/access/models") return json(res, 200, { chosen: await choose(conn.space, owner, b.models) });
				return json(res, 404, { error: "Not found" });
			}
			// ---- a person's GitHub connection (github.ts): what it is, the repositories it reaches, disconnect ----
			if (p.startsWith("/api/me/github")) {
				if (!who) return json(res, 404, { error: "GitHub needs a sign-in" });
				const owner = who.user.userId;
				if (p === "/api/me/github" && req.method === "GET") return json(res, 200, await githubState(conn.space, owner));
				if (req.method !== "POST") return json(res, 405, { error: "POST expected" });
				const kind = p === "/api/me/github/repos" ? "repos" : p === "/api/me/github/unlink" ? "unlink" : null;
				if (!kind) return json(res, 404, { error: "Not found" });
				const r = await askGithub(conn.space, owner, kind);
				const { owner: _o, jobId: _j, ts: _t, ...rest } = r;
				return json(res, r.ok ? 200 : 409, rest);
			}
			if (p === "/api/system") return json(res, 200, await hub.systemInfo());
			// the models whoever asks may start a run with, and the administrator's sets of the operator's; `own`: they are the
			// person's own access
			if (p === "/api/models" && req.method === "GET") { const c = { ...client(), admin: await isAdmin(req, who) }, own = !!payerOf(c); return json(res, 200, { ...(await modelsFor(conn.space, c)), ...(own ? { own } : {}), sets: own ? {} : await readSets(conn.space) }); }
			// the repositories a task may name as a source: only an admin may, so only an admin learns their names
			if (p === "/api/sources" && req.method === "GET") { const admin = await isAdmin(req, who); return json(res, 200, { repos: admin ? await hub.repos() : [], hosts: admin ? await hub.gitHosts() : [] }); }
			// ---- admin panel: login with the password from .env, then the choice of models ----
			if (p === "/api/admin/session" && req.method === "GET") return json(res, 200, { admin: (await isAdmin(req, who)), available: !auth && !!adminSecret(), signIn: !!auth });
			if (p === "/api/admin/login" && req.method === "POST") {
				if (auth) return json(res, 404, { error: "Administrators are named by identity here (FORUM_ADMINS)" });
				if (!loginTries(clientIp(req))) return json(res, 429, { error: "Too many login attempts; retry in a minute" });
				const body = await readBody(req);
				if (!tokenOk(body.password)) return json(res, 403, { error: "Wrong admin password" });
				const sid = randomBytes(24).toString("hex");
				await conn.space.write({ type: "AdminSession", fields: { key: sessionKey(sid), ts: Date.now() } }, null, ADMIN_TTL_MS);
				const secure = req.headers["x-forwarded-proto"] === "https" ? "; Secure" : "";
				res.writeHead(200, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "set-cookie": `${ADMIN_COOKIE}=${sid}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${ADMIN_TTL_MS / 1000}${secure}` });
				return res.end(JSON.stringify({ admin: true }));
			}
			if (p === "/api/admin/logout" && req.method === "POST") {
				const sid = cookieOf(req, ADMIN_COOKIE);
				if (sid) await takeAll(conn.space, { type: "AdminSession", fields: { key: sessionKey(sid) } });
				res.writeHead(200, { "content-type": "application/json; charset=utf-8", "set-cookie": `${ADMIN_COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0` });
				return res.end(JSON.stringify({ admin: false }));
			}
			// research (research.ts): the administrator's switch for web searches by the models, and the day's bound
			if (p === "/api/admin/research") {
				if (!(await isAdmin(req, who))) return json(res, 403, { error: "Admin login required" });
				if (req.method === "POST") { const b = await readBody(req); if (typeof b.on !== "boolean") return json(res, 400, { error: "on: true or false" }); await hub.saveResearchOn(b.on, who ? who.user.name : "script"); }
				return json(res, 200, { on: await researchAllowed(conn.space), perDay: searchesPerDay() });
			}
			if (p === "/api/admin/models") {
				if (!(await isAdmin(req, who))) return json(res, 403, { error: "Admin login required" });
				if (req.method === "POST") {
					const b = await readBody(req);
					if (b.allowed !== null && !Array.isArray(b.allowed)) return json(res, 400, { error: "allowed: a list of model labels, or null for the choice of FORUM_MODELS" });
					if (Array.isArray(b.allowed)) {
						const known = new Set((await hub.modelInfo()).admin.models.map((m) => m.label));
						const unknown = (b.allowed as unknown[]).map(String).filter((l) => !known.has(l));
						if (unknown.length) return json(res, 400, { error: `Unknown models: ${unknown.slice(0, 5).join(", ")}` });
					}
					await hub.saveAllowedModels(b.allowed === null ? null : (b.allowed as unknown[]).map(String));
					if (typeof b.on === "boolean") await hub.saveLlmOn(b.on);
				}
				// what the model process published, with the choice just saved (it takes it over within 10 s)
				const admin = (await hub.modelInfo()).admin;
				return json(res, 200, req.method === "POST" ? { ...admin, ...(await hub.adminChoice()) } : admin);
			}
			// the result as Markdown with its appendix: /api/plan/<room>/<block>.md (the plan's address), the same under
			// /api/rooms; ?table= and ?version= name another version, ?plain=1 leaves the appendix out
			const pl = /^\/api\/rooms\/([^/]+)\/plan\/([a-z0-9]{1,40})(\.md)?$/.exec(p) ?? /^\/api\/plan\/([^/]+)\/([a-z0-9]{1,40})(\.md)$/.exec(p);
			if (pl && req.method === "GET") {
				if (!ID.test(pl[1]!)) return json(res, 400, { error: "Invalid room id" });
				const v = url.searchParams.get("version");
				if (v !== null && !/^\d{1,6}$/.test(v)) return json(res, 400, { error: "Invalid version" });
				if (pl[3]) {
					const md = await hub.planMarkdown(pl[1]!, pl[2]!, { table: url.searchParams.get("table"), ...(v === null ? {} : { version: Number(v) }), plain: url.searchParams.get("plain") === "1" });
					if (md === null) return json(res, 404, { error: "No document yet" });
					res.writeHead(200, { "content-type": "text/markdown; charset=utf-8", "cache-control": "no-store", ...(url.searchParams.get("download") === "1" ? { "content-disposition": attachment(mdName(url.searchParams.get("file"), pl[2]!)) } : {}) });
					return res.end(md);
				}
				const got = await hub.plan(pl[1]!, pl[2]!, v === null ? undefined : Number(v), url.searchParams.get("table"));
				return got ? json(res, 200, got) : json(res, 404, { error: "No document yet" });
			}
			// ---- the room's register of sources (register.ts): its people read it, its members add and decide ----
			const rg = /^\/api\/rooms\/([^/]+)\/register$/.exec(p);
			if (rg) {
				if (!ID.test(rg[1]!)) return json(res, 400, { error: "Invalid room id" });
				if (req.method === "GET") return json(res, 200, await hub.register(rg[1]!));
				if (req.method !== "POST") return json(res, 405, { error: "GET or POST expected" });
				const b = await readBody(req, 8_000);
				return json(res, 200, { ok: true, ...(await hub.registerAct(rg[1]!, b, by(b) || "person")) });
			}
			// the scripts of a room (scripts.ts): read by its people, run by its members (a viewer's POST is refused above)
			const sc = /^\/api\/rooms\/([^/]+)\/scripts$/.exec(p);
			if (sc) {
				if (!ID.test(sc[1]!)) return json(res, 400, { error: "Invalid room id" });
				if (req.method === "GET") return json(res, 200, await hub.scripts(sc[1]!, url.searchParams.get("block"), { ...client(), admin: await isAdmin(req, who) }));
				if (req.method !== "POST") return json(res, 405, { error: "GET or POST expected" });
				const b = await readBody(req, 40_000);
				return json(res, 200, { ok: true, ...(await hub.runScript(sc[1]!, { blockId: b.blockId, code: b.code, language: b.language, by: by(b) || "person", client: { ...client(), admin: await isAdmin(req, who) } })) });
			}
			const oc = /^\/api\/rooms\/([^/]+)\/outcome\/([a-z0-9]{1,40})$/.exec(p);
			if (oc && req.method === "GET") return ID.test(oc[1]!) ? json(res, 200, await hub.outcome(oc[1]!, oc[2]!)) : json(res, 400, { error: "Invalid room id" });
			const tk = /^\/api\/rooms\/([^/]+)\/talk\/([a-z0-9]{1,40})$/.exec(p);
			if (tk && req.method === "GET") return ID.test(tk[1]!) ? json(res, 200, await hub.talk(tk[1]!, tk[2]!, url.searchParams.get("table"))) : json(res, 400, { error: "Invalid room id" });
			const m = /^\/api\/rooms\/([^/]+)(?:\/(task|run|stop|message|accept|adopt|objection|section|check|forecast))?$/.exec(p);
			if (m) {
				const id = m[1]!, action = m[2];
				if (!ID.test(id)) return json(res, 400, { error: "Invalid room id" });
				if (!action && req.method === "GET") return json(res, 200, await hub.snapshot(id));
				if (!action || req.method !== "POST") return json(res, 405, { error: "POST expected" });
				// a task may bring documents (sources.ts: at most 800 kB together)
				const b = await readBody(req, action === "task" ? 1_500_000 : 64_000);
				if (action === "task" && Array.isArray(b.room) && b.room.length) await reserve(addsAtMost(0, Math.min(30, new Set(b.room.map(String)).size)));
				// a visitor's run: the default token budget at most, counted against the day's allowance of the address
				if (action === "task") return json(res, 200, { ok: true, ...(await hub.createTask(id, { brief: b.brief, lang: b.lang, outline: b.outline, criteria: b.criteria, docs: b.docs, repo: b.repo, files: b.files, room: b.room, kind: b.kind, name: b.name, pictures: b.pictures, describe: b.describe, admin: await isAdmin(req, who), by: by(b) || "person", ...(who ? { person: who.user.userId } : {}) })) });
				// with a sign-in, the installation's model access serves administrators only (docs/forum-byo-keys-plan-2026-11-29.en.md,
				// decision 1): anyone else runs on model access of their own, and without any there is nothing to run on
				if ((action === "check" || action === "run") && auth && !(await isAdmin(req, who)) && !(who && (await accessOfPerson(conn.space, who.user.userId)).providers.length)) return json(res, 403, { error: OWN_ACCESS });
				if (action === "check") return json(res, 200, { ok: true, ...(await hub.checkModels(id, { models: b.models, cached: b.cached, client: { ...client(), admin: await isAdmin(req, who) } })) });
				if (action === "forecast") return json(res, 200, { ok: true, ...(await hub.forecast(id, { blockId: b.blockId, models: b.models, way: b.way, rounds: b.rounds, vote: b.vote, budgetTokens: b.budgetTokens, budgetUsd: b.budgetUsd, client: { ...client(), admin: await isAdmin(req, who) } })) });
				if (action === "run") return json(res, 200, { ok: true, ...(await hub.startRun(id, { blockId: b.blockId, way: b.way, rounds: b.rounds, vote: b.vote, models: b.models, perModel: b.perModel, ...(store ? { store } : {}), budgetTokens: b.budgetTokens, budgetUsd: b.budgetUsd, client: { ...client(), admin: await isAdmin(req, who) } })) });
				if (action === "accept") return json(res, 200, { ok: true, ...(await hub.accept(id, { blockId: b.blockId, version: b.version, by: by(b), table: b.table })) });
				if (action === "adopt") return json(res, 200, { ok: true, ...(await hub.adopt(id, { blockId: b.blockId, version: b.version, table: b.table, by: by(b) })) });
				if (action === "objection") return json(res, 200, { ok: true, ...(await hub.object(id, { blockId: b.blockId, section: b.section, text: b.text, fix: b.fix, by: by(b), table: b.table })) });
				if (action === "section") { const got = await hub.writeSection(id, { blockId: b.blockId, table: b.table, sectionId: b.sectionId, base: b.base, title: b.title, text: b.text, after: b.after, by: by(b) }); return json(res, "stale" in got ? 409 : 200, { ok: !("stale" in got), ...got }); }
				if (action === "message") return json(res, 200, { ok: true, ...(await hub.say(id, { blockId: b.blockId, thread: b.thread, text: b.text, by: by(b) })) });
				await hub.stopRun(id);
				return json(res, 200, { ok: true });
			}
			if (nextHandler) return await nextHandler(req, res);
			res.writeHead(404, { "content-type": "text/plain" });
			res.end("Not found");
		} catch (e) {
			// an encrypted room whose key is not here: 423, the page asks for the room password
			if (e instanceof RoomLocked) return json(res, 423, { error: "This room is locked: unlock it with your room password", locked: true });
			json(res, 400, { error: (e as Error).message });
		} finally { for (const done of reserved) done(); }
	};

	// FORUM_TLS_CERT and FORUM_TLS_KEY (PEM files): https here, for a test from another device on the LAN (idp/README.md,
	// "On the LAN"); on the servers nginx ends TLS and the forum speaks plain HTTP on a loopback address
	const tlsCert = o.tls === undefined ? process.env.FORUM_TLS_CERT : o.tls?.cert, tlsKey = o.tls === undefined ? process.env.FORUM_TLS_KEY : o.tls?.key;
	if (!tlsCert !== !tlsKey) throw new Error("FORUM_TLS_CERT and FORUM_TLS_KEY go together");
	const onRequest = (req: http.IncomingMessage, res: http.ServerResponse) => void handle(req, res);
	const server = tlsCert && tlsKey ? https.createServer({ cert: readFileSync(tlsCert), key: readFileSync(tlsKey), minVersion: "TLSv1.2" }, onRequest) : http.createServer(onRequest);
	// upgraded sockets (our /ws and Next's HMR) are not closed by server.close(): track every socket and destroy them on shutdown
	const conns = new Set<import("node:net").Socket>();
	server.on("connection", (s) => { conns.add(s); s.on("close", () => conns.delete(s)); });
	let sockets = 0;
	server.on("upgrade", (req, socket, head) => {
		const m = /^\/ws\/([a-zA-Z0-9._-]{1,48})$/.exec(new URL(req.url ?? "/", "http://localhost").pathname);
		if (!m) { if (nextUpgrade) nextUpgrade(req, socket, head); else socket.destroy(); return; }
		if (sockets >= 256 || !allowed(clientIp(req))) return void socket.destroy();
		// with a sign-in: a person, from our own page (a WebSocket is not bound by the same-origin rule)
		const gate = auth ? (auth.sameOrigin(req) ? auth.who(req).then(async (w) => !!w && may(roleIn(await accessOf(conn.space, m[1]!), w.user.userId), "read")) : Promise.resolve(false)) : Promise.resolve(true);
		void gate.then((ok) => {
			if (!ok) { socket.end("HTTP/1.1 401 Unauthorized\r\nconnection: close\r\ncontent-length: 0\r\n\r\n"); return; }
			const ws = upgradeWebSocket(req, socket, head);
			if (!ws) return;
			sockets++; ws.onClose(() => { sockets--; });
			void hub.attach(m[1]!, ws).catch((e) => { console.error("[forum] websocket attach failed", (e as Error).message); ws.close(); });
		}, () => socket.destroy());
	});
	const port = o.port ?? Number(process.env.PORT ?? 4100), bind = o.bind ?? process.env.FORUM_BIND ?? "127.0.0.1";
	await new Promise<void>((ok, fail) => { server.once("error", fail); server.listen(port, bind, () => ok()); });
	const addr = server.address();
	const actual = typeof addr === "object" && addr ? addr.port : port;
	return {
		url: `${tlsCert ? "https" : "http"}://127.0.0.1:${actual}`, port: actual, hub,
		async close() { if (sweep) clearInterval(sweep); files?.close(); await keeper?.stop(); await hub.close(); await new Promise<void>((r) => { server.close(() => r()); server.closeAllConnections?.(); for (const s of conns) s.destroy(); }); await presence.stop(); conn.close(); },
	};
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
	const srv = await startServer({ useNext: true, dev: process.argv.includes("--dev") });
	console.log(`PHI-SPACES / CODEMODE FORUM listening on ${srv.url}`);
	const dev = process.argv.includes("--dev");
	for (const sig of ["SIGINT", "SIGTERM"] as const) process.on(sig, () => {
		// dev: exit at once, so `node --watch` can start the replacement before Next's dev lock is still held
		if (dev) process.exit(0);
		setTimeout(() => process.exit(0), 3000).unref();
		void srv.close().finally(() => process.exit(0));
	});
}
