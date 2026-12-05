// Encrypted rooms, phases B and C (docs/forum-verschluesselung-plan-2026-11-29.en.md): a person's key made with the
// room password, a room encrypted by its owner, its key boxed for each member, unlocked from a box and refused when it
// is not the room's; a locked room shows nothing; the space holds neither the room's texts nor its key. A run in an
// encrypted room goes through the other processes on their grants, waits while the room is closed (the web process
// stopped) and finishes after a member unlocks it.
import test from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import http from "node:http";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { NO_WAIT, connectSpace as rawConnect, type SpaceLike } from "phi-spaces";
import { loginConfig } from "../server/auth.ts";
import { startServer as startWeb } from "../server/index.ts";
import { newKey, openRoomKey, toB64, unlock, type Box, type KeyBackup } from "../client/lib/roomcrypto.ts";
import { RoomKeeper } from "../server/room-keys.ts";
import { roomCheck } from "../server/sealed-space.ts";
import { blobDir, roomFolder } from "../server/blobs.ts";
import { jpeg } from "./fakes.ts";
import { compactStore, residue } from "../server/compact-store.ts";
import { startStack, type Stack } from "./stack.ts";
import { startDevIdp, type DevIdp } from "./support/dev-idp.ts";
import { Browser, ORIGIN } from "./support/browser.ts";

process.env.FORUM_GRANT_CACHE_MS = "500";
process.env.FORUM_ROOM_SWEEP_MS = "1000";
const THREE = ["fake/alpha", "fake/beta", "fake/gamma"];
const SECRET = "Plan the vault of Tiefenbrunn so that only its keepers can read the ledger.";
const PW = { lea: "lea's room password", ada: "ada's room password" };
let seq = 0;
const room = (scenario: string) => `${scenario}-k${process.pid}-${seq++}`;
async function until<T>(what: string, fn: () => Promise<T | null | undefined | false>, ms = 90_000): Promise<T> {
	for (const end = Date.now() + ms; ; ) {
		const v = await fn();
		if (v) return v;
		if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
		await new Promise((r) => setTimeout(r, 200));
	}
}

// the test mode FORUM_TEST_ENCRYPT=1 gives every process every room's key: nothing here could be closed
const skip = process.env.FORUM_TEST_ENCRYPT === "1" ? "the test mode gives every room its key" : false;
let stack: Stack, idp: DevIdp;
test.before(async () => {
	if (skip) return;
	stack = await startStack();
	idp = await startDevIdp({ clients: [{ clientId: "forum-test", clientSecret: "s3cret", redirectUris: [`${ORIGIN}/auth/callback`] }] });
});
test.after(async () => { await idp?.close(); await stack?.close(); });
const login = () => loginConfig({ FORUM_LOGIN: "oidc", FORUM_PUBLIC_ORIGIN: ORIGIN, FORUM_OIDC_ISSUER: idp.issuer, FORUM_OIDC_CLIENT_ID: "forum-test", FORUM_OIDC_CLIENT_SECRET: "s3cret", FORUM_ADMINS: `${idp.issuer} lea` }); // lea starts the runs: the installation's models serve administrators only
const web = () => startWeb({ port: 0, space: stack.spec, login: login() });
/** A person signed in, with their key made in "the browser" and saved. */
async function person(base: string, name: keyof typeof PW) {
	const b = new Browser(base);
	await b.signIn(idp, name);
	const id = String((await b.request("GET", "/api/me")).json.user.id);
	const had = (await b.request("GET", "/api/me/key")).json.key as KeyBackup | null;
	if (had) return { b, id, backup: had };
	const made = await newKey(PW[name]);
	assert.equal((await b.post("/api/me/key", made.backup)).status, 200);
	return { b, id, backup: made.backup };
}
/** What the page does to unlock: the person's box opened with the private key the password unlocks. */
async function roomKeyFrom(b: Browser, id: string, backup: KeyBackup, password: string, r: string): Promise<Uint8Array> {
	const c = await b.request("GET", `/api/rooms/${r}/crypt`);
	assert.equal(c.status, 200, c.body);
	assert.ok(c.json.box, "the person has a box");
	return openRoomKey(await unlock(backup, password), c.json.box as Box, r, id);
}
/** The same browser on another address (the web process started anew): its cookie and token stay valid. */
const moved = (b: Browser, base: string) => Object.assign(new Browser(base), { jar: b.jar, csrf: b.csrf });

test("keys: the owner encrypts a room, a member gets a box once they have a key, a wrong password or key is refused, a locked room shows nothing, the space holds no text and no key", { skip }, async (t) => {
	const srv = await web();
	t.after(() => srv.close());
	const raw = rawConnect(stack.spec);
	t.after(() => raw.close());
	const lea = await person(srv.url, "lea");
	const ada = new Browser(srv.url);
	await ada.signIn(idp, "ada");
	const adaId = String((await ada.request("GET", "/api/me")).json.user.id);
	const r = room("vault");
	assert.equal((await lea.b.post("/api/rooms", { room: r })).status, 200);
	assert.equal((await lea.b.post(`/api/rooms/${r}/access`, { userId: adaId, role: "member" })).status, 200);
	assert.equal((await ada.post(`/api/rooms/${r}/encrypt`, {})).status, 403, "only the owner encrypts");
	const enc = await lea.b.post(`/api/rooms/${r}/encrypt`, {});
	assert.equal(enc.status, 200, enc.body);
	assert.deepEqual([enc.json.encrypted, enc.json.open], [true, true]);
	assert.equal((await lea.b.post(`/api/rooms/${r}/encrypt`, {})).status, 400, "once");
	const key = await roomKeyFrom(lea.b, lea.id, lea.backup, PW.lea, r);
	await assert.rejects(unlock(lea.backup, "not the password"));
	// the room's contents go in sealed
	const made = await lea.b.post(`/api/rooms/${r}/task`, { brief: SECRET });
	assert.equal(made.status, 200, made.body);
	// ada has no key yet, so no box; she makes one while the room is open and gets one
	assert.equal((await ada.request("GET", `/api/rooms/${r}/crypt`)).json.box, null);
	const adaKey = await newKey(PW.ada);
	assert.equal((await ada.post("/api/me/key", adaKey.backup)).status, 200);
	assert.deepEqual(await roomKeyFrom(ada, adaId, adaKey.backup, PW.ada, r), key);
	// a second key replaces hers only as a reset
	assert.equal((await ada.post("/api/me/key", (await newKey(PW.ada)).backup)).status, 400);
	// an open room's grants are renewed, not written anew: one for each process that takes grants
	await new Promise((ok) => setTimeout(ok, 2_500));
	const procs = (await raw.space.readAll({ type: "Process" }, { limit: 200 })).map((e) => e.fields as { procId: string; roomPub?: string }).filter((x) => x.roomPub).map((x) => x.procId).sort();
	const grants = (await raw.space.readAll({ type: "RoomGrant", fields: { session: r } }, { limit: 200 })).map((e) => (e.fields as { procId: string }).procId).sort();
	assert.ok(procs.length >= 3, `agents, model and checker take grants: ${procs.length}`);
	assert.deepEqual(grants, procs);
	// a key that is not the room's is refused
	const wrong = await ada.post(`/api/rooms/${r}/unlock`, { key: randomBytes(32).toString("base64") });
	assert.equal(wrong.status, 400);
	assert.match(String(wrong.json.error), /not the room's key/);
	// closed: nothing of it is shown, nothing is written; the list says it is locked
	assert.equal((await lea.b.post(`/api/rooms/${r}/lock`, {})).status, 200);
	const shut = (await lea.b.request("GET", `/api/rooms/${r}`)).json;
	assert.deepEqual([shut.crypt, shut.blocks], [{ encrypted: true, locked: true }, []]);
	const refused = await lea.b.post(`/api/rooms/${r}/task`, { brief: "One more plan for the vault, with its keepers named." });
	assert.equal(refused.status, 423, refused.body);
	const listed = (await lea.b.request("GET", "/api/rooms")).json.rooms.find((x: { room: string }) => x.room === r);
	assert.deepEqual([listed.state, listed.encrypted], ["locked", true]);
	// ada unlocks with her key: the task is there again
	assert.equal((await ada.post(`/api/rooms/${r}/unlock`, { key: toB64(await roomKeyFrom(ada, adaId, adaKey.backup, PW.ada, r)) })).status, 200);
	const back = (await ada.request("GET", `/api/rooms/${r}`)).json;
	assert.equal(back.crypt.locked, false);
	assert.equal(back.blocks[0].brief, SECRET);
	// the space: no brief, no key in any form
	const all = JSON.stringify(await raw.space.readAll(undefined, { limit: 5000 }));
	for (const leak of [SECRET.slice(0, 30), "Tiefenbrunn", Buffer.from(key).toString("base64"), Buffer.from(key).toString("hex"), Buffer.from(key).toString("base64url")]) assert.ok(!all.includes(leak), `the space holds ${leak.slice(0, 12)}…`);
	assert.ok(all.includes("RoomKey") && all.includes("RoomCrypt") && all.includes("ForumUserKey"));
});

test("a run in an encrypted room: the other processes work on their grants, the run waits while the room is closed and finishes after an unlock", { skip }, async (t) => {
	let srv = await web();
	t.after(() => srv.close());
	const lea = await person(srv.url, "lea");
	const r = room("crowd");
	assert.equal((await lea.b.post("/api/rooms", { room: r })).status, 200);
	assert.equal((await lea.b.post(`/api/rooms/${r}/encrypt`, {})).status, 200);
	const key = toB64(await roomKeyFrom(lea.b, lea.id, (await lea.b.request("GET", "/api/me/key")).json.key, PW.lea, r));
	assert.equal((await lea.b.post(`/api/rooms/${r}/task`, { brief: SECRET })).status, 200);
	const run = await lea.b.post(`/api/rooms/${r}/run`, { models: THREE, budgetTokens: 200_000, way: "parallel", rounds: 1 });
	assert.equal(run.status, 200, run.body);
	// the web process stops: the room closes, the grants are taken, and the run waits
	await srv.close();
	const raw = rawConnect(stack.spec);
	t.after(() => raw.close());
	const runOf = async () => (await raw.space.readIfExists({ type: "ForumRun", fields: { session: r } }, 5_000))?.fields as { info: { items: { done: number } } } | undefined;
	await new Promise((ok) => setTimeout(ok, 2_000));
	const before = (await runOf())?.info.items.done;
	await new Promise((ok) => setTimeout(ok, 4_000));
	const after = await runOf();
	assert.ok(after, "the run is still there");
	assert.equal(after.info.items.done, before, "and does nothing while the room is closed");
	// started anew: the room is locked until a member unlocks it. Meanwhile a run in another room goes through: the
	// closed room's work keeps no process from the rest
	srv = await web();
	const b = moved(lea.b, srv.url);
	assert.equal((await b.request("GET", `/api/rooms/${r}`)).json.crypt.locked, true);
	const plain = room("crowd");
	assert.equal((await b.post("/api/rooms", { room: plain })).status, 200);
	assert.equal((await b.post(`/api/rooms/${plain}/task`, { brief: SECRET })).status, 200);
	assert.equal((await b.post(`/api/rooms/${plain}/run`, { models: THREE, budgetTokens: 200_000, way: "parallel", rounds: 1 })).status, 200);
	const other = await until("the end of the other room's run", async () => { const x = (await b.request("GET", `/api/rooms/${plain}`)).json; return x.run && !x.run.active ? x : null; }, 120_000);
	assert.ok(other.run.accepted, JSON.stringify(other.run));
	assert.equal((await runOf())?.info.items.done, before, "the closed room's run still waits");
	assert.equal((await b.post(`/api/rooms/${r}/unlock`, { key })).status, 200);
	const end = await until("the end of the run", async () => { const x = (await b.request("GET", `/api/rooms/${r}`)).json; return x.run && !x.run.active ? x : null; }, 120_000);
	assert.ok(end.run.accepted, JSON.stringify(end.run));
	assert.equal(end.blocks[0].brief, SECRET);
});

test("phase D: a room with a task and a finished run is encrypted later: its entries rewritten sealed, what its operations left removed; compacting is refused while its plain text is in the change log or a kept answer, and once they passed the compacted file holds none of it and opens again", { skip }, async (t) => {
	const dir = await mkdtemp(join(tmpdir(), "forum-compact-"));
	t.after(() => rm(dir, { recursive: true, force: true }));
	const dbPath = join(dir, "space.sqlite");
	// a short change log and short-lived answers, so their window passes within the test (production: 4 MiB, 24 h)
	Object.assign(process.env, { FORUM_MAX_LOG_KIB: "64", FORUM_CLAIM_RESULT_S: "3" });
	let own = await startStack({ dbPath });
	delete process.env.FORUM_MAX_LOG_KIB; delete process.env.FORUM_CLAIM_RESULT_S;
	let up = true;
	t.after(async () => { if (up) await own.close(); });
	let srv = await startWeb({ port: 0, space: own.spec, login: login() });
	t.after(() => srv.close());
	let raw = rawConnect(own.spec);
	t.after(() => raw.close());
	const lea = await person(srv.url, "lea");
	const r = room("crowd");
	const TEXT = "Plan the archive of Kaltenbrunn so that only its wardens can read the registers.";
	assert.equal((await lea.b.post("/api/rooms", { room: r })).status, 200);
	assert.equal((await lea.b.post(`/api/rooms/${r}/task`, { brief: TEXT })).status, 200);
	assert.equal((await lea.b.post(`/api/rooms/${r}/run`, { models: THREE, budgetTokens: 200_000, way: "parallel", rounds: 1 })).status, 200);
	const done = await until("the end of the run", async () => { const x = (await lea.b.request("GET", `/api/rooms/${r}`)).json; return x.run && !x.run.active ? x : null; }, 120_000);
	assert.ok(done.run.accepted, JSON.stringify(done.run));
	// (FakeCall is the fake models' log of their prompts, a test's entry only: taken, it is no part of the room)
	while (await raw.space.take({ type: "FakeCall", fields: { session: r } }, NO_WAIT)) { /* each */ }
	const scan = async () => JSON.stringify(await raw.space.readAll(undefined, { limit: 5000 }));
	// the counter-probe: plain so far, and an operation's leftover in it
	assert.ok((await scan()).includes("Kaltenbrunn"));
	await raw.space.write({ type: "CheckResult", fields: { session: r, reqId: "left", text: TEXT } as never }, null, 600_000);
	const enc = await lea.b.post(`/api/rooms/${r}/encrypt`, {});
	assert.equal(enc.status, 200, enc.body);
	assert.ok(enc.json.sealed > 0 && enc.json.removed >= 1, JSON.stringify(enc.json));
	assert.ok(!(await scan()).includes("Kaltenbrunn"), "nothing of the room is plain in the space");
	assert.equal((await raw.space.readAll({ type: "CheckResult", fields: { session: r } }, { limit: 10 })).length, 0);
	const back = (await lea.b.request("GET", `/api/rooms/${r}`)).json;
	assert.equal(back.crypt.encrypted, true);
	assert.deepEqual(back.blocks[0], done.blocks[0], "the same block, its fields only in another order");
	// the change log and the kept answers still hold it: compacting is refused
	const first = residue(dbPath);
	assert.equal(first.entries, 0);
	assert.ok(first.log + first.answers > 0, JSON.stringify(first));
	await assert.rejects(compactStore(dbPath), /still in the space's live rows/);
	// later writes push the old changes out of the log, and the answers expire
	await until("the plain text out of the live rows", async () => {
		for (let i = 0; i < 20; i++) await raw.space.write({ type: "Filler", fields: { n: i, pad: "x".repeat(4000) } }, null, 1_000);
		const left = residue(dbPath);
		return left.entries + left.log + left.answers === 0;
	}, 60_000);
	// stopped and compacted: the file holds none of it
	await srv.close(); raw.close(); await own.close(); up = false;
	const bytes = async () => Buffer.concat(await Promise.all(["", "-wal"].map((x) => readFile(dbPath + x).catch(() => Buffer.alloc(0)))));
	const before = (await bytes()).includes("Kaltenbrunn");
	await compactStore(dbPath);
	assert.ok(!(await bytes()).includes("Kaltenbrunn"), `the compacted file holds the room's text (before compacting: ${before})`);
	t.diagnostic(`the text was in the file's free pages before compacting: ${before}`);
	// and the space starts on it: the room opens with lea's key and reads as before
	own = await startStack({ dbPath }); up = true;
	srv = await startWeb({ port: 0, space: own.spec, login: login() });
	const b = moved(lea.b, srv.url);
	const key = toB64(await roomKeyFrom(b, lea.id, lea.backup, PW.lea, r));
	assert.equal((await b.post(`/api/rooms/${r}/unlock`, { key })).status, 200);
	assert.deepEqual((await b.request("GET", `/api/rooms/${r}`)).json.blocks[0], done.blocks[0]);
});

test("a room with a picture in a file is encrypted later: the file is sealed and its plain one removed, the page shows the picture, a closed room's picture is not served", { skip }, async (t) => {
	const dir = blobDir();
	if (!dir) return t.skip("pictures are kept in the space (FORUM_TEST_BLOBS=space)");
	const srv = await web();
	t.after(() => srv.close());
	const lea = await person(srv.url, "lea");
	const r = room("gallery");
	assert.equal((await lea.b.post("/api/rooms", { room: r })).status, 200);
	const task = await lea.b.post(`/api/rooms/${r}/task`, { brief: SECRET });
	assert.equal(task.status, 200, task.body);
	const block = task.json.blockId as string, bytes = jpeg(1200, 800, { fill: 20_000 });
	const up = await new Promise<{ status: number; body: string }>((ok, fail) => {
		const req = http.request(new URL(`/api/rooms/${r}/images/${block}?id=picture-crypt&name=chart.jpg`, srv.url), { method: "POST", headers: { origin: ORIGIN, "x-forum-csrf": lea.b.csrf, "content-type": "image/jpeg", cookie: [...lea.b.jar].map(([k, v]) => `${k}=${v}`).join("; ") } }, (res) => { let body = ""; res.on("data", (c) => (body += c)); res.on("end", () => ok({ status: res.statusCode ?? 0, body })); });
		req.on("error", fail); req.end(bytes);
	});
	assert.equal(up.status, 200, up.body);
	const file = (kind: string) => join(dir, roomFolder(r), block, `picture-crypt.${kind}`);
	assert.ok((await readFile(file("plain"))).equals(bytes), "plain while the room is not encrypted");
	const enc = await lea.b.post(`/api/rooms/${r}/encrypt`, {});
	assert.equal(enc.status, 200, enc.body);
	await assert.rejects(readFile(file("plain")), /ENOENT/, "the plain file is gone");
	const sealed = await readFile(file("sealed"));
	assert.equal(sealed.indexOf(bytes.subarray(0, 64)), -1, "nothing of the JPEG in the sealed file");
	const shown = await lea.b.request("GET", `/api/rooms/${r}/images/${block}/picture-crypt`);
	assert.equal(shown.status, 200);
	// the page's bytes are the JPEG (read raw: the Browser keeps text)
	const raw = await new Promise<Buffer>((ok, fail) => { http.get(new URL(`/api/rooms/${r}/images/${block}/picture-crypt`, srv.url), { headers: { origin: ORIGIN, cookie: [...lea.b.jar].map(([k, v]) => `${k}=${v}`).join("; ") } }, (res) => { const c: Buffer[] = []; res.on("data", (d) => c.push(d)); res.on("end", () => ok(Buffer.concat(c))); }).on("error", fail); });
	assert.ok(raw.equals(bytes), "the page serves the picture from the sealed file");
	// closed: no key in the web process, no picture
	assert.equal((await lea.b.post(`/api/rooms/${r}/lock`, {})).status, 200);
	assert.notEqual((await lea.b.request("GET", `/api/rooms/${r}/images/${block}/picture-crypt`)).status, 200);
});

/** A keeper of its own on the stack's space: its sweeps are called by the test, its first writes of a grant wait for
 *  `go` (`waiting` resolves when the first one does). */
async function heldKeeper(scenario: string, busy: () => Promise<boolean> = async () => false) {
	const raw = rawConnect(stack.spec), r = room(scenario), key = randomBytes(32);
	await raw.space.write({ type: "RoomCrypt", fields: { session: r, check: roomCheck(r, key), by: "test", ts: Date.now() } as never }, null, 60_000);
	let go!: () => void, reached!: () => void;
	const gate = new Promise<void>((ok) => { go = ok; }), waiting = new Promise<void>((ok) => { reached = ok; });
	const space = new Proxy(raw.space as SpaceLike, {
		get(t, k) {
			const v = Reflect.get(t, k) as unknown;
			if (k === "write") return async (...a: Parameters<SpaceLike["write"]>) => { if (a[0].type === "RoomGrant") { reached(); await gate; } return t.write(...a); };
			return typeof v === "function" ? v.bind(t) : v;
		},
	});
	const before = process.env.FORUM_ROOM_SWEEP_MS;
	process.env.FORUM_ROOM_SWEEP_MS = "3600000";
	const keeper = new RoomKeeper(space, busy);
	process.env.FORUM_ROOM_SWEEP_MS = before;
	const grants = async () => (await raw.space.readAll({ type: "RoomGrant", fields: { session: r } }, { limit: 200 })).map((e) => (e.fields as { procId: string }).procId);
	return { r, key: key.toString("base64"), keeper, go, waiting, grants, end: async () => { go(); await keeper.stop(); raw.close(); } };
}

test("grants: an unlock and a sweep at once give each process one grant", { skip }, async (t) => {
	const k = await heldKeeper("twice");
	t.after(() => k.end());
	const opened = k.keeper.unlock(k.r, k.key);
	await k.waiting;
	const swept = k.keeper.sweep();
	await new Promise((ok) => setTimeout(ok, 200)); // the sweep has read what is there
	k.go();
	await Promise.all([opened, swept]);
	const got = await k.grants();
	assert.ok(got.length >= 3, `grants: ${got.length}`);
	assert.equal(new Set(got).size, got.length, "one grant for each process");
});

test("grants: a room closed while its grants are written leaves none, and one opened again at once keeps them", { skip }, async (t) => {
	const k = await heldKeeper("closed");
	t.after(() => k.end());
	const opened = k.keeper.unlock(k.r, k.key);
	await k.waiting;
	const closed = k.keeper.close(k.r);
	await new Promise((ok) => setTimeout(ok, 200)); // a close that did not wait is over
	k.go();
	await Promise.all([opened, closed]);
	assert.equal(k.keeper.isOpen(k.r), false);
	assert.deepEqual(await k.grants(), [], "no grant outlives the close");
	// closed and opened again before the close is done: open in the end, with its grants
	await k.keeper.unlock(k.r, k.key);
	const full = (await k.grants()).length;
	await Promise.all([k.keeper.close(k.r), k.keeper.unlock(k.r, k.key)]);
	assert.equal(k.keeper.isOpen(k.r), true);
	assert.equal((await k.grants()).length, full);
});

test("grants: a room opened again while the sweep asks whether it is busy is not closed", { skip }, async (t) => {
	let answer!: (b: boolean) => void, asked!: () => void;
	const asking = new Promise<void>((ok) => { asked = ok; });
	const k = await heldKeeper("again", () => { asked(); return new Promise<boolean>((ok) => { answer = ok; }); });
	t.after(() => k.end());
	k.go();
	await k.keeper.unlock(k.r, k.key);
	const now = Date.now;
	Date.now = () => now() + 24 * 3_600_000;
	let swept: Promise<void>;
	try { swept = k.keeper.sweep(); await asking; } finally { Date.now = now; }
	await k.keeper.unlock(k.r, k.key);
	answer(false);
	await swept;
	assert.equal(k.keeper.isOpen(k.r), true);
	assert.ok((await k.grants()).length >= 3);
});
