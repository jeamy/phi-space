// FORUM as an MCP server (server/mcp.ts; docs/mcp-plan-2026-12-03.en.md, phase 4) with the development provider: the
// client's authorize, the sign-in with offline_access, the consent page with access and daily cap, the code, the
// tokens; the tools as the person, with the person's role in each room (someone else's room does not exist, a viewer
// writes nothing), a read-only connection, runs on the person's own access within the cap and refused above it, an
// encrypted room readable only while open, the person's disconnect in the settings, the provider's revocation at the
// next refresh, and the metadata. The store on FORUM's Space held to the contract of phi-spaces/mcp/testing (with
// FORUM_SPACE_SERVER: on the Rust forum-space).
import test from "node:test";
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PROTOCOL_2026 } from "phi-spaces/mcp";
import { spaceAuthStore, type Resolver, type Transport } from "phi-spaces/mcp/auth";
import { storeContractTests } from "phi-spaces/mcp/testing";
import { rawSpace } from "../server/sealed-space.ts";
import { writeVersion } from "../server/plandoc.ts";
import { loginConfig } from "../server/auth.ts";
import { readExisting } from "../server/space.ts";
import { newKey } from "../client/lib/roomcrypto.ts";
import { jpeg } from "./fakes.ts";
import { startServer, startStack, type Stack } from "./stack.ts";
import { startDevIdp, type DevIdp } from "./support/dev-idp.ts";
import { Browser, ORIGIN, type Res } from "./support/browser.ts";

process.env.FORUM_REQ_PER_MIN = "10000";

const CLAUDE = "https://claude.ai/oauth/mcp-oauth-client-metadata";
const CLAUDE_REDIRECT = "https://claude.ai/api/mcp/auth_callback";
const CIMD = JSON.stringify({ client_id: CLAUDE, client_name: "Claude", client_uri: "https://claude.ai", redirect_uris: [CLAUDE_REDIRECT], grant_types: ["authorization_code", "refresh_token"], response_types: ["code"], token_endpoint_auth_method: "none" });
// another client with a metadata document of its own, allowed only with FORUM_MCP_OPEN
const TOOL = "https://tool.example/mcp-client.json";
const TOOL_REDIRECT = "https://tool.example/callback";
const TOOL_CIMD = JSON.stringify({ client_id: TOOL, client_name: "Tool", client_uri: "https://tool.example", redirect_uris: [TOOL_REDIRECT], grant_types: ["authorization_code", "refresh_token"], response_types: ["code"], token_endpoint_auth_method: "none" });
const DOCS: Record<string, string> = { [CLAUDE]: CIMD, [TOOL]: TOOL_CIMD };
const resolver: Resolver = async (host) => { if (host !== "claude.ai" && host !== "tool.example") throw new Error(`ENOTFOUND ${host}`); return [{ address: "93.184.216.34", family: 4 }]; };
const transport: Transport = async (url) => {
	const doc = DOCS[url.href];
	if (!doc) throw new Error(`no answer for ${url.href}`);
	return { status: 200, header: (n) => (n.toLowerCase() === "content-type" ? "application/json" : null), body: (async function* () { yield new TextEncoder().encode(doc); })(), cancel: () => {} };
};
const FAKES = ["fake/alpha", "fake/beta", "fake/gamma"];
const HOST = new URL(ORIGIN).host;
const until = async <T>(what: string, fn: () => Promise<T | undefined | null | false>, ms = 30_000): Promise<T> => {
	const end = Date.now() + ms;
	for (;;) {
		const v = await fn();
		if (v) return v;
		if (Date.now() > end) throw new Error(`waited in vain for ${what}`);
		await new Promise((r) => setTimeout(r, 150));
	}
};

type Srv = Awaited<ReturnType<typeof startServer>>;
type Ctx = { root: string; stack: Stack; idp: DevIdp; srv: Srv; clock: { skew: number }; person(name: string): Promise<{ b: Browser; id: string }> };
async function setUp(o: { runs?: boolean; open?: "cimd" | "dcr"; maxCap?: number | null } = {}): Promise<Ctx> {
	const root = mkdtempSync(join(tmpdir(), "forum-mcp-"));
	const stack = await startStack({ dbPath: join(root, "space.sqlite"), model: false, agents: o.runs ?? false });
	if (o.runs) { await stack.checker(); await stack.model({ fakes: true, providers: true, authFile: join(root, "auth", "credentials.json"), env: { FORUM_LLM: "1", FORUM_MODELS: "", FORUM_FAKE_PRICES: "fake/alpha=1", FORUM_FAKE_SUBSCRIPTIONS: "fake/alpha" } }); }
	const idp = await startDevIdp({ clients: [{ clientId: "forum-test", clientSecret: "s3cret", redirectUris: [`${ORIGIN}/auth/callback`] }] });
	const clock = { skew: 0 };
	// a server that does not start (a tool table the MCP layer refuses) ends the stack, or its processes hold the file
	const srv = await startServer({
		stack, login: loginConfig({ FORUM_LOGIN: "oidc", FORUM_PUBLIC_ORIGIN: ORIGIN, FORUM_OIDC_ISSUER: idp.issuer, FORUM_OIDC_CLIENT_ID: "forum-test", FORUM_OIDC_CLIENT_SECRET: "s3cret", FORUM_ADMINS: `${idp.issuer} ada` }),
		mcp: { secret: randomBytes(32), ...(o.maxCap === null ? {} : { maxCapUsd: o.maxCap ?? 5 }), ...(o.open ? { otherCimdClients: true } : {}), ...(o.open === "dcr" ? { dcr: true } : {}), fetch: { transport, resolver }, now: () => Date.now() + clock.skew },
	}).catch(async (e) => { await idp.close(); await stack.close(); rmSync(root, { recursive: true, force: true }); throw e; });
	const person = async (name: string) => { const b = new Browser(srv.url); await b.signIn(idp, name); return { b, id: (await b.request("GET", "/api/me")).json.user.id as string }; };
	return { root, stack, idp, srv, clock, person };
}
const tearDown = async (c: Ctx) => { await c.srv.close(); await c.idp.close(); await c.stack.close(); rmSync(c.root, { recursive: true, force: true }); };

const pkce = () => { const verifier = randomBytes(32).toString("base64url"); return { verifier, challenge: createHash("sha256").update(verifier).digest("base64url") }; };
const FORM = { "content-type": "application/x-www-form-urlencoded" };
const loc = (r: Res) => String(r.headers.location ?? "");
/** A request with a body of its own (a form, JSON-RPC) and the browser's cookies. */
async function sendRaw(b: Browser, method: string, path: string, body: string, headers: Record<string, string>, origin: string | null): Promise<Res> {
	const { default: http } = await import("node:http");
	const u = new URL(path, b.base);
	const h: Record<string, string> = { ...(origin === null ? {} : { origin }), ...(b.jar.size ? { cookie: [...b.jar].map(([k, v]) => `${k}=${v}`).join("; ") } : {}), ...headers };
	return new Promise((ok, fail) => {
		const req = http.request(u, { method, headers: h }, (res) => {
			let s = "";
			res.on("data", (c) => (s += c));
			res.on("end", () => {
				for (const c of ([] as string[]).concat(res.headers["set-cookie"] ?? [])) { const [kv] = c.split(";"); const i = kv!.indexOf("="); const k = kv!.slice(0, i), v = kv!.slice(i + 1); if (v === "" || /Max-Age=0/.test(c)) b.jar.delete(k); else b.jar.set(k, v); }
				let json: unknown; try { json = JSON.parse(s); } catch { /* a page */ }
				ok({ status: res.statusCode ?? 0, headers: res.headers, body: s, json });
			});
		});
		req.on("error", fail);
		req.end(body);
	});
}

/** The client's way up to the consent page: authorize, the sign-in at the provider with offline_access, the resume. */
type Client = { id: string; redirect: string };
const CLAUDE_CLIENT: Client = { id: CLAUDE, redirect: CLAUDE_REDIRECT };
async function toConsent(c: Ctx, b: Browser, subject: string, scope = "forum:read forum:write forum:run", client: Client = CLAUDE_CLIENT) {
	const { verifier, challenge } = pkce();
	const q = new URLSearchParams({ response_type: "code", client_id: client.id, redirect_uri: client.redirect, code_challenge: challenge, code_challenge_method: "S256", state: "st-1", resource: `${ORIGIN}/api/mcp`, scope });
	const a = await b.request("GET", `/oauth/authorize?${q}`, { origin: null });
	assert.equal(a.status, 302, a.body);
	assert.match(loc(a), /^\/auth\/login\?next=%2Foauth%2Fauthorize%2Fresume%2F/);
	const login = await b.request("GET", loc(a), { origin: null });
	assert.equal(login.status, 302);
	const at = new URL(loc(login));
	assert.equal(at.searchParams.get("scope"), "openid offline_access", "an MCP sign-in asks for lasting access");
	const cb = new URL(await c.idp.authorize(at.searchParams, subject));
	const signed = await b.request("GET", cb.pathname + cb.search, { origin: null });
	assert.equal(signed.status, 200, signed.body);
	const next = /url=([^"]+)"/.exec(signed.body)![1]!.replace(/&#47;/g, "/");
	assert.match(next, /^\/oauth\/authorize\/resume\//);
	const page = await b.request("GET", next, { origin: null });
	return { page, verifier, parkId: next.split("/").pop()! };
}
async function exchange(b: Browser, r: Res, verifier: string, client: Client = CLAUDE_CLIENT) {
	const back = new URL(loc(r));
	assert.equal(back.origin + back.pathname, client.redirect, r.body);
	const code = back.searchParams.get("code")!;
	const t = await sendRaw(b, "POST", "/oauth/token", new URLSearchParams({ grant_type: "authorization_code", code, code_verifier: verifier, redirect_uri: client.redirect, client_id: client.id }).toString(), FORM, null);
	assert.equal(t.status, 200, t.body);
	return t.json as { access_token: string; refresh_token: string; scope: string };
}
/** Connects a client for `subject`: consent with `access` and `cap`; the tokens, or the refused answer. */
async function connect(c: Ctx, subject: string, o: { access?: "read" | "write"; cap?: string; scope?: string; client?: Client } = {}) {
	const b = new Browser(c.srv.url);
	const s = await toConsent(c, b, subject, o.scope, o.client);
	const back = async () => {
		// the browser comes back to the page (its history, the client's window): the connection was made, no refusal
		const again = await b.request("GET", `/oauth/authorize/resume/${s.parkId}`, { origin: null });
		assert.deepEqual([again.status, /<h1[^>]*>Connected</.test(again.body)], [200, true], again.body);
	};
	if (s.page.status === 302) { const tokens = await exchange(b, s.page, s.verifier, o.client); await back(); return { b, tokens, page: s.page }; }
	assert.equal(s.page.status, 200, s.page.body);
	const csrf = /name="csrf" value="([^"]+)"/.exec(s.page.body)![1]!;
	const form = new URLSearchParams({ csrf, access: o.access ?? "write", cap: o.cap ?? "1", decision: "allow" }).toString();
	const r = await sendRaw(b, "POST", `/oauth/consent/${s.parkId}`, form, FORM, ORIGIN);
	if (r.status !== 302) return { b, refused: r, page: s.page };
	const tokens = await exchange(b, r, s.verifier, o.client);
	await back();
	const twice = await sendRaw(b, "POST", `/oauth/consent/${s.parkId}`, form, FORM, ORIGIN);
	assert.deepEqual([twice.status, /<h1[^>]*>Connected</.test(twice.body)], [200, true], "a second click on Allow: " + twice.body);
	return { b, tokens, page: s.page };
}
/** A client that registers itself (DCR) with this return address; its client id. */
async function register(c: Ctx, redirect: string) {
	const r = await sendRaw(new Browser(c.srv.url), "POST", "/oauth/register", JSON.stringify({ client_name: "Local tool", redirect_uris: [redirect], grant_types: ["authorization_code", "refresh_token"], response_types: ["code"], token_endpoint_auth_method: "none" }), { "content-type": "application/json" }, null);
	return r;
}
let rpc = 0;
async function tool(c: Ctx, token: string, name: string, args: Record<string, unknown> = {}) {
	const r = await sendRaw(new Browser(c.srv.url), "POST", "/api/mcp", JSON.stringify({ jsonrpc: "2.0", id: ++rpc, method: "tools/call", params: { name, arguments: args, _meta: { "io.modelcontextprotocol/protocolVersion": PROTOCOL_2026, "io.modelcontextprotocol/clientCapabilities": {} } } }),
		{ host: HOST, authorization: `Bearer ${token}`, "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": PROTOCOL_2026, "mcp-method": "tools/call", "mcp-name": name }, null);
	const body = r.json as { result?: { isError?: boolean; structuredContent?: any; content: Array<{ type: string; text?: string }> } } | undefined;
	return { status: r.status, body: r.body, error: body?.result?.isError ? body.result.content.map((x) => x.text).join(" ") : null, data: body?.result?.structuredContent };
}
const refresh = (c: Ctx, rt: string) => sendRaw(new Browser(c.srv.url), "POST", "/oauth/token", new URLSearchParams({ grant_type: "refresh_token", refresh_token: rt, client_id: CLAUDE }).toString(), FORM, null);

storeContractTests(async (t) => {
	const stack = await startStack({ agents: false, model: false, checker: false });
	t.after(() => stack.close());
	return spaceAuthStore(rawSpace(stack.space));
}, { name: "FORUM's Space: " });

test("the whole way: a client reads and writes in the person's rooms with the person's roles, and nothing else", async () => {
	const c = await setUp();
	try {
		const nora = await c.person("nora"), olaf = await c.person("olaf"), ida = await c.person("ida");
		assert.equal((await nora.b.post("/api/rooms", { room: "sky" })).status, 200);
		const first = (await nora.b.post("/api/rooms/sky/task", { brief: "Plan an app that shows the starry sky at a time and place." })).json.blockId as string;
		assert.equal((await nora.b.post("/api/rooms/sky/access", { userId: olaf.id, role: "viewer" })).status, 200);
		assert.equal((await ida.b.post("/api/rooms", { room: "ida-own" })).status, 200);

		const n = await connect(c, "nora");
		assert.ok(n.tokens, n.refused?.body ?? "no tokens");
		const t = n.tokens!.access_token;
		assert.equal(n.tokens!.scope, "forum:read forum:write forum:run");
		const rooms = await tool(c, t, "forum_rooms");
		assert.equal(rooms.error, null, rooms.body);
		assert.deepEqual(rooms.data.rooms.map((r: any) => [r.room, r.role, r.state]), [["sky", "owner", "idle"]], "only her own rooms");
		const room = await tool(c, t, "forum_room", { room: "sky" });
		assert.deepEqual(room.data.tasks.map((x: any) => [x.task, x.kind, x.document]), [[first, "plan", null]]);
		assert.equal(room.data.run, null);
		const made = await tool(c, t, "forum_task_create", { room: "sky", brief: "Write a guide to the summer constellations.", kind: "document", name: "summer-guide" });
		assert.equal(made.error, null, made.body);
		const tasks = (await nora.b.request("GET", "/api/rooms/sky")).json.blocks as any[];
		assert.deepEqual(tasks.map((x) => x.name ?? null), [null, "summer-guide"], "the page shows the task made through the client");
		assert.match((await tool(c, t, "forum_result", { room: "sky", task: first })).error ?? "", /no such document yet/);
		assert.deepEqual((await tool(c, t, "forum_discussion", { room: "sky", task: first })).data.messages, []);
		assert.match((await tool(c, t, "forum_answer", { room: "sky", task: first, thread: "m-none", text: "yes" })).error ?? "", /Unknown message/);
		// someone else's room does not exist for her; a name that is no room's neither
		for (const r of ["ida-own", "nowhere"]) assert.match((await tool(c, t, "forum_room", { room: r })).error ?? "", /no such room/);
		assert.match((await tool(c, t, "forum_task_create", { room: "ida-own", brief: "Take over this room." })).error ?? "", /no such room/);
		// a task with criteria; one that asks for the workspace is refused while the room is linked to none
		const crit = await tool(c, t, "forum_task_create", { room: "sky", brief: "Rank the signals of this batch by their evidence.", kind: "document", name: "batch-1", criteria: ["Every signal has a rank", "Every rank cites its dossier"] });
		assert.equal(crit.error, null, crit.body);
		const page = (await nora.b.request("GET", "/api/rooms/sky")).json.blocks as any[];
		assert.deepEqual(page.find((x) => x.blockId === crit.data.task).criteria, ["Every signal has a rank", "Every rank cites its dossier"]);
		assert.match((await tool(c, t, "forum_task_create", { room: "sky", brief: "Rank the signals in the linked folder.", workspace: true })).error ?? "", /not linked to a workspace/);
		assert.equal(((await nora.b.request("GET", "/api/rooms/sky")).json.blocks as any[]).length, 3, "the refused task was not made");
		// a picture for the models: added once under its ID, shown on the page; metadata and a wrong task refused
		const pic = { room: "sky", task: crit.data.task, imageId: "plot-c01-c02", name: "c01-c02.jpg", data: jpeg(1568, 900).toString("base64") };
		const added = await tool(c, t, "forum_image_add", pic);
		assert.equal(added.error, null, added.body);
		assert.deepEqual(added.data, { imageId: "plot-c01-c02", name: "c01-c02.jpg", width: 1568, height: 900, bytes: jpeg(1568, 900).length, again: false });
		assert.equal((await tool(c, t, "forum_image_add", pic)).data.again, true);
		const shown = (await nora.b.request("GET", `/api/rooms/sky/images/${crit.data.task}`)).json.images as any[];
		assert.deepEqual(shown.map((x) => [x.imageId, x.name]), [["plot-c01-c02", "c01-c02.jpg"]]);
		assert.match(shown[0].by, / via Claude$/, "in her name, with the client named");
		// the room tells the client what a task holds, so it can check before it clears what it sent
		const held = (await tool(c, t, "forum_room", { room: "sky" })).data.tasks.find((x: any) => x.task === crit.data.task);
		assert.deepEqual([held.sources, held.pictures], [[], 1]);
		// the record of the pictures: the hash of the bytes sent, and every description, the first beside a correction
		const sha = createHash("sha256").update(jpeg(1568, 900)).digest("hex");
		const rec0 = await tool(c, t, "forum_task_images", { room: "sky", task: crit.data.task });
		assert.equal(rec0.error, null, rec0.body);
		assert.deepEqual(rec0.data.images.map((x: any) => [x.imageId, x.name, x.width, x.height, x.bytes, x.sha256]), [["plot-c01-c02", "c01-c02.jpg", 1568, 900, jpeg(1568, 900).length, sha]]);
		assert.deepEqual(rec0.data.notes, []);
		for (const text of ["Two phase folds, both with a flat bottom.", "Two phase folds; the second has a V-shaped dip."]) {
			const n = await nora.b.post(`/api/rooms/sky/images/${crit.data.task}/plot-c01-c02/note`, { text });
			assert.equal(n.status, 200, n.body);
		}
		const rec = (await tool(c, t, "forum_task_images", { room: "sky", task: crit.data.task })).data;
		assert.deepEqual(rec.notes.map((n: any) => [n.imageId, n.text]), [["plot-c01-c02", "Two phase folds, both with a flat bottom."], ["plot-c01-c02", "Two phase folds; the second has a V-shaped dip."]]);
		assert.ok(rec.notes[0].ts <= rec.notes[1].ts);
		assert.match((await tool(c, t, "forum_task_images", { room: "sky", task: "nosuchtask" })).error ?? "", /Unknown plan task/);
		// pictures on request (VIEW): a task chooses it when it is created; the views come with a cursor of their own, and a
		// later page leaves the pictures out instead of reading every file again
		const viewTask = await tool(c, t, "forum_task_create", { room: "sky", brief: "Rank the sheets of this batch by what they show.", pictures: "view", describe: "none" });
		assert.equal(viewTask.error, null, viewTask.body);
		assert.match((await tool(c, t, "forum_task_create", { room: "sky", brief: "A task with a picture mode that does not exist.", pictures: "sometimes" })).error ?? "", /pictures|enum|allowed/i);
		const page1 = (await tool(c, t, "forum_task_images", { room: "sky", task: crit.data.task })).data;
		assert.deepEqual([page1.views, page1.viewsTotal, page1.imagesOmitted], [[], 0, undefined]);
		if (page1.next) assert.equal((await tool(c, t, "forum_task_images", { room: "sky", task: crit.data.task, cursor: page1.next })).data.imagesOmitted, true);
		// more descriptions than one page: every one comes, page by page, oldest first (seeded: the page allows 30 a minute)
		if (process.env.FORUM_TEST_ENCRYPT !== "1") {
			const base = Date.now();
			for (let k = 0; k < 130; k++) await rawSpace(c.stack.space).write({ type: "ImageNote", fields: { session: "sky", blockId: crit.data.task, imageId: "plot-c01-c02", text: `correction ${String(k).padStart(3, "0")} ${"x".repeat(400)}`, by: "nora", ts: base + k } }, null, 3600_000);
			const all: any[] = [];
			let cursor: string | undefined, pages = 0;
			do {
				const pg = await tool(c, t, "forum_task_images", { room: "sky", task: crit.data.task, ...(cursor ? { cursor } : {}) });
				assert.equal(pg.error, null, pg.body);
				assert.equal(pg.data.total, 132);
				all.push(...pg.data.notes);
				cursor = pg.data.next; pages++;
			} while (cursor);
			assert.ok(pages >= 2, `${pages} page(s)`);
			assert.equal(all.length, 132);
			assert.deepEqual(all.slice(2).map((n) => n.text.slice(0, 14)), Array.from({ length: 130 }, (_, k) => `correction ${String(k).padStart(3, "0")}`));
		}
		// a task without a copy of a workspace says so
		assert.deepEqual((await tool(c, t, "forum_task_sources", { room: "sky", task: crit.data.task })).data, { task: crit.data.task, copy: null, files: [], total: 0 });
		assert.match((await tool(c, t, "forum_task_sources", { room: "sky", task: "nosuchtask" })).error ?? "", /Unknown plan task/, "a wrong id is not a task without a copy");
		assert.match((await tool(c, t, "forum_image_add", { ...pic, imageId: "plot-with-exif", data: jpeg(800, 600, { exif: true }).toString("base64") })).error ?? "", /metadata/);
		assert.match((await tool(c, t, "forum_image_add", { ...pic, imageId: "plot-nowhere", task: "nosuchtask" })).error ?? "", /Unknown plan task/);
		// runs are paid by her own access, which she has not added
		assert.match((await tool(c, t, "forum_run_start", { room: "sky", task: first, budgetUsd: 0.5 })).error ?? "", /own model access/);

		// olaf is a viewer of sky: he reads, writes nothing
		const o = await connect(c, "olaf");
		const ot = o.tokens!.access_token;
		assert.equal((await tool(c, ot, "forum_room", { room: "sky" })).data.tasks.length, 4);
		assert.match((await tool(c, ot, "forum_image_add", { room: "sky", task: first, imageId: "plot-viewer", name: "v.jpg", data: jpeg(800, 600).toString("base64") })).error ?? "", /role in this room does not allow/);
		// a viewer reads the record of a task's pictures and its copy; in someone else's room there is none
		assert.equal((await tool(c, ot, "forum_task_images", { room: "sky", task: crit.data.task })).data.total, process.env.FORUM_TEST_ENCRYPT === "1" ? 2 : 132);
		assert.equal((await tool(c, ot, "forum_task_sources", { room: "sky", task: crit.data.task })).data.copy, null);
		for (const name of ["forum_task_images", "forum_task_sources"]) assert.match((await tool(c, ot, name, { room: "ida-own", task: first })).error ?? "", /no such room/, name);
		assert.match((await tool(c, ot, "forum_task_create", { room: "sky", brief: "A plan of the viewer's." })).error ?? "", /role in this room does not allow/);
		assert.match((await tool(c, ot, "forum_run_stop", { room: "sky" })).error ?? "", /role in this room does not allow/);

		// a read-only connection: the write tools are refused for its scope
		const r = await connect(c, "ida", { access: "read" });
		assert.equal(r.tokens!.scope, "forum:read");
		const w = await tool(c, r.tokens!.access_token, "forum_task_create", { room: "ida-own", brief: "Through a read-only connection." });
		assert.match(w.error ?? "", /allows reading only/, w.body);
		for (const [name, args] of [["forum_say", { room: "ida-own", task: "x", text: "hi" }], ["forum_section_write", { room: "ida-own", task: "x", text: "hi" }], ["forum_objection", { room: "ida-own", task: "x", section: "s", text: "no" }], ["forum_accept", { room: "ida-own", task: "x" }], ["forum_image_add", { room: "ida-own", task: "x", imageId: "plot-read-only", name: "r.jpg", data: "AAAA" }], ["forum_answer", { room: "ida-own", task: "x", thread: "q", text: "a" }]] as const)
			assert.match((await tool(c, r.tokens!.access_token, name, args)).error ?? "", /allows reading only/, name);
		assert.equal((await tool(c, r.tokens!.access_token, "forum_rooms")).data.rooms.length, 1);
	} finally { await tearDown(c); }
});

test("rooms over MCP: a room created (again: the same room), its defaults set by the owner alone, its link and defaults read, a task with an outline; the limit of rooms", async () => {
	const c = await setUp();
	try {
		const rita = await c.person("rita"), olaf = await c.person("olaf"), ida = await c.person("ida");
		assert.equal((await olaf.b.post("/api/rooms", { room: "olaf-room" })).status, 200);
		const rt = (await connect(c, "rita")).tokens!.access_token;
		// created, and created again: the same room, nothing added; someone else's name refused; a bad name by the schema
		assert.deepEqual((await tool(c, rt, "forum_room_create", { room: "batch-1" })).data, { room: "batch-1", role: "owner", existed: false });
		assert.deepEqual((await tool(c, rt, "forum_room_create", { room: "batch-1" })).data, { room: "batch-1", role: "owner", existed: true });
		assert.deepEqual(((await rita.b.request("GET", "/api/rooms")).json.rooms as any[]).map((r) => [r.room, r.role]), [["batch-1", "owner"]], "the page lists it");
		assert.match((await tool(c, rt, "forum_room_create", { room: "olaf-room" })).error ?? "", /name is taken/);
		assert.ok((await tool(c, rt, "forum_room_create", { room: "bad name!" })).error, "a name the page refuses");
		// a new room: no link, no defaults
		const fresh = (await tool(c, rt, "forum_room", { room: "batch-1" })).data;
		assert.deepEqual([fresh.link, fresh.defaults], [null, {}]);
		// the defaults: the fields given replace those values, the others stay; the page reads the same
		const s1 = await tool(c, rt, "forum_room_settings", { room: "batch-1", research: true, personWaitS: 0 });
		assert.equal(s1.error, null, s1.body);
		assert.deepEqual(s1.data.defaults, { research: true, personWaitS: 0 });
		assert.deepEqual((await tool(c, rt, "forum_room_settings", { room: "batch-1", saveOnAccept: true })).data.defaults, { research: true, personWaitS: 0, saveOnAccept: true });
		assert.deepEqual((await tool(c, rt, "forum_room_settings", { room: "batch-1", research: false, saveOnAccept: false })).data.defaults, { personWaitS: 0 });
		assert.deepEqual((await rita.b.request("GET", "/api/rooms/batch-1/settings")).json.defaults, { personWaitS: 0 });
		assert.deepEqual((await tool(c, rt, "forum_room", { room: "batch-1" })).data.defaults, { personWaitS: 0 });
		// the page's checks: a wait above the ceiling, too few models, a model that is not there; nothing changes
		assert.match((await tool(c, rt, "forum_room_settings", { room: "batch-1", personWaitS: 10_000_000 })).error ?? "", /Waiting for the person/);
		assert.match((await tool(c, rt, "forum_room_settings", { room: "batch-1", models: ["nowhere/one", "nowhere/two"] })).error ?? "", /3 to 5/);
		assert.match((await tool(c, rt, "forum_room_settings", { room: "batch-1", models: ["nowhere/one", "nowhere/two", "nowhere/three"] })).error ?? "", /not available/);
		assert.deepEqual((await tool(c, rt, "forum_room", { room: "batch-1" })).data.defaults, { personWaitS: 0 });
		// a task with an outline: kept in order and shown; a heading twice refused
		const outline = ["Ranking", "Evidence per signal", "What to observe next"];
		const made = await tool(c, rt, "forum_task_create", { room: "batch-1", brief: "Rank the band's signals.", kind: "document", name: "ranking", outline });
		assert.equal(made.error, null, made.body);
		assert.deepEqual((await tool(c, rt, "forum_room", { room: "batch-1" })).data.tasks.find((x: any) => x.task === made.data.task).outline, outline);
		assert.deepEqual(((await rita.b.request("GET", "/api/rooms/batch-1")).json.blocks as any[])[0].outline, outline);
		assert.match((await tool(c, rt, "forum_task_create", { room: "batch-1", brief: "Rank the band's signals once more.", kind: "document", name: "twice", outline: ["Ranking", "ranking"] })).error ?? "", /heading twice/);
		// a member writes tasks but not the defaults; a viewer neither; someone without a role finds no room
		assert.equal((await rita.b.post("/api/rooms/batch-1/access", { userId: olaf.id, role: "member" })).status, 200);
		assert.equal((await rita.b.post("/api/rooms/batch-1/access", { userId: ida.id, role: "viewer" })).status, 200);
		const ot = (await connect(c, "olaf")).tokens!.access_token, it = (await connect(c, "ida")).tokens!.access_token;
		assert.equal((await tool(c, ot, "forum_task_create", { room: "batch-1", brief: "A member's plan for the same band." })).error, null);
		assert.match((await tool(c, ot, "forum_room_settings", { room: "batch-1", research: true })).error ?? "", /role in this room does not allow/);
		assert.match((await tool(c, it, "forum_room_settings", { room: "batch-1", research: true })).error ?? "", /role in this room does not allow/);
		assert.deepEqual((await tool(c, it, "forum_room", { room: "batch-1" })).data.defaults, { personWaitS: 0 }, "a viewer reads them");
		assert.match((await tool(c, ot, "forum_room_create", { room: "batch-1" })).error ?? "", /name is taken/, "a member does not own it");
		// a read-only connection creates and sets nothing (a person without an earlier grant: a remembered one is not asked again)
		const uwe = await c.person("uwe");
		assert.equal((await rita.b.post("/api/rooms/batch-1/access", { userId: uwe.id, role: "member" })).status, 200);
		const ro = (await connect(c, "uwe", { access: "read" })).tokens!.access_token;
		for (const [name, args] of [["forum_room_create", { room: "uwe-ro" }], ["forum_room_settings", { room: "batch-1", research: true }]] as const)
			assert.match((await tool(c, ro, name, args)).error ?? "", /allows reading only/, name);
		// at most 20 rooms a person owns, as on the page
		for (let k = 2; k <= 20; k++) assert.equal((await tool(c, rt, "forum_room_create", { room: `batch-${k}` })).error, null, `room ${k}`);
		assert.match((await tool(c, rt, "forum_room_create", { room: "batch-21" })).error ?? "", /20 rooms already/);
		assert.equal((await tool(c, rt, "forum_room_create", { room: "batch-20" })).data.existed, true, "one she owns still comes back");
	} finally { await tearDown(c); }
});

test("runs: on the person's own access, within the connection's daily cap, refused above it; a cap of 0 starts none", async () => {
	const c = await setUp({ runs: true, open: "dcr", maxCap: 20 });
	try {
		const olaf = await c.person("olaf");
		assert.equal((await olaf.b.post("/api/rooms", { room: "runs" })).status, 200);
		const blockId = (await olaf.b.post("/api/rooms/runs/task", { brief: "Plan an app that shows the starry sky at a time and place." })).json.blockId as string;
		// his own access through the fake provider, and his choice of its models
		const procId = await until("a model process", async () => (await olaf.b.request("GET", "/api/me/access")).json.procs[0]?.procId as string | undefined);
		const job = await olaf.b.post("/api/me/access/job", { procId, provider: "fake", kind: "login" });
		assert.equal(job.status, 200, job.body);
		const q = await until("the key's question", async () => ((await olaf.b.request("GET", "/api/me/access")).json.logins as any[]).find((l) => l.loginId === job.json.jobId)?.prompts?.find((p: any) => p.prompt));
		assert.equal((await olaf.b.post("/api/me/access/answer", { loginId: job.json.jobId, promptId: q.promptId, value: "sk-fake-olaf" })).status, 200);
		await until("the person's published models", async () => {
			const view = (await olaf.b.request("GET", "/api/me/access")).json;
			return FAKES.every(label => view.models.some((m: { label: string }) => m.label === label));
		});
		assert.equal((await olaf.b.post("/api/me/access/models", { models: FAKES })).status, 200);

		const k = await connect(c, "olaf", { cap: "1.00" });
		const t = k.tokens!.access_token;
		const start = (usd: number) => tool(c, t, "forum_run_start", { room: "runs", task: blockId, budgetUsd: usd, models: FAKES, way: "turns", rounds: 0 });
		assert.match((await start(1.5)).error ?? "", /above what is left.*\$1\.00 of \$1\.00/);
		const asked = Date.now();
		const one = await start(0.6);
		assert.equal(one.error, null, one.body);
		const runs = await tool(c, t, "forum_room", { room: "runs" });
		assert.equal(runs.data.run.runId, one.data.runId);
		// when it started, so a client whose start reply was lost can tell its run from an older one
		const startedAt = runs.data.run.startedAt;
		assert.ok(typeof startedAt === "number" && startedAt >= asked - 1000 && startedAt <= Date.now(), JSON.stringify(runs.data.run));
		assert.equal((await tool(c, t, "forum_run_stop", { room: "runs" })).error, null);
		await until("the stopped run", async () => !(await olaf.b.request("GET", "/api/rooms/runs")).json.run?.active);
		const ended = (await tool(c, t, "forum_room", { room: "runs" })).data.run;
		assert.deepEqual([ended.runId, ended.active, ended.startedAt], [one.data.runId, false, startedAt], "the ended run keeps its start");
		assert.match((await start(0.6)).error ?? "", /\$0\.40 of \$1\.00 left today/, "what was started counts, stopped or not");
		const two = await start(0.4);
		assert.equal(two.error, null, two.body);
		await tool(c, t, "forum_run_stop", { room: "runs" });
		// what the space keeps of it: the budgets of this grant and day, nothing more
		assert.equal(await c.stack.space.count({ type: "McpRunSpend" }), 2);

		// a new connection of the same client: consent is not asked again, and the day is not started anew
		const again = await connect(c, "olaf");
		assert.match((await tool(c, again.tokens!.access_token, "forum_run_start", { room: "runs", task: blockId, budgetUsd: 0.1, models: FAKES })).error ?? "", /\$0\.00 of \$1\.00 left today/);
		// the cap is changed by ending the connections and connecting again; a cap of 0 starts nothing
		for (const x of (await olaf.b.request("GET", "/api/me/mcp")).json.connections) assert.equal((await olaf.b.post("/api/me/mcp/disconnect", { grant: x.grantId })).status, 200);
		const z = await connect(c, "olaf", { cap: "0" });
		assert.match((await tool(c, z.tokens!.access_token, "forum_run_start", { room: "runs", task: blockId, budgetUsd: 0.1, models: FAKES })).error ?? "", /daily cap is \$0/);
		// a cap above the operator's highest is refused on the consent page
		const b = new Browser(c.srv.url);
		const s = await toConsent(c, b, "nora");
		const csrf = /name="csrf" value="([^"]+)"/.exec(s.page.body)![1]!;
		const above = await sendRaw(b, "POST", `/oauth/consent/${s.parkId}`, new URLSearchParams({ csrf, access: "write", cap: "21", decision: "allow" }).toString(), FORM, ORIGIN);
		assert.equal(above.status, 400);
		assert.match(above.body, /from 0 to 20/);
		assert.doesNotMatch(s.page.body, /sets no highest daily cap/, "a highest cap set: no note");

		// a client that registers itself gets a new client id each time: its budget is counted per return host, so
		// registering anew does not start the day anew
		// a person has one run on their own access at a time: the stopped one ends first
		await until("the stopped run's end", async () => (await c.stack.space.count({ type: "ForumRun" })) === 0, 60_000);
		assert.equal((await olaf.b.post("/api/rooms", { room: "runs2" })).status, 200);
		const block2 = (await olaf.b.post("/api/rooms/runs2/task", { brief: "Plan a tide table for a small harbour." })).json.blockId as string;
		const local1: Client = { id: (await register(c, "http://127.0.0.1:5555/cb")).json.client_id, redirect: "http://127.0.0.1:5555/cb" };
		const d1 = await connect(c, "olaf", { cap: "0.50", client: local1 });
		assert.match(d1.page.body, /registered itself/);
		const s1 = await tool(c, d1.tokens!.access_token, "forum_run_start", { room: "runs2", task: block2, budgetUsd: 0.3, models: FAKES, way: "turns", rounds: 0 });
		assert.equal(s1.error, null, s1.body);
		const local2: Client = { id: (await register(c, "http://127.0.0.1:6666/other")).json.client_id, redirect: "http://127.0.0.1:6666/other" };
		const d2 = await connect(c, "olaf", { cap: "0.50", client: local2 });
		assert.match((await tool(c, d2.tokens!.access_token, "forum_run_start", { room: "runs2", task: block2, budgetUsd: 0.3, models: FAKES })).error ?? "", /\$0\.20 of \$0\.50 left today/);
		const receipts = await c.stack.space.count({ type: "McpRunSpend" });
		const active = await tool(c, d2.tokens!.access_token, "forum_run_start", { room: "runs2", task: block2, budgetUsd: 0.1, models: FAKES });
		assert.match(active.error ?? "", /already active/);
		assert.equal(await c.stack.space.count({ type: "McpRunSpend" }), receipts, "a refused start rolls its booking back");

		const legacy: Client = { id: (await register(c, "http://localhost:6666/old")).json.client_id, redirect: "http://localhost:6666/old" };
		const old = await connect(c, "olaf", { cap: "11.00", client: legacy });
		const key = createHash("sha256").update(olaf.id + "\0dcr:localhost").digest("base64url").slice(0, 32);
		const day = new Date().toISOString().slice(0, 10);
		for (let i = 0; i < 1001; i += 25) {
			await c.stack.space.batch(Array.from({ length: Math.min(25, 1001 - i) }, () => ({ op: "write" as const, entry: { type: "McpRunSpend", fields: { key, day, usd: 0.01 } } })));
		}
		assert.match((await tool(c, old.tokens!.access_token, "forum_run_start", { room: "runs2", task: block2, budgetUsd: 1, models: FAKES })).error ?? "", /\$0\.99 of \$11\.00 left today/);

		// an administrator has no own access (the page shows them the installation's): their run over a connection
		// takes the installation's models, as on the page, within the connection's cap
		const ada = await c.person("ada");
		assert.equal((await ada.b.post("/api/rooms", { room: "roll-ada" })).status, 200);
		const block3 = (await ada.b.post("/api/rooms/roll-ada/task", { brief: "Plan a sundial for a garden wall." })).json.blockId as string;
		const ak = await connect(c, "ada", { cap: "1.00" });
		const astart = (usd: number) => tool(c, ak.tokens!.access_token, "forum_run_start", { room: "roll-ada", task: block3, budgetUsd: usd, models: FAKES, way: "turns", rounds: 0 });
		assert.match((await astart(1.5)).error ?? "", /above what is left.*\$1\.00 of \$1\.00/, "the cap holds for an administrator too");
		const arun = await astart(0.3);
		assert.equal(arun.error, null, arun.body);
		const aroom = (await tool(c, ak.tokens!.access_token, "forum_room", { room: "roll-ada" })).data.run;
		assert.deepEqual([aroom.runId, aroom.models], [arun.data.runId, FAKES]);
		const entry = JSON.stringify((await readExisting(c.stack.space, { type: "ForumRun", fields: { session: "roll-ada" } }))?.fields ?? null);
		assert.ok(entry.includes(JSON.stringify({ ip: `user:${ada.id}`, admin: true })), `paid by the installation, not booked on her own access: ${entry.slice(0, 400)}`);
		await tool(c, ak.tokens!.access_token, "forum_run_stop", { room: "roll-ada" });

		// single model calls (direct.ts, transitsieve's arm B): her prompt with pictures of the task, in her order, on the
		// installation's access, the worst case against the same cap; the same call id again pays nothing again
		const at = ak.tokens!.access_token;
		const sheets = [jpeg(1568, 780), jpeg(1568, 781)];
		for (const [k, data] of sheets.entries()) assert.equal((await tool(c, at, "forum_image_add", { room: "roll-ada", task: block3, imageId: `sheet-000${k}`, name: `s${k}.jpg`, data: data.toString("base64") })).error, null);
		const info = await tool(c, at, "forum_model_info", { model: "fake/alpha" });
		assert.deepEqual([info.data.available, info.data.images, info.data.usdPerM, info.data.subscription], [true, true, 1, true], info.body);
		assert.equal((await tool(c, at, "forum_model_info", { model: "fake/none" })).data.available, false);
		const ask = { room: "roll-ada", task: block3, callId: "armb-t1-group-0000", model: "fake/alpha", system: "Rank.", prompt: "Signal A is picture 1, signal B picture 2.", pictures: ["sheet-0001", "sheet-0000"], maxTokens: 500 };
		const started = await tool(c, at, "forum_model_call", ask);
		assert.equal(started.error, null, started.body);
		assert.deepEqual([started.data.existed, started.data.subscription], [false, true]);
		assert.ok(started.data.worstUsd > 0 && started.data.worstUsd < 0.01, String(started.data.worstUsd));
		const res = await until("the call's answer", async () => { const r = await tool(c, at, "forum_model_result", { room: "roll-ada", callId: ask.callId, waitSeconds: 5 }); return r.data?.state === "done" ? r : undefined; });
		assert.equal(res.data.ok, true, res.body);
		const got = JSON.parse(res.data.text);
		assert.deepEqual([got.system, got.prompt, got.pictures], [ask.system, ask.prompt, [sheets[1], sheets[0]].map((b) => createHash("sha256").update(b).digest("hex"))]);
		assert.deepEqual([res.data.model, res.data.usage.total, res.data.subscription], ["fake/alpha", 3000, true]);
		assert.equal((await tool(c, at, "forum_model_result", { room: "roll-ada", callId: ask.callId })).data.text, res.data.text, "kept to fetch again");
		const spendBefore = await c.stack.space.count({ type: "McpRunSpend" });
		assert.equal((await tool(c, at, "forum_model_call", ask)).data.existed, true);
		assert.equal(await c.stack.space.count({ type: "McpRunSpend" }), spendBefore, "a repeated start books nothing");
		assert.ok(await until("the call's spend", async () => (await c.stack.space.readAll({ type: "Spend" })).some((e) => e.fields.kind === "direct")));
		// the prompt is the room's: sealed in an encrypted room (FORUM_TEST_ENCRYPT=1 encrypts every room)
		const kept = (await rawSpace(c.stack.space).readAll({ type: "DirectCall", fields: { callId: ask.callId } }))[0]!.fields;
		assert.equal("_sealed" in kept && !("user" in kept), process.env.FORUM_TEST_ENCRYPT === "1", Object.keys(kept).join(","));
		// refused: a picture of no task of hers, a model without pictures or without a price, another's call id
		assert.match((await tool(c, at, "forum_model_call", { ...ask, callId: "armb-t1-group-0001", pictures: ["plot-c01-c02"] })).error ?? "", /Not pictures of this task/);
		assert.match((await tool(c, at, "forum_model_call", { ...ask, callId: "armb-t1-group-0002", model: "fake/beta" })).error ?? "", /takes no pictures/);
		assert.match((await tool(c, at, "forum_model_call", { ...ask, callId: "armb-t1-group-0003", model: "fake/beta", pictures: [] })).error ?? "", /no list price/);
		assert.match((await tool(c, z.tokens!.access_token, "forum_model_result", { room: "roll-ada", callId: ask.callId })).error ?? "", /no such room|role in this room/, "not another person's");
		// the page: the task counts its single calls, and lists them with state and cost, never prompt or answer
		const shownTask = ((await ada.b.request("GET", "/api/rooms/roll-ada")).json.blocks as any[]).find((x) => x.blockId === block3);
		assert.equal(shownTask.direct, 1);
		const listed = (await ada.b.request("GET", `/api/rooms/roll-ada/direct/${block3}`)).json;
		assert.deepEqual([listed.total.calls, listed.total.answered, listed.calls[0].callId, listed.calls[0].state, listed.calls[0].pictures, listed.calls[0].tokensIn + listed.calls[0].tokensOut, listed.more], [1, 1, ask.callId, "answered", 2, 3000, false], JSON.stringify(listed));
		assert.ok(!JSON.stringify(listed).includes(ask.prompt) && !JSON.stringify(listed).includes("Rank."), "no prompt on the page");
		assert.equal((await olaf.b.request("GET", `/api/rooms/roll-ada/direct/${block3}`)).status, 404, "not for someone without a role");

	} finally { await tearDown(c); }
});

test("taking part: following a room, the questions, a message, a section written against its revision, an objection, accepting a version", async () => {
	const c = await setUp();
	try {
		const olaf = await c.person("olaf");
		assert.equal((await olaf.b.post("/api/rooms", { room: "part" })).status, 200);
		const blockId = (await olaf.b.post("/api/rooms/part/task", { brief: "Plan a small app that shows the moon phase." })).json.blockId as string;
		const t = (await connect(c, "olaf")).tokens!.access_token;
		const me = `${(await olaf.b.request("GET", "/api/me")).json.user.name} via Claude`;
		assert.deepEqual((await tool(c, t, "forum_questions")).data, { questions: [] });
		// the client waits for the room; a table writes the first version meanwhile
		const waiting = tool(c, t, "forum_wait", { room: "part", seconds: 30 });
		await new Promise((r) => setTimeout(r, 2500));
		const tx = await c.stack.space.createTransaction(30_000);
		await writeVersion(c.stack.space, tx.id, 600_000, { session: "part", blockId, table: "A" }, { author: "M1", model: "fake/alpha" }, { changes: [{ title: "Goal", text: "Show the moon phase." }, { title: "Steps", text: "Compute it." }] });
		await c.stack.space.commit(tx.id);
		const w = await waiting;
		assert.equal(w.error, null, w.body);
		assert.deepEqual(w.data.changed, [`document of ${blockId} changed`]);
		assert.deepEqual((await tool(c, t, "forum_wait", { room: "part", seconds: 5 })).data.changed, [], "nothing new: after the time");

		const doc = await tool(c, t, "forum_result", { room: "part", task: blockId });
		const first = doc.data.sections[0];
		assert.deepEqual([first.title, first.author, Number.isInteger(first.rev), !!first.sectionId], ["Goal", "M1", true, true], JSON.stringify(first));
		// a message, in the person's name with the client named
		const said = await tool(c, t, "forum_say", { room: "part", task: blockId, text: "Please keep the app offline-first." });
		assert.equal(said.error, null, said.body);
		const talk = await tool(c, t, "forum_discussion", { room: "part", task: blockId });
		assert.ok(talk.data.messages.some((m: any) => m.text === "Please keep the app offline-first." && m.from === me), JSON.stringify(talk.data.messages.slice(-3)));
		// a section against the revision read; written again against the old one it is stale
		const w1 = await tool(c, t, "forum_section_write", { room: "part", task: blockId, table: "A", sectionId: first.sectionId, base: first.rev, text: "Written by the client." });
		assert.deepEqual([w1.error, w1.data.written], [null, true], w1.body);
		const w2 = await tool(c, t, "forum_section_write", { room: "part", task: blockId, table: "A", sectionId: first.sectionId, base: first.rev, text: "Again on the old revision." });
		assert.equal(w2.data.written, false);
		assert.equal(w2.data.stale.text, "Written by the client.");
		assert.match((await tool(c, t, "forum_section_write", { room: "part", task: blockId, sectionId: first.sectionId, text: "x" })).error ?? "", /base/);
		const added = await tool(c, t, "forum_section_write", { room: "part", task: blockId, table: "A", title: "Risks", text: "None known." });
		assert.equal(added.data.written, true, added.body);
		const after = await tool(c, t, "forum_result", { room: "part", task: blockId, table: "A", version: added.data.version });
		assert.deepEqual(after.data.sections.map((x: any) => [x.title, x.author]), [["Goal", me], ["Steps", "M1"], ["Risks", me]]);
		// an objection by heading
		const ob = await tool(c, t, "forum_objection", { room: "part", task: blockId, table: "A", section: "Steps", text: "The moon phase needs the time zone.", fix: "Ask for it." });
		assert.equal(ob.error, null, ob.body);
		// accepting a version
		const acc = await tool(c, t, "forum_accept", { room: "part", task: blockId, table: "A", version: added.data.version });
		assert.deepEqual([acc.error, acc.data.accepted], [null, added.data.version], acc.body);
		assert.equal((await tool(c, t, "forum_result", { room: "part", task: blockId })).data.which, "accepted");
		// a viewer follows, takes no part
		const vera = await c.person("vera");
		assert.equal((await olaf.b.post("/api/rooms/part/access", { userId: vera.id, role: "viewer" })).status, 200);
		const tv = (await connect(c, "vera")).tokens!.access_token;
		assert.match((await tool(c, tv, "forum_say", { room: "part", task: blockId, text: "hi" })).error ?? "", /role/);
		assert.match((await tool(c, tv, "forum_accept", { room: "part", task: blockId })).error ?? "", /role/);
		assert.equal((await tool(c, tv, "forum_wait", { room: "part", seconds: 5 })).error, null, "a viewer may follow");
		const revoked = tool(c, tv, "forum_wait", { room: "part", seconds: 5 });
		await new Promise(resolve => setTimeout(resolve, 750));
		assert.equal((await olaf.b.post("/api/rooms/part/access", { userId: vera.id, role: null })).status, 200);
		assert.match((await revoked).error ?? "", /no such room/);

	} finally { await tearDown(c); }
});

test("other clients: refused while only the known ones are allowed; with FORUM_MCP_OPEN a client with a metadata document and one that registers itself; no highest cap when none is set", async () => {
	const tool_ = { id: TOOL, redirect: TOOL_REDIRECT };
	let c = await setUp();
	try {
		await c.person("lea");
		const b = new Browser(c.srv.url);
		const q = new URLSearchParams({ response_type: "code", client_id: TOOL, redirect_uri: TOOL_REDIRECT, code_challenge: pkce().challenge, code_challenge_method: "S256", state: "s", resource: `${ORIGIN}/api/mcp`, scope: "forum:read" });
		const a = await b.request("GET", `/oauth/authorize?${q}`, { origin: null });
		assert.match(a.body, /not allowed/);
		assert.equal((await register(c, "http://127.0.0.1:5555/cb")).status, 404, "no registration");
		assert.equal((await b.request("GET", "/.well-known/oauth-authorization-server", { origin: null })).json.registration_endpoint, undefined);
	} finally { await tearDown(c); }
	c = await setUp({ open: "cimd", maxCap: null });
	try {
		const lea = await c.person("lea");
		const k = await connect(c, "lea", { client: tool_, cap: "250.00" });
		assert.ok(k.tokens, k.refused?.body ?? "no tokens");
		assert.match(k.page.body, /Tool/);
		assert.doesNotMatch(k.page.body, /at most/, "no highest cap");
		assert.match(k.page.body, /sets no highest daily cap/, "and the page says so");
		assert.equal((await lea.b.request("GET", "/api/me/mcp")).json.maxCapUsd, undefined, "the settings say so too");
		assert.equal((await tool(c, k.tokens.access_token, "forum_rooms")).error, null);
		assert.equal((await register(c, "http://127.0.0.1:5555/cb")).status, 404, "cimd alone: no registration");
	} finally { await tearDown(c); }
	c = await setUp({ open: "dcr" });
	try {
		await c.person("lea");
		const meta = (await new Browser(c.srv.url).request("GET", "/.well-known/oauth-authorization-server", { origin: null })).json;
		assert.equal(meta.registration_endpoint, `${ORIGIN}/oauth/register`);
		const reg = await register(c, "http://127.0.0.1:5555/cb");
		assert.equal(reg.status, 201, reg.body);
		const k = await connect(c, "lea", { client: { id: reg.json.client_id, redirect: "http://127.0.0.1:5555/cb" }, access: "read" });
		assert.ok(k.tokens, k.refused?.body ?? "no tokens");
		assert.match(k.page.body, /registered itself/);
		assert.equal((await tool(c, k.tokens.access_token, "forum_rooms")).error, null);
	} finally { await tearDown(c); }
});

test("an encrypted room: listed as locked, its contents refused while closed and readable while open", { skip: process.env.FORUM_TEST_ENCRYPT === "1" ? "the test mode gives every room its key" : false }, async () => {
	const c = await setUp();
	try {
		const lea = await c.person("lea");
		assert.equal((await lea.b.post("/api/me/key", (await newKey("lea's room password")).backup)).status, 200);
		assert.equal((await lea.b.post("/api/rooms", { room: "vault" })).status, 200);
		assert.equal((await lea.b.post("/api/rooms/vault/encrypt", {})).status, 200);
		const block = (await lea.b.post("/api/rooms/vault/task", { brief: "Plan the vault so that only its keepers can read the ledger." })).json.blockId as string;
		const t = (await connect(c, "lea")).tokens!.access_token;
		const open = await tool(c, t, "forum_room", { room: "vault" });
		assert.equal(open.error, null, open.body);
		assert.deepEqual([open.data.encrypted, open.data.tasks[0].task], [true, block]);
		assert.equal((await lea.b.post("/api/rooms/vault/lock", {})).status, 200);
		assert.deepEqual((await tool(c, t, "forum_rooms")).data.rooms.map((r: any) => [r.room, r.state]), [["vault", "locked"]]);
		for (const [name, args] of [["forum_room", {}], ["forum_discussion", { task: block }], ["forum_result", { task: block }], ["forum_task_create", { brief: "One more plan for the vault." }]] as const)
			assert.match((await tool(c, t, name, { room: "vault", ...args })).error ?? "", /encrypted and closed/, name);
	} finally { await tearDown(c); }
});

test("ending a connection: the person in the settings, the provider at the next refresh; the metadata", async () => {
	const c = await setUp();
	try {
		const nora = await c.person("nora");
		assert.equal((await nora.b.post("/api/rooms", { room: "sky" })).status, 200);
		const meta = await sendRaw(new Browser(c.srv.url), "GET", "/.well-known/oauth-protected-resource/api/mcp", "", { host: HOST }, null);
		assert.equal(meta.status, 200, meta.body);
		assert.equal(meta.json.resource, `${ORIGIN}/api/mcp`);
		assert.deepEqual(meta.json.scopes_supported, ["forum:read", "forum:write", "forum:run"]);

		const k = await connect(c, "nora", { cap: "2" });
		assert.equal((await tool(c, k.tokens!.access_token, "forum_rooms")).error, null);
		const list = await nora.b.request("GET", "/api/me/mcp");
		assert.equal(list.status, 200, list.body);
		assert.deepEqual(list.json.connections.map((x: any) => [x.host, x.capUsd]), [["claude.ai", 2]]);
		assert.deepEqual([list.json.readOnly, list.json.maxCapUsd], [false, 5], "what the settings' instructions name");
		assert.equal((await nora.b.post("/api/me/mcp/disconnect", { grant: "nothing" })).status, 404);
		const pending = tool(c, k.tokens!.access_token, "forum_wait", { room: "sky", seconds: 5 });
		await new Promise(resolve => setTimeout(resolve, 750));
		assert.equal((await nora.b.post("/api/me/mcp/disconnect", { grant: list.json.connections[0].grantId })).status, 200);
		assert.equal((await tool(c, k.tokens!.access_token, "forum_rooms")).status, 401, "the access token ends with its connection");
		assert.match((await pending).error ?? "", /no longer authorized/);
		assert.equal((await refresh(c, k.tokens!.refresh_token)).status, 400);
		assert.deepEqual((await nora.b.request("GET", "/api/me/mcp")).json.connections, []);
		// a cross-site post cannot end a connection
		assert.equal((await nora.b.post("/api/me/mcp/disconnect", { grant: "x" }, { origin: "https://evil.example" })).status, 401);

		// the provider: a refresh past the check's interval asks it; revoked there, the connection ends
		const k2 = await connect(c, "nora");
		c.clock.skew = 16 * 60_000;
		const r1 = await refresh(c, k2.tokens!.refresh_token);
		assert.equal(r1.status, 200, r1.body);
		c.idp.revoke("nora");
		c.clock.skew = 32 * 60_000;
		const r2 = await refresh(c, r1.json.refresh_token);
		assert.equal(r2.status, 400, r2.body);
		assert.equal((await tool(c, r1.json.access_token, "forum_rooms")).status, 401);
	} finally { await tearDown(c); }
});
