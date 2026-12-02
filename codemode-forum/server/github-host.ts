// The sources process's side of GitHub (docs/forum-github-plan-2026-12-02.en.md, section 3): the only process that
// holds the GitHub App's secret and the persons' tokens. It publishes GithubInfo with a key a code is sealed to, takes
// a person's GithubJob, exchanges the code, refreshes the token when it runs out, lists the repositories the person
// reached, writes a room's files onto a forum/ branch of one of them (phase 4, through GitHub's Git Data API, never a
// force push) and revokes the grant on disconnect. Each person's tokens lie in one file of FORUM_GITHUB_DIR, mode 600,
// named by their ID, never in the space; no token is ever in a log line, an error or an entry.
//
//   FORUM_GITHUB_CLIENT_ID, FORUM_GITHUB_CLIENT_SECRET, FORUM_GITHUB_APP_SLUG   the GitHub App (all three, or none: off)
//   FORUM_GITHUB_DIR                                                            the token files (default .local/github)
//   FORUM_TEST_GITHUB=http://127.0.0.1:<port>                                   tests only (FORUM_TEST=1): a fake GitHub
import { randomBytes } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { NO_WAIT, peek, TransactionError, type SpaceLike } from "phi-spaces";
import { ROOT } from "./env.ts";
import { codeAad, githubBase, GITHUB_REPO, OWNER, pushProblem, RESULT_LEASE_MS, type GithubInfo, type GithubJob, type GithubLink, type GithubRepo, type GithubResult, type Pushed } from "./github.ts";
import { fetchRemote, gitCache, remoteDir } from "./remote.ts";
import { loginKeys, open } from "./seal.ts";
import { awaitWork, keepAlive } from "./space.ts";

type Env = Readonly<Record<string, string | undefined>>;
export type GithubConfig = { clientId: string; secret: string; slug: string; base: string; api: string; dir: string };

/** The GitHub App from the environment: null when none is set up; part of one refuses the start rather than running
 *  half set up. */
export function githubConfig(env: Env = process.env): GithubConfig | null {
	const clientId = env.FORUM_GITHUB_CLIENT_ID?.trim() ?? "", secret = env.FORUM_GITHUB_CLIENT_SECRET?.trim() ?? "", slug = env.FORUM_GITHUB_APP_SLUG?.trim() ?? "";
	if (!clientId && !secret && !slug) return null;
	if (!clientId || !secret || !slug) throw new Error("A GitHub App needs FORUM_GITHUB_CLIENT_ID, FORUM_GITHUB_CLIENT_SECRET and FORUM_GITHUB_APP_SLUG");
	if (!/^[A-Za-z0-9._-]{1,100}$/.test(clientId) || !/^[a-z0-9][a-z0-9-]{0,99}$/.test(slug)) throw new Error("FORUM_GITHUB_CLIENT_ID or FORUM_GITHUB_APP_SLUG is not one of GitHub's");
	const base = githubBase(env);
	return { clientId, secret, slug, base, api: base === "https://github.com" ? "https://api.github.com" : base, dir: env.FORUM_GITHUB_DIR?.trim() || join(ROOT, ".local", "github") };
}

/** One person's tokens as the file holds them. `accessExp`/`refreshExp`: 0 when GitHub gave no expiry. */
type Tokens = { login: string; id: number; access: string; accessExp: number; refresh: string; refreshExp: number; ts: number };
/** The connection is over: revoked on GitHub, the App removed, or the refresh token run out. */
class Ended extends Error {}

const LEASE_MS = 30_000;
const LINK_MS = 400 * 86_400_000;
/** A token this close to its end is refreshed before use. */
const EARLY_MS = 60_000;
/** The most repositories listed, and pages asked, for one person. */
const MAX_REPOS = 300, PER_PAGE = 100;

const ENDED = "The connection to GitHub has ended (revoked on GitHub, the App removed, or not used for too long). Connect again.";
const clip = (s: unknown, n = 200) => String(s ?? "").replace(/\s+/g, " ").slice(0, n);

export function startGithub(space: SpaceLike, cfg: GithubConfig, halt: AbortSignal, log: (msg: string) => void = (m) => console.error(`[sources] ${m}`)) {
	const procId = randomBytes(6).toString("hex");
	const keys = loginKeys();
	const open_ = new Set<string>();
	let stopping = false;
	mkdirSync(cfg.dir, { recursive: true, mode: 0o700 });
	chmodSync(cfg.dir, 0o700);

	// ---- GithubInfo, renewed every 10 s ----
	let infoLease: string | null = null;
	const publish = async () => {
		try {
			if (infoLease) { try { await space.renew(infoLease, LEASE_MS); return; } catch { infoLease = null; } }
			const info: GithubInfo = { procId, clientId: cfg.clientId, slug: cfg.slug, base: cfg.base, publicKey: keys.publicKey, ts: Date.now() };
			infoLease = (await space.write({ type: "GithubInfo", fields: info as never }, null, LEASE_MS)).id;
		} catch (e) { if (!stopping) log(`publishing GitHub failed: ${clip((e as Error).message)}`); }
	};
	const beat = setInterval(() => void publish(), 10_000); beat.unref?.();

	// ---- the token files ----
	const fileOf = (owner: string) => { if (!OWNER.test(owner)) throw new Error("not a person"); return join(cfg.dir, `${owner}.json`); };
	const load = (owner: string): Tokens | null => { try { return JSON.parse(readFileSync(fileOf(owner), "utf8")) as Tokens; } catch { return null; } };
	const store = (owner: string, t: Tokens) => {
		const f = fileOf(owner), tmp = `${f}.${randomBytes(4).toString("hex")}.tmp`;
		writeFileSync(tmp, JSON.stringify(t), { mode: 0o600 });
		renameSync(tmp, f);
	};
	/** Everything of a person's connection here: their file and the repositories fetched with it (phase 2). */
	const forget = (owner: string) => {
		rmSync(fileOf(owner), { force: true });
		rmSync(join(gitCache(), "people", owner), { recursive: true, force: true });
	};

	// ---- GitHub ----
	const call = async (method: string, url: string, o: { token?: string; basic?: boolean; form?: Record<string, string>; json?: unknown } = {}): Promise<{ status: number; body: any }> => {
		const headers: Record<string, string> = { "user-agent": "FORUM", accept: o.form ? "application/json" : "application/vnd.github+json", "x-github-api-version": "2022-11-28" };
		if (o.token) headers.authorization = `Bearer ${o.token}`;
		if (o.basic) headers.authorization = `Basic ${Buffer.from(`${cfg.clientId}:${cfg.secret}`).toString("base64")}`;
		let body: string | undefined;
		if (o.form) { headers["content-type"] = "application/x-www-form-urlencoded"; body = new URLSearchParams(o.form).toString(); }
		else if (o.json !== undefined) { headers["content-type"] = "application/json"; body = JSON.stringify(o.json); }
		let r: Response;
		// no redirect: it could lead anywhere; GitHub's API answers where it is asked
		try { r = await fetch(url, { method, headers, body, redirect: "error", signal: AbortSignal.timeout(15_000) }); }
		catch (e) { throw new Error(`GitHub could not be reached (${clip((e as Error).cause ? ((e as Error).cause as Error).message : (e as Error).message, 120)})`); }
		const text = await r.text();
		if (text.length > 4_000_000) throw new Error("GitHub's answer was too large");
		let parsed: unknown = null;
		try { parsed = text ? JSON.parse(text) : null; } catch { /* not JSON */ }
		return { status: r.status, body: parsed };
	};
	/** The token endpoint: a code or a refresh token for new tokens. GitHub answers 200 with `error` when it refuses. */
	const tokenCall = async (form: Record<string, string>) => {
		const r = await call("POST", `${cfg.base}/login/oauth/access_token`, { form: { client_id: cfg.clientId, client_secret: cfg.secret, ...form } });
		const b = r.body ?? {};
		if (r.status !== 200 || b.error || typeof b.access_token !== "string") return { error: clip(b.error_description || b.error || `status ${r.status}`) };
		const now = Date.now(), exp = (s: unknown) => (Number(s) > 0 ? now + Number(s) * 1000 : 0);
		return { access: b.access_token as string, accessExp: exp(b.expires_in), refresh: typeof b.refresh_token === "string" ? b.refresh_token : "", refreshExp: exp(b.refresh_token_expires_in) };
	};
	// one person's tokens are refreshed by one request at a time: GitHub turns a refresh token into a new one
	const queues = new Map<string, Promise<unknown>>();
	const serial = <T>(owner: string, fn: () => Promise<T>): Promise<T> => {
		const run = (queues.get(owner) ?? Promise.resolve()).catch(() => {}).then(fn);
		queues.set(owner, run);
		void run.finally(() => { if (queues.get(owner) === run) queues.delete(owner); }).catch(() => {});
		return run;
	};
	/** A person's current access token, refreshed when it runs out (or, `stale`, when GitHub refused this one); Ended
	 *  when there is none to be had. */
	const tokenOf = (owner: string, stale?: string): Promise<string> => serial(owner, async () => {
		const t = load(owner);
		if (!t) throw new Error("Not connected to GitHub");
		// another request may have refreshed it meanwhile
		if (stale && t.access !== stale) return t.access;
		// refreshed a minute before its end, or at half its life when it is shorter: never on every call
		if (!stale && (!t.accessExp || t.accessExp - Math.min(EARLY_MS, (t.accessExp - t.ts) / 2) > Date.now())) return t.access;
		if (!t.refresh || (t.refreshExp && t.refreshExp <= Date.now())) throw new Ended("the refresh token ran out");
		const n = await tokenCall({ grant_type: "refresh_token", refresh_token: t.refresh });
		if ("error" in n) throw new Ended(n.error ?? "refused");
		store(owner, { ...t, ...n, ts: Date.now() });
		return n.access;
	});
	/** An API call with the person's token; refused (401), the token is refreshed once, and refused again, it no longer
	 *  counts. */
	const asked = async (owner: string, path: string, method = "GET", json?: unknown) => {
		const token = await tokenOf(owner);
		let r = await call(method, `${cfg.api}${path}`, { token, ...(json !== undefined ? { json } : {}) });
		if (r.status === 401) r = await call(method, `${cfg.api}${path}`, { token: await tokenOf(owner, token), ...(json !== undefined ? { json } : {}) });
		if (r.status === 401) throw new Ended("GitHub no longer accepts the token");
		return r;
	};
	const api = async (owner: string, path: string) => {
		const r = await asked(owner, path);
		if (r.status !== 200) throw new Error(`GitHub answered ${r.status}${r.body?.message ? `: ${clip(r.body.message, 120)}` : ""}`);
		return r.body;
	};

	// ---- the jobs ----
	const link = async (job: GithubJob): Promise<Partial<GithubResult>> => {
		if (!job.sealed) throw new Error("No code");
		let code: string;
		try { code = open(keys.privateKey, job.sealed, codeAad(job.jobId, procId, job.owner)); } catch { throw new Error("The code was not sealed for this sources process"); }
		const n = await tokenCall({ code });
		if ("error" in n) throw new Error(`GitHub refused the code: ${n.error}`);
		const me = await call("GET", `${cfg.api}/user`, { token: n.access });
		if (me.status !== 200 || typeof me.body?.login !== "string") throw new Error(`GitHub did not name the account (${me.status})`);
		await serial(job.owner, async () => store(job.owner, { login: me.body.login, id: Number(me.body.id) || 0, ...n, ts: Date.now() }));
		return { login: me.body.login };
	};
	const repos = async (job: GithubJob): Promise<Partial<GithubResult>> => {
		const out: GithubRepo[] = [];
		let more = false;
		const inst = (await api(job.owner, `/user/installations?per_page=${PER_PAGE}`))?.installations ?? [];
		for (const i of inst as Array<{ id: number }>) {
			for (let page = 1; ; page++) {
				const b = await api(job.owner, `/user/installations/${Number(i.id)}/repositories?per_page=${PER_PAGE}&page=${page}`);
				const list = (b?.repositories ?? []) as Array<{ full_name: string; private: boolean }>;
				for (const r of list) { if (out.length >= MAX_REPOS) { more = true; break; } out.push({ name: clip(r.full_name, 200), private: !!r.private }); }
				if (more || list.length < PER_PAGE || page * PER_PAGE >= Number(b?.total_count ?? 0)) break;
			}
			if (more) break;
		}
		out.sort((a, b) => a.name.localeCompare(b.name));
		return { repos: out, ...(more ? { more } : {}) };
	};
	/** Disconnect: the grant revoked at GitHub (as far as GitHub answers), then everything here forgotten in any case. */
	const unlink = async (job: GithubJob): Promise<Partial<GithubResult>> => serial(job.owner, async () => {
		const t = load(job.owner);
		let revoked = false;
		if (t) {
			try { revoked = (await call("DELETE", `${cfg.api}/applications/${encodeURIComponent(cfg.clientId)}/grant`, { basic: true, json: { access_token: t.access } })).status === 204; }
			catch (e) { log(`revoking a grant failed: ${clip((e as Error).message, 120)}`); }
		}
		forget(job.owner);
		return { revoked };
	});

	// ---- a room's files onto a branch of a person's repository (phase 4) ----
	/** GitHub's refusal in words a person can act on: the App may only read, or the person may not write there. */
	const refused = (r: { status: number; body: any }, what: string): Error => {
		const msg = clip(r.body?.message, 160);
		if (r.status === 403 && /not accessible by integration/i.test(msg)) return new Error("GitHub lets FORUM only read so far. The operator sets the App's permission Contents to Read and write; then whoever installed the App approves the new permission on GitHub (Settings → Applications → FORUM → Review request).");
		if (r.status === 403 || r.status === 404) return new Error(`${what}: your GitHub account may not write there, or your connection does not reach the repository.`);
		if (r.status === 422 && /fast.forward|not a fast/i.test(msg)) return new Error(`${what}: the branch moved on GitHub meanwhile; try again.`);
		return new Error(`${what}: GitHub answered ${r.status}${msg ? `: ${msg}` : ""}`);
	};
	/** The files onto the branch: a new branch from the default branch's head, or one commit more on the branch. The
	 *  person's token, their rights on GitHub; never the default branch, never forced. */
	const push = async (job: GithubJob): Promise<Partial<GithubResult>> => {
		const o = job.push;
		if (!o) throw new Error("Nothing to push");
		const bad = pushProblem(o);
		if (bad) throw new Error(bad);
		const repo = await asked(job.owner, `/repos/${o.repo}`);
		if (repo.status !== 200) throw refused(repo, o.repo);
		const full = String(repo.body?.full_name ?? ""), main = String(repo.body?.default_branch ?? "");
		if (!GITHUB_REPO.test(full) || full.toLowerCase() !== o.repo.toLowerCase()) throw new Error(`GitHub named another repository for ${o.repo}`);
		if (!main || main === o.branch) throw new Error(`${o.branch} is the repository's default branch: FORUM never writes there`);
		if (repo.body?.permissions && repo.body.permissions.push === false) throw new Error(`${full}: your GitHub account may not write there.`);
		const ref = (b: string) => `/repos/${full}/git/ref/heads/${b.split("/").map(encodeURIComponent).join("/")}`;
		const had = await asked(job.owner, ref(o.branch));
		if (had.status !== 200 && had.status !== 404) throw refused(had, o.branch);
		const head = had.status === 200 ? had : await asked(job.owner, ref(main));
		if (head.status !== 200) throw refused(head, main);
		const parent = String(head.body?.object?.sha ?? "");
		if (!/^[0-9a-f]{40}$/.test(parent)) throw new Error("GitHub named no commit for the branch");
		const commit = await asked(job.owner, `/repos/${full}/git/commits/${parent}`);
		if (commit.status !== 200) throw refused(commit, full);
		const tree = await asked(job.owner, `/repos/${full}/git/trees`, "POST", { base_tree: String(commit.body?.tree?.sha ?? ""), tree: o.files.map((f) => ({ path: f.path, mode: "100644", type: "blob", content: f.text })) });
		if (tree.status !== 201) throw refused(tree, full);
		// no author: GitHub names the token's user, so no address of the person is sent from here
		const made = await asked(job.owner, `/repos/${full}/git/commits`, "POST", { message: o.message, tree: String(tree.body?.sha ?? ""), parents: [parent] });
		if (made.status !== 201) throw refused(made, full);
		const sha = String(made.body?.sha ?? "");
		const moved = had.status === 200
			? await asked(job.owner, `/repos/${full}/git/refs/heads/${o.branch.split("/").map(encodeURIComponent).join("/")}`, "PATCH", { sha, force: false })
			: await asked(job.owner, `/repos/${full}/git/refs`, "POST", { ref: `refs/heads/${o.branch}`, sha });
		if (moved.status !== 200 && moved.status !== 201) throw refused(moved, o.branch);
		const pushed: Pushed = { repo: full, branch: o.branch, commit: sha, created: had.status === 404, url: `${cfg.base}/${full}/commit/${sha}`, base: had.status === 200 ? o.branch : main };
		log(`pushed ${o.files.length} file(s) to a forum/ branch`);
		return { pushed };
	};

	// ---- a person's repository as a task's source (phase 2) ----
	/** The cache of the repositories fetched with one person's token: theirs alone, never the shared one. */
	const cacheOf = (owner: string) => { if (!OWNER.test(owner)) throw new Error("not a person"); return join(gitCache(), "people", owner); };
	/** A connection found over outside a job: forgotten here, its link entry taken. */
	const ended = async (owner: string): Promise<never> => {
		forget(owner);
		await space.take({ type: "GithubLink", fields: { owner } }, NO_WAIT).catch(() => null);
		throw new Error(ENDED);
	};
	/** A person's repository (`full`: owner/name) at `ref`: checked with their token now, so a repository they no
	 *  longer reach is refused (GitHub answers only for one the App was given and they may read), then fetched with it
	 *  into their own cache (remote.ts, the token in git's environment). */
	const fetchFor = async (owner: string, full: string, ref: string): Promise<{ url: string; dir: string; commit: string; private: boolean }> => {
		if (!GITHUB_REPO.test(full)) throw new Error("A GitHub repository is named owner/name");
		try {
			const r = await asked(owner, `/repos/${full}`);
			if (r.status === 404 || r.status === 403) throw new Error(`${full}: your GitHub connection does not reach it. Give it to FORUM on GitHub (Settings → GitHub → Give repositories).`);
			if (r.status !== 200) throw new Error(`GitHub answered ${r.status}${r.body?.message ? `: ${clip(r.body.message, 120)}` : ""}`);
			const name = String(r.body?.full_name ?? "");
			if (!GITHUB_REPO.test(name) || name.toLowerCase() !== full.toLowerCase()) throw new Error(`GitHub named another repository for ${full}`);
			const url = `${cfg.base}/${name}`;
			const got = await fetchRemote(url, ref, { cache: cacheOf(owner), token: await tokenOf(owner) });
			return { url, ...got, private: !!r.body?.private };
		} catch (e) { if (e instanceof Ended) return ended(owner); throw e; }
	};
	/** Where a person's repository lies in their cache. */
	const dirFor = (owner: string, url: string) => remoteDir(url, cacheOf(owner));

	/** One job: taken, done and the answer written in one transaction; the person's GithubLink follows their file. */
	const one = async (): Promise<boolean> => {
		if (!(await awaitWork(space, { type: "GithubJob", fields: { procId } }, halt))) return false;
		const t = await space.createTransaction(LEASE_MS);
		open_.add(t.id);
		const stop = keepAlive(space, t.id, LEASE_MS);
		try {
			const e = await space.take({ type: "GithubJob", fields: { procId } }, NO_WAIT, { txn: t.id });
			if (!e) { await space.abort(t.id); return false; }
			const job = e.fields as unknown as GithubJob;
			let result: Partial<GithubResult>;
			try {
				if (!OWNER.test(job.owner)) throw new Error("not a person");
				result = { ok: true, ...(job.kind === "link" ? await link(job) : job.kind === "repos" ? await repos(job) : job.kind === "push" ? await serial(`push:${job.owner}`, () => push(job)) : await unlink(job)) };
			} catch (err) {
				if (err instanceof Ended) { forget(job.owner); result = { ok: false, ended: true, error: ENDED }; }
				else result = { ok: false, error: clip((err as Error).message ?? err, 300) };
			}
			// the link entry says what the file says
			const had = await peek(space, { type: "GithubLink", fields: { owner: job.owner } });
			const now = load(job.owner);
			if (had && (!now || (had.fields as unknown as GithubLink).login !== now.login)) await space.take({ type: "GithubLink", fields: { owner: job.owner } }, NO_WAIT, { txn: t.id });
			if (now && (!had || (had.fields as unknown as GithubLink).login !== now.login)) await space.write({ type: "GithubLink", fields: { owner: job.owner, login: now.login, ts: Date.now() } satisfies GithubLink as never }, t.id, LINK_MS);
			await space.write({ type: "GithubResult", fields: { owner: job.owner, jobId: job.jobId, ...result, ts: Date.now() } as never }, t.id, RESULT_LEASE_MS);
			await space.commit(t.id);
			return true;
		} catch (e) {
			await space.abort(t.id).catch(() => {});
			if (e instanceof TransactionError) return true;
			throw e;
		} finally { stop(); open_.delete(t.id); }
	};
	const loop = (async () => {
		await publish();
		// a halted wait returns at once: the loop ends with the halt, or it would spin and starve the shutdown
		while (!stopping && !halt.aborted) {
			try { await one(); }
			catch (e) { if (stopping) return; log(`GitHub job failed: ${clip((e as Error).message)}`); await new Promise((r) => setTimeout(r, 1000)); }
		}
	})();
	return {
		procId, fetchFor, dirFor,
		/** Whether a person's file is there (tests). */
		has: (owner: string) => existsSync(fileOf(owner)),
		async close() {
			stopping = true; clearInterval(beat);
			await Promise.allSettled([...open_].map((id) => space.abort(id)));
			await Promise.race([loop, new Promise((r) => setTimeout(r, 3000))]);
			if (infoLease) await space.cancel(infoLease).catch(() => {});
		},
	};
}
