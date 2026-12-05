// Pictures outside the space (server/blobs.ts, FORUM_BLOB_DIR): a picture's bytes in a file of its room and task, its
// entry in the space with the hash; a damaged or swapped file reads as missing; removing the picture removes its file;
// pictures written into the space before keep being read from there; in an encrypted room the file is sealed and holds
// nothing of the JPEG; the sweep removes a plain file beside a sealed entry at once, a file no entry names only after
// the grace, and nothing when the space cannot be read.
import test from "node:test";
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { readFile, stat, unlink, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { SpaceLike } from "phi-spaces";
import { blobDir, roomFolder, sweepBlobs } from "../server/blobs.ts";
import { ForumHub } from "../server/hub.ts";
import { addImage, imageData, removeImage } from "../server/images.ts";
import { holdRoomKey, roomCheck } from "../server/sealed-space.ts";
import { jpeg } from "./fakes.ts";
import { startStack, type Stack } from "./stack.ts";

const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex");
const TTL = 600_000;
let stack: Stack;
test.before(async () => { stack = await startStack({ agents: false, model: false, checker: false }); });
test.after(async () => { await stack?.close(); });

/** Runs `fn` with pictures in a folder of its own (the suite's own folder may be off: FORUM_TEST_BLOBS=space). */
async function withDir<T>(fn: (dir: string) => Promise<T>, env: Record<string, string> = {}): Promise<T> {
	const keep = { ...process.env }, dir = mkdtempSync(join(tmpdir(), "forum-blobs-test-"));
	Object.assign(process.env, { FORUM_BLOB_DIR: dir, ...env });
	try { return await fn(dir); } finally { for (const k of Object.keys(process.env)) if (!(k in keep)) delete process.env[k]; Object.assign(process.env, keep); rmSync(dir, { recursive: true, force: true }); }
}
const fileOf = (dir: string, session: string, blockId: string, imageId: string, kind: "plain" | "sealed") => join(dir, roomFolder(session), blockId, `${imageId}.${kind}`);

test("a picture in a file: its entry names the hash and no part is in the space; a damaged file reads as missing; removed, its file goes", { skip: process.env.FORUM_TEST_ENCRYPT === "1" ? "the test mode seals every room" : false }, async () => {
	await withDir(async (dir) => {
		const { space } = stack, bytes = jpeg(1200, 800, { fill: 30_000 }), session = "blob-plain";
		const { image } = await addImage(space, TTL, { session, blockId: "b1", imageId: "picture-01", name: "sky.jpg", bytes, by: "x" });
		assert.deepEqual([image.store, image.parts, image.hash], ["blob", 0, sha(bytes)]);
		assert.equal(await space.count({ type: "ImagePart", fields: { session } }), 0);
		const path = fileOf(dir, session, "b1", "picture-01", "plain");
		assert.ok((await readFile(path)).equals(bytes), "the file holds the JPEG as sent");
		assert.equal((await stat(path)).mode & 0o777, 0o600);
		assert.equal(await imageData(space, image), bytes.toString("base64"));
		// sent again under its ID: one picture, the same file
		assert.equal((await addImage(space, TTL, { session, blockId: "b1", imageId: "picture-01", name: "sky.jpg", bytes, by: "x" })).again, true);
		// damaged, or another picture's bytes: missing, never served
		const other = jpeg(800, 600);
		await writeFile(path, other);
		assert.equal(await imageData(space, image), null);
		await writeFile(path, bytes);
		assert.equal(await removeImage(space, session, "b1", "picture-01"), true);
		assert.deepEqual(readdirSync(dir), [], "no file and no folder left");
	});
});

test("pictures written into the space before keep being read from there when files are on", async () => {
	const { space } = stack, bytes = jpeg(900, 600);
	const { image } = await withDir(async () => { process.env.FORUM_BLOB_DIR = ""; return addImage(space, TTL, { session: "blob-old", blockId: "b1", imageId: "picture-02", name: "old.jpg", bytes, by: "x" }); });
	assert.equal(image.store, undefined);
	assert.ok(image.parts > 0);
	await withDir(async () => { assert.equal(await imageData(space, image), bytes.toString("base64")); });
	await removeImage(space, "blob-old", "b1", "picture-02");
});

test("in an encrypted room the file is sealed: it holds nothing of the JPEG, opens only to its own picture and key", async () => {
	await withDir(async (dir) => {
		const { space } = stack, bytes = jpeg(1000, 700, { fill: 20_000 }), session = "blob-sealed";
		const { image } = await addImage(space, TTL, { session, blockId: "b2", imageId: "picture-03", name: "secret.jpg", bytes, by: "x" });
		const file = await readFile(fileOf(dir, session, "b2", "picture-03", "sealed"));
		assert.equal(file.subarray(0, 3).toString(), "FB1");
		assert.equal(file.indexOf(bytes.subarray(0, 64)), -1, "no run of the JPEG's bytes in the file");
		assert.equal(file.indexOf(bytes.subarray(bytes.length - 64)), -1);
		assert.equal(await imageData(space, image), bytes.toString("base64"));
		// the sealed file of another picture in its place does not open as this one
		await addImage(space, TTL, { session, blockId: "b2", imageId: "picture-04", name: "other.jpg", bytes, by: "x" });
		await writeFile(fileOf(dir, session, "b2", "picture-03", "sealed"), await readFile(fileOf(dir, session, "b2", "picture-04", "sealed")));
		assert.equal(await imageData(space, image), null, "the additional data names the picture");
		for (const id of ["picture-03", "picture-04"]) await removeImage(space, session, "b2", id);
	}, { FORUM_TEST_ENCRYPT: "1" });
});

test("the sweep: a plain file beside a sealed entry goes at once, a file no entry names after the grace, a temporary file too; nothing when the space cannot be read", { skip: process.env.FORUM_TEST_ENCRYPT === "1" ? "the test mode seals every room" : false }, async () => {
	await withDir(async (dir) => {
		const { space } = stack, bytes = jpeg(800, 600), session = "blob-sweep";
		const { image } = await addImage(space, TTL, { session, blockId: "b3", imageId: "picture-05", name: "kept.jpg", bytes, by: "x" });
		const kept = fileOf(dir, session, "b3", "picture-05", "plain");
		// files nobody names: a fresh one and one past the grace (72 h), and a temporary file left by a cut-off write
		const fresh = fileOf(dir, session, "b3", "picture-06", "plain"), stale = fileOf(dir, session, "b3", "picture-07", "plain"), tmp = `${fileOf(dir, session, "b3", "picture-08", "plain")}.tmp-0011aabbccdd`;
		for (const p of [fresh, stale, tmp]) await writeFile(p, bytes);
		const past = new Date(Date.now() - 73 * 3600_000);
		for (const p of [stale, tmp]) await utimes(p, past, past);
		const first = await sweepBlobs(space);
		assert.deepEqual(first.removed.map((x) => x.split("/").pop()).sort(), ["picture-07.plain", "picture-08.plain.tmp-0011aabbccdd"]);
		assert.ok((await readFile(kept)).equals(bytes) && (await readFile(fresh)).equals(bytes));
		// the space cannot be read: nothing is removed, the error is the caller's
		// (no way past the proxy to the raw space: its symbol answers nothing)
		const broken = new Proxy(space, { get: (t, k) => (k === "readAll" ? async () => { throw new Error("space gone"); } : typeof k === "symbol" ? undefined : Reflect.get(t, k)) }) as SpaceLike;
		await utimes(fresh, past, past);
		await assert.rejects(sweepBlobs(broken), /space gone/);
		assert.ok((await readFile(fresh)).equals(bytes));
		// the entry sealed (as sealRoom leaves it), its plain file still there: removed at once
		const raw = (await space.readAll({ type: "TaskImage", fields: { session, imageId: "picture-05" } }))[0]!;
		await space.cancel(raw.id);
		await space.write({ type: "TaskImage", fields: { session, blockId: "b3", imageId: "picture-05", ts: image.ts, _sealed: "v1.x.y" } as never }, null, TTL);
		const second = await sweepBlobs(space);
		assert.deepEqual(second.removed.map((x) => x.split("/").pop()).sort(), ["picture-05.plain", "picture-06.plain"]);
		assert.deepEqual(readdirSync(dir), [], "the empty folders go with them");
		assert.equal(blobDir(), dir);
	});
});

test("a room encrypted between putBlob and writing TaskImage seals the file and drops the plain one; a missing file is omitted from imageRecord and healed on retry", { skip: process.env.FORUM_TEST_ENCRYPT === "1" ? "the test mode seals every room" : false }, async () => {
	await withDir(async (dir) => {
		const { space } = stack, bytes = jpeg(1000, 700, { fill: 24_000 }), session = "blob-race-encrypt";
		const key = randomBytes(32);
		// flip the room to encrypted right after putBlob wrote the plain file, before TaskImage reaches the space
		const raced = new Proxy(space, {
			get(t, k) {
				if (k === "write") return async (...a: Parameters<SpaceLike["write"]>) => {
					if (a[0].type === "TaskImage") {
						await t.write({ type: "RoomCrypt", fields: { session, check: roomCheck(session, key), by: "test", ts: Date.now() } as never }, null, TTL);
						holdRoomKey(session, key);
					}
					return t.write(...a);
				};
				const v = Reflect.get(t, k) as unknown;
				return typeof v === "function" ? v.bind(t) : v;
			},
		});
		try {
			const { image } = await addImage(raced, TTL, { session, blockId: "b1", imageId: "picture-race", name: "race.jpg", bytes, by: "x" });
			await assert.rejects(readFile(fileOf(dir, session, "b1", "picture-race", "plain")), /ENOENT/, "no plain file stays");
			assert.equal((await readFile(fileOf(dir, session, "b1", "picture-race", "sealed"))).subarray(0, 3).toString(), "FB1");
			assert.deepEqual((await sweepBlobs(space)).removed, [], "the sweep removes nothing");
			assert.equal(await imageData(space, image), bytes.toString("base64"));
			await removeImage(space, session, "b1", "picture-race");
		} finally { holdRoomKey(session, null); }

		// hub: removeImage and addImage serialize per room, FORUM_BLOB_MAX_MIB caps across rooms, and imageRecord checks files
		const hub = new ForumHub(space);
		try {
			const r1 = "blob-hub-1", r2 = "blob-hub-2";
			const { blockId: b1 } = await hub.createTask(r1, { brief: "Check the pictures of room one in the hub." });
			const { blockId: b2 } = await hub.createTask(r2, { brief: "Check the pictures of room two in the hub." });
			const big = jpeg(1200, 900, { fill: 360_000 });
			await hub.addImage(r1, b1, { imageId: "picture-same", name: "one.jpg", bytes: big, by: "x" });
			// remove and re-add under the same ID at once: the re-added picture keeps its file
			await Promise.all([
				hub.removeImage(r1, b1, "picture-same", "x"),
				hub.addImage(r1, b1, { imageId: "picture-same", name: "two.jpg", bytes: big, by: "x" }),
			]);
			assert.ok((await hub.imageBytes(r1, b1, "picture-same"))?.equals(big), "the re-added picture's file is intact");
			// a damaged or missing file counts as missing in imageRecord too, and a retry with the original bytes heals it
			await unlink(fileOf(dir, r1, b1, "picture-same", "plain"));
			assert.deepEqual((await hub.imageRecord(r1, b1)).images, []);
			assert.equal((await hub.addImage(r1, b1, { imageId: "picture-same", name: "two.jpg", bytes: big, by: "x" })).again, true);
			assert.equal((await hub.imageRecord(r1, b1)).images.length, 1);
			// FORUM_BLOB_MAX_MIB = 1 MiB across rooms at the same moment: one existing (~360 kB) + two concurrent (~360 kB each) -> only one fits
			const third = await Promise.allSettled([
				hub.addImage(r1, b1, { imageId: "picture-cap-a", name: "a.jpg", bytes: big, by: "x" }),
				hub.addImage(r2, b2, { imageId: "picture-cap-b", name: "b.jpg", bytes: big, by: "x" }),
			]);
			assert.deepEqual(third.map((x) => x.status).sort(), ["fulfilled", "rejected"]);
			await hub.removeImage(r1, b1, "picture-same", "x");
			// removing frees room immediately without waiting for the cache minute
			const { blockId: b3 } = await hub.createTask("blob-hub-3", { brief: "Check that removing frees room at once." });
			await hub.addImage("blob-hub-3", b3, { imageId: "picture-cap-c", name: "c.jpg", bytes: big, by: "x" });
		} finally { await hub.close(); }
	}, { FORUM_BLOB_MAX_MIB: "1" });
});
