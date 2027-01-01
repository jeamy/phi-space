// The comparison of everyone's belongings (scripts/belongings.ts): each kind of loss is found, what went by its date is none.
import "./test-env.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { FOREVER, PhiSpaces } from "phi-spaces";
import { BACKGROUND_CONTEXT as ctx } from "phi-spaces/context";
import { openSqliteHost } from "phi-spaces/store/sqlite";
import { compare, survey, type Entry } from "../scripts/belongings.ts";
import { ROOT } from "../server/env.ts";

const DAY = 86_400_000, T0 = 1_800_000_000_000;
const e = (type: string, fields: Record<string, unknown>, ...types: string[]): Entry => ({ type, types: [type, ...types], fields });
const thing = (itemId: string, proto: string, location: string, more: Record<string, unknown> = {}) => e("Item", { itemId, proto, name: proto, location, x: -1, y: -1, ...more });
const own = { accountId: "a", owner: "ca", ownerName: "Anna" }, rect = { room: "markt", x: 1, y: 1, w: 2, h: 2 };
/** Anna with something of every kind, Ben to trade with; both clocks run at the pace of the real one and began at 0. */
const world = (): Entry[] => [
	e("WorldClock", { realAnchorMs: T0, worldAnchorMs: 0, rate: 1, decayAnchorMs: 0, decayRate: 1, paused: false }),
	e("Room", { roomId: "markt" }), e("Room", { roomId: "in-hut", building: { buildId: "hut", accountId: "a" } }),
	e("Account", { accountId: "a", name: "Anna", guest: false, admin: false, perms: ["Builder"] }), e("Character", { charId: "ca", accountId: "a", name: "Anna", room: "markt" }),
	e("Account", { accountId: "b", name: "Ben", guest: false, admin: false }), e("Character", { charId: "cb", accountId: "b", name: "Ben", room: "markt" }),
	thing("i-pack", "muenze", "ca"), thing("i-chest", "brot", "hut"), thing("i-floor", "stein", "in-hut"), thing("i-cow", "rind", "pen"),
	thing("i-boat", "ruderboot", "ca"), thing("i-bill", "wechsel", "i-boat"), thing("i-billed", "muenze", "i-bill"),
	thing("i-listed", "kaese", "market", { listing: "l", seller: "ca" }), thing("i-wage", "muenze", "care"), thing("i-pledge", "perle", "loan"), thing("i-est", "tuch", "est"), thing("i-freight", "wolle", "fr"),
	thing("i-cart", "salz", "cart"), thing("i-order", "muenze", "so"), thing("i-tool", "axt", "ca", { wear: 9 }), thing("i-meat", "huehnchen", "ca", { turns: true, turnsAtMs: 3 * DAY }), thing("i-ground", "tang", "markt"),
	e("Stack", { key: "k", location: "hut", ids: ["s1", "s2", "s3"], type: "Shell", types: ["Shell", "Item"], thing: { proto: "muschel", name: "Muschel" } }),
	e("Building", { buildId: "hut", plan: "huette", name: "Hütte", ...own, ...rect, untilWorldMs: 40 * DAY }),
	e("Building", { buildId: "pen", plan: "gehege", name: "Gehege", ...own, ...rect, untilWorldMs: 40 * DAY, herd: { kind: "rind", goods: 3.5, fedUntilWorldMs: 5 * DAY, atWorldMs: 0, bred: 0 } }),
	e("Site", { buildId: "site", plan: "huette", name: "Hütte", ...own, ...rect, needs: [{ proto: "stein", have: 4, count: 9 }], work: 3, untilWorldMs: 9 * DAY }),
	e("Bed", { bedId: "bed", ...own, ...rect, plants: [{ sort: "moehre", stage: 1 }, { sort: "nelke", stage: 2, variety: { id: "v" } }], untilWorldMs: 9 * DAY }),
	e("Field", { fieldId: "field", ...own, ...rect, crop: "hafer", yields: [{ proto: "hafer", count: 12 }], seeds: 4, work: 6, untilWorldMs: 9 * DAY }),
	e("NatureNote", { accountId: "a", page: "tulpe", text: "am Steg", at: 1 }),
	e("Tree", { treeId: "tree", ...own, ...rect, sort: "apfel", stage: 2, ripe: true }),
	e("Estate", { estateId: "est", accountId: "a", name: "Hütte", room: "markt", untilWorldMs: 9 * DAY }), e("Freight", { freightId: "fr", accountId: "a", room: "markt", untilWorldMs: 9 * DAY }), e("Cart", { cartId: "cart", accountId: "a" }),
	e("Loan", { loanId: "loan", accountId: "a", room: "markt", owed: 10, untilWorldMs: 9 * DAY }), e("SiteOrder", { orderId: "so", buildId: "site", siteName: "Hütte", proto: "", pay: 1, left: 1 }),
	e("Care", { careId: "care", accountId: "a", ownerName: "Anna", workerAccount: "b", room: "markt", pay: 1, left: 1, what: "Beete", untilWorldMs: 9 * DAY }),
	e("Listing", { listingId: "l", seller: "ca", itemName: "kaese", price: 5, room: "markt", expiresWorldMs: 7 * DAY }), e("Wanted", { wantedId: "w", buyer: "ca", protoName: "Ziege", price: 5, room: "markt", expiresWorldMs: 7 * DAY }),
	e("MillLoad", { loadId: "ml", charId: "ca", count: 5, to: "mehl", room: "markt", untilWorldMs: 7 * DAY }), e("ShipDebt", { charId: "ca", coins: 2 }),
	e("Settlement", { settlementId: "s", name: "Hafen", founder: "ca", members: [{ accountId: "b", rank: "siedler" }] }), e("Variety", { varietyId: "v", name: "Annas Stolz", color: "#fff", breeder: "ca" }),
	e("Deed", { accountId: "a", kind: "beet", points: 7 }), e("ParkCare", { accountId: "a", room: "markt", points: 2 }), e("Contribution", { charId: "ca", beaconId: "f", pieces: 30 }),
	e("Credential", { key: "anna", name: "Anna", accountId: "a", state: "active", hash: "h", salt: "s" }),
];
const side = (entries: Entry[], days = 0) => survey([{ file: "x", at: T0 + days * DAY, entries }]);
const lostOf = (after: Entry[], days = 0) => compare(side(world()), side(after, days));
/** The world with the entry whose id field is `id` changed, or taken away. */
function change(id: string, fields: Record<string, unknown> | null): Entry[] {
	const w = world(), i = w.findIndex((x) => Object.values(x.fields)[0] === id && x.type !== "Room" || x.type === id);
	assert.ok(i >= 0, id);
	if (fields) w[i] = { ...w[i]!, fields: { ...w[i]!.fields, ...fields } }; else w.splice(i, 1);
	return w;
}

test("nothing changed: nobody lost anything, and nothing is left out of the comparison", () => {
	assert.deepEqual(lostOf(world()), []);
	const s = side(world());
	assert.deepEqual([s.unknown, [...s.stray]], [[], []]);
	assert.equal(s.owners.get("a")!.things.size, 19, "everything but the seaweed on the ground, wherever it lies");
	assert.deepEqual(side([...world(), e("Purse", { accountId: "a", coins: 9 })]).unknown, ["Purse"], "a kind of entry it does not know is named");
});

test("every single thing and holding that goes is found, with its owner", () => {
	const things = world().filter((x) => x.fields.itemId && x.fields.itemId !== "i-ground").map((x) => String(x.fields.itemId));
	for (const id of [...things, "hut", "pen", "site", "bed", "field", "tree", "est", "fr", "cart", "loan", "so", "care", "l", "w", "ml", "s", "v", "Deed", "ParkCare", "Contribution", "Credential", "Stack", "NatureNote", "a"]) {
		const f = lostOf(change(id, null)).find((x) => x.accountId === "a");
		assert.ok(f?.lost.length, `${id} went unnoticed`);
	}
	assert.deepEqual(lostOf(change("ShipDebt", null)), [], "a debt that is gone is no loss");
});

test("what gets worse is found: fields, terms, prices, reputation", () => {
	const worse: Array<[string, Record<string, unknown>, RegExp]> = [
		["hut", { untilWorldMs: 30 * DAY }, /term/], ["hut", { w: 1 }, /cells/], ["hut", { accountId: "b" }, /is gone/], ["pen", { herd: null }, /herd/],
		["pen", { herd: { kind: "rind", goods: 1, fedUntilWorldMs: 5 * DAY } }, /waiting yields 1, was 3/],
		["bed", { plants: [{ stage: 3 }, { stage: 2, variety: { id: "v" } }] }, /living plants 1, was 2/], ["field", { crop: null }, /crop/], ["tree", { ripe: undefined }, /ripe crop/], ["site", { work: 1 }, /work 1, was 3/],
		["l", { price: 4 }, /price/], ["l", { expiresWorldMs: DAY }, /term/], ["loan", { owed: 11 }, /owed 11, was 10/], ["care", { left: 0 }, /left/], ["Deed", { points: 6 }, /reputation: beet 6, was 7/],
		["i-tool", { wear: 3 }, /more worn: 3 uses left, was 9/], ["i-meat", { turnsAtMs: DAY }, /sooner/], ["Stack", { ids: ["s1"] }, /2× Muschel \(3 before, 1 after\)/], ["ShipDebt", { coins: 3 }, /coins 3, was 2/],
		["i-pack", { location: "cb" }, /now with Ben/], ["i-chest", { location: "nowhere" }, /out of reach/], ["i-cow", { proto: "schaf" }, /turned into something else/], ["a", { perms: [] }, /Builder 0, was 1/], ["Credential", { hash: "x" }, /hash is another/], ["NatureNote", { text: "" }, /the note on tulpe.*text/],
	];
	for (const [id, fields, says] of worse) assert.match(lostOf(change(id, fields)).filter((x) => x.accountId === "a").flatMap((x) => x.lost).join("\n"), says, `${id} ${JSON.stringify(fields)}`);
});

test("what went by its date is no loss, before its date it is; a thing in another store or on the way is still owned", () => {
	const after = change("i-meat", null);
	assert.match(lostOf(after, 1)[0]!.lost[0]!, /1× huehnchen/);
	assert.deepEqual(lostOf(after, 4).map((f) => [f.lost, f.due]), [[[], ["1× huehnchen (past its date)"]]]);
	const lapsed = world().filter((x) => x.fields.estateId !== "est" && x.fields.itemId !== "i-est");
	assert.deepEqual(lostOf(lapsed, 10).map((f) => [f.lost, f.due.length]), [[[], 2]]);
	assert.ok(lostOf(lapsed, 1)[0]!.lost.length >= 2);
	const guest = [e("Character", { charId: "cg", accountId: "g", name: "Gast", guest: true }), thing("i-guest", "stein", "cg")];
	assert.deepEqual(compare(side([...world(), ...guest]), side(world())).map((f) => [f.name, f.lost, f.due.length]), [["Gast", [], 1]], "a guest whose account had ended");
	// Anna crosses: her figure and her account are in the order, her pack still lies at her figure
	const w = world(), ch = w.find((x) => x.type === "Character")!, acc = w.find((x) => x.type === "Account")!;
	const crossing = [...w.filter((x) => x !== ch && x !== acc), e("Handover", { charId: "ca", character: ch.fields, account: acc.fields })];
	assert.deepEqual(lostOf(crossing), []);
	const [west, east] = [w.filter((_, i) => i % 2), w.filter((_, i) => !(i % 2))];
	assert.deepEqual(compare(side(w), survey([{ file: "w", at: T0, entries: west }, { file: "e", at: T0, entries: east }])), []);
});

test("one id in two regions: a figure's new stock takes nothing from who bought the old; a pack on its way counts once", () => {
	// the loader gives a figure its stock under fixed ids, also when the thing of that id was sold long ago and lives elsewhere
	const gesa = [e("Account", { accountId: "g", name: "Gesa", npc: true }), e("Character", { charId: "npc-gesa", accountId: "g", name: "Gesa", room: "markt" })];
	const store = (file: string, entries: Entry[]) => ({ file, at: T0, entries });
	const west = [...world(), thing("npc-gesa-hund-1", "hund", "ca"), thing("npc-gesa-muenze-1", "muenze", "i-bill")], stock = [thing("npc-gesa-hund-1", "hund", "npc-gesa"), thing("npc-gesa-muenze-1", "muenze", "npc-gesa")];
	const before = survey([store("west", west), store("ost", gesa)]);
	for (const after of [[store("west", west), store("ost", [...gesa, ...stock])], [store("ost", [...gesa, ...stock]), store("west", west)]]) {
		const s = survey(after);
		assert.deepEqual(compare(before, s).map((f) => [f.name, f.lost, f.gained.length]), [["Gesa", [], 2]]);
		assert.equal(s.owners.get("a")!.things.size, before.owners.get("a")!.things.size);
	}
	// sold for good: gone from her, though the figure has one of the same id
	const sold = compare(before, survey([store("west", west.filter((x) => x.fields.itemId !== "npc-gesa-hund-1")), store("ost", [...gesa, ...stock])])).find((f) => f.accountId === "a")!;
	assert.match(sold.lost.join(), /^1× hund \(1 before, 0 after\): 1 was at ca, now with Gesa$/);
	// a crossing writes there first and takes here after: both have it for a moment
	const halfway = survey([store("west", world()), store("ost", [thing("i-pack", "muenze", "ca"), thing("i-billed", "muenze", "i-bill")])]);
	assert.equal(halfway.owners.get("a")!.things.size, 19);
	assert.deepEqual([compare(halfway, side(world())), compare(side(world()), halfway)], [[], []]);
});

test("the command: reads real store files and packed ones without changing them, and says it by its exit code", { timeout: 120_000 }, async () => {
	const dir = mkdtempSync(join(tmpdir(), "belongings-test-"));
	try {
		const make = async (name: string, entries: Entry[]) => {
			mkdirSync(join(dir, name));
			const file = join(dir, name, "world-west.sqlite"), host = await openSqliteHost(file), s = new PhiSpaces(host, ctx);
			for (const x of entries) await s.write({ type: x.type, types: x.types.slice(1), fields: x.fields as never }, null, FOREVER);
			await s.write({ type: "Item", fields: { itemId: "draft", proto: "x", name: "x", location: "ca" } as never }, (await s.createTransaction(60_000)).id, FOREVER); // never committed
			await host.close(ctx);
			return file;
		};
		// JSON knows no `undefined`: what a store cannot hold is left out here as well
		const plain = (es: Entry[]) => JSON.parse(JSON.stringify(es)) as Entry[];
		const items = (es: Entry[]) => plain(es).map((x) => (x.fields.itemId ? { ...x, types: [x.type, "Item"] } : x));
		const before = await make("before", items(world())), less = await make("less", items(change("i-pack", null)));
		await make("empty", []);
		const run = (...args: string[]) => { const r = spawnSync(process.execPath, ["--no-warnings", "--experimental-strip-types", join(ROOT, "scripts/belongings.ts"), ...args], { encoding: "utf8" }); return { code: r.status, out: r.stdout + r.stderr }; };
		const bytes = readFileSync(before);
		symlinkSync(dir, join(dir, "before", "round")); // a link that leads in a circle is not followed
		const same = run(join(dir, "before"), before);
		assert.equal(same.code, 0, same.out);
		assert.match(same.out, /2 accounts compared with 19 things .* Nobody lost anything/);
		mkdirSync(join(dir, "packed"));
		writeFileSync(join(dir, "packed", "world-west.sqlite.gz"), gzipSync(readFileSync(less)));
		const lost = run(before, join(dir, "packed"));
		assert.equal(lost.code, 1, lost.out);
		assert.match(lost.out, /LOST Anna \(a\)\n\s+- 1× muenze \(4 before, 3 after\): 1 was at ca, gone/);
		assert.equal((JSON.parse(run(before, less, "--json").out) as { lost: number }).lost, 1);
		for (const bad of [[before], [before, join(dir, "none")], [join(dir, "empty"), before], [before, less, "--what"]]) assert.equal(run(...bad).code, 2, bad.join(" "));
		assert.ok(bytes.equals(readFileSync(before)), "the file is as it was");
	} finally { rmSync(dir, { recursive: true, force: true }); }
});
