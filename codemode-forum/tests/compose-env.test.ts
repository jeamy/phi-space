// The roles of docker/docker-compose.yml see only the settings named in its `x-forum-env`, not the whole .env (the
// secrets go only where they are needed). This holds that list to the variables the server reads, so a new setting
// is not silently missing in the containers, and keeps the secrets out of it.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { ROOT } from "../server/env.ts";

const compose = readFileSync(join(ROOT, "docker", "docker-compose.yml"), "utf8");
const SECRETS = ["FORUM_ADMIN_PASSWORD", "FORUM_OIDC_CLIENT_SECRET", "FORUM_MCP_SECRET", "FORUM_GITHUB_CLIENT_SECRET"];

/** The names of `x-forum-env`. */
function forumEnv(): Set<string> {
	const block = /\nx-forum-env: &forum-env\n((?: {2}[A-Z_0-9]+:\n)+)/.exec(compose);
	assert.ok(block, "x-forum-env not found");
	return new Set(block[1]!.trim().split("\n").map((l) => l.trim().replace(/:$/, "")));
}

/** Every FORUM_ and CODEMODE_ name the server's modules mention, without test hooks, prefixes and secrets. */
function serverNames(): Set<string> {
	const out = new Set<string>();
	const dir = join(ROOT, "server");
	for (const f of readdirSync(dir).filter((f) => f.endsWith(".ts"))) {
		for (const m of readFileSync(join(dir, f), "utf8").matchAll(/\b(?:FORUM|CODEMODE)_[A-Z_0-9]*[A-Z0-9]\b/g)) out.add(m[0]);
	}
	for (const n of [...out]) if (n.startsWith("FORUM_TEST") || SECRETS.includes(n) || [...out].some((o) => o !== n && o.startsWith(`${n}_`) && /^(FORUM_FILES|FORUM_FILES_MAX|FORUM_OIDC)$/.test(n))) out.delete(n);
	return out;
}

test("x-forum-env names every setting the server reads", () => {
	const env = forumEnv();
	const missing = [...serverNames()].filter((n) => !env.has(n));
	assert.deepEqual(missing, [], "add these to x-forum-env in docker/docker-compose.yml");
});

test("no secret is in x-forum-env, and only web gets them by name", () => {
	const env = forumEnv();
	for (const s of SECRETS) assert.ok(!env.has(s), `${s} must not be in x-forum-env`);
	assert.match(compose, /\n {6}FORUM_OIDC_CLIENT_SECRET:\n/, "web passes FORUM_OIDC_CLIENT_SECRET by name");
	assert.equal([...compose.matchAll(/\n {6}FORUM_MCP_SECRET:\n/g)].length, 1, "web alone passes FORUM_MCP_SECRET by name");
	// the model container has the whole .env, with the web secrets emptied
	assert.match(compose, /\n {6}FORUM_ADMIN_PASSWORD: ""\n {6}FORUM_OIDC_CLIENT_SECRET: ""\n {6}FORUM_MCP_SECRET: ""\n {6}FORUM_GITHUB_CLIENT_SECRET: ""\n/);
	// the GitHub App's secret goes to the sources process alone
	assert.equal([...compose.matchAll(/\n {6}FORUM_GITHUB_CLIENT_SECRET:\n/g)].length, 1, "sources passes FORUM_GITHUB_CLIENT_SECRET by name");
	// the role anchor gives no env_file any more
	const role = /\nx-role: &role\n((?: {2}.*\n|\s*\n)+?)\n\S/.exec(compose);
	assert.ok(role && !role[1]!.includes("env_file"), "x-role must not carry env_file");
});
