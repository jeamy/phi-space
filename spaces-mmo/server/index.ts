// spaces-mmo, the web process: HTTP + WebSocket server around the page (the export of the Next.js app in out/,
// server/pages.ts; Next's dev server with --dev). Accounts and logins (accounts.ts), the
// gateway for playing browsers (gateway.ts), the world's graphics. It holds no game state: the world lives in the world
// space, logins in the accounts space; both are served by the space process (space-host.ts).
//
//   node --experimental-strip-types spaces-mmo/server/index.ts [--dev]
//   PORT (3900), SPACES_MMO_BIND (127.0.0.1), SPACES_MMO_SPACE, SPACES_MMO_ACCOUNTS (the sockets of the space process),
//   SPACES_MMO_REQ_PER_MIN (API requests and WebSocket connects per client IP and minute, default 120),
//   SPACES_MMO_GUESTS_PER_HOUR (new guests per client IP and hour, default 5), SPACES_MMO_SETUP_TOKEN (first admin),
//   SPACES_MMO_NO_NEXT=1 (API, assets and game socket only, no pages: the tests that start the web as a process),
//   SPACES_MMO_PAGES (the exported page, default out/), SPACES_MMO_BUILD_ID (the build the pages are told, empty for
//   none; default out/BUILD_ID, else .next/BUILD_ID),
//   SPACES_MMO_PUBLIC_URL (where a browser reaches it, when that is not where it listens: in a container, the port
//   Docker publishes; only for the log line)
//
// Every POST must carry the header `x-mmo: 1`: a cross-site form cannot set it, and the cookie is SameSite=Strict.
import http from "node:http";
import { goalView, meView as ownPage } from "./engine/commands/goal.ts";
import { postView } from "./engine/commands/post.ts";
import { holdingsView } from "./engine/commands/holdings.ts";
import { storesView } from "./engine/commands/stores.ts";
import { islandView } from "./engine/commands/balance.ts";
import { welcomeView } from "./engine/commands/welcome.ts";
import { natureView } from "./engine/commands/nature.ts";
import { notesOf, writeNote } from "./notes.ts";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { ROOT } from "./env.ts";
import { exportedBuild, servePage } from "./pages.ts";
import { pathToFileURL } from "node:url";
import { Accounts, AuthError, type AccountOptions, type Me } from "./accounts.ts";
import { loadWorld, worldAsset } from "./engine/world.ts";
import { Gateway } from "./gateway.ts";
import { protocolOf } from "../shared/frames.ts";
import { awaitGridFormat } from "./engine/grid-format.ts";
import { announce, connectSpace, DEFAULT_ACCOUNTS, DEFAULT_SPACE, systemInfo } from "./space.ts";
import { RegionSpaces } from "./region-spaces.ts";
import { upgradeWebSocket } from "phi-spaces/ws";
import { chosen } from "./llm.ts";
import { llmStatus } from "./llm-status.ts";
import { saveModelChoice, saveSettings, SETTINGS, settingsOf, type ModelInfoFields } from "./settings.ts";
import { statsCache } from "./stats.ts";

const COOKIE = "mmo_sid";
/** Headers on every answer of the web process (mmo-web's BASE_HEADERS, the same). */
export const BASE_HEADERS: ReadonlyArray<readonly [string, string]> = [
	["content-security-policy", "frame-ancestors 'none'; object-src 'none'; base-uri 'self'"],
	["x-frame-options", "DENY"],
	["x-content-type-options", "nosniff"],
	["referrer-policy", "same-origin"],
];

/** The client address (its quota key, addressKey): behind the local reverse proxy (loopback peer) the last x-forwarded-for hop, else the peer. */
function clientIp(req: http.IncomingMessage): string {
	const peer = req.socket.remoteAddress ?? "local";
	const xff = req.headers["x-forwarded-for"];
	if (!/^(127\.|::1$|::ffff:127\.)/.test(peer) || typeof xff !== "string" || !xff.trim()) return addressKey(peer);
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

const cookieOf = (req: http.IncomingMessage, name: string): string | undefined => {
	for (const part of String(req.headers.cookie ?? "").split(";")) { const i = part.indexOf("="); if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim(); }
	return undefined;
};

export async function startServer(o: { port?: number; bind?: string; space?: string; accounts?: string; useNext?: boolean; dev?: boolean; pages?: string; accountOptions?: AccountOptions; build?: string | null; regions?: string } = {}) {
	const w = await loadWorld();
	// the world's space, or with SPACES_MMO_REGIONS one per region (engine/regions.ts): the first region holds the
	// settings, the model's entries and the system bar; the settings are written to every region
	const regions = RegionSpaces.connect(w, o.space ?? (process.env.SPACES_MMO_SPACE || DEFAULT_SPACE), o.regions);
	const world = { space: regions.homeSpace, close: () => regions.close() };
	// the grid format of every region before any write (shared/grid-format.ts): a new character would start at a cell
	// of the wrong scale
	try { for (const [, s] of regions.entries()) await awaitGridFormat(s, w); } catch (e) { regions.close(); throw e; }
	const stats = statsCache(regions, w);
	const store = connectSpace(o.accounts ?? (process.env.SPACES_MMO_ACCOUNTS || DEFAULT_ACCOUNTS));
	/** The nature book of a figure lies in the region it stands in (engine/commands/nature.ts). */
	const naturePages = async (charId: string): Promise<string[]> => (await Promise.all(regions.entries().map(([, s]) => s.readAll({ type: "NatureBook", fields: { charId } }).catch(() => [])))).flat().flatMap((e) => (e.fields as { pages: string[] }).pages);
	const accounts = new Accounts(regions, store.space, w, o.accountOptions);
	// the build of the pages (the export writes out/BUILD_ID, Next .next/BUILD_ID): a page from an older build reloads when
	// it meets a newer one (SPACES_MMO_BUILD_ID names it instead, empty for none: a test that starts the web as a process)
	const fromEnv = process.env.SPACES_MMO_BUILD_ID;
	const build = o.build !== undefined ? o.build : fromEnv !== undefined ? fromEnv || null : (o.pages ? exportedBuild(o.pages) : null) ?? (() => { try { return readFileSync(join(ROOT, ".next", "BUILD_ID"), "utf8").trim(); } catch { return null; } })();
	// the chat between players keeps its entries in the accounts space: every region shares it, only this process reaches it
	const gateway = new Gateway(regions, w, (accountId) => void accounts.touchGuest(accountId).catch(() => {}), build, store.space);
	const proc = announce(world.space, "web");
	// the system bar's hosts (GET /api/system): every page asks every few seconds, the space at most once in five
	let systemCache: { at: number; value: Promise<Awaited<ReturnType<typeof systemInfo>>> } | null = null;
	const system = () => {
		if (!systemCache || Date.now() - systemCache.at > 5_000) {
			const value = systemInfo([...regions.entries().map(([, s]) => s), store.space]);
			value.catch(() => { systemCache = null; });
			systemCache = { at: Date.now(), value };
		}
		return systemCache.value;
	};

	let nextHandler: ((req: http.IncomingMessage, res: http.ServerResponse) => Promise<void>) | null = null;
	let nextUpgrade: ((req: http.IncomingMessage, socket: any, head: Buffer) => void) | null = null;
	if (o.useNext) {
		const mod = await import("next");
		const app = ((mod as any).default ?? mod)({ dev: Boolean(o.dev), dir: ROOT });
		await app.prepare();
		nextHandler = app.getRequestHandler();
		if (typeof app.getUpgradeHandler === "function") nextUpgrade = app.getUpgradeHandler();
	}

	const allowed = quota(Number(process.env.SPACES_MMO_REQ_PER_MIN ?? 120));
	const loginByIp = quota(10), loginByName = quota(10);
	const guestsByIp = quota(Number(process.env.SPACES_MMO_GUESTS_PER_HOUR ?? 5), 3600_000);
	const registrationsByIp = quota(Number(process.env.SPACES_MMO_REGISTRATIONS_PER_DAY ?? 20), 24 * 3600_000);

	const json = (res: http.ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}) => {
		res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers });
		res.end(JSON.stringify(body));
	};
	const readBody = (req: http.IncomingMessage) => new Promise<Record<string, any>>((ok, fail) => {
		let n = 0; const parts: Buffer[] = [];
		req.on("data", (c: Buffer) => { n += c.length; if (n > 16_000) { fail(new AuthError(413, "Anfrage zu groß")); req.destroy(); } else parts.push(c); });
		req.on("end", () => { try { ok(parts.length ? JSON.parse(Buffer.concat(parts).toString("utf8")) : {}); } catch { fail(new AuthError(400, "Ungültiges JSON")); } });
		req.on("error", fail);
	});
	const cookie = (req: http.IncomingMessage, sid: string | null) => {
		const secure = req.headers["x-forwarded-proto"] === "https" ? "; Secure" : "";
		return sid
			? `${COOKIE}=${sid}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${Math.floor(accounts.webSessionMs / 1000)}${secure}`
			: `${COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${secure}`;
	};
	const meView = (me: Me | null) => ({ account: me ? { name: me.name, guest: me.guest, admin: me.admin, ...(me.alias ? { alias: me.alias } : {}) } : null, world: { id: w.id, title: w.title }, build });
	/** Logs `me` in: a new web session, the old one (a guest's, say) ends. */
	const signIn = async (req: http.IncomingMessage, res: http.ServerResponse, me: Me) => {
		await accounts.closeSession(cookieOf(req, COOKIE));
		const sid = await accounts.openSession(me.accountId);
		json(res, 200, meView(me), { "set-cookie": cookie(req, sid) });
	};

	/** The operator's window (client/AdminPanel.tsx): the settings with where each value comes from, and the models the
	 *  model process published, with the admin's choice. `change` (a POST): `values` (key → number, null back to the .env)
	 *  and `models` ({on, allowed, model}, null back to the default choice). Only for an admin. */
	const adminSettings = async (me: Me | null, change: Record<string, any> | null) => {
		if (!me?.admin) throw new AuthError(403, "Nur für Admins");
		const info = (await world.space.readAll({ type: "ModelInfo" }, { limit: 1 }))[0]?.fields as unknown as ModelInfoFields | undefined;
		const available = info?.models ?? [];
		if (change) {
			try {
				if (change.values !== undefined) {
					if (!change.values || typeof change.values !== "object" || Array.isArray(change.values)) throw new RangeError("values: Schlüssel und Zahlen");
					for (const [, s] of regions.entries()) await saveSettings(s, change.values);
				}
				if (change.models !== undefined) {
					const m = change.models;
					if (m === null) for (const [, s] of regions.entries()) await saveModelChoice(s, null);
					else {
						if (typeof m !== "object" || typeof m.on !== "boolean" || !(m.allowed === null || (Array.isArray(m.allowed) && m.allowed.every((l: unknown) => typeof l === "string"))) || !(m.model === null || typeof m.model === "string")) throw new RangeError("models: {on, allowed, model}");
						const known = new Set(available.map((x) => x.label));
						const unknown = [...(m.allowed ?? []), ...(m.model ? [m.model] : [])].filter((l: string) => !known.has(l));
						if (unknown.length) throw new RangeError(`Unbekannte Modelle: ${unknown.slice(0, 5).join(", ")}`);
						if (m.allowed && !m.allowed.length) throw new RangeError("Mindestens ein Modell erlauben (oder Standard)");
						if (m.model && m.allowed && !m.allowed.includes(m.model)) throw new RangeError("Das verwendete Modell muss erlaubt sein");
						for (const [, s] of regions.entries()) await saveModelChoice(s, { on: m.on, allowed: m.allowed, model: m.model });
					}
				}
			} catch (e) { if (e instanceof RangeError) throw new AuthError(400, e.message); throw e; }
		}
		const s = await settingsOf(world.space);
		const pick = chosen(available, s.models);
		const status = await Promise.all([...regions.entries()].map(async ([region, space]) => llmStatus(region, space).catch((e) => ({ region, problems: [{ level: "error" as const, text: `Der Raum ${region} ist nicht erreichbar: ${(e as Error).message.slice(0, 120)}`, fix: "Prüfe den Container space-" + region + "." }], last: null, ok: null, day: { used: 0, limit: 0 }, minute: { used: 0, limit: 0 } }))));
		return {
			status,
			fields: SETTINGS.map((d) => ({ key: d.key, label: d.label, unit: d.unit, help: d.help, env: d.env, def: d.def, min: d.min, max: d.max, ...s.values[d.key]! })),
			models: { enabled: info?.enabled ?? false, published: !!info, on: s.models.on, custom: s.models.allowed !== null, available, allowed: pick.allowed.map((m) => m.label), model: pick.model?.label ?? null },
		};
	};

	const handle = async (req: http.IncomingMessage, res: http.ServerResponse) => {
		// on every answer, as mmo-web's BASE_HEADERS: no framing, no plugins, no other base URL, no sniffing
		for (const [k, v] of BASE_HEADERS) res.setHeader(k, v);
		try {
			const url = new URL(req.url ?? "/", "http://localhost");
			const p = url.pathname;
			if (p === "/healthz") return json(res, 200, { ok: true });
			const asset = /^\/assets\/([a-z0-9-]+)\/(.+)$/.exec(p);
			if (asset && req.method === "GET") {
				const a = worldAsset(asset[1]!, asset[2]!);
				if (!a) { res.writeHead(404, { "content-type": "text/plain" }); return res.end("Not found"); }
				res.writeHead(200, { "content-type": a.type, "cache-control": "public, max-age=3600" });
				return res.end(a.body);
			}
			if (p.startsWith("/api/")) {
				const ip = clientIp(req);
				if (!allowed(ip)) return json(res, 429, { error: "Zu viele Anfragen; bitte in einer Minute noch einmal" });
				if (p === "/api/me" && req.method === "GET") return json(res, 200, meView(await accounts.resolve(cookieOf(req, COOKIE))));
				if (p === "/api/system" && req.method === "GET") return json(res, 200, await system());
				if (p === "/api/stats" && req.method === "GET") {
					if (!(await accounts.resolve(cookieOf(req, COOKIE)))) throw new AuthError(401, "Bitte erst anmelden");
					return json(res, 200, await stats());
				}
				if (p === "/api/naturbuch" && req.method === "GET") {
					const me = await accounts.resolve(cookieOf(req, COOKIE));
					if (!me) throw new AuthError(401, "Bitte erst anmelden");
					return json(res, 200, { ...natureView(w, await naturePages(me.charId)), notes: me.guest ? {} : await notesOf(store.space, me.accountId) });
				}
				if ((p === "/api/ich" || p === "/api/ziel" || p === "/api/post" || p === "/api/willkommen" || p === "/api/insel" || p === "/api/lager" || p === "/api/bauten") && req.method === "GET") {
					const me = await accounts.resolve(cookieOf(req, COOKIE));
					if (!me) throw new AuthError(401, "Bitte erst anmelden");
					const spaces = regions.entries().map(([, s]) => s);
					if (p === "/api/lager") return json(res, 200, await storesView(w, spaces, me.accountId));
					if (p === "/api/bauten") return json(res, 200, await holdingsView(w, spaces, me.accountId));
					if (p === "/api/insel") {
						for (const s of spaces) { const at = (await s.readAll({ type: "Character", fields: { charId: me.charId } }))[0]?.fields.room; if (typeof at === "string") return json(res, 200, await islandView(s, w, at)); }
						return json(res, 200, null);
					}
					if (p === "/api/willkommen") return json(res, 200, await welcomeView(spaces, me));
					if (p === "/api/post") return json(res, 200, await postView(w, spaces, me));
					return json(res, 200, p === "/api/ziel" ? await goalView(w, spaces, me.accountId) : await ownPage(w, spaces, { charId: me.charId, accountId: me.accountId, name: me.alias ?? me.name, guest: me.guest }));
				}
				if (p === "/api/admin/settings" && req.method === "GET") return json(res, 200, await adminSettings(await accounts.resolve(cookieOf(req, COOKIE)), null));
				if (p === "/api/admin/reports" && req.method === "GET") {
					if (!(await accounts.resolve(cookieOf(req, COOKIE)))?.admin) return json(res, 403, { error: "Nur für Admins" });
					return json(res, 200, { reports: await gateway.chatReports() });
				}
				if (p === "/api/admin/admins" && req.method === "GET") {
					const me = await accounts.resolve(cookieOf(req, COOKIE));
					if (!me?.admin) return json(res, 403, { error: "Nur für Admins" });
					return json(res, 200, await accounts.admins(me));
				}
				if (req.method !== "POST") return json(res, 405, { error: "POST erwartet" });
				if (req.headers["x-mmo"] !== "1") return json(res, 403, { error: "Header x-mmo fehlt" });
				const b = await readBody(req);
				if (p === "/api/guest") {
					if (!guestsByIp(ip)) return json(res, 429, { error: "Zu viele neue Gäste von dieser Adresse; bitte später noch einmal" });
					return await signIn(req, res, await accounts.createGuest());
				}
				if (p === "/api/register") {
					if (!registrationsByIp(ip)) return json(res, 429, { error: "Zu viele Registrierungen von dieser Adresse heute" });
					const current = await accounts.resolve(cookieOf(req, COOKIE));
					// a guest registers from its session: the same account, with its character and progress, becomes registered
					const me = await accounts.register(b.name, b.password, { ...(current?.guest ? { guestAccountId: current.accountId } : {}), ...(typeof b.setupToken === "string" ? { setupToken: b.setupToken } : {}) });
					return await signIn(req, res, me);
				}
				if (p === "/api/login") {
					const name = String(b.name ?? "").trim().toLowerCase();
					if (!loginByIp(ip) || !loginByName(name)) return json(res, 429, { error: "Zu viele Anmeldeversuche; bitte in einer Minute noch einmal" });
					return await signIn(req, res, await accounts.login(b.name, b.password, typeof b.setupToken === "string" && b.setupToken ? { setupToken: b.setupToken } : {}));
				}
				if (p === "/api/naturbuch/notiz") {
					const me = await accounts.resolve(cookieOf(req, COOKIE));
					if (!me) return json(res, 401, { error: "Nicht angemeldet" });
					if (me.guest) return json(res, 403, { error: "Ein Naturbuch führen registrierte Spieler; registriere dich dafür." });
					const bad = await writeNote(store.space, w, me.accountId, b.page, b.text);
					return bad ? json(res, 400, { error: bad }) : json(res, 200, { ok: true });
				}
				if (p === "/api/alias") {
					const me = await accounts.resolve(cookieOf(req, COOKIE));
					if (!me) return json(res, 401, { error: "Nicht angemeldet" });
					if (!loginByIp(ip)) return json(res, 429, { error: "Zu viele Versuche; bitte in einer Minute noch einmal" });
					return json(res, 200, meView(await accounts.setAlias(me.accountId, String(b.alias ?? ""))));
				}
				if (p === "/api/admin/settings") return json(res, 200, await adminSettings(await accounts.resolve(cookieOf(req, COOKIE)), b));
				if (p === "/api/admin/admins") {
					const me = await accounts.resolve(cookieOf(req, COOKIE));
					if (!me?.admin) return json(res, 403, { error: "Nur für Admins" });
					if (typeof b.name !== "string" || !b.name.trim() || typeof b.admin !== "boolean") return json(res, 400, { error: "name und admin (true oder false) erwartet" });
					await accounts.setAdmin(me, b.name, b.admin);
					return json(res, 200, await accounts.admins(me));
				}
				if (p === "/api/logout") {
					await accounts.closeSession(cookieOf(req, COOKIE));
					return json(res, 200, meView(null), { "set-cookie": cookie(req, null) });
				}
				return json(res, 404, { error: "Unbekannter Aufruf" });
			}
			if (nextHandler) return await nextHandler(req, res);
			if (o.pages && servePage(o.pages, req, res, p)) return;
			res.writeHead(404, { "content-type": "text/plain" });
			res.end("Not found");
		} catch (e) {
			if (res.headersSent) return void res.end();
			if (e instanceof AuthError) return json(res, e.status, { error: e.message });
			console.error("[web]", (e as Error).message);
			json(res, 500, { error: "Das ging gerade nicht; bitte noch einmal" });
		}
	};

	const server = http.createServer((req, res) => void handle(req, res));
	// upgraded sockets (ours and Next's HMR) are not closed by server.close(): track every socket and destroy them
	const conns = new Set<import("node:net").Socket>();
	server.on("connection", (s) => { conns.add(s); s.on("close", () => conns.delete(s)); });
	let sockets = 0;
	server.on("upgrade", (req, socket, head) => {
		if (new URL(req.url ?? "/", "http://localhost").pathname !== "/ws") { if (nextUpgrade) nextUpgrade(req, socket, head); else socket.destroy(); return; }
		// a browser sends its origin: only this site's own pages may open a game socket with the cookie
		const origin = req.headers.origin;
		if (origin !== undefined && URL.parse(origin)?.host !== req.headers.host) return void socket.destroy();
		if (sockets >= 1024 || !allowed(clientIp(req))) return void socket.destroy();
		void accounts.resolve(cookieOf(req, COOKIE)).then((me) => {
			if (!me) return void socket.destroy();
			const ws = upgradeWebSocket(req, socket, head, { maxMessagesPerMin: 600 });
			if (!ws) return;
			sockets++; ws.onClose(() => { sockets--; });
			void gateway.attach(ws, me, protocolOf(req.url ?? "/"), new URL(req.url ?? "/", "http://localhost").searchParams.get("packs") === "1").catch((e) => { console.error("[web] websocket attach failed:", (e as Error).message); ws.close(); });
		}, () => socket.destroy());
	});
	const port = o.port ?? Number(process.env.PORT ?? 3900), bind = o.bind ?? process.env.SPACES_MMO_BIND ?? "127.0.0.1";
	await new Promise<void>((ok, fail) => { server.once("error", fail); server.listen(port, bind, () => ok()); });
	const addr = server.address();
	const actual = typeof addr === "object" && addr ? addr.port : port;
	// the link the start shows must open from other machines too: the address it is bound to (all of them: loopback)
	const host = bind === "0.0.0.0" || bind === "::" ? "127.0.0.1" : bind.includes(":") ? `[${bind}]` : bind;
	return {
		url: `http://${host}:${actual}`, port: actual, accounts, gateway,
		async close() { await proc.stop(); await gateway.close(); await new Promise<void>((r) => { server.close(() => r()); server.closeAllConnections?.(); for (const s of conns) s.destroy(); }); world.close(); store.close(); },
	};
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
	const dev = process.argv.includes("--dev");
	// the page: Next's dev server while developing, else the export in out/ (server/pages.ts; SPACES_MMO_PAGES names
	// another folder); SPACES_MMO_NO_NEXT=1 serves none (the API, the assets and the game socket only)
	const pages = process.env.SPACES_MMO_NO_NEXT === "1" ? false : dev ? "next" : resolve(ROOT, process.env.SPACES_MMO_PAGES || "out");
	if (pages && pages !== "next" && !exportedBuild(pages)) console.warn(`[web] no exported page in ${pages} (npm run build writes it)`);
	const srv = await startServer({ useNext: pages === "next", dev, ...(pages && pages !== "next" ? { pages } : {}) });
	const pub = process.env.SPACES_MMO_PUBLIC_URL;
	console.log(`[web] spaces-mmo listening on ${srv.url}${pub && pub !== srv.url ? ` (in the container; open ${pub})` : ""}`);
	for (const sig of ["SIGINT", "SIGTERM"] as const) process.on(sig, () => {
		// dev: exit at once, so `node --watch` can start the replacement before Next's dev lock is still held
		if (dev) process.exit(0);
		setTimeout(() => process.exit(0), 3000).unref();
		void srv.close().finally(() => process.exit(0));
	});
}
