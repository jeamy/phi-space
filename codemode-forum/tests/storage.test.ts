// How much persons may store (server/storage.ts, docs/forum-byo-keys-plan-2026-11-29.en.md, section 2.4): all rooms of
// one owner together, whoever writes; a part of the Space left to the administrators however many accounts there are;
// pictures added and removed again leave nothing behind; a full room ends the runs that write to it. And what is only
// read leaves nothing in the claims.
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { randomBytes } from "node:crypto";
import { loginConfig } from "../server/auth.ts";
import { addImage, removeImage } from "../server/images.ts";
import { FATAL_LLM } from "../server/limits.ts";
import { createRoom } from "../server/rooms.ts";
import { rawSpace } from "../server/sealed-space.ts";
import { addsAtMost, OWNER_FULL, ownSpaceBytes, ownStoreBytes, SPACE_FULL, Storage, storedBy } from "../server/storage.ts";
import { blobDir, roomBlobBytes } from "../server/blobs.ts";
import { readExisting, StillHeld } from "../server/space.ts";
import { startServer, startStack } from "./stack.ts";
import { startDevIdp } from "./support/dev-idp.ts";
import { Browser, ORIGIN } from "./support/browser.ts";

process.env.FORUM_REQ_PER_MIN = "10000";
const MiB = 1024 * 1024;

/** Runs `fn` with these variables; they are read at each use. */
async function withEnv(env: Record<string, string>, fn: () => Promise<void>): Promise<void> {
	const had = Object.fromEntries(Object.keys(env).map((k) => [k, process.env[k]]));
	Object.assign(process.env, env);
	try { await fn(); } finally { for (const [k, v] of Object.entries(had)) if (v === undefined) delete process.env[k]; else process.env[k] = v; }
}

/** A JPEG by its segments, its scan `fill` bytes nothing can deflate. */
function jpeg(fill: number): Buffer {
	const seg = (marker: number, body: Buffer) => Buffer.concat([Buffer.from([0xff, marker, (body.length + 2) >> 8, (body.length + 2) & 0xff]), body]);
	const scan = randomBytes(fill).map((x) => (x === 0xff ? 0x7f : x));
	return Buffer.concat([
		Buffer.from([0xff, 0xd8]), seg(0xe0, Buffer.from("JFIF\0\x01\x01\0\0\x01\0\x01\0\0", "latin1")),
		seg(0xc0, Buffer.from([8, 2, 0, 3, 0, 1, 1, 0x11, 0])), seg(0xda, Buffer.from([1, 1, 0, 0, 0x3f, 0])), scan, Buffer.from([0xff, 0xd9]),
	]);
}

test("the limits by default fit the space: 64 MiB for an owner, 11/16 of its entries' limit for all of them (176 of 256 MiB; 44 of the core's 64)", async () => {
	assert.deepEqual([ownStoreBytes(), ownSpaceBytes()], [64 * MiB, 176 * MiB]);
	await withEnv({ FORUM_MAX_SPACE_MIB: "64" }, async () => assert.equal(ownSpaceBytes(), 44 * MiB));
	for (const why of [OWNER_FULL, SPACE_FULL]) assert.match(`x: ${why}`, FATAL_LLM);
});

test("an owner's storage at its edge, also for requests at the same moment; the whole space's leaves nothing to another account", async () => {
	const stack = await startStack({ agents: false, model: false });
	try {
		const { space } = stack;
		await createRoom(space, "a1", "owner-a"); await createRoom(space, "a2", "owner-a"); await createRoom(space, "b1", "owner-b");
		const put = (type: string, session: string, n: number) => space.write({ type, fields: { session, text: "x".repeat(n) } }, null, 600_000);
		await put("Note", "a1", 20_000); await put("Other", "a2", 10_000); await put("Note", "b1", 5_000);
		await rawSpace(space).write({ type: "UploadPart", fields: { session: "a1", uploadId: "u", part: 0, data: "x".repeat(30_000) } }, null, 600_000);
		// every entry of both rooms but the part on its way: their fields' JSON, as the space counts it
		let a = 0;
		for (const session of ["a1", "a2"]) for (const e of await rawSpace(space).readAll({ fields: { session } })) if (e.type !== "UploadPart") a += Buffer.byteLength(JSON.stringify(e.fields));
		assert.ok(a > 30_000 && a < 32_000, String(a));
		assert.equal(await storedBy(space, "owner-a"), a);
		await withEnv({ FORUM_OWN_STORE_MIB: "1" }, async () => {
			const s = new Storage(space), left = MiB - a;
			await assert.rejects(s.admit("owner-a", left + 1), /storage of this room's owner is full/);
			(await s.admit("owner-a", left))();
			await assert.rejects(s.admit("owner-a", 1), /is full/, "what was admitted counts until the next measure");
			s.forget("owner-a");
			const got = await Promise.allSettled(Array.from({ length: 8 }, () => s.admit("owner-a", 300_000)));
			assert.equal(got.filter((x) => x.status === "fulfilled").length, 3);
			// measured anew while they are at work: they count still
			s.forget("owner-a");
			await assert.rejects(s.admit("owner-a", 300_000), /is full/);
			for (const x of got) if (x.status === "fulfilled") x.value();
			s.forget("owner-a");
			(await s.admit("owner-a", 300_000))();
			(await s.admit("owner-b", 300_000))();
			assert.equal(await s.full("owner-a"), null);
		});
		const all = (await space.stats()).bytes!.entries;
		await withEnv({ FORUM_OWN_SPACE_MIB: String((all + 50_000) / MiB) }, async () => {
			const s = new Storage(space);
			await assert.rejects(s.admit("owner-new", 60_000), /storage for people's rooms is full/);
			// many refusals take nothing away from one that fits
			for (let i = 0; i < 5; i++) await assert.rejects(s.admit("owner-new", 60_000), /is full/);
			(await s.admit("owner-new", 40_000))();
			await assert.rejects(s.admit("owner-b", 40_000), /storage for people's rooms is full/, "the next account too");
		});
		await withEnv({ FORUM_OWN_SPACE_MIB: String(all / 2 / MiB) }, async () => { assert.equal(await new Storage(space).full("owner-new"), SPACE_FULL); });
	} finally { await stack.close(); }
});

test("pictures added and removed leave neither entries nor their bytes in the space's claims, and take no more than was reserved", async () => {
	const stack = await startStack({ agents: false, model: false });
	try {
		const { space } = stack, bytes = jpeg(390_000), o = { session: "pics", blockId: "b1", name: "sky.jpg", bytes, by: "x" };
		const at = async () => (await space.stats()).bytes!;
		const before = await at();
		await addImage(space, 600_000, { ...o, imageId: "picture-0" });
		const stored = (await at()).entries - before.entries;
		// in a file outside the space (FORUM_BLOB_DIR, blobs.ts) only its entry is in the space; else its parts as well
		if (blobDir()) {
			assert.ok(stored < 2000, `${stored} bytes in the space for a picture kept in a file`);
			// sealed (an encrypted room, the test mode FORUM_TEST_ENCRYPT): "FB1", the IV and the tag besides
			assert.equal(await roomBlobBytes("pics"), bytes.length + (process.env.FORUM_TEST_ENCRYPT === "1" ? 31 : 0), "the room's files hold the picture");
		} else assert.ok(stored > bytes.length * 1.3 && stored <= addsAtMost(bytes.length), `${stored} of ${addsAtMost(bytes.length)}`);
		for (let i = 0; i < 3; i++) {
			assert.equal(await removeImage(space, "pics", "b1", `picture-${i}`), true);
			for (const type of ["ImagePart", "TaskImage", "ImageNote"]) assert.equal(await space.count({ type, fields: { session: "pics" } }), 0, type);
			await addImage(space, 600_000, { ...o, imageId: `picture-${i + 1}` });
		}
		// about 2 MB went through; taken, the 1.6 MB removed would lie in the claims for a day
		assert.ok((await at()).claims - before.claims < 150_000, String((await at()).claims - before.claims));
		// removed pictures leave no file: only the last one's
		assert.equal(await roomBlobBytes("pics"), blobDir() ? bytes.length + (process.env.FORUM_TEST_ENCRYPT === "1" ? 31 : 0) : 0);
	} finally { await stack.close(); }
});

test("over HTTP: the owner's storage counts whoever writes, an administrator's room has no limit, and removing makes room", async () => {
	const stack = await startStack({ agents: false, model: false });
	const idp = await startDevIdp({ clients: [{ clientId: "forum-test", clientSecret: "s3cret", redirectUris: [`${ORIGIN}/auth/callback`] }] });
	const srv = await startServer({ stack, login: loginConfig({ FORUM_LOGIN: "oidc", FORUM_PUBLIC_ORIGIN: ORIGIN, FORUM_OIDC_ISSUER: idp.issuer, FORUM_OIDC_CLIENT_ID: "forum-test", FORUM_OIDC_CLIENT_SECRET: "s3cret", FORUM_ADMINS: `${idp.issuer} root` }) });
	try {
		await withEnv({ FORUM_OWN_STORE_MIB: "1" }, async () => {
			const person = async (name: string) => { const b = new Browser(srv.url); await b.signIn(idp, name); return { b, id: (await b.request("GET", "/api/me")).json.user.id as string }; };
			const root = await person("root"), nora = await person("nora"), olaf = await person("olaf");
			const make = async (b: Browser, room: string) => {
				assert.equal((await b.post("/api/rooms", { room })).status, 200);
				const t = await b.post(`/api/rooms/${room}/task`, { brief: "Plan an app that shows the starry sky at a time and place." });
				assert.equal(t.status, 200, t.body);
				return t.json.blockId as string;
			};
			const picture = (b: Browser, room: string, block: string, id: string, o: { chunked?: boolean } = {}) => new Promise<{ status: number; body: string }>((ok, fail) => {
				const bytes = jpeg(350_000);
				const req = http.request(new URL(`/api/rooms/${room}/images/${block}?id=${id}&name=p.jpg`, srv.url), { method: "POST", headers: { origin: ORIGIN, "x-forum-csrf": b.csrf, "content-type": "image/jpeg", cookie: [...b.jar].map(([k, v]) => `${k}=${v}`).join("; "), ...(o.chunked ? { "transfer-encoding": "chunked" } : { "content-length": String(bytes.length) }) } }, (res) => { let s = ""; res.on("data", (c) => (s += c)); res.on("end", () => ok({ status: res.statusCode ?? 0, body: s })); });
				req.on("error", fail); req.end(bytes);
			});
			const hers = await make(nora.b, "hers"), ops = await make(root.b, "ops");
			assert.equal((await nora.b.post("/api/rooms/hers/access", { userId: olaf.id, role: "member" })).status, 200);
			assert.equal((await root.b.post("/api/rooms/ops/access", { userId: olaf.id, role: "member" })).status, 200);
			assert.equal((await picture(nora.b, "hers", hers, "picture-1", { chunked: true })).status, 411);
			assert.equal((await picture(nora.b, "hers", hers, "picture-1")).status, 200);
			// at the same moment, by the owner and a member: one fits
			const two = await Promise.all([picture(nora.b, "hers", hers, "picture-2"), picture(olaf.b, "hers", hers, "picture-3")]);
			assert.deepEqual(two.map((r) => r.status).sort(), [200, 400], two.map((r) => r.body.slice(0, 200)).join("\n"));
			assert.match(two.find((r) => r.status === 400)!.body, /storage of this room's owner is full/);
			// in another room of hers too; not in olaf's own, and not in the administrator's, where he is a member
			assert.equal((await nora.b.post("/api/rooms", { room: "hers-2" })).status, 200);
			assert.match((await nora.b.post("/api/rooms/hers-2/task", { brief: "Plan another app for the sky.", docs: [{ name: "a.txt", text: "x".repeat(300_000) }] })).body, /is full/);
			const his = await make(olaf.b, "his");
			assert.equal((await picture(olaf.b, "his", his, "picture-1")).status, 200);
			for (let i = 1; i <= 3; i++) assert.equal((await picture(olaf.b, "ops", ops, `picture-${i}`)).status, 200);
			// what a person sees, and an administrator does not have
			const shown = (await nora.b.request("GET", "/api/me/access")).json.storage;
			assert.ok(shown.limit === MiB && shown.used > 900_000 && shown.used <= MiB, JSON.stringify(shown));
			assert.equal((await root.b.request("GET", "/api/me/access")).json.storage, undefined);
			// a run needs storage as well; stopping and removing do not, and what was removed is free at once
			assert.equal((await nora.b.post("/api/rooms/hers/stop", {})).status, 200);
			assert.equal((await nora.b.post(`/api/rooms/hers/images/${hers}/picture-1/remove`, {})).status, 200);
			assert.equal((await picture(nora.b, "hers", hers, "picture-4")).status, 200);
		});
	} finally { await srv.close(); await idp.close(); await stack.close(); }
});

test("readExisting leaves no claim for an entry that is there, and still tells a held one from one that is gone", async () => {
	const stack = await startStack({ agents: false, model: false });
	try {
		const { space } = stack, claims = async () => (await space.stats()).bytes!.claims, tmpl = { type: "Held", fields: { session: "h" } };
		await space.write({ ...tmpl, fields: { ...tmpl.fields, text: "x".repeat(20_000) } }, null, 600_000);
		const before = await claims();
		for (let i = 0; i < 10; i++) assert.equal((await readExisting(space, tmpl))?.fields.session, "h");
		// one read that leaves its entry would be 20 kB; a beat of the processes may fall in between
		assert.ok((await claims()) - before < 5_000, String((await claims()) - before));
		const t = await space.createTransaction(30_000);
		assert.ok(await space.take(tmpl, 0, { txn: t.id }));
		await assert.rejects(readExisting(space, tmpl, {}, 300), StillHeld);
		// held, then given back while it waits
		const back = readExisting(space, tmpl, {}, 5_000);
		await space.abort(t.id);
		assert.equal((await back)?.fields.session, "h");
		// under a transaction the read locks the entry: nobody else takes it
		const r = await space.createTransaction(30_000);
		assert.ok(await readExisting(space, tmpl, { txn: r.id }));
		assert.equal(await space.take(tmpl, 0), null);
		await space.abort(r.id);
		assert.ok(await space.take(tmpl, 0));
		assert.equal(await readExisting(space, tmpl), null);
	} finally { await stack.close(); }
});

test("over HTTP: reading leaves no claims, with a session, with a made-up one and in a room", async () => {
	const stack = await startStack({ agents: false, model: false });
	const idp = await startDevIdp({ clients: [{ clientId: "forum-test", clientSecret: "s3cret", redirectUris: [`${ORIGIN}/auth/callback`] }] });
	const srv = await startServer({ stack, login: loginConfig({ FORUM_LOGIN: "oidc", FORUM_PUBLIC_ORIGIN: ORIGIN, FORUM_OIDC_ISSUER: idp.issuer, FORUM_OIDC_CLIENT_ID: "forum-test", FORUM_OIDC_CLIENT_SECRET: "s3cret", FORUM_ADMINS: `${idp.issuer} root` }) });
	try {
		const b = new Browser(srv.url), made = new Browser(srv.url);
		await b.signIn(idp, "nora");
		for (const k of b.jar.keys()) made.jar.set(k, "A".repeat(43));
		assert.equal((await b.post("/api/rooms", { room: "quiet" })).status, 200);
		const left = async (who: Browser, path: string, status: number) => {
			assert.equal((await who.request("GET", path)).status, status);
			const before = (await stack.space.stats()).bytes!.claims;
			for (let i = 0; i < 20; i++) assert.equal((await who.request("GET", path)).status, status, path);
			return ((await stack.space.stats()).bytes!.claims - before) / 20;
		};
		for (const path of ["/api/me", "/api/rooms", "/api/me/access"]) { const n = await left(b, path, 200); assert.ok(n < 150, `${path}: ${n}`); }
		const n = await left(made, "/api/me", 401);
		assert.ok(n < 150, `a made-up session: ${n}`);
		// rooms without a run, alone and in the list: that nothing holds one either is asked once a minute, not each time
		const room = await left(b, "/api/rooms/quiet", 200);
		assert.ok(room < 150, `a room: ${room}`);
		for (let i = 0; i < 5; i++) assert.equal((await b.post("/api/rooms", { room: `quiet-${i}` })).status, 200);
		const list = await left(b, "/api/rooms", 200);
		assert.ok(list < 150, `the list: ${list}`);
		// a run shows at once all the same
		const state = async () => ((await b.request("GET", "/api/rooms")).json.rooms as Array<{ session?: string; room?: string; id?: string; state: string }>).find((r) => [r.session, r.room, r.id].includes("quiet"))!.state;
		assert.equal(await state(), "new");
		const run = await stack.space.write({ type: "ForumRun", fields: { session: "quiet", runId: "r1", info: { phase: "stalled", blockId: "b", table: "B" } } }, null, 60_000);
		assert.equal(await state(), "waiting");
		// and one an agent holds then is still taken for one
		const t = await stack.space.createTransaction(30_000);
		assert.ok(await stack.space.take({ id: run.id }, 0, { txn: t.id }));
		const held = state();
		await new Promise((r) => setTimeout(r, 300));
		await stack.space.abort(t.id);
		assert.equal(await held, "waiting");
	} finally { await srv.close(); await idp.close(); await stack.close(); }
});
