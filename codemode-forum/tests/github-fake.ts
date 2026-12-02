// A fake GitHub for tests/github.test.ts (docs/forum-github-plan-2026-12-02.en.md, phase 1): the authorization page
// (it agrees at once, as the person `next`), the token endpoint with codes and rotating refresh tokens, the API calls
// FORUM makes, and the revocation of a grant. Everything it handed out is kept, so a test can look for it elsewhere.
import http from "node:http";
import { randomBytes } from "node:crypto";
import type { AddressInfo } from "node:net";

type Account = { login: string; id: number; installations: Array<{ id: number; repos: Array<{ full_name: string; private: boolean }> }> };
type Grant = { login: string; exp: number };

export type GithubFake = Awaited<ReturnType<typeof startGithubFake>>;

export async function startGithubFake(o: { clientId: string; secret: string; accessS?: number; refreshS?: number }) {
	const accounts = new Map<string, Account>();
	const codes = new Map<string, { login: string; redirect: string }>();
	const access = new Map<string, Grant>(), refresh = new Map<string, Grant>();
	/** Every secret it handed out: codes and tokens. */
	const issued: string[] = [];
	const log: string[] = [];
	const fake = {
		url: "",
		/** Who agrees on the next authorization page. */
		next: "",
		/** Seconds an access token lasts (0: forever, as without expiring tokens), and a refresh token. */
		accessS: o.accessS ?? 28_800, refreshS: o.refreshS ?? 15_897_600,
		issued, log,
		account(login: string, repos: Array<{ full_name: string; private: boolean }>, more: Array<{ full_name: string; private: boolean }> = []) {
			accounts.set(login, { login, id: 1000 + accounts.size, installations: [{ id: 10 + accounts.size, repos }, ...(more.length ? [{ id: 50 + accounts.size, repos: more }] : [])] });
		},
		/** The person revoked FORUM on GitHub: every token of theirs stops counting. */
		revoke(login: string) {
			for (const m of [access, refresh]) for (const [k, g] of m) if (g.login === login) m.delete(k);
		},
		/** Every access token runs out now (refresh tokens stay). */
		expireAccess() { for (const g of access.values()) g.exp = Date.now() - 1; },
		tokensOf: (login: string) => [...access].filter(([, g]) => g.login === login).map(([k]) => k),
		close: () => new Promise<void>((r) => server.close(() => r())),
	};
	const mint = (prefix: string) => { const t = prefix + randomBytes(18).toString("hex"); issued.push(t); return t; };
	const grant = (login: string) => {
		const a = mint("ghu_"), r = mint("ghr_"), now = Date.now();
		access.set(a, { login, exp: fake.accessS ? now + fake.accessS * 1000 : Infinity });
		refresh.set(r, { login, exp: now + fake.refreshS * 1000 });
		return { access_token: a, token_type: "bearer", scope: "", ...(fake.accessS ? { expires_in: fake.accessS, refresh_token: r, refresh_token_expires_in: fake.refreshS } : {}) };
	};
	const send = (res: http.ServerResponse, status: number, body?: unknown) => { res.writeHead(status, { "content-type": "application/json" }); res.end(body === undefined ? "" : JSON.stringify(body)); };
	const bodyOf = (req: http.IncomingMessage) => new Promise<string>((ok) => { let s = ""; req.on("data", (c) => (s += c)); req.on("end", () => ok(s)); });
	const server = http.createServer(async (req, res) => {
		const u = new URL(req.url ?? "/", "http://x"), auth = String(req.headers.authorization ?? "");
		log.push(`${req.method} ${u.pathname}`);
		if (req.method === "GET" && u.pathname === "/login/oauth/authorize") {
			if (u.searchParams.get("client_id") !== o.clientId || !accounts.has(fake.next)) return send(res, 400, { error: "bad authorize" });
			const code = mint("code_"), redirect = u.searchParams.get("redirect_uri") ?? "";
			codes.set(code, { login: fake.next, redirect });
			const back = new URL(redirect);
			back.searchParams.set("code", code);
			back.searchParams.set("state", u.searchParams.get("state") ?? "");
			res.writeHead(302, { location: back.toString() });
			return res.end();
		}
		if (req.method === "POST" && u.pathname === "/login/oauth/access_token") {
			const f = new URLSearchParams(await bodyOf(req));
			if (String(req.headers.accept) !== "application/json") return send(res, 406, {});
			if (f.get("client_id") !== o.clientId || f.get("client_secret") !== o.secret) return send(res, 200, { error: "incorrect_client_credentials" });
			if (f.get("grant_type") === "refresh_token") {
				const g = refresh.get(f.get("refresh_token") ?? "");
				if (!g || g.exp <= Date.now()) return send(res, 200, { error: "bad_refresh_token", error_description: "The refresh token passed is incorrect or expired." });
				refresh.delete(f.get("refresh_token")!);
				log.push(`refresh ${g.login}`);
				return send(res, 200, grant(g.login));
			}
			const c = codes.get(f.get("code") ?? "");
			codes.delete(f.get("code") ?? "");
			if (!c) return send(res, 200, { error: "bad_verification_code" });
			return send(res, 200, grant(c.login));
		}
		const m = /^\/applications\/([^/]+)\/grant$/.exec(u.pathname);
		if (req.method === "DELETE" && m) {
			if (m[1] !== o.clientId || auth !== `Basic ${Buffer.from(`${o.clientId}:${o.secret}`).toString("base64")}`) return send(res, 401, { message: "Requires authentication" });
			const g = access.get(JSON.parse((await bodyOf(req)) || "{}").access_token ?? "");
			if (!g) return send(res, 422, { message: "Validation Failed" });
			fake.revoke(g.login);
			log.push(`revoked ${g.login}`);
			return send(res, 204);
		}
		// the API, with a person's token
		const g = access.get(auth.replace(/^Bearer /, ""));
		if (!g || g.exp <= Date.now()) return send(res, 401, { message: "Bad credentials" });
		const a = accounts.get(g.login)!;
		if (req.method === "GET" && u.pathname === "/user") return send(res, 200, { login: a.login, id: a.id });
		if (req.method === "GET" && u.pathname === "/user/installations") return send(res, 200, { total_count: a.installations.length, installations: a.installations.map((i) => ({ id: i.id })) });
		const r = /^\/user\/installations\/(\d+)\/repositories$/.exec(u.pathname);
		if (req.method === "GET" && r) {
			const i = a.installations.find((x) => x.id === Number(r[1]));
			if (!i) return send(res, 404, { message: "Not Found" });
			const per = Number(u.searchParams.get("per_page") || 30), page = Number(u.searchParams.get("page") || 1);
			return send(res, 200, { total_count: i.repos.length, repositories: i.repos.slice((page - 1) * per, page * per) });
		}
		send(res, 404, { message: "Not Found" });
	});
	await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
	fake.url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
	return fake;
}
