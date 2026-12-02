// A person's GitHub connection (docs/forum-github-plan-2026-12-02.en.md, phase 1) against the fake GitHub of
// tests/github-fake.ts: connecting from the settings, the repositories reached, a token that runs out and is
// refreshed, a connection revoked on GitHub, disconnecting; a forged, reused or foreign start is refused; the App's
// secret, the code and the tokens are in no entry of the space, no answer of the web process and no page.
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loginConfig } from "../server/auth.ts";
import { githubConfig } from "../server/github-host.ts";
import { githubBase } from "../server/github.ts";
import { askSources } from "../server/source-host.ts";
import { startServer, startStack, type Stack } from "./stack.ts";
import { startDevIdp, type DevIdp } from "./support/dev-idp.ts";
import { Browser, ORIGIN, type Res } from "./support/browser.ts";
import { startGithubFake, type GithubFake } from "./github-fake.ts";

process.env.FORUM_REQ_PER_MIN = "10000";
const CLIENT = "Iv1.forumtest", SECRET = `secret-${Date.now().toString(36)}-forum-test-app`;

type Srv = Awaited<ReturnType<typeof startServer>>;
type Ctx = { root: string; dir: string; cache: string; stack: Stack; idp: DevIdp; srv: Srv; gh: GithubFake; pages: string[]; logs: string[]; person: (name: string) => Promise<{ b: Browser; id: string }> };
/** A bare repository `<owner>/<name>.git` under `root` with these files, one commit on main; its commit. */
function bare(root: string, full: string, files: Record<string, string>): string {
	const work = join(root, "work", full);
	mkdirSync(work, { recursive: true });
	const git = (...args: string[]) => execFileSync("git", ["-C", work, "-c", "user.name=test", "-c", "user.email=test@example.org", "-c", "commit.gpgsign=false", ...args], { encoding: "utf8" }).trim();
	git("init", "-q", "-b", "main");
	for (const [path, text] of Object.entries(files)) { mkdirSync(join(work, path, ".."), { recursive: true }); writeFileSync(join(work, path), text); }
	git("add", "-A"); git("commit", "-q", "-m", "first");
	execFileSync("git", ["clone", "-q", "--bare", work, join(root, "git", `${full}.git`)]);
	execFileSync("git", ["-C", join(root, "git", `${full}.git`), "config", "uploadpack.allowAnySHA1InWant", "true"]);
	return git("rev-parse", "HEAD");
}

async function setUp(o: { accessS?: number } = {}): Promise<Ctx> {
	const root = mkdtempSync(join(tmpdir(), "forum-github-")), dir = join(root, "github"), cache = join(root, "cache");
	bare(root, "alice/app", { "README.md": "# App\nThe app shows the starry sky.\n", "src/main.ts": "export const SKY = true;\n" });
	bare(root, "bob/notes", { "README.md": "# Notes of bob\n" });
	const gh = await startGithubFake({ clientId: CLIENT, secret: SECRET, gitRoot: join(root, "git"), ...(o.accessS !== undefined ? { accessS: o.accessS } : {}) });
	gh.account("alice", [{ full_name: "alice/app", private: true }, { full_name: "alice/site", private: false }], [{ full_name: "acme/shop", private: true }]);
	gh.account("bob", [{ full_name: "bob/notes", private: true }]);
	// the web process runs in this one: it reads GitHub's address from here
	process.env.FORUM_TEST = "1"; process.env.FORUM_TEST_GITHUB = gh.url;
	const stack = await startStack({ dbPath: join(root, "space.sqlite"), model: false, agents: false });
	const src = await stack.sources({ env: { FORUM_TEST: "1", FORUM_TEST_GITHUB: gh.url, FORUM_GITHUB_CLIENT_ID: CLIENT, FORUM_GITHUB_CLIENT_SECRET: SECRET, FORUM_GITHUB_APP_SLUG: "forum-test", FORUM_GITHUB_DIR: dir, FORUM_GIT_CACHE: cache } });
	// what the sources process writes, to look for secrets in
	const logs: string[] = [];
	src.stdout?.on("data", (d) => logs.push(String(d)));
	src.stderr?.on("data", (d) => logs.push(String(d)));
	const idp = await startDevIdp({ clients: [{ clientId: "forum-test", clientSecret: "s3cret", redirectUris: [`${ORIGIN}/auth/callback`] }] });
	const srv = await startServer({ stack, login: loginConfig({ FORUM_LOGIN: "oidc", FORUM_PUBLIC_ORIGIN: ORIGIN, FORUM_OIDC_ISSUER: idp.issuer, FORUM_OIDC_CLIENT_ID: "forum-test", FORUM_OIDC_CLIENT_SECRET: "s3cret", FORUM_ADMINS: `${idp.issuer} ada` }) });
	const pages: string[] = [];
	const person = async (name: string) => {
		const b = new Browser(srv.url);
		await b.signIn(idp, name);
		// every answer this browser gets is kept, to look for secrets in
		const req = b.request.bind(b);
		b.request = async (...a: Parameters<Browser["request"]>) => { const r = await req(...a); pages.push(r.body, JSON.stringify(r.headers)); return r; };
		return { b, id: (await b.request("GET", "/api/me")).json.user.id as string };
	};
	return { root, dir, cache, stack, idp, srv, gh, pages, logs, person };
}
const tearDown = async (c: Ctx) => { await c.srv.close(); await c.idp.close(); await c.stack.close(); await c.gh.close(); rmSync(c.root, { recursive: true, force: true }); delete process.env.FORUM_TEST_GITHUB; };

const until = async <T>(what: string, fn: () => Promise<T | undefined | null | false>, ms = 20_000): Promise<T> => {
	const end = Date.now() + ms;
	for (;;) {
		const v = await fn();
		if (v) return v;
		if (Date.now() > end) throw new Error(`waited in vain for ${what}`);
		await new Promise((r) => setTimeout(r, 150));
	}
};
const state = async (b: Browser) => (await b.request("GET", "/api/me/github")).json;
/** /github/connect, GitHub's page agreeing as `login`, and where GitHub sends the browser back. */
async function toGithub(c: Ctx, b: Browser, login: string): Promise<URL> {
	await until("GitHub set up", async () => (await state(b)).available);
	const start = await b.request("GET", "/github/connect");
	assert.equal(start.status, 302, start.body);
	const at = new URL(String(start.headers.location));
	assert.equal(at.origin + at.pathname, `${c.gh.url}/login/oauth/authorize`);
	assert.equal(at.searchParams.get("redirect_uri"), `${ORIGIN}/github/callback`);
	assert.equal(at.searchParams.get("prompt"), "select_account", "GitHub lets the person choose the account");
	assert.match(String(start.headers["set-cookie"]), /__Host-forum-github=[^;]+; Path=\/; Secure; HttpOnly; SameSite=Lax/);
	c.gh.next = login;
	const r = await fetch(at, { redirect: "manual" });
	return new URL(String(r.headers.get("location")));
}
const back = (b: Browser, u: URL): Promise<Res> => b.request("GET", u.pathname + u.search, { origin: null });
const connect = async (c: Ctx, b: Browser, login: string) => back(b, await toGithub(c, b, login));
const repos = (b: Browser) => b.post("/api/me/github/repos", {});

test("the App from the environment: all three or none; GitHub's address is github.com outside the tests", () => {
	assert.equal(githubConfig({}), null);
	assert.throws(() => githubConfig({ FORUM_GITHUB_CLIENT_ID: "Iv1.x" }), /needs FORUM_GITHUB_CLIENT_ID, FORUM_GITHUB_CLIENT_SECRET and FORUM_GITHUB_APP_SLUG/);
	const cfg = githubConfig({ FORUM_GITHUB_CLIENT_ID: "Iv1.x", FORUM_GITHUB_CLIENT_SECRET: "s", FORUM_GITHUB_APP_SLUG: "forum", FORUM_GITHUB_DIR: "/d" })!;
	assert.deepEqual([cfg.base, cfg.api, cfg.dir], ["https://github.com", "https://api.github.com", "/d"]);
	assert.throws(() => githubConfig({ FORUM_GITHUB_CLIENT_ID: "Iv1.x", FORUM_GITHUB_CLIENT_SECRET: "s", FORUM_GITHUB_APP_SLUG: "Forum App" }), /not one of GitHub's/);
	assert.equal(githubBase({ FORUM_TEST_GITHUB: "http://127.0.0.1:9" }), "https://github.com", "the fake only in a test");
	assert.equal(githubBase({ FORUM_TEST: "1", FORUM_TEST_GITHUB: "http://127.0.0.1:9/x" }), "http://127.0.0.1:9");
	assert.throws(() => githubBase({ FORUM_TEST: "1", FORUM_TEST_GITHUB: "http://example.org" }), /127\.0\.0\.1/);
});

test("connect, the repositories reached, disconnect: tokens only in the person's file, never in the space or a page", async () => {
	const c = await setUp();
	try {
		const a = await c.person("alice-oidc"), bo = await c.person("bob-oidc");
		assert.deepEqual(await state(a.b), { available: true, install: `${c.gh.url}/apps/forum-test/installations/new`, manage: `${c.gh.url}/settings/installations` });
		const done = await connect(c, a.b, "alice");
		assert.equal(done.status, 200, done.body);
		assert.match(done.body, /Connected as alice/);
		assert.match(String(done.headers["set-cookie"]), /__Host-forum-github=; .*Max-Age=0/, "the binding is cleared");
		assert.equal((await state(a.b)).login, "alice");
		assert.equal((await state(bo.b)).login, undefined, "only the person's own");
		// the file: the person's, mode 600, in a directory of 700
		const file = join(c.dir, `${a.id}.json`);
		assert.equal(statSync(c.dir).mode & 0o777, 0o700);
		assert.equal(statSync(file).mode & 0o777, 0o600);
		assert.deepEqual(readdirSync(c.dir), [`${a.id}.json`]);
		const tokens = JSON.parse(readFileSync(file, "utf8"));
		assert.equal(tokens.login, "alice");
		assert.deepEqual(c.gh.tokensOf("alice"), [tokens.access]);

		const r = await repos(a.b);
		assert.equal(r.status, 200, r.body);
		assert.deepEqual(r.json, { ok: true, repos: [{ name: "acme/shop", private: true }, { name: "alice/app", private: true }, { name: "alice/site", private: false }] });
		const rb = await repos(bo.b);
		assert.equal(rb.status, 409);
		assert.match(rb.json.error, /Not connected to GitHub/, "another person reaches nothing of alice's");

		// disconnect: the grant revoked at GitHub, the file and the person's cache gone
		mkdirSync(join(c.cache, "people", a.id), { recursive: true });
		const gone = await a.b.post("/api/me/github/unlink", {});
		assert.deepEqual([gone.status, gone.json], [200, { ok: true, revoked: true }]);
		assert.ok(c.gh.log.includes("revoked alice"));
		assert.ok(!existsSync(file) && !existsSync(join(c.cache, "people", a.id)));
		assert.equal((await state(a.b)).login, undefined);
		assert.deepEqual(c.gh.tokensOf("alice"), []);

		// nothing GitHub handed out, nor the App's secret, is in the space's files or in what the browsers got
		const secrets = [SECRET, ...c.gh.issued];
		assert.ok(c.gh.issued.length >= 3);
		for (const f of readdirSync(c.root).filter((n) => n.startsWith("space.sqlite"))) {
			const bytes = readFileSync(join(c.root, f));
			for (const s of secrets) assert.equal(bytes.indexOf(s), -1, `a secret in ${f}`);
		}
		for (const s of secrets) assert.ok(!c.pages.some((p) => p.includes(s)), "a secret in an answer of the web process");
		for (const s of secrets) assert.ok(!c.logs.some((l) => l.includes(s)), "a secret in the sources process's output");
	} finally { await tearDown(c); }
});

test("a start is the browser's and the person's, once: forged, reused, from another browser or refused at GitHub", async () => {
	const c = await setUp();
	try {
		const a = await c.person("alice-oidc"), bo = await c.person("bob-oidc");
		const forged = await back(a.b, new URL(`${ORIGIN}/github/callback?code=x&state=made-up`));
		assert.equal(forged.status, 400);
		assert.match(forged.body, /not begun in this browser/);
		// GitHub sends bob's browser back with alice's start: refused, and the start is spent
		const u = await toGithub(c, a.b, "alice");
		const other = await back(bo.b, u);
		assert.equal(other.status, 400);
		assert.equal((await back(a.b, u)).status, 400, "taken once, even by a wrong browser");
		assert.equal((await state(a.b)).login, undefined);
		assert.equal((await state(bo.b)).login, undefined);
		// a callback used twice: the second is refused, the connection stays
		const u2 = await toGithub(c, a.b, "alice");
		const jar = new Map(a.b.jar);
		assert.equal((await back(a.b, u2)).status, 200);
		a.b.jar = jar;
		assert.equal((await back(a.b, u2)).status, 400);
		assert.equal((await state(a.b)).login, "alice");
		// the person said no at GitHub
		const no = await back(bo.b, new URL(`${ORIGIN}/github/callback?error=access_denied&state=x`));
		assert.equal(no.status, 400);
		assert.match(no.body, /not connected \(access_denied\)/);
		// signed out, the way there is closed
		const anon = new Browser(c.srv.url);
		assert.equal((await anon.request("GET", "/github/connect")).status, 401);
		assert.equal((await anon.request("GET", "/api/me/github")).status, 401);
	} finally { await tearDown(c); }
});

test("a token that runs out is refreshed; revoked on GitHub, the connection ends and is forgotten", async () => {
	const c = await setUp({ accessS: 3600 });
	try {
		const a = await c.person("alice-oidc");
		assert.equal((await connect(c, a.b, "alice")).status, 200);
		const first = JSON.parse(readFileSync(join(c.dir, `${a.id}.json`), "utf8"));
		c.gh.expireAccess();
		const r = await repos(a.b);
		assert.equal(r.status, 200, r.body);
		assert.ok(c.gh.log.includes("refresh alice"));
		const now = JSON.parse(readFileSync(join(c.dir, `${a.id}.json`), "utf8"));
		assert.notEqual(now.access, first.access);
		assert.notEqual(now.refresh, first.refresh, "GitHub's refresh tokens rotate");
		// revoked on GitHub: the token is refused and cannot be refreshed
		c.gh.revoke("alice");
		const ended = await repos(a.b);
		assert.equal(ended.status, 409);
		assert.equal(ended.json.ended, true);
		assert.match(ended.json.error, /has ended/);
		assert.ok(!existsSync(join(c.dir, `${a.id}.json`)));
		assert.equal((await state(a.b)).login, undefined);
		// expired and the refresh refused: the same
		assert.equal((await connect(c, a.b, "alice")).status, 200);
		c.gh.revoke("alice");
		c.gh.expireAccess();
		assert.equal((await repos(a.b)).json.ended, true);
		assert.equal((await state(a.b)).login, undefined);
		// a token near its end by the file's own clock (an hour later) is refreshed before it is used, without a refusal first;
		// a fresh one is not
		assert.equal((await connect(c, a.b, "alice")).status, 200);
		assert.equal((await repos(a.b)).status, 200);
		const file = join(c.dir, `${a.id}.json`), t = JSON.parse(readFileSync(file, "utf8"));
		writeFileSync(file, JSON.stringify({ ...t, accessExp: Date.now() + 10_000, ts: Date.now() - 3600_000 }), { mode: 0o600 });
		const refreshes = c.gh.log.filter((l) => l === "refresh alice").length, asked = c.gh.log.length;
		assert.equal((await repos(a.b)).status, 200);
		assert.equal(c.gh.log.filter((l) => l === "refresh alice").length, refreshes + 1);
		for (const s of [SECRET, ...c.gh.issued]) assert.ok(!c.logs.some((l) => l.includes(s)), "a secret in the sources process's output");
		assert.deepEqual(c.gh.log.slice(asked), ["POST /login/oauth/access_token", "refresh alice", "GET /user/installations", "GET /user/installations/10/repositories", "GET /user/installations/50/repositories"], "refreshed first, no call refused");
	} finally { await tearDown(c); }
});

test("a person's private repository as a task's source: their connection fetches it into their own cache, checked anew for each task", async () => {
	const c = await setUp();
	try {
		const a = await c.person("alice-oidc"), bo = await c.person("bob-oidc");
		assert.equal((await connect(c, a.b, "alice")).status, 200);
		assert.equal((await connect(c, bo.b, "bob")).status, 200);
		const BRIEF = "Describe the existing app and what it does for its users.";
		assert.equal((await a.b.post("/api/rooms", { room: "sky" })).status, 200);
		const made = await a.b.post("/api/rooms/sky/task", { brief: BRIEF, repo: { github: "alice/app", ref: "main" } });
		assert.equal(made.status, 200, made.body);
		const blockId = made.json.blockId as string;
		const src = (await c.stack.space.readAll({ type: "PlanSource", fields: { session: "sky", blockId, sourceId: "repo" } }, { limit: 5 }))[0]!.fields as any;
		assert.deepEqual({ name: src.name, url: src.url, via: src.via, private: src.private, ref: src.ref, files: src.files }, { name: `${new URL(c.gh.url).host}/alice/app`, url: `${c.gh.url}/alice/app`, via: a.id, private: true, ref: "main", files: 2 });
		const key = { session: "sky", blockId, ts: Date.now() };
		const read = async (n: string) => (await askSources(c.stack.space, { requestId: `gh-${n}`, ...key, op: "call", sourceId: "repo", call: { op: "read", path: "README.md" } })).text!;
		assert.match(await read("1"), /The app shows the starry sky/);
		// git was given the token as a header; it is in no file of the cache, and the cache is alice's alone
		assert.ok(c.gh.gitAuth.length && c.gh.gitAuth.every((h) => h.startsWith("Basic ")));
		assert.deepEqual(readdirSync(c.cache), ["people"]);
		assert.deepEqual(readdirSync(join(c.cache, "people")), [a.id]);
		const [repoDir] = readdirSync(join(c.cache, "people", a.id));
		const config = readFileSync(join(c.cache, "people", a.id, repoDir!, "config"), "utf8");
		for (const s of [SECRET, ...c.gh.issued]) assert.ok(!config.includes(s), "a secret in the repository's config");
		for (const s of [SECRET, ...c.gh.issued]) assert.ok(!c.logs.some((l) => l.includes(s)), "a secret in the sources process's output");

		// bob names alice's repository: his connection does not reach it, nothing of alice's cache serves him
		assert.equal((await bo.b.post("/api/rooms", { room: "bobs" })).status, 200);
		const theirs = await bo.b.post("/api/rooms/bobs/task", { brief: BRIEF, repo: { github: "alice/app", ref: "main" } });
		assert.notEqual(theirs.status, 200);
		assert.match(theirs.json.error, /does not reach it/);
		assert.deepEqual(readdirSync(join(c.cache, "people")), [a.id]);
		for (const bad of ["alice", "alice/..", "../x/y", "a/b/c"]) assert.match((await bo.b.post("/api/rooms/bobs/task", { brief: BRIEF, repo: { github: bad } })).json.error, /owner\/name/);
		// a person without a connection, and one who names an address: as before, an admin's
		const carol = await c.person("carol-oidc");
		assert.equal((await carol.b.post("/api/rooms", { room: "carols" })).status, 200);
		assert.match((await carol.b.post("/api/rooms/carols/task", { brief: BRIEF, repo: { github: "alice/app" } })).json.error, /Not connected to GitHub/);
		assert.match((await carol.b.post("/api/rooms/carols/task", { brief: BRIEF, repo: { url: `${c.gh.url}/alice/app` } })).json.error, /admin login/);

		// alice takes the repository off FORUM on GitHub: a new task is refused, the task made before still reads its commit
		c.gh.drop("alice", "alice/app");
		const again = await a.b.post("/api/rooms/sky/task", { brief: BRIEF, repo: { github: "alice/app", ref: "main" } });
		assert.match(again.json.error, /does not reach it/);
		assert.match(await read("2"), /The app shows the starry sky/);
	} finally { await tearDown(c); }
});
