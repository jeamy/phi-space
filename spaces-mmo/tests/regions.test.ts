// The regions of Leuchtfeuer (server/engine/regions.ts) and the handover of a character between two region spaces
// (server/engine/handover.ts), against two spaces of their own.
import "./test-env.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { FOREVER, NO_WAIT, serveSpace, SpaceService, startService, StaticIdentity, type SpaceLike } from "phi-spaces";
import { BACKGROUND_CONTEXT as ctx } from "phi-spaces/context";
import { openOwnMemoryHost } from "phi-spaces/store/host";
import { loadWorld } from "../server/engine/world.ts";
import { checkRegions, regionOfRoom, regionsOf, regionWorld } from "../server/engine/regions.ts";
import { arrive, deliver, FIGURE_STATES, handOff, type HandoverFields } from "../server/engine/handover.ts";
import { connectSpace, parseTarget } from "../server/space.ts";
import { WORLD_LOCK, actorToken, type CharacterFields } from "../server/model.ts";
import type { CommandCtx } from "../server/engine/context.ts";

const world = await loadWorld("leuchtfeuer");

test("every island in exactly one region, each region starts in a bay of its own, and only ferries cross between them", () => {
	checkRegions(world);
	const regions = regionsOf(world);
	assert.ok(regions.length >= 4, `${regions.length} regions`);
	const parts = regions.map((g) => regionWorld(world, g.regionId));
	assert.deepEqual(parts.flatMap((p) => p.rooms.map((r) => r.roomId)).sort(), world.rooms.map((r) => r.roomId).sort(), "every room in one region");
	for (const p of parts) {
		assert.ok(p.rooms.some((r) => r.roomId === p.start), `${p.region} starts in one of its rooms`);
		assert.ok(p.beacons.some((b) => b.covers.includes(p.start)), `${p.region}: a fire keeps its start clear`);
		assert.ok(world.npcs.some((n) => n.script === "huter" && p.beacons.some((b) => b.beaconId === n.beacon && b.covers.includes(p.start))), `${p.region}: a keeper of the start's fire`);
		assert.ok(p.market.rooms.length >= 1, `${p.region} has a market`);
		for (const b of p.beacons) for (const room of b.covers) assert.equal(regionOfRoom(world, room), p.region, `${b.beaconId} covers ${room} of its own region`);
		for (const e of p.exits) if (regionOfRoom(world, e.destination) !== p.region) assert.match(e.exitId, /-faehre-/, `${e.exitId}: only a ferry leaves the region`);
	}
});

const serve = async (sock: string) => {
	const host = openOwnMemoryHost(), stop = await startService(host, ctx, { watchDebounceMs: 10 });
	// limits as the game's space process sets them (space-host.ts): loading a world is many calls at once
	const server = await serveSpace(new SpaceService({ host, ctx, identity: new StaticIdentity({ p: { principal: { peerId: "p" }, roles: ["member"] } }), wakeOnCommit: true, maxCallsPerWindow: 50_000, maxPendingPerPrincipal: 4096, maxPendingPerPeer: 4096 }), { listen: parseTarget(sock), connection: () => ({ peerId: "p" }) });
	const conn = connectSpace(sock);
	// As in space-host.ts: arrivals pin the coordinate frame while growth needs the exclusive world lock.
	await conn.space.write({ type: WORLD_LOCK.type, fields: { ...WORLD_LOCK.fields } }, null, FOREVER);
	return { space: conn.space, async close() { conn.close(); await server.close(); await stop(); } };
};

test("a character crosses to another region with its pack, its boat's cargo, the coins of its bills and account, exactly once, and a repeated delivery changes nothing", async () => {
	const a = await serve(`unix:/tmp/mmo-region-a-${process.pid}.sock`), b = await serve(`unix:/tmp/mmo-region-b-${process.pid}.sock`);
	const west = regionWorld(world, "west"), nord = regionWorld(world, "nord");
	const halt = new AbortController();
	try {
		const ch: CharacterFields = { charId: "c-1", accountId: "a-1", name: "Kai", room: "klippenkopf", x: 12, y: 1, skin: 0, guest: false };
		await a.space.write({ type: "Account", fields: { accountId: "a-1", name: "Kai", guest: false, admin: false, createdAt: 1, touchedAt: 1 } }, null, FOREVER);
		await a.space.write({ type: "Character", fields: ch as never }, null, FOREVER);
		await a.space.write(actorToken("c-1"), null, FOREVER);
		await a.space.write({ type: "Spot", fields: { room: "klippenkopf", x: 12, y: 1, charId: "c-1", name: "Kai" } }, null, FOREVER);
		// a full pack: it does not fit one transaction of the limit (a commit of 196608 bytes)
		const pack = Array.from({ length: 300 }, (_, i) => `m-${i}`);
		for (const itemId of pack) await a.space.write({ type: "Coin", types: ["Item"], fields: { itemId, proto: "muenze", name: "Münze", location: "c-1", x: -1, y: -1, note: "x".repeat(600) } }, null, FOREVER);
		// a sailing boat with three things in its hatch (fishing.ts `luke`): they lie in the boat and go along
		await a.space.write({ type: "Item", fields: { itemId: "boot-1", proto: "segelboot", name: "Segelboot", location: "c-1", x: -1, y: -1 } }, null, FOREVER);
		const cargo = ["fisch-1", "fisch-2", "fisch-3"];
		for (const itemId of cargo) await a.space.write({ type: "Item", fields: { itemId, proto: "fisch", name: "Fisch", location: "boot-1", x: -1, y: -1 } }, null, FOREVER);
		// a bill of exchange in the pack and one in the hatch (shop.ts `wechsel`): their coins lie at them and go along
		const backing = ["w1-m1", "w1-m2", "w2-m1"];
		await a.space.write({ type: "Item", fields: { itemId: "wechsel-1", proto: "wechsel", name: "Wechsel über 2 Münzen", location: "c-1", x: -1, y: -1 } }, null, FOREVER);
		await a.space.write({ type: "Item", fields: { itemId: "wechsel-2", proto: "wechsel", name: "Wechsel über 1 Münze", location: "boot-1", x: -1, y: -1 } }, null, FOREVER);
		for (const itemId of backing) await a.space.write({ type: "Coin", types: ["Item"], fields: { itemId, proto: "muenze", name: "Münze", location: itemId.startsWith("w1") ? "wechsel-1" : "wechsel-2", x: -1, y: -1 } }, null, FOREVER);
		// another worker got as far as B with one thing and died: it is not written twice
		await b.space.write({ type: "Coin", types: ["Item"], fields: { itemId: "m-7", proto: "muenze", name: "Münze", location: "c-1", x: -1, y: -1 } }, null, FOREVER);
		// the figure's own state (handover.ts FIGURE_STATES) goes along; B's older one of an earlier visit is replaced
		const states = FIGURE_STATES.map((type, i) => ({ type, fields: (type === "Rested" ? { charId: "c-1", left: 3 } : { charId: "c-1", untilWorldMs: 1_000_000 + i }) as Record<string, string | number> }));
		for (const st of states) await a.space.write({ type: st.type, fields: st.fields }, null, FOREVER);
		await b.space.write({ type: "Sated", fields: { charId: "c-1", untilWorldMs: 5 } }, null, FOREVER);
		const room = nord.rooms.find((r) => r.roomId === "moewenfels-strand")!;
		await b.space.write({ type: "Room", fields: { roomId: room.roomId, name: room.name, desc: "", ground: room.ground, spawn: room.spawn } }, null, FOREVER);
		// step 1 in a command's transaction of A
		const txn = (await a.space.createTransaction(10_000)).id;
		await handOff({ space: a.space, txn, world: west, actor: ch, account: null, msgLeaseMs: 60_000, cache: {} } satisfies CommandCtx, "west", "nord", { room: "moewenfels-strand", x: 12, y: 14 });
		await a.space.commit(txn);
		assert.equal((await a.space.readAll({ type: "Character" })).length, 0, "in neither region now");
		assert.equal((await a.space.readAll({ type: "Item" })).length, 309, "the pack waits, it goes after the handover");
		const [h] = await a.space.readAll({ type: "Handover" });
		// a delivery that got as far as B before its worker died: the next one finds the character there and writes nothing twice
		assert.equal(await arrive(b.space, nord, h!.fields as unknown as HandoverFields), true);
		const regions = new Map<string, SpaceLike>([["nord", b.space]]);
		const running = deliver(a.space, regions, west, halt.signal);
		// done when the old token is gone: that is the last step (the Handover is out of sight while a worker holds it)
		for (let i = 0; i < 200 && (await a.space.readIfExists(actorToken("c-1"), NO_WAIT)); i++) await new Promise((r) => setTimeout(r, 50));
		assert.equal((await a.space.readAll({ type: "Handover" })).length, 0, "delivered");
		assert.equal(await a.space.readIfExists(actorToken("c-1"), NO_WAIT), null, "the old token is gone");
		const there = await b.space.readAll({ type: "Character" });
		assert.equal(there.length, 1);
		assert.equal(there[0]!.fields.room, "moewenfels-strand");
		assert.deepEqual((await b.space.readAll({ type: "Item" })).map((e) => String(e.fields.itemId)).sort(), [...pack, "boot-1", ...cargo, "wechsel-1", "wechsel-2", ...backing].sort(), "the whole pack, each thing once");
		assert.ok((await b.space.readAll({ type: "Item", fields: { proto: "muenze" } })).every((e) => e.types.join() === "Coin,Item"), "with its types");
		assert.deepEqual((await b.space.readAll({ type: "Item", fields: { location: "boot-1" } })).map((e) => String(e.fields.itemId)).sort(), [...cargo, "wechsel-2"].sort(), "the cargo still in its boat");
		for (const [bill, n] of [["wechsel-1", 2], ["wechsel-2", 1]] as const) assert.equal(await b.space.count({ type: "Item", fields: { location: bill } }), n, `${bill} still worth its coins`);
		assert.equal((await a.space.readAll({ type: "Item" })).length, 0);
		assert.equal((await b.space.readAll({ type: "Account" })).length, 1);
		assert.ok(await b.space.readIfExists(actorToken("c-1"), NO_WAIT), "a token in B");
		assert.equal((await b.space.readAll({ type: "Spot", fields: { charId: "c-1" } })).length, 1, "a cell in B");
		for (const st of states) {
			assert.deepEqual((await b.space.readAll({ type: st.type, fields: { charId: "c-1" } })).map((e) => e.fields), [st.fields], `${st.type} went along`);
			assert.equal(await a.space.count({ type: st.type }), 0, `no ${st.type} left in A`);
		}
		halt.abort();
		await running;
	} finally { halt.abort(); await a.close(); await b.close(); }
});

test("the tide brings more where more people are: with nine on the island a tide washes up four things, without them one", async () => {
	const { loadIntoSpace } = await import("../server/engine/loader.ts");
	const { floodTick } = await import("../server/engine/fire.ts");
	const s = await serve(`unix:/tmp/mmo-flood-${process.pid}.sock`);
	try {
		await s.space.write({ type: "Lock", fields: { name: "world" } }, null, FOREVER);
		const one = { ...world, flood: { ...world.flood, rooms: world.flood.rooms.filter((f) => f.room === "graue-bucht") } };
		await loadIntoSpace(s.space, one);
		const lying = async () => s.space.count({ type: "Item", fields: { location: "graue-bucht", flotsam: true } });
		await floodTick(s.space, one, 60_000);
		assert.equal(await lying(), 1, "nobody online: one piece");
		for (let i = 0; i < 9; i++) {
			await s.space.write({ type: "Character", fields: { charId: `c-${i}`, accountId: `a-${i}`, name: `P${i}`, room: "klippenpfad", x: 5, y: 9, skin: 0, guest: true } }, null, FOREVER);
			await s.space.write({ type: "Session", fields: { sessionId: `s-${i}`, charId: `c-${i}`, accountId: `a-${i}` } }, null, 60_000);
			// one or two people are no "three": still one piece per tide
			if (i === 0) { await floodTick(s.space, one, 60_000); assert.equal(await lying(), 2, "one person: one piece more, as without anyone"); }
		}
		await floodTick(s.space, one, 60_000);
		assert.equal(await lying(), 2 + 4, "nine people on the Graue Insel: three more may lie there, four come at once");
	} finally { await s.close(); }
});
