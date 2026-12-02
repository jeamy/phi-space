// A fake GitHub for tests/github.test.ts (docs/forum-github-plan-2026-12-02.en.md, phase 1): the authorization page
// (it agrees at once, as the person `next`), the token endpoint with codes and rotating refresh tokens, the API calls
// FORUM makes, the revocation of a grant, and git over http for the repositories under `gitRoot` (`git http-backend`;
// `<owner>/<name>.git` there), each only with the token of a person who reaches it. Everything it handed out is kept,
// so a test can look for it elsewhere.
import http from "node:http";
import { spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import type { AddressInfo } from "node:net";

type Account = { login: string; id: number; installations: Array<{ id: number; repos: Array<{ full_name: string; private: boolean }> }> };
type Grant = { login: string; exp: number };

export type GithubFake = Awaited<ReturnType<typeof startGithubFake>>;

export async function startGithubFake(o: { clientId: string; secret: string; accessS?: number; refreshS?: number; gitRoot?: string }) {
	const accounts = new Map<string, Account>();
	const codes = new Map<string, { login: string; redirect: string; challenge: string }>();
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
		/** Takes a repository away from a person's installations (they chose it off on GitHub). */
		drop(login: string, full: string) { for (const i of accounts.get(login)?.installations ?? []) i.repos = i.repos.filter((r) => r.full_name !== full); },
		/** The Authorization headers git sent, to see that it sent one. */
		gitAuth: [] as string[],
		/** The App may only read (Contents: read-only): every write of the Git Data API is refused as GitHub does. */
		readOnly: false,
		loseNextRefReply: false,
		inspectTreeWrite: undefined as (() => Promise<void>) | undefined,
		/** "<login> <owner/name>": the person may read that repository but not write to it. */
		noWrite: new Set<string>(),
		/** Refs moved with force (there should be none). */
		forced: [] as string[],
		/** A repository's branches and the files at a branch (the Git Data API's side, apart from the git server's). */
		branches: (full: string) => Object.fromEntries(repoOf(full).refs),
		filesAt: (full: string, branch: string) => { const r = repoOf(full), c = r.commits.get(r.refs.get(branch) ?? ""); return c ? Object.fromEntries(r.trees.get(c.tree) ?? []) : null; },
		commitAt: (full: string, branch: string) => { const r = repoOf(full); return r.commits.get(r.refs.get(branch) ?? "") ?? null; },
		close: () => new Promise<void>((r) => { server.closeAllConnections(); server.close(() => r()); }),
	};
	/** Each repository's objects for the Git Data API: main with one commit of a README, made when first asked. */
	type Commit = { tree: string; parents: string[]; message: string; author: unknown; by: string };
	const repos = new Map<string, { refs: Map<string, string>; commits: Map<string, Commit>; trees: Map<string, Map<string, string>> }>();
	const hex = () => randomBytes(20).toString("hex");
	function repoOf(full: string) {
		let r = repos.get(full);
		if (!r) {
			const tree = hex(), commit = hex();
			r = { refs: new Map([["main", commit]]), commits: new Map([[commit, { tree, parents: [], message: "first", author: null, by: "" }]]), trees: new Map([[tree, new Map([["README.md", `# ${full}\n`]])]]) };
			repos.set(full, r);
		}
		return r;
	}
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
			codes.set(code, { login: fake.next, redirect, challenge: u.searchParams.get("code_challenge") ?? "" });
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
			if (!c || f.get("redirect_uri") !== c.redirect || createHash("sha256").update(f.get("code_verifier") ?? "").digest("base64url") !== c.challenge) return send(res, 200, { error: "bad_verification_code" });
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
		// git over http: a person's token as the password of a Basic header, for a repository they reach
		const gm = /^\/([^/]+)\/([^/]+?)(?:\.git)?\/(info\/refs|git-upload-pack)$/.exec(u.pathname);
		if (gm && o.gitRoot) {
			fake.gitAuth.push(auth);
			const basic = /^Basic (.+)$/.exec(auth), pair = basic ? Buffer.from(basic[1]!, "base64").toString("utf8") : "";
			const who = access.get(pair.slice(pair.indexOf(":") + 1));
			const reach = who && who.exp > Date.now() && reaches(who.login, `${gm[1]}/${gm[2]}`);
			if (!reach) { res.writeHead(404, { "content-type": "text/plain" }); return res.end("Repository not found."); }
			log.push(`git ${gm[3]} ${gm[1]}/${gm[2]}`);
			return backend(req, res, `/${gm[1]}/${gm[2]}.git/${gm[3]}`, u.search.slice(1));
		}
		// the API, with a person's token
		const g = access.get(auth.replace(/^Bearer /, ""));
		if (!g || g.exp <= Date.now()) return send(res, 401, { message: "Bad credentials" });
		const a = accounts.get(g.login)!;
		// GitHub's Git Data API (phase 4), on the repositories this person's installations reach
		const gd = /^\/repos\/([^/]+)\/([^/]+)\/git\/(.+)$/.exec(u.pathname);
		if (gd) {
			const full = `${gd[1]}/${gd[2]}`, what = gd[3]!, r = repoOf(full);
			if (!reaches(g.login, full)) return send(res, 404, { message: "Not Found" });
			const writing = req.method !== "GET";
			if (writing && fake.readOnly) return send(res, 403, { message: "Resource not accessible by integration" });
			if (writing && fake.noWrite.has(`${g.login} ${full}`)) return send(res, 403, { message: `Permission to ${full} denied` });
			const b = writing ? JSON.parse((await bodyOf(req)) || "{}") : {};
			const ref = /^refs?\/heads\/(.+)$/.exec(what)?.[1];
			if (req.method === "GET" && ref) { const sha = r.refs.get(decodeURIComponent(ref)); return sha ? send(res, 200, { ref: `refs/heads/${ref}`, object: { sha, type: "commit" } }) : send(res, 404, { message: "Not Found" }); }
			const cm = /^commits\/([0-9a-f]{40})$/.exec(what);
			if (req.method === "GET" && cm) { const c = r.commits.get(cm[1]!); return c ? send(res, 200, { sha: cm[1], tree: { sha: c.tree }, parents: c.parents.map((sha) => ({ sha })) }) : send(res, 404, { message: "Not Found" }); }
			const tr = /^trees\/([0-9a-f]{40})$/.exec(what);
			if (req.method === "GET" && tr) {
				const files = r.trees.get(tr[1]!);
				return files ? send(res, 200, { tree: [...files.keys()].map((path) => ({ path, type: "blob" })), truncated: false }) : send(res, 404, { message: "Not Found" });
			}
			if (req.method === "POST" && what === "trees") {
				await fake.inspectTreeWrite?.();
				const files = new Map(r.trees.get(String(b.base_tree)) ?? []);
				for (const x of b.tree ?? []) files.set(String(x.path), String(x.content));
				const base = r.trees.get(String(b.base_tree));
				if (base && files.size === base.size && [...files].every(([path, text]) => base.get(path) === text)) return send(res, 201, { sha: b.base_tree });
				const sha = hex(); r.trees.set(sha, files);
				return send(res, 201, { sha });
			}
			if (req.method === "POST" && what === "commits") {
				if (!r.trees.has(String(b.tree))) return send(res, 422, { message: "Tree not found" });
				const sha = hex(); r.commits.set(sha, { tree: String(b.tree), parents: (b.parents ?? []).map(String), message: String(b.message ?? ""), author: b.author ?? null, by: g.login });
				return send(res, 201, { sha });
			}
			if (req.method === "POST" && what === "refs") {
				const name = String(b.ref ?? "").replace(/^refs\/heads\//, "");
				if (r.refs.has(name)) return send(res, 422, { message: "Reference already exists" });
				r.refs.set(name, String(b.sha)); log.push(`ref ${full} ${name} new`);
				if (fake.loseNextRefReply) { fake.loseNextRefReply = false; return res.destroy(); }
				return send(res, 201, { ref: `refs/heads/${name}`, object: { sha: b.sha } });
			}
			if (req.method === "PATCH" && ref) {
				const name = decodeURIComponent(ref), now = r.refs.get(name);
				if (!now) return send(res, 422, { message: "Reference does not exist" });
				if (!b.force && !r.commits.get(String(b.sha))?.parents.includes(now)) return send(res, 422, { message: "Update is not a fast forward" });
				if (b.force) fake.forced.push(`${full} ${name}`);
				r.refs.set(name, String(b.sha)); log.push(`ref ${full} ${name} moved`);
				if (fake.loseNextRefReply) { fake.loseNextRefReply = false; return res.destroy(); }
				return send(res, 200, { ref: `refs/heads/${name}`, object: { sha: b.sha } });
			}
			return send(res, 404, { message: "Not Found" });
		}
		if (req.method === "GET" && u.pathname === "/user") return send(res, 200, { login: a.login, id: a.id });
		if (req.method === "GET" && u.pathname === "/user/installations") return send(res, 200, { total_count: a.installations.length, installations: a.installations.map((i) => ({ id: i.id })) });
		const rp = /^\/repos\/([^/]+)\/([^/]+)$/.exec(u.pathname);
		if (req.method === "GET" && rp) {
			const repo = a.installations.flatMap((i) => i.repos).find((x) => x.full_name.toLowerCase() === `${rp[1]}/${rp[2]}`.toLowerCase());
			return repo ? send(res, 200, { id: [...repo.full_name].reduce((n, c) => (Math.imul(n, 31) + c.charCodeAt(0)) >>> 0, 0), full_name: repo.full_name, private: repo.private, default_branch: "main", permissions: { pull: true, push: !fake.noWrite.has(`${g.login} ${repo.full_name}`) } }) : send(res, 404, { message: "Not Found" });
		}
		const r = /^\/user\/installations\/(\d+)\/repositories$/.exec(u.pathname);
		if (req.method === "GET" && r) {
			const i = a.installations.find((x) => x.id === Number(r[1]));
			if (!i) return send(res, 404, { message: "Not Found" });
			const per = Number(u.searchParams.get("per_page") || 30), page = Number(u.searchParams.get("page") || 1);
			return send(res, 200, { total_count: i.repos.length, repositories: i.repos.slice((page - 1) * per, page * per) });
		}
		send(res, 404, { message: "Not Found" });
	});
	const reaches = (login: string, full: string) => !!accounts.get(login)?.installations.some((i) => i.repos.some((x) => x.full_name === full));
	/** `git http-backend` behind a small CGI bridge, as in tests/remote.test.ts. */
	const backend = (req: http.IncomingMessage, res: http.ServerResponse, path: string, query: string) => {
		const child = spawn("git", ["http-backend"], { stdio: ["pipe", "pipe", "ignore"], env: { PATH: process.env.PATH, GIT_PROJECT_ROOT: o.gitRoot, GIT_HTTP_EXPORT_ALL: "1", REQUEST_METHOD: req.method, PATH_INFO: path, QUERY_STRING: query, CONTENT_TYPE: String(req.headers["content-type"] ?? ""), HTTP_CONTENT_ENCODING: String(req.headers["content-encoding"] ?? ""), GIT_PROTOCOL: String(req.headers["git-protocol"] ?? ""), REMOTE_ADDR: "127.0.0.1", ...(req.headers["content-length"] ? { CONTENT_LENGTH: String(req.headers["content-length"]) } : {}) } as unknown as NodeJS.ProcessEnv });
		req.pipe(child.stdin);
		child.stdin.on("error", () => {});
		let head: Buffer | null = Buffer.alloc(0);
		child.stdout.on("data", (d: Buffer) => {
			if (!head) return void res.write(d);
			head = Buffer.concat([head, d]);
			const at = head.indexOf("\r\n\r\n");
			if (at < 0) return;
			const lines = head.subarray(0, at).toString("latin1").split("\r\n").map((l) => [l.slice(0, l.indexOf(":")), l.slice(l.indexOf(":") + 1).trim()] as const);
			const status = Number(lines.find(([k]) => k.toLowerCase() === "status")?.[1].split(" ")[0] ?? 200);
			res.writeHead(status, Object.fromEntries(lines.filter(([k]) => k.toLowerCase() !== "status")));
			res.write(head.subarray(at + 4));
			head = null;
		});
		child.stdout.on("end", () => res.end());
	};
	await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
	fake.url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
	return fake;
}
