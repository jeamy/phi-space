// A person's consent to an agent (consentAgent, the page /link; docs/forum-seite-plan-2026-11-26.en.md, section 7,
// decision 6, phase 11): a person without the folder's ownership cannot grant it; the agent never holds more than was
// granted (no home, owns nothing, cannot grant on); a refused consent leaves nothing behind; only a person's session
// consents, to a host this service knows; a repeat is answered by its receipt; the page and the sign-in that returns to it.
import test from "node:test";
import assert from "node:assert/strict";
import { FilesService, tenantAlias } from "../server/service.ts";
import { serveHttp } from "../server/http.ts";
import { hashPassword, LOCAL_ISSUER } from "../server/passwords.ts";
import { T } from "../server/schema.ts";
import { canMake, grantsOf, holdsRoot, levels, lookAt, makeFolders, readBelowRoot, unreached, withRoots, type Ask, type Call, type Look, type Reply } from "../client/folders.ts";
import { FILE_OPS, ADMIN_OPS, CONSENT_OPS, runOp } from "../server/wire.ts";
import { Browser, freePort } from "./support/browser.ts";

const code = (c: string) => (e: Error & { code?: string }) => { assert.equal(e.code, c, e.message); return true; };
const HOST = "forum-host";
const AGENT = "room-stars";
const WHO = { enrolledHostPeerId: HOST, agentId: AGENT };

/** acme: the administrator adm, lea (owner of "sky" and of her home), max (editor on "sky", owner of "notes"). */
async function tenant() {
	const s = await FilesService.open({ dataDir: null, stateDir: null, blobDir: null });
	await s.createTenant("acme", { actorId: "adm", homeName: "adm", issuer: "i", subject: "adm" });
	const by = { actorKind: "user" as const, actorId: "adm" };
	await s.provisionActor("acme", by, "user", "lea", "lea", { issuer: "i", subject: "lea" });
	await s.provisionActor("acme", by, "user", "max", "max", { issuer: "i", subject: "max" });
	const login = async (subject: string) => (await s.login("acme", "user", { issuer: "i", subject })).handle;
	const adm = await login("adm"), lea = await login("lea"), max = await login("max");
	const id = async (h: string) => (await s.issueOperationIds(h, 1))[0];
	await s.createWorkspace(adm, "sky", { kind: "user", id: "lea" }, await id(adm));
	await s.createWorkspace(adm, "notes", { kind: "user", id: "max" }, await id(adm));
	await s.grant(lea, "sky", ".", "editor", { kind: "user", id: "max" }, await id(lea));
	await s.mkdir(lea, "sky", "plan", await id(lea));
	await s.write(lea, "sky", "plan/brief.md", Buffer.from("the brief"), 0, await id(lea));
	s.addSocketHost("acme", HOST);
	const counts = async () => {
		const sp = s.store.space(tenantAlias("acme"));
		return { actors: await sp.count({ type: T.actor }), relations: await sp.count({ type: T.relation }), nodes: await sp.count({ type: T.node }) };
	};
	return { s, adm, lea, max, id, counts };
}

test("a person without the folder's ownership cannot grant it, and the refused consent leaves nothing behind", async () => {
	const { s, lea, max, id, counts } = await tenant();
	try {
		const before = await counts();
		// max owns notes but is only editor on sky: the whole consent is refused, notes included
		await assert.rejects(s.consentAgent(max, HOST, AGENT, [
			{ workspace: "notes", path: ".", relation: "viewer" },
			{ workspace: "sky", path: "plan", relation: "editor" },
		], await id(max)), code("permissionDenied"));
		assert.deepEqual(await counts(), before, "no actor, no relation, no node");
		await assert.rejects(s.login("acme", "agent", WHO), code("unauthenticated"), "the agent does not exist");
		// a folder that does not exist, one named twice, owner asked for, too many: refused the same way
		await assert.rejects(s.consentAgent(max, HOST, AGENT, [{ workspace: "notes", path: "nothing", relation: "editor" }], await id(max)), code("notFound"));
		await assert.rejects(s.consentAgent(max, HOST, AGENT, [{ workspace: "notes", path: ".", relation: "viewer" }, { workspace: "notes", path: ".", relation: "editor" }], await id(max)), code("invalidInput"));
		await assert.rejects(s.consentAgent(max, HOST, AGENT, [{ workspace: "notes", path: ".", relation: "owner" }], await id(max)), code("invalidInput"));
		await assert.rejects(s.consentAgent(max, HOST, AGENT, Array.from({ length: 9 }, () => ({ workspace: "notes", path: ".", relation: "viewer" })), await id(max)), code("invalidInput"));
		await assert.rejects(s.consentAgent(max, HOST, AGENT, [], await id(max)), code("invalidInput"));
		// a viewer below the root that is not restricted is redundant, as for grant, even for the owner; and the
		// owner's good folder before it is not granted either
		await assert.rejects(s.consentAgent(lea, HOST, AGENT, [{ workspace: "lea", path: ".", relation: "editor" }, { workspace: "sky", path: "plan", relation: "viewer" }], await id(lea)), code("invalidInput"));
		// a host this service does not know
		await assert.rejects(s.consentAgent(max, "elsewhere", AGENT, [{ workspace: "notes", path: ".", relation: "viewer" }], await id(max)), code("invalidInput"));
		assert.deepEqual(await counts(), before);
	} finally { await s.close(); }
});

test("the agent holds exactly what was granted: no home, owns nothing, grants nothing on", async () => {
	const { s, lea, id, counts } = await tenant();
	try {
		const before = await counts();
		const op = await id(lea);
		const grants = [{ workspace: "sky", path: ".", relation: "viewer" }, { workspace: "sky", path: "plan", relation: "editor" }];
		assert.deepEqual(await s.consentAgent(lea, HOST, AGENT, grants, op), { status: "created", actorId: AGENT });
		assert.deepEqual(await counts(), { actors: before.actors + 1, relations: before.relations + 2, nodes: before.nodes }, "no home workspace");
		// a repeat with the same operation ID is its receipt; the same consent again changes nothing
		assert.deepEqual(await s.consentAgent(lea, HOST, AGENT, grants, op), { status: "created", actorId: AGENT });
		assert.deepEqual(await s.consentAgent(lea, HOST, AGENT, grants, await id(lea)), { status: "unchanged", actorId: AGENT });
		assert.equal((await counts()).relations, before.relations + 2);

		const agent = (await s.login("acme", "agent", WHO)).handle;
		assert.deepEqual(await s.workspaces(agent), ["sky"], "only the granted workspace");
		assert.equal((await s.read(agent, "sky", "plan/brief.md")).version, 1);
		await s.write(agent, "sky", "plan/notes.md", Buffer.from("from the room"), 0, await id(agent));
		await assert.rejects(s.write(agent, "sky", "top.md", Buffer.from("x"), 0, await id(agent)), code("permissionDenied"), "viewer on the root only reads");
		await assert.rejects(s.grant(agent, "sky", "plan", "editor", { kind: "user", id: "adm" }, await id(agent)), code("permissionDenied"), "an editor grants nothing");
		await assert.rejects(s.grant(agent, "sky", ".", "viewer", { kind: "user", id: "adm" }, await id(agent)), code("permissionDenied"));
		await assert.rejects(s.createWorkspace(agent, "mine", { kind: "agent", id: AGENT }, await id(agent)), code("permissionDenied"));
		// an agent never consents, not even to another agent
		await assert.rejects(s.consentAgent(agent, HOST, "room-other", [{ workspace: "sky", path: "plan", relation: "editor" }], await id(agent)), code("permissionDenied"));
		// the actor list shows it without a home
		const adm = (await s.login("acme", "user", { issuer: "i", subject: "adm" })).handle;
		assert.deepEqual((await s.listActors(adm)).find((a) => a.id === AGENT), { kind: "agent", id: AGENT, state: "enabled", homeNodeId: "" });
		// a revocation by the owner takes it back
		await s.revoke(lea, "sky", "plan", "editor", { kind: "agent", id: AGENT }, await id(lea));
		await assert.rejects(s.write(agent, "sky", "plan/more.md", Buffer.from("x"), 0, await id(agent)), code("permissionDenied"));
	} finally { await s.close(); }
});

test("an existing agent: grants only; disabled refused; its actor ID under another host refused", async () => {
	const { s, adm, lea, max, id } = await tenant();
	try {
		assert.equal((await s.consentAgent(lea, HOST, AGENT, [{ workspace: "sky", path: "plan", relation: "editor" }], await id(lea))).status, "created");
		// another owner adds a folder of theirs to the same agent
		assert.deepEqual(await s.consentAgent(max, HOST, AGENT, [{ workspace: "notes", path: ".", relation: "viewer" }], await id(max)), { status: "granted", actorId: AGENT });
		const agent = (await s.login("acme", "agent", WHO)).handle;
		// editor below sky's root does not show sky (a folder is seen through a role on its workspace's root)
		assert.deepEqual(await s.workspaces(agent), ["notes"]);
		await assert.rejects(s.read(agent, "sky", "plan/brief.md"), code("notFound"));
		// the same agent ID of another host is another identity: its actor ID is taken
		s.addSocketHost("acme", "other-host");
		await assert.rejects(s.consentAgent(lea, "other-host", AGENT, [{ workspace: "sky", path: "plan", relation: "editor" }], await id(lea)), code("alreadyExists"));
		await s.disableActor(adm, { kind: "agent", id: AGENT }, null, await id(adm));
		await assert.rejects(s.consentAgent(lea, HOST, AGENT, [{ workspace: "sky", path: ".", relation: "viewer" }], await id(lea)), code("invalidInput"));
	} finally { await s.close(); }
});

/** The page's calls, as one person. `seen`: the operations it made. */
const callAs = (s: FilesService, h: string, seen: string[] = []): Call => async <V>(op: string, args: Record<string, unknown>) => { seen.push(op); return await runOp({ ...FILE_OPS, ...ADMIN_OPS, ...CONSENT_OPS, issueOperationIds: async (x, y, a) => x.issueOperationIds(y, a.count as number) }, s, h, op, args) as Reply<V>; };
const ask = (workspace: string, path: string, relation: Ask["relation"] = "editor", on = true): Ask => ({ workspace, path, relation, on });

test("a missing folder: found without a write, made level by level with the person's own rights, then granted", async () => {
	const { s, lea, max, id, counts } = await tenant();
	try {
		const before = await counts(), seen: string[] = [], call = callAs(s, lea, seen);
		assert.deepEqual(levels("a/b/c"), ["a", "a/b", "a/b/c"]);
		assert.deepEqual(levels(""), []);
		const deep = ask("sky", "plan/app/docs");
		assert.deepEqual(await lookAt(call, deep), { is: "missing", paths: ["plan/app", "plan/app/docs"] });
		assert.deepEqual(await lookAt(call, ask("sky", "plan")), { is: "there" });
		assert.deepEqual(await lookAt(call, ask("sky", "")), { is: "there" });
		assert.deepEqual(await lookAt(call, ask("notes", "x")), { is: "noWorkspace" }, "max's workspace reads like one that is not there");
		assert.equal((await lookAt(call, ask("sky", "plan/brief.md"))).is, "refused", "a file");
		assert.equal((await lookAt(call, ask("sky", "plan/../x"))).is, "refused");
		assert.ok(seen.every((op) => op === "listPage"), "looking writes nothing");
		assert.deepEqual(await counts(), before);
		// made only for a folder to edit, never in a mount
		const gone = { is: "missing" as const, paths: ["x"] };
		assert.deepEqual([canMake(deep, gone), canMake(ask("sky", "x", "viewer"), gone), canMake(ask("@docs", "x"), gone), canMake(deep, { is: "there" }), canMake(deep, undefined)], [true, false, false, false, false]);

		// one level is there meanwhile: no failure, and not counted as made
		await s.mkdir(lea, "sky", "plan/app", await id(lea));
		assert.deepEqual(await makeFolders(call, "sky", ["plan/app", "plan/app/docs"]), { made: ["plan/app/docs"] });
		assert.deepEqual(await lookAt(call, deep), { is: "there" });
		const made = await counts();
		assert.deepEqual(made, { ...before, nodes: before.nodes + 2 }, "no agent and no grant: refusing after this leaves the folders alone");
		await assert.rejects(s.login("acme", "agent", WHO), code("unauthenticated"));
		// where a level cannot be made it stops, and says which
		const stopped = await makeFolders(call, "sky", ["plan/brief.md", "plan/brief.md/x", "plan/brief.md/x/y"]);
		assert.deepEqual([stopped.made, stopped.failed?.path], [[], "plan/brief.md/x"]);

		// an editor makes a folder, but the grant still needs its owner
		const asMax = callAs(s, max);
		assert.deepEqual(await makeFolders(asMax, "sky", ["plan/max"]), { made: ["plan/max"] });
		await assert.rejects(s.consentAgent(max, HOST, AGENT, [{ workspace: "sky", path: "plan/max", relation: "editor" }], await id(max)), code("permissionDenied"));
		assert.equal((await counts()).relations, before.relations);
		// a viewer makes nothing; a folder hidden from the person reads as missing, and its name is taken
		await s.grant(lea, "lea", ".", "viewer", { kind: "user", id: "max" }, await id(lea));
		assert.equal((await makeFolders(asMax, "lea", ["x"])).failed?.path, "x");
		await s.mkdir(lea, "sky", "secret", await id(lea));
		await s.restrict(lea, "sky", "secret", await id(lea));
		assert.deepEqual(await lookAt(asMax, ask("sky", "secret")), { is: "missing", paths: ["secret"] });
		assert.deepEqual(await makeFolders(asMax, "sky", ["secret"]), { made: [] });
		assert.deepEqual(await lookAt(asMax, ask("sky", "secret")), { is: "missing", paths: ["secret"] });
	} finally { await s.close(); }
});

test("a folder in a workspace: the page says that the agent does not reach it, and proposes read on the root unticked", async () => {
	const { s, lea, max, id } = await tenant();
	try {
		const none = new Set<string>(), plan = ask("sky", "plan"), root = { ...ask("sky", "", "viewer", false), extra: true as const };
		assert.deepEqual(withRoots([plan], none), [plan, root]);
		assert.deepEqual(unreached([plan, root], none), ["sky"], "proposed is not granted");
		assert.deepEqual(unreached([plan, { ...root, on: true }], none), []);
		assert.deepEqual(withRoots([plan, { ...root, on: true }], none), [plan, { ...root, on: true }], "the person's tick stays");
		// gone once no ticked folder needs it, the root is named by the application or the person, or the agent holds it
		assert.deepEqual(withRoots([{ ...plan, on: false }, { ...root, on: true }], none), [{ ...plan, on: false }]);
		const named = ask("sky", "", "viewer", false);
		assert.deepEqual(withRoots([plan, named, root], none), [plan, named]);
		assert.deepEqual(unreached([plan, named], none), ["sky"], "named but not ticked: still said");
		assert.deepEqual(withRoots([plan, root], new Set(["sky"])), [plan]);
		assert.deepEqual([withRoots([ask("sky", "")], none).length, unreached([ask("sky", "")], none).length], [1, 0]);

		// what the page says is how the service decides
		const reach = async () => { const a = (await s.login("acme", "agent", WHO)).handle; try { await s.write(a, "sky", `plan/${Date.now()}.md`, Buffer.from("x"), 0, await id(a)); return true; } catch (e) { assert.equal((e as { code?: string }).code, "notFound"); return false; } };
		await s.consentAgent(lea, HOST, AGENT, [{ workspace: "sky", path: "plan", relation: "editor" }], await id(lea));
		assert.deepEqual([await reach(), await holdsRoot(callAs(s, lea), "sky", AGENT)], [false, false]);
		await s.consentAgent(lea, HOST, AGENT, [{ workspace: "sky", path: ".", relation: "viewer" }], await id(lea));
		assert.deepEqual([await reach(), await holdsRoot(callAs(s, lea), "sky", AGENT)], [true, true]);
		assert.equal(await holdsRoot(callAs(s, max), "sky", AGENT), false, "only an owner may look");
	} finally { await s.close(); }
});

test("read on a folder below the root: given by read on the root and left out of the grant, refused alone before the service is asked; on a restricted folder granted", async () => {
	const { s, lea, id } = await tenant();
	try {
		const call = callAs(s, lea);
		await s.mkdir(lea, "sky", "out", await id(lea));
		await s.mkdir(lea, "sky", "secret", await id(lea));
		await s.restrict(lea, "sky", "secret", await id(lea));
		const looks = new Map<string, Look>();
		for (const p of ["plan", "out", "secret"]) looks.set(`sky/${p}`, await lookAt(call, ask("sky", p)));
		assert.deepEqual([looks.get("sky/plan"), looks.get("sky/secret")], [{ is: "there" }, { is: "there", restricted: true }]);
		const none = new Set<string>();
		const read = ask("sky", "plan", "viewer"), out = ask("sky", "out"), root = ask("sky", "", "viewer");
		// what an application asks (read on one folder, edit on another) and the person ticks read on the root too: the
		// folder's read comes with the root's and is left out, so the service takes the consent (it refuses read below
		// an unrestricted root as redundant)
		assert.deepEqual(readBelowRoot([read, out, root], looks, none), { covered: [read], alone: [] });
		const grants = grantsOf([read, out, root], looks, none);
		assert.deepEqual(grants, [out, root]);
		await assert.rejects(s.consentAgent(lea, HOST, AGENT, [read, out, root].map((a) => ({ workspace: a.workspace, path: a.path || ".", relation: a.relation })), await id(lea)), code("invalidInput"));
		const r = await s.consentAgent(lea, HOST, AGENT, grants.map((a) => ({ workspace: a.workspace, path: a.path || ".", relation: a.relation })), await id(lea));
		assert.equal(r.status, "created");
		assert.equal(await holdsRoot(call, "sky", AGENT), true, "the agent reads the folder through the root");
		// without the root ticked, read on the folder alone cannot be granted: the page says so instead of granting the rest
		assert.deepEqual(readBelowRoot([read, out, { ...root, on: false }], looks, none), { covered: [], alone: [read] });
		// a root the agent holds already covers it as well; untick the folder and nothing is said of it
		assert.deepEqual(readBelowRoot([read, out], looks, new Set(["sky"])), { covered: [read], alone: [] });
		assert.deepEqual(readBelowRoot([{ ...read, on: false }, out], looks, none), { covered: [], alone: [] });
		// a restricted folder takes read of its own, root ticked or not
		const secret = ask("sky", "secret", "viewer");
		assert.deepEqual(readBelowRoot([secret, root], looks, none), { covered: [], alone: [] });
		assert.deepEqual(grantsOf([secret], looks, none), [secret]);
		assert.equal((await s.consentAgent(lea, HOST, AGENT, [{ workspace: "sky", path: "secret", relation: "viewer" }], await id(lea))).status, "granted");
	} finally { await s.close(); }
});

test("the consent page: served under its policy; a sign-in started there returns to it, nowhere else; the call from the browser", async () => {
	const svc = await FilesService.open({ dataDir: null, stateDir: null, blobDir: null });
	await svc.createTenant("acme", { actorId: "lea", homeName: "lea", issuer: LOCAL_ISSUER, subject: "lea" });
	svc.state.setPassword("lea", await hashPassword("correct horse battery"));
	svc.addSocketHost("acme", HOST);
	const port = await freePort();
	const origin = "https://files.example";
	const http = await serveHttp(svc, { listen: { host: "127.0.0.1", port }, origin });
	try {
		const b = new Browser(origin, `http://127.0.0.1:${port}`);
		const ask = `/link?tenant=acme&host=${HOST}&agent=${AGENT}&editor=lea/plan`;
		const page = await b.request("GET", ask);
		assert.equal(page.status, 200);
		assert.match(page.body, /src="\/app\/link\.ts\?v=/);
		assert.match(String(page.headers["content-security-policy"]), /script-src 'self'/);
		assert.equal((await b.request("GET", "/app/link.ts")).status, 200);
		const folders = await b.request("GET", "/client/folders.ts");
		assert.equal(folders.status, 200);
		assert.doesNotMatch(folders.body, /export type/);
		const form = await b.request("GET", `/auth/login?tenant=acme&next=${encodeURIComponent(ask)}`);
		assert.match(form.body, /name="next" value="\/link\?tenant=acme&#38;host=/);
		const next = `&tenant=acme&next=${encodeURIComponent(ask)}`;
		const back = await b.passwordSignIn("lea", "correct horse battery", next);
		assert.match(back.body, /url=\/link\?tenant=acme&#38;host=forum-host/, "back to the question");
		// any other target is dropped: the page itself
		for (const bad of ["https://evil.example/link", "//evil.example/link", "/link\\@evil", "/app", "/link#x"]) {
			const c = new Browser(origin, `http://127.0.0.1:${port}`);
			const r = await c.passwordSignIn("lea", "correct horse battery", `&next=${encodeURIComponent(bad)}`);
			assert.match(r.body, /url=\/"/, bad);
		}
		await b.must("mkdir", { workspace: "lea", path: "plan", operationId: await b.opId() });
		assert.deepEqual(await b.must("consentAgent", { host: HOST, agentId: AGENT, grants: [{ workspace: "lea", path: "plan", relation: "editor" }], operationId: await b.opId() }), { status: "created", actorId: AGENT });
		// another origin gets nothing in
		const r = await b.request("POST", "/api/call", { body: JSON.stringify({ op: "consentAgent", args: {} }), headers: { "content-type": "application/json", "x-files-csrf": b.csrf }, origin: "https://evil.example" });
		assert.equal(r.status, 403);
	} finally { await http.close(); await svc.close(); }
});
