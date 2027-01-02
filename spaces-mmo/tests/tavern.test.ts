// World 88: a round in the tavern (server/engine/commands/tavern.ts): stood, taken one each, thanked once a guest and day, the rest taken back.
import "./test-env.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { FOREVER } from "phi-spaces";
import type { ServerFrame } from "../server/gateway.ts";
import { resolvePrototype, spawn } from "../server/engine/prototypes.ts";
import { loadWorld } from "../server/engine/world.ts";
import { eventually, Player, startServer } from "./stack.ts";

const w = await loadWorld();
test("a round is stood beside a tavern, everybody takes one portion, a guest with an account gives the host a point, the rest goes back", { timeout: 200_000 }, async () => {
	const srv = await startServer();
	try {
		const s = srv.stack.space, host = new Player(srv.url), friend = new Player(srv.url);
		for (const [p, name] of [[host, "Wirtin"], [friend, "Gast"]] as const) assert.equal((await p.post("/api/register", { name, password: "geheim-123" })).status, 200);
		const me = (await host.play()).me.charId; await friend.play();
		const does = async (p: Player, line: string, text: string) => { const from = p.frames.length; p.send(line); const f = await p.until((x) => x.t === "msg" && (x as Extract<ServerFrame, { t: "msg" }>).m.text.includes(text), 30_000, from); return (f as Extract<ServerFrame, { t: "msg" }>).m.text; };
		const c = (await s.readAll({ type: "Character", fields: { charId: me } }))[0]!.fields, carried = async (proto: string) => s.count({ type: "Item", fields: { location: me, proto } });
		const points = async () => Number((await s.readAll({ type: "Deed", fields: { accountId: c.accountId!, kind: "schenke" } }))[0]?.fields.points ?? 0);
		await does(host, "runde 2 bier", "hier steht keine");
		for (const e of await s.readAll({ type: "Character", fields: { room: c.room! } })) if (e.fields.name === "Gast") { const t = (await s.take({ type: "Character", id: e.id }, 5_000))!; await s.write({ type: "Character", fields: { ...t.fields, x: Number(c.x) + 1, y: c.y! } as never }, null, FOREVER); }
		await s.write({ type: "Building", fields: { buildId: "pub", plan: "schenke", name: "Schenke", room: c.room!, x: Number(c.x), y: Number(c.y) + 1, w: 3, h: 2, owner: "npc-x", ownerName: "Dorf", accountId: "npc-x", beaconId: "feuer-bucht", points: 0, by: {}, untilWorldMs: FOREVER, builtAt: 0 } as never }, null, FOREVER);
		for (const proto of ["bier", "bier", "bier", "bier", "stein"]) await spawn(s, null, w, (await eventually(() => resolvePrototype(s, proto), 10_000, proto))!, { location: me, x: -1, y: -1 });
		await does(host, "runde", "nichts bereit");
		await does(host, "runde 1 stein", "kann man nicht ausgeben");
		await does(host, "runde 9 bier", "Du hast nur 4× Bier");
		await does(host, "runde 4 bier", "gibt eine Runde aus: 4× Bier");
		assert.equal(await carried("bier"), 0);
		await does(friend, "prost", "nimmt Bier und prostet Wirtin zu");
		assert.equal(await points(), 1);
		await does(friend, "prost", "du hattest deine schon");
		await does(host, "prost", "prostet allen zu");
		assert.equal(await points(), 1, "one's own portion gives nothing");
		await does(host, "runde", "2× Bier von Wirtin");
		await does(host, "runde zurück", "2× Bier");
		assert.equal(await carried("bier"), 2);
		// another round the same day: the friend may take, and is thanked for once only
		await does(host, "runde bier", "1× Bier");
		await does(friend, "prost bier", "prostet Wirtin zu");
		assert.deepEqual([await points(), await s.count({ type: "Round" })], [1, 0], "used up, it is gone");
	} finally { await srv.close(); }
});
