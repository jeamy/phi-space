// A person's GitHub connection (docs/forum-github-plan-2026-12-02.en.md, phase 1) against the fake GitHub of
// tests/github-fake.ts: connecting from the settings, the repositories reached, a token that runs out and is
// refreshed, a connection revoked on GitHub, disconnecting; a forged, reused or foreign start is refused; the App's
// secret, the code and the tokens are in no entry of the space, no answer of the web process and no page.
import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loginConfig } from "../server/auth.ts";
import { githubConfig } from "../server/github-host.ts";
import { githubBase, pushProblem } from "../server/github.ts";
import { askSources } from "../server/source-host.ts";
import { rawSpace } from "../server/sealed-space.ts";
import { writeVersion } from "../server/plandoc.ts";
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
		// The wrong browser cannot consume Alice's start.
		const u = await toGithub(c, a.b, "alice");
		const other = await back(bo.b, u);
		assert.equal(other.status, 400);
		assert.equal((await back(a.b, u)).status, 200);
		assert.equal((await state(a.b)).login, "alice");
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
		// a private repository is shared with the room only on the person's explicit tick
		assert.match((await a.b.post("/api/rooms/sky/task", { brief: BRIEF, repo: { github: "alice/app", ref: "main" } })).json.error, /Confirm sharing the private GitHub source/);
		const made = await a.b.post("/api/rooms/sky/task", { brief: BRIEF, repo: { github: "alice/app", shareWithRoom: true, ref: "main" } });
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
		const [connection] = readdirSync(join(c.cache, "people", a.id));
		const [repoDir] = readdirSync(join(c.cache, "people", a.id, connection!));
		const config = readFileSync(join(c.cache, "people", a.id, connection!, repoDir!, "config"), "utf8");
		for (const s of [SECRET, ...c.gh.issued]) assert.ok(!config.includes(s), "a secret in the repository's config");
		for (const s of [SECRET, ...c.gh.issued]) assert.ok(!c.logs.some((l) => l.includes(s)), "a secret in the sources process's output");

		// bob names alice's repository: his connection does not reach it, nothing of alice's cache serves him
		assert.equal((await bo.b.post("/api/rooms", { room: "bobs" })).status, 200);
		const theirs = await bo.b.post("/api/rooms/bobs/task", { brief: BRIEF, repo: { github: "alice/app", shareWithRoom: true, ref: "main" } });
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
		const again = await a.b.post("/api/rooms/sky/task", { brief: BRIEF, repo: { github: "alice/app", shareWithRoom: true, ref: "main" } });
		assert.match(again.json.error, /does not reach it/);
		assert.match(await read("2"), /The app shows the starry sky/);
		assert.equal((await a.b.post("/api/me/github/unlink", {})).status, 200);
		await assert.rejects(read("3"), /not connected|could not be fetched/i);
	} finally { await tearDown(c); }
});

test("a task's document and its cited scripts onto a forum/ branch: the person's own connection, a preview first, never the default branch or .github/, never forced", async () => {
	const c = await setUp();
	try {
		const a = await c.person("alice-oidc"), bo = await c.person("bob-oidc");
		assert.equal((await connect(c, a.b, "alice")).status, 200);
		assert.equal((await connect(c, bo.b, "bob")).status, 200);
		assert.equal((await a.b.post("/api/rooms", { room: "golomb" })).status, 200);
		const made = await a.b.post("/api/rooms/golomb/task", { brief: "Compute an optimal Golomb ruler of order 12 and check it with a script." });
		assert.equal(made.status, 200);
		const blockId = made.json.blockId as string, space = c.stack.space;
		// a version that cites a script the table ran, accepted by the person
		const sid = "s0123abcd";
		await space.write({ type: "ScriptRun", fields: { session: "golomb", blockId, scriptId: sid, code: "return [0, 2, 6, 24].length", result: { ok: true, value: "4", reads: [], ms: 1 }, by: "M1", ts: Date.now() } as never }, null, 3600_000);
		const t = await space.createTransaction(30_000);
		await writeVersion(space, t.id, 3600_000, { session: "golomb", blockId, table: "A" }, { author: "M1", model: "fake/alpha" }, { changes: [
			{ title: "Result", text: `The ruler 0 2 6 24 29 40 43 55 68 75 76 85 is checked by script:${sid}.` },
			{ title: "Code", text: "The check in C:\n\n```c file=src/ruler.c\nint first(void) { return 0; }\n```\n\nand in TypeScript:\n\n```ts file=src/ruler.ts\nexport const marks = [0, 2];\n```\n\n```ts file=src/ruler.ts\nexport const marks = [0, 2, 6, 24];\n```\n\n```yaml file=.github/workflows/x.yml\non: push\n```\n\n```js\nconsole.log(\"no file, not pushed\");\n```" },
		] });
		await space.commit(t.id);
		assert.equal((await a.b.post("/api/rooms/golomb/accept", { blockId, version: 1, table: "A" })).status, 200);
		const to = (o: Record<string, unknown>, who = a.b) => who.post(`/api/rooms/golomb/github/${blockId}`, { repo: "alice/app", ...o });

		// the preview names the files, pushes nothing
		const seen = await to({ id: "push-one-1", preview: true });
		assert.equal(seen.status, 200, JSON.stringify(seen.json));
		assert.deepEqual([seen.json.preview.branch, seen.json.preview.files.map((f: { path: string }) => f.path), seen.json.preview.accepted], ["forum/plan", ["forum/plan.md", `forum/scripts/${sid}.js`, "src/ruler.c", "src/ruler.ts"], true]);
		assert.deepEqual([seen.json.preview.files.filter((f: { code?: true }) => f.code).length, seen.json.preview.skipped], [2, [".github/workflows/x.yml"]]);
		assert.deepEqual(Object.keys(c.gh.branches("alice/app")), ["main"]);

		// the push: a new branch from main with both files, by alice's token, no author sent
		assert.match((await to({ id: "push-no-preview" })).json.error, /confirm.*preview/i);
		const one = await to({ id: "push-one-1", digest: seen.json.preview.digest });
		assert.equal(one.status, 200, JSON.stringify(one.json));
		assert.deepEqual([one.json.push.branch, one.json.push.created, one.json.push.base, one.json.again], ["forum/plan", true, "main", false]);
		const files = c.gh.filesAt("alice/app", "forum/plan")!;
		assert.match(files["forum/plan.md"]!, /checked by script:s0123abcd/);
		assert.match(files[`forum/scripts/${sid}.js`]!, /return \[0, 2, 6, 24\]\.length/);
		// the code the document carries, whole, at its paths from the repository's top; the later block of a path wins
		assert.deepEqual([files["src/ruler.c"], files["src/ruler.ts"], files[".github/workflows/x.yml"]], ["int first(void) { return 0; }\n", "export const marks = [0, 2, 6, 24];\n", undefined]);
		assert.ok(files["README.md"], "the repository's other files stay");
		assert.deepEqual([c.gh.commitAt("alice/app", "forum/plan")!.by, c.gh.commitAt("alice/app", "forum/plan")!.author], ["alice", null]);
		assert.equal(c.gh.filesAt("alice/app", "main")!["forum/plan.md"], undefined, "main is untouched");
		// a retry is the push already made; a new push is one commit more on the branch, on top of the last
		const first = one.json.push.commit as string;
		assert.deepEqual([(await to({ id: "push-one-1" })).json.again, c.gh.branches("alice/app")["forum/plan"]], [true, first]);
		const unchanged = await to({ id: "push-same-1", preview: true });
		assert.equal(unchanged.status, 200, unchanged.body);
		assert.ok(unchanged.json.preview.files.every((f: { overwrites?: true }) => f.overwrites));
		const same = await to({ id: "push-same-1", digest: unchanged.json.preview.digest });
		assert.deepEqual([same.json.push.unchanged, same.json.push.commit], [true, first]);

		const stale = await to({ id: "push-stale-1", folder: "stale", preview: true });
		assert.equal(stale.status, 200, stale.body);
		const next = await to({ id: "push-two-2", folder: "second", preview: true });
		assert.equal(next.status, 200, next.body);
		const order = { id: "push-two-2", folder: "second", digest: next.json.preview.digest };
		assert.match((await to({ ...order, folder: "different" })).json.error, /changed since the preview/);
		c.gh.loseNextRefReply = true;
		assert.notEqual((await to(order)).status, 200);
		const applied = c.gh.branches("alice/app")["forum/plan"];
		assert.notEqual(applied, first);
		const expired = await space.take({ type: "GithubPreview", fields: { session: "golomb", pushId: order.id } }, 0);
		assert.ok(expired);
		const two = await to(order);
		assert.equal(two.status, 200, two.body);
		assert.equal(two.json.push.commit, applied);
		assert.match((await to({ id: "push-stale-1", folder: "stale", digest: stale.json.preview.digest })).json.error, /target changed/);
		assert.deepEqual([two.json.push.created, c.gh.commitAt("alice/app", "forum/plan")!.parents], [false, [first]]);

		// refused: another branch than forum/…, .github/ or a way out of the repository, a repository bob's connection
		// does not reach (alice's is never his), a person who may not write there, an App that may only read
		assert.match((await to({ id: "push-bad-01", branch: "main", preview: true })).json.error, /forum\//);
		for (const folder of [".github/workflows", "../up", "a/./b"]) assert.match((await to({ id: "push-bad-02", folder, preview: true })).json.error, /not a folder/);
		assert.equal((await bo.b.post("/api/rooms", { room: "bobs" })).status, 200);
		const bobs = (await bo.b.post("/api/rooms/bobs/task", { brief: "Describe the starry sky app of alice in detail." })).json.blockId as string;
		const t2 = await space.createTransaction(30_000);
		await writeVersion(space, t2.id, 3600_000, { session: "bobs", blockId: bobs, table: "A" }, { author: "M1", model: "fake/alpha" }, { changes: [{ title: "Goal", text: "Show the sky." }] });
		await space.commit(t2.id);
		assert.match((await bo.b.post(`/api/rooms/bobs/github/${bobs}`, { repo: "alice/app", id: "push-bob-01", preview: true })).json.error, /may not write there|does not reach/);
		c.gh.noWrite.add("alice alice/app");
		assert.match((await to({ id: "push-bad-03", preview: true })).json.error, /may not write there/);
		c.gh.noWrite.clear(); c.gh.readOnly = true;
		const readOnly = await to({ id: "push-bad-04", folder: "readonly", preview: true });
		assert.equal(readOnly.status, 200, readOnly.body);
		assert.match((await to({ id: "push-bad-04", folder: "readonly", digest: readOnly.json.preview.digest })).json.error, /Contents to Read and write/);
		c.gh.readOnly = false;
		assert.deepEqual([c.gh.forced, c.gh.branches("alice/app")["forum/plan"], Object.keys(c.gh.branches("alice/app")).sort()], [[], two.json.push.commit, ["forum/plan", "main"]]);

		// no secret in the space, an answer or the sources process's output
		for (const f of readdirSync(c.root).filter((n) => n.startsWith("space.sqlite"))) {
			const bytes = readFileSync(join(c.root, f));
			for (const s of [SECRET, ...c.gh.issued]) assert.equal(bytes.indexOf(s), -1, `a secret in ${f}`);
		}
		for (const s of [SECRET, ...c.gh.issued]) { assert.ok(!c.pages.some((p) => p.includes(s)), "a secret in an answer"); assert.ok(!c.logs.some((l) => l.includes(s)), "a secret in the output"); }
	} finally { await tearDown(c); }
});

test("the configured GitHub export limits accept their boundary and reject an excess", () => {
	const files = Array.from({ length: 200 }, (_, i) => ({ path: `file-${i}.txt`, text: "" }));
	files[0]!.text = "ä".repeat(5_000_000);
	const order = { repo: "alice/app", branch: "forum/boundary", message: "Export", files };
	assert.equal(pushProblem(order), null);
	assert.match(pushProblem({ ...order, files: [...files, { path: "extra.txt", text: "" }] })!, /files a push/);
	files[0]!.text += "a";
	assert.equal(pushProblem(order), "At most 10 MB a push");
});

test("an encrypted room exports more than one Space entry and explicitly confirms a public target", async () => {
	const previous = process.env.FORUM_TEST_ENCRYPT;
	process.env.FORUM_TEST_ENCRYPT = "1";
	let c: Ctx | undefined;
	try {
		const setup = c = await setUp();
		const a = await c.person("alice-oidc");
		assert.equal((await connect(c, a.b, "alice")).status, 200);
		assert.equal((await a.b.post("/api/rooms", { room: "sealed" })).status, 200);
		const task = await a.b.post("/api/rooms/sealed/task", { brief: "Write a project document with several generated files." });
		assert.equal(task.status, 200, task.body);
		const blockId = task.json.blockId as string, space = c.stack.space, raw = rawSpace(space);
		const files = Array.from({ length: 8 }, (_, i) => ({ name: `file-${i}.txt`, content: randomBytes(7500).toString("base64") }));
		const txn = await space.createTransaction(30_000);
		await writeVersion(space, txn.id, 3600_000, { session: "sealed", blockId, table: "A" }, { author: "M1", model: "fake/alpha" }, {
			changes: files.map((f) => ({ title: f.name, text: "```text file=" + f.name + "\n" + f.content + "\n```" })),
		});
		await space.commit(txn.id);
		const send = (payload: Record<string, unknown>) => a.b.post(`/api/rooms/sealed/github/${blockId}`, { id: "sealed-push", repo: "alice/site", ...payload });
		const preview = await send({ preview: true });
		assert.equal(preview.status, 200, preview.body);
		assert.equal(preview.json.preview.publicTarget, true);
		assert.match((await send({ digest: preview.json.preview.digest })).json.error, /confirm publication/i);
		let storedParts: Awaited<ReturnType<typeof raw.readAll>> = [];
		setup.gh.inspectTreeWrite = async () => { storedParts = await raw.readAll({ type: "UploadPart", fields: { session: "sealed" } }); };
		const pushed = await send({ digest: preview.json.preview.digest, publish: true });
		assert.equal(pushed.status, 200, pushed.body);
		assert.ok(storedParts.length > 1);
		assert.ok(storedParts.every((part) => typeof part.fields._sealed === "string" && !("data" in part.fields)));
		const receipt = (await raw.readAll({ type: "GithubPush", fields: { session: "sealed" } }))[0]!;
		assert.ok(receipt.fields._sealed && !("repo" in receipt.fields));
		const tree = setup.gh.filesAt("alice/site", "forum/plan")!;
		for (const f of files) assert.equal(tree[f.name], `${f.content}\n`);
	} finally {
		if (c) await tearDown(c);
		if (previous === undefined) delete process.env.FORUM_TEST_ENCRYPT;
		else process.env.FORUM_TEST_ENCRYPT = previous;
	}
});
