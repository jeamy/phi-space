// Dashboard Phase 1 (docs/dashboard.en.md): the HTTP/SSE surface is a read-only projection of
// listSpaces/snapshotSpace/core.stats and the process meter — no mutation endpoint exists.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createSpace, PhiSpaces, serveSpace, SpaceService, StaticIdentity } from "../src/index.ts";
import { Meter } from "../src/meter.ts";
import { groupSpaces, loadApps, parseApps, startDashboard } from "../src/dashboard.ts";
import { StatsHistory, thin } from "../src/dashboard-history.ts";
import { ctx } from "./support/persistent.ts";
import { openTestHost } from "./support/host.ts";
import { underTest } from "./support/service-under-test.ts";
import { RemoteSpace } from "../src/index.ts";

const memory = () => openTestHost(ctx);

test("dashboard: spaces, detail, entries and metrics over HTTP; GET only", async () => {
	const h = await memory();
	const meter = new Meter();
	const client = new PhiSpaces(h, ctx, Date.now, meter);
	const dash = await startDashboard({ host: h, ctx, port: 0, meter });
	try {
		const spaces = await (await fetch(`${dash.url}/api/spaces`)).json();
		assert.equal(spaces.spaces.length, 1);
		assert.equal(spaces.spaces[0]!.alias, "default");
		assert.equal(spaces.spaces[0]!.stats.entries, 0);

		const index = await fetch(`${dash.url}/`);
		assert.ok(index.ok);
		assert.match(index.headers.get("content-type")!, /text\/html/);
		assert.match(await index.text(), /Live Dashboard/);
		assert.equal((await fetch(`${dash.url}/api/nope`)).status, 404);
		assert.equal((await fetch(`${dash.url}/api/spaces`, { method: "POST" })).status, 405);

		const lease = await client.write({ type: "Probe", fields: { n: 1 } }, null, 10_000);
		const detail = await (await fetch(`${dash.url}/api/spaces/default`)).json();
		assert.equal(detail.stats.entries, 1);
		const page = await (await fetch(`${dash.url}/api/spaces/default/entries?limit=10`)).json();
		assert.equal(page.total, 1);
		assert.equal(page.entries[0]!.id, lease.id);
		assert.equal(page.entries[0]!.fields.n, 1);
		assert.equal(page.next, null);

		const metrics = await (await fetch(`${dash.url}/api/metrics`)).json();
		assert.equal(metrics.totals.writes, 1);
		assert.equal(metrics.connections, 0);
		assert.ok(metrics.uptimeMs >= 0);

		// an entry that marks itself hidden (an app's secret) shows no fields
		const secret = await client.write({ type: "Secret", fields: { hidden: true, answer: ["a", "b"] } }, null, 10_000);
		const shown = (await (await fetch(`${dash.url}/api/spaces/default/entries?limit=10`)).json()).entries.find((e: { id: string }) => e.id === secret.id);
		assert.deepEqual(shown.fields, { hidden: true });
	} finally {
		await dash.close();
		await h.close(ctx);
	}
});

test("dashboard: with umami the page loads its script and its CSP allows that origin only; without it the strict CSP", async () => {
	const h = await memory();
	const plain = await startDashboard({ host: h, ctx, port: 0, serve: null });
	try {
		const r = await fetch(`${plain.url}/`);
		assert.equal(r.headers.get("content-security-policy"), "default-src 'self'; style-src 'self' 'unsafe-inline'");
		assert.ok(!(await r.text()).includes("data-website-id"));
	} finally {
		await plain.close();
	}
	const dash = await startDashboard({ host: h, ctx, port: 0, serve: null, umami: { url: "https://stats.example.org/", websiteId: "0000-aaaa" } });
	try {
		const r = await fetch(`${dash.url}/`);
		const csp = r.headers.get("content-security-policy") ?? "";
		assert.match(csp, /script-src 'self' https:\/\/stats\.example\.org; connect-src 'self' https:\/\/stats\.example\.org$/);
		assert.match(await r.text(), /<script defer src="https:\/\/stats\.example\.org\/script\.js" data-website-id="0000-aaaa"><\/script><\/head>/);
		assert.equal((await fetch(`${dash.url}/api/spaces`)).headers.get("content-security-policy"), "default-src 'self'; style-src 'self' 'unsafe-inline'");
	} finally {
		await dash.close();
		await h.close(ctx);
	}
});

test("dashboard: SSE says hello, then pushes space and metrics events after a commit", async () => {
	const h = await memory();
	const meter = new Meter();
	const dash = await startDashboard({ host: h, ctx, port: 0, meter, metricsMs: 100 });
	const ac = new AbortController();
	const events: Array<{ type: string; [k: string]: unknown }> = [];
	const seen = (t: string, matches: (event: typeof events[number]) => boolean) => events.some((e) => e.type === t && matches(e));
	const wait = async (t: string, matches: (event: typeof events[number]) => boolean = () => true): Promise<void> => {
		for (let i = 0; i < 300 && !seen(t, matches); i++) await new Promise((r) => setTimeout(r, 10));
		assert.ok(seen(t, matches), `SSE never sent ${t}; got ${events.map((e) => e.type).join(",")}`);
	};
	const res = await fetch(`${dash.url}/api/live`, { signal: ac.signal });
	const pump = (async () => {
		const reader = res.body!.getReader();
		const dec = new TextDecoder();
		let buf = "";
		for (;;) {
			const { done, value } = await reader.read();
			if (done) break;
			buf += dec.decode(value, { stream: true });
			for (let i = buf.indexOf("\n\n"); i >= 0; i = buf.indexOf("\n\n")) {
				for (const line of buf.slice(0, i).split("\n")) if (line.startsWith("data: ")) events.push(JSON.parse(line.slice(6)));
				buf = buf.slice(i + 2);
			}
		}
	})().catch(() => {});
	try {
		await wait("hello");
		await new PhiSpaces(h, ctx, Date.now, meter).write({ type: "Probe", fields: {} });
		await wait("space");
		assert.ok((events.find((e) => e.type === "space")!.stats as { entries: number }).entries >= 1);
		// An earlier periodic metric can legitimately precede the write under suite load.
		await wait("metrics", e => (e.totals as Record<string, number>).writes === 1);
	} finally {
		ac.abort();
		await pump;
		await dash.close();
		await h.close(ctx);
	}
});

test("dashboard: an app's space over its socket shows stats and entry pages; a missing socket is an offline app", async () => {
	const dir = mkdtempSync("/tmp/phi-dash-");
	const app = await memory();
	const identity = new StaticIdentity({ "peer-app": { principal: { peerId: "peer-app" }, roles: ["member"] } });
	const server = await serveSpace(new SpaceService({ host: app, ctx, identity }), { listen: { path: join(dir, "app.sock") }, connection: () => ({ peerId: "peer-app" }) });
	const local = new PhiSpaces(app, ctx);
	for (let n = 0; n < 3; n++) await local.write({ type: "Task", fields: { n } });
	await local.write({ type: "Result", fields: { ok: true } });
	// a named space on the same service (like the help system's "social-swarm" shard)
	await app.commit((tx) => createSpace(tx, "posts", Date.now()), ctx);
	await new PhiSpaces(app, ctx, Date.now, undefined, undefined, { space: "posts" }).write({ type: "Post", fields: { text: "hi" } });
	const h = await memory();
	const dash = await startDashboard({
		host: h, ctx, port: 0, appPollMs: 50,
		// the first address of "chat" is not there: the second one answers
		apps: [{ id: "chat", label: "Chat", addresses: [`unix:${join(dir, "missing.sock")}`, `unix:${join(dir, "app.sock")}`] }, { id: "gone", label: "Gone", addresses: [`unix:${join(dir, "missing.sock")}`] },
			{ id: "posts", label: "Posts", addresses: [`unix:${join(dir, "app.sock")}`], space: "posts" },
			// the forum's rooms: figures only, the entries stay closed on the public page
			{ id: "private", label: "Private", addresses: [`unix:${join(dir, "app.sock")}`], figures: true }],
	});
	try {
		const { apps } = await (await fetch(`${dash.url}/api/apps`)).json();
		const chat = apps.find((a: { id: string }) => a.id === "chat");
		assert.equal(chat.online, true);
		assert.equal(chat.address, `unix:${join(dir, "app.sock")}`);
		assert.equal(chat.alias, "default");
		assert.equal(chat.stats.entries, 4);
		assert.deepEqual(chat.stats.byType, { Task: 3, Result: 1 });
		const posts = apps.find((a: { id: string }) => a.id === "posts");
		assert.equal(posts.alias, "posts");
		assert.deepEqual(posts.stats.byType, { Post: 1 });
		const priv = apps.find((a: { id: string }) => a.id === "private");
		assert.deepEqual([priv.online, priv.figures, priv.stats.entries], [true, true, 4]);
		const closed = await fetch(`${dash.url}/api/apps/private/entries`);
		assert.equal(closed.status, 403);
		assert.equal((await closed.json()).entries, undefined);
		const gone = apps.find((a: { id: string }) => a.id === "gone");
		assert.equal(gone.online, false);
		assert.ok(gone.error);

		const all = await (await fetch(`${dash.url}/api/apps/chat/entries?limit=2`)).json();
		assert.equal(all.entries.length, 2);
		assert.equal(all.next, 2);
		const rest = await (await fetch(`${dash.url}/api/apps/chat/entries?limit=2&after=2`)).json();
		assert.deepEqual(rest.entries.map((e: { type: string }) => e.type), ["Task", "Result"]);
		assert.equal(rest.next, null);
		const results = await (await fetch(`${dash.url}/api/apps/chat/entries?type=Result`)).json();
		assert.deepEqual(results.entries.map((e: { type: string }) => e.type), ["Result"]);
		assert.equal((await fetch(`${dash.url}/api/apps/nope/entries`)).status, 404);

		// a later write shows up with the next poll
		await local.write({ type: "Task", fields: { n: 3 } });
		let entries = 0;
		for (let i = 0; i < 250 && entries !== 5; i++) { // up to 5 s: under the whole suite a poll comes late
			await new Promise((r) => setTimeout(r, 20));
			entries = (await (await fetch(`${dash.url}/api/apps`)).json()).apps.find((a: { id: string }) => a.id === "chat").stats.entries;
		}
		assert.equal(entries, 5);
		// activity: commits per minute between polls, from the revision the stats carry; the dashboard's own polls (stats,
		// readAll pages) commit nothing, so a quiet space settles at 0
		const chatNow = async () => (await (await fetch(`${dash.url}/api/apps`)).json()).apps.find((a: { id: string }) => a.id === "chat");
		let c = await chatNow();
		assert.ok(c.activity.some((n: number) => n > 0), `a commit shows as activity: ${JSON.stringify(c.activity)}`);
		for (let i = 0; i < 100 && !(c.activity.length >= 3 && c.activity.slice(-2).every((n: number) => n === 0)); i++) {
			await new Promise((r) => setTimeout(r, 20));
			c = await chatNow();
		}
		assert.deepEqual(c.activity.slice(-2), [0, 0], `quiet polls: ${JSON.stringify(c.activity)}`);

		const js = await fetch(`${dash.url}/palettes.js`);
		assert.match(js.headers.get("content-type")!, /javascript/);
		assert.equal(js.headers.get("cache-control"), "no-cache", "a deploy reaches the browser at once");
		// and under a new URL: the page names its scripts and styles with the hash of their contents (a proxy may keep a .js for hours)
		const html = await (await fetch(`${dash.url}/`)).text();
		const v = /src="\/app\.js\?v=([0-9a-f]{12})"/.exec(html)?.[1];
		assert.ok(v, html.slice(0, 400));
		assert.match(html, new RegExp(`href="/style\\.css\\?v=${v}"`));
		const appJs = await (await fetch(`${dash.url}/app.js?v=${v}`)).text();
		assert.match(appJs, new RegExp(`import "\\./components\\.js\\?v=${v}";`));
		assert.match(appJs, new RegExp(`from "\\./palettes\\.js\\?v=${v}";`));
		const text = await js.text();
		assert.match(text, /export const PALETTES/);
		assert.doesNotMatch(text, /interface PaletteModeColors/);
	} finally {
		await dash.close();
		await server.close();
		await h.close(ctx);
		await app.close(ctx);
		rmSync(dir, { recursive: true, force: true });
	}
});

test("dashboard: app specs (DASHBOARD_APPS, --app) take alternatives; a configured id keeps its label and space", () => {
	const known = [{ id: "world", label: "The world", addresses: ["unix:/w.sock"] }, { id: "shard", label: "A shard", addresses: ["unix:/s.sock"], space: "posts" }, { id: "forum", label: "FORUM", addresses: ["unix:/f.sock"], figures: true as const }];
	assert.deepEqual(parseApps("world=unix:/a.sock|tcp:127.0.0.1:3960, mine@posts=tcp:nano:3800, shard=tcp:127.0.0.1:3600", known), [
		{ id: "world", label: "The world", addresses: ["unix:/a.sock", "tcp:127.0.0.1:3960"] },
		{ id: "mine", label: "mine", addresses: ["tcp:nano:3800"], space: "posts" },
		{ id: "shard", label: "A shard", addresses: ["tcp:127.0.0.1:3600"], space: "posts" },
	]);
	assert.deepEqual(parseApps("forum=tcp:127.0.0.1:4180", known), [{ id: "forum", label: "FORUM", addresses: ["tcp:127.0.0.1:4180"], figures: true }], "a configured id keeps figures");
	assert.deepEqual(parseApps("shard=tcp:x:1"), [{ id: "shard", label: "shard", addresses: ["tcp:x:1"] }], "without a configuration no id is known");
	assert.throws(() => parseApps("nothing"), /id\[@space\]=address/);
});

test("dashboard: the configured apps come from a file; none without one, a bad one is refused", () => {
	const dir = mkdtempSync(join(tmpdir(), "dashboard-apps-"));
	try {
		const file = join(dir, "apps.json");
		assert.deepEqual(loadApps(file), [], "no file, no apps");
		writeFileSync(file, JSON.stringify({ about: "x", apps: [{ id: "a", label: "A", addresses: [" unix:/a.sock ", "tcp:h:1"] }, { id: "b", label: "B", addresses: ["unix:/b.sock"], space: "*" }, { id: "c", label: "C", addresses: ["unix:/c.sock"], figures: true }, { id: "d", label: "D", addresses: ["unix:/d.sock"], figures: false }] }));
		assert.deepEqual(loadApps(file), [{ id: "a", label: "A", addresses: ["unix:/a.sock", "tcp:h:1"] }, { id: "b", label: "B", addresses: ["unix:/b.sock"], space: "*" }, { id: "c", label: "C", addresses: ["unix:/c.sock"], figures: true }, { id: "d", label: "D", addresses: ["unix:/d.sock"] }]);
		for (const [bad, reason] of [[{}, /no "apps" list/], [{ apps: [{ id: "a", label: "A", addresses: ["x"], figures: "yes" }] }, /figures is true or false/], [{ apps: [{ id: "a=b", label: "A", addresses: ["x"] }] }, /id is a name/], [{ apps: [{ id: "a", label: "A", addresses: [] }] }, /addresses/], [{ apps: [{ id: "a", addresses: ["x"] }] }, /label/], [{ apps: [{ id: "a", label: "A", addresses: ["x"] }, { id: "a", label: "B", addresses: ["y"] }] }, /twice/]] as const) {
			writeFileSync(file, JSON.stringify(bad));
			assert.throws(() => loadApps(file), reason as RegExp);
		}
		writeFileSync(file, "{ not json");
		assert.throws(() => loadApps(file), /apps\.json/);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

test("dashboard: an app of every space (@*) lists its service's spaces with stats, folds session spaces, refuses entries", async () => {
	const dir = mkdtempSync("/tmp/phi-dash-");
	const app = await memory();
	// like the help hub: a role that lists spaces and reads stats, nothing else
	const identity = new StaticIdentity({ dashboard: { principal: { peerId: "dashboard" }, roles: ["stats"] } });
	const policy = { roles: { stats: { methods: ["hello", "stats", "spaces"] as const } } };
	const server = await serveSpace(new SpaceService({ host: app, ctx, identity, policy }), { listen: { path: join(dir, "hub.sock") }, connection: () => ({ peerId: "dashboard" }) });
	await new PhiSpaces(app, ctx).write({ type: "LlmAdmin", fields: {} });
	for (const alias of ["control", "chat-session-a", "chat-session-b", "chat-session-c"]) {
		await app.commit((tx) => createSpace(tx, alias, Date.now()), ctx);
		await new PhiSpaces(app, ctx, Date.now, undefined, undefined, { space: alias }).write({ type: alias === "control" ? "PeerKey" : "Msg", fields: {} });
	}
	const h = await memory();
	const dash = await startDashboard({ host: h, ctx, port: 0, appPollMs: 50, apps: parseApps(`hub@*=unix:${join(dir, "hub.sock")}`) });
	try {
		const hub = (await (await fetch(`${dash.url}/api/apps`)).json()).apps[0];
		assert.equal(hub.online, true);
		assert.equal(hub.stats.entries, 5);
		assert.deepEqual(hub.stats.byType, { LlmAdmin: 1, PeerKey: 1, Msg: 3 });
		assert.deepEqual(hub.spaces.map((s: { alias: string; spaces: number }) => [s.alias, s.spaces]), [["chat-session-*", 3], ["control", 1], ["default", 1]]);
		const refused = await fetch(`${dash.url}/api/apps/hub/entries`);
		assert.equal(refused.status, 403);
		assert.equal((await (await fetch(`${dash.url}/api/apps`)).json()).apps[0].online, true, "a refused read leaves the app online");
	} finally {
		await dash.close();
		await server.close();
		await h.close(ctx);
		await app.close(ctx);
		rmSync(dir, { recursive: true, force: true });
	}
});

test("dashboard: groupSpaces folds a prefix only from three spaces on", () => {
	const st = (entries: number) => ({ entries, byType: { T: entries }, locked: 0, uncommitted: 0, expired: 0, txns: 0, waiters: 0, registrations: 0, outbox: 0, returned: 0 });
	assert.deepEqual(groupSpaces([{ alias: "sieve-main", stats: st(2) }, { alias: "sieve-b", stats: st(1) }]).map((r) => r.alias), ["sieve-main", "sieve-b"]);
	const rows = groupSpaces([{ alias: "x-1", stats: st(1) }, { alias: "x-2", stats: st(2) }, { alias: "x-3", stats: st(3) }]);
	assert.deepEqual(rows.map((r) => [r.alias, r.spaces, r.stats.entries, r.stats.byType.T]), [["x-*", 3, 6, 6]]);
});

test("dashboard: every poll of an app adds a live point (answer time, the space process's CPU and memory, bytes, entries)", async () => {
	const dir = mkdtempSync("/tmp/phi-dash-");
	const app = await memory();
	const identity = new StaticIdentity({ "peer-app": { principal: { peerId: "peer-app" }, roles: ["member"] } });
	const server = await serveSpace(new SpaceService({ host: app, ctx, identity }), { listen: { path: join(dir, "app.sock") }, connection: () => ({ peerId: "peer-app" }) });
	await new PhiSpaces(app, ctx).write({ type: "Msg", fields: { text: "hi" } });
	const h = await memory();
	const dash = await startDashboard({ host: h, ctx, port: 0, appPollMs: 40, apps: [{ id: "chat", label: "Chat", addresses: [`unix:${join(dir, "app.sock")}`] }] });
	try {
		let series: Array<Record<string, number | null>> = [];
		for (let i = 0; i < 100 && series.length < 3; i++) {
			await new Promise((r) => setTimeout(r, 30));
			series = (await (await fetch(`${dash.url}/api/apps`)).json()).apps[0].series;
		}
		assert.ok(series.length >= 3, "points come with the polls");
		const last = series.at(-1)!;
		assert.equal(last.entries, 1);
		assert.equal(last.msg, 1);
		assert.ok(typeof last.ms === "number" && last.ms >= 0);
		assert.ok(typeof last.rssMb === "number" && last.rssMb > 0, "the serving process reports its memory");
		assert.ok(series.slice(1).some((p) => typeof p.cpu === "number"), "and from the second report on its CPU share");
		// a click on a curve asks for a longer range: the polls themselves where they reach back
		const hist = await (await fetch(`${dash.url}/api/apps/chat/history?range=3600000`)).json();
		assert.equal(hist.range, 3_600_000);
		assert.ok(hist.points.length >= 3 && hist.points.at(-1).entries === 1, JSON.stringify(hist.points.at(-1)));
		assert.equal((await fetch(`${dash.url}/api/apps/nope/history`)).status, 404);
	} finally {
		await dash.close();
		await server.close();
		await h.close(ctx);
		await app.close(ctx);
		rmSync(dir, { recursive: true, force: true });
	}
});

test("dashboard: the history folds the polls into one mean per minute, keeps a week in its file and breaks the curve at a pause", () => {
	const dir = mkdtempSync("/tmp/phi-dash-hist-");
	const file = join(dir, "history.jsonl");
	const DAY = 24 * 3600_000;
	let t = Date.UTC(2026, 9, 1);
	try {
		const h = new StatsHistory({ file, now: () => t });
		h.add("a", { at: t, ms: 2, cpu: null });
		h.add("a", { at: t + 10_000, ms: 4, cpu: 50 });
		assert.equal(h.minutes("a", DAY).length, 0, "the open minute is not yet a point");
		t += 60_000;
		h.add("a", { at: t, ms: 10, cpu: 10 });
		assert.deepEqual(h.minutes("a", DAY), [{ at: t - 30_000, ms: 3, cpu: 50 }]);
		// the file holds it: a restart reads it back
		assert.deepEqual(new StatsHistory({ file, now: () => t }).minutes("a", DAY), [{ at: t - 30_000, ms: 3, cpu: 50 }]);
		// eight days later it has lapsed, in memory and in the file
		t += 8 * DAY;
		assert.deepEqual(new StatsHistory({ file, now: () => t }).minutes("a", 7 * DAY), []);
		assert.deepEqual(new StatsHistory({ file, now: () => t }).minutes("a", 30 * DAY), []);
	} finally { rmSync(dir, { recursive: true, force: true }); }
	// thinning: means of neighbours, a pause becomes a point without values
	const pts = Array.from({ length: 10 }, (_, i) => ({ at: i * 60_000, v: i }));
	assert.deepEqual(thin(pts, 5).map((p) => p.v), [0.5, 2.5, 4.5, 6.5, 8.5]);
	const paused = thin([{ at: 0, v: 1 }, { at: 60_000, v: 2 }, { at: 3_600_000, v: 3 }], 10);
	assert.deepEqual(paused.map((p) => p.v ?? null), [1, 2, null, 3]);
});

// The same views of an app on the space server under test (PHI_SPACES_SERVER_CMD: the Rust server, R4): stats of the
// default and a named Space, entry pages, a later write, activity, and the figures of the serving process.
test("dashboard: an app on the space server under test shows its spaces, pages, activity and process figures", async (t) => {
	const u = await underTest({ identities: { "peer-app": { principal: { peerId: "peer-app" }, roles: ["member"] } }, named: ["posts"] });
	t.after(() => u.close());
	for (let n = 0; n < 3; n++) await u.local.write({ type: "Task", fields: { n } });
	await u.local.write({ type: "Result", fields: { ok: true } });
	const posts = new RemoteSpace(u.transport("peer-app"), { space: "posts" });
	await posts.write({ type: "Post", fields: { text: "hi" } }, null, 60_000);
	const path = (await u.address("peer-app")).path;
	const h = await memory();
	const dash = await startDashboard({ host: h, ctx, port: 0, appPollMs: 40, apps: [{ id: "chat", label: "Chat", addresses: [`unix:${path}`] }, { id: "posts", label: "Posts", addresses: [`unix:${path}`], space: "posts" }] });
	try {
		const app = async (id: string) => (await (await fetch(`${dash.url}/api/apps`)).json()).apps.find((a: { id: string }) => a.id === id);
		let chat = await app("chat");
		for (let i = 0; i < 100 && !chat?.online; i++) { await new Promise((r) => setTimeout(r, 20)); chat = await app("chat"); }
		assert.equal(chat.online, true, JSON.stringify(chat));
		assert.equal(chat.alias, "default");
		assert.deepEqual(chat.stats.byType, { Task: 3, Result: 1 });
		assert.deepEqual((await app("posts")).stats.byType, { Post: 1 });
		const all = await (await fetch(`${dash.url}/api/apps/chat/entries?limit=2`)).json();
		assert.deepEqual([all.entries.length, all.next], [2, 2]);
		const rest = await (await fetch(`${dash.url}/api/apps/chat/entries?limit=2&after=2`)).json();
		assert.deepEqual(rest.entries.map((e: { type: string }) => e.type), ["Task", "Result"]);
		await u.local.write({ type: "Task", fields: { n: 3 } });
		for (let i = 0; i < 100 && chat.stats.entries !== 5; i++) { await new Promise((r) => setTimeout(r, 20)); chat = await app("chat"); }
		assert.equal(chat.stats.entries, 5, "a later write shows with the next poll");
		assert.ok(chat.activity.some((n: number) => n > 0), JSON.stringify(chat.activity));
		for (let i = 0; i < 100 && !(chat.series.length >= 3 && chat.series.slice(1).some((p: { cpu: unknown }) => typeof p.cpu === "number")); i++) { await new Promise((r) => setTimeout(r, 30)); chat = await app("chat"); }
		const last = chat.series.at(-1);
		assert.ok(typeof last.rssMb === "number" && last.rssMb > 0, "the serving process reports its memory");
		assert.ok(chat.series.slice(1).some((p: { cpu: unknown }) => typeof p.cpu === "number"), "and its CPU share");
	} finally {
		await dash.close();
		await h.close(ctx);
	}
});

test("dashboard: an app of every space on the space server under test, read with a role that lists and counts only", async (t) => {
	const identities = { dashboard: { principal: { peerId: "dashboard" }, roles: ["stats"] }, writer: { principal: { peerId: "writer" }, roles: ["member"] } };
	const u = await underTest({ identities, policy: { roles: { stats: { methods: ["hello", "stats", "spaces"] as const }, member: { methods: ["hello", "generation", "write", "read", "count", "stats", "spaces"] as const } } } as never, named: ["control", "chat-session-a", "chat-session-b", "chat-session-c"] });
	t.after(() => u.close());
	await u.local.write({ type: "LlmAdmin", fields: {} });
	for (const alias of ["control", "chat-session-a", "chat-session-b", "chat-session-c"]) await new RemoteSpace(u.transport("writer"), { space: alias }).write({ type: alias === "control" ? "PeerKey" : "Msg", fields: {} }, null, 60_000);
	const h = await memory();
	const dash = await startDashboard({ host: h, ctx, port: 0, appPollMs: 40, apps: parseApps(`hub@*=unix:${(await u.address("dashboard")).path}`) });
	try {
		let hub = (await (await fetch(`${dash.url}/api/apps`)).json()).apps[0];
		for (let i = 0; i < 100 && hub.stats?.entries !== 5; i++) { await new Promise((r) => setTimeout(r, 30)); hub = (await (await fetch(`${dash.url}/api/apps`)).json()).apps[0]; }
		assert.equal(hub.online, true, JSON.stringify(hub));
		assert.deepEqual(hub.stats.byType, { LlmAdmin: 1, PeerKey: 1, Msg: 3 });
		assert.deepEqual(hub.spaces.map((s: { alias: string; spaces: number }) => [s.alias, s.spaces]), [["chat-session-*", 3], ["control", 1], ["default", 1]]);
		assert.equal((await fetch(`${dash.url}/api/apps/hub/entries`)).status, 403);
	} finally {
		await dash.close();
		await h.close(ctx);
	}
});
