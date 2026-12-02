// Private GitHub repositories through a GitHub App (docs/forum-github-plan-2026-12-02.en.md): the entries the web
// process and the sources process exchange, and the web process's side of them. The App's secret and the persons'
// tokens are only ever in the sources process (github-host.ts); here are the App's public facts and what a person sees.
//
//   GithubInfo    per sources process with a GitHub App set up, leased and renewed: the App's client ID and slug (both
//                 public), GitHub's address and the X25519 key a code is sealed to (seal.ts)
//   GithubStart   one connection begun on the page: its state, the person, the hash of the browser's binding cookie;
//                 ten minutes, taken once by the callback
//   GithubJob     what a person asked the sources process to do: `link` (with the code, sealed), `repos`, `unlink`
//   GithubResult  its answer, taken by the web process that asked
//   GithubLink    a person's connection while it lasts: the GitHub login it is with, never a token
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { NO_WAIT, peek, type SpaceLike } from "phi-spaces";
import { takeQuota } from "./quota.ts";
import { seal, type Sealed } from "./seal.ts";

export type GithubInfo = { procId: string; clientId: string; slug: string; base: string; publicKey: string; ts: number };
export type GithubStart = { state: string; owner: string; binding: string; exp: number };
export type GithubJobKind = "link" | "repos" | "unlink";
export type GithubJob = { owner: string; jobId: string; procId: string; kind: GithubJobKind; sealed?: Sealed; ts: number };
export type GithubRepo = { name: string; private: boolean };
export type GithubResult = { owner: string; jobId: string; ok: boolean; login?: string; repos?: GithubRepo[]; more?: boolean; revoked?: boolean; ended?: boolean; error?: string; ts: number };
export type GithubLink = { owner: string; login: string; ts: number };

/** The browser's cookie that binds a callback to the browser that began the connection; Lax, since the callback
 *  arrives as a navigation from GitHub. */
export const GITHUB_COOKIE = "__Host-forum-github";
export const START_MS = 10 * 60_000;
/** How long an answer waits for the web process that asked. */
export const RESULT_LEASE_MS = 10 * 60_000;
/** How long the web process waits for the sources process (FORUM_GITHUB_WAIT_S, default 30 s). */
const waitMs = () => Math.max(1000, Number(process.env.FORUM_GITHUB_WAIT_S || 30) * 1000);
/** A person's GitHub requests: at most this many a minute and a day. */
const PER_PERSON = { perMin: 10, perDay: 200 };

/** A person's ID as auth.ts userIdOf makes it; it names their token file, so nothing else is taken. */
export const OWNER = /^u[A-Za-z0-9_-]{22}$/;
/** A repository on GitHub as owner/name: GitHub's letters for both, never "." or "..". */
export const GITHUB_REPO = /^[A-Za-z0-9][A-Za-z0-9-]{0,38}\/(?!\.\.?$)[A-Za-z0-9._-]{1,100}$/;
/** The additional data of a sealed code: the job, the process and the person it was sealed for. */
export const codeAad = (jobId: string, procId: string, owner: string) => `github code\n${jobId}\n${procId}\n${owner}`;

/** GitHub's address: github.com, or (tests only, FORUM_TEST=1) a fake on this machine. */
export function githubBase(env: Readonly<Record<string, string | undefined>> = process.env): string {
	const fake = env.FORUM_TEST === "1" ? env.FORUM_TEST_GITHUB?.trim() : "";
	if (fake) {
		const u = new URL(fake);
		if (u.protocol !== "http:" || u.hostname !== "127.0.0.1") throw new Error("FORUM_TEST_GITHUB: http://127.0.0.1:<port> only");
		return u.origin;
	}
	return "https://github.com";
}

const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/** The sources process that takes GitHub's work, when one is set up; its address checked again here, so an entry can
 *  never send a person to another site. */
export async function githubInfo(space: SpaceLike): Promise<GithubInfo | null> {
	const all = (await space.readAll({ type: "GithubInfo" }, { limit: 20 })).map((e) => e.fields as unknown as GithubInfo).sort((a, b) => b.ts - a.ts);
	const info = all[0];
	return info && info.base === githubBase() ? info : null;
}

/** What the page shows a person: whether GitHub is set up here, the connection, where to choose repositories. */
export async function githubState(space: SpaceLike, owner: string) {
	const info = await githubInfo(space);
	const link = (await peek(space, { type: "GithubLink", fields: { owner } }))?.fields as unknown as GithubLink | undefined;
	return {
		available: !!info,
		...(info ? { install: `${info.base}/apps/${encodeURIComponent(info.slug)}/installations/new`, manage: `${info.base}/settings/installations` } : {}),
		...(link ? { login: link.login, since: link.ts } : {}),
	};
}

/** GET /github/connect: a fresh state for this person and the way to GitHub's authorization; the binding goes into
 *  the browser's cookie, its hash into the space. */
export async function beginGithub(space: SpaceLike, owner: string, origin: string): Promise<{ location: string; binding: string }> {
	if (!OWNER.test(owner)) throw new Error("GitHub needs a signed-in person");
	const info = await githubInfo(space);
	if (!info) throw new Error("GitHub is not set up on this installation");
	if (!(await takeQuota(space, `github:${owner}`, PER_PERSON)).ok) throw new Error("Too many requests, try again later");
	const state = randomBytes(24).toString("base64url"), binding = randomBytes(32).toString("base64url");
	const start: GithubStart = { state, owner, binding: sha(binding), exp: Date.now() + START_MS };
	await space.write({ type: "GithubStart", fields: start as never }, null, START_MS);
	const to = new URL(`${info.base}/login/oauth/authorize`);
	to.searchParams.set("client_id", info.clientId);
	to.searchParams.set("redirect_uri", `${origin}/github/callback`);
	to.searchParams.set("state", state);
	// GitHub's account picker every time, so a person signed in at GitHub can choose another account (or add one)
	to.searchParams.set("prompt", "select_account");
	return { location: to.toString(), binding };
}

/** GET /github/callback: the start taken once, bound to this browser; the code sealed to the sources process, which
 *  exchanges it. The person it is for comes from the start, never from the request. */
export async function finishGithub(space: SpaceLike, q: { state: string; code: string; binding: string }): Promise<{ owner: string; result: GithubResult }> {
	if (!q.state || q.state.length > 100) throw new Error("This connection was not begun here");
	const e = await space.take({ type: "GithubStart", fields: { state: q.state } }, NO_WAIT);
	const start = e?.fields as unknown as GithubStart | undefined;
	if (!start || start.exp <= Date.now() || !q.binding || !same(start.binding, sha(q.binding))) throw new Error("This connection was not begun in this browser, has expired or was used already");
	if (!q.code || q.code.length > 200) throw new Error("GitHub sent no code");
	return { owner: start.owner, result: await askGithub(space, start.owner, "link", q.code) };
}

/** Asks the sources process and waits for its answer. A job nobody took in time is withdrawn. */
export async function askGithub(space: SpaceLike, owner: string, kind: GithubJobKind, code?: string): Promise<GithubResult> {
	if (!OWNER.test(owner)) throw new Error("GitHub needs a signed-in person");
	const info = await githubInfo(space);
	if (!info) throw new Error("GitHub is not set up on this installation");
	if (kind !== "link" && !(await takeQuota(space, `github:${owner}`, PER_PERSON)).ok) throw new Error("Too many requests, try again later");
	const jobId = "g" + randomBytes(9).toString("base64url");
	const job: GithubJob = { owner, jobId, procId: info.procId, kind, ...(code ? { sealed: seal(info.publicKey, code, codeAad(jobId, info.procId, owner)) } : {}), ts: Date.now() };
	const wait = waitMs();
	await space.write({ type: "GithubJob", fields: job as never }, null, wait + 60_000);
	let r = null as Awaited<ReturnType<SpaceLike["take"]>>;
	for (const end = Date.now() + wait; !r && Date.now() < end; ) r = await space.take({ type: "GithubResult", fields: { owner, jobId } }, Math.min(20_000, Math.max(1, end - Date.now())));
	if (!r) {
		const withdrawn = await space.take({ type: "GithubJob", fields: { jobId } }, NO_WAIT).catch(() => null);
		throw new Error(withdrawn ? "No sources process answered (is one running?)" : "The sources process did not answer in time");
	}
	return r.fields as unknown as GithubResult;
}
