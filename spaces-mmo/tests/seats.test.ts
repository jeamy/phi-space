// World 82: sitting in the open (server/engine/commands/seats.ts) and the list of what one has stored (stores.ts), which both servers show alike.
import "./test-env.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { FOREVER } from "phi-spaces";
import type { ServerFrame } from "../server/gateway.ts";
import { resolvePrototype, spawn } from "../server/engine/prototypes.ts";
import { loadWorld } from "../server/engine/world.ts";
import { SEATS, seatAt } from "../shared/seats.ts";
import type { StoresView } from "../shared/frames.ts";
import { eventually, Player, startServer } from "./stack.ts";

const w = await loadWorld();
test("a seat is found under the figure, in its middle", () => {
	for (const k of Object.keys(SEATS)) assert.ok(w.building!.plans.some((p) => p.key === k), k);
	const o = { kind: "building", plan: "strandliege", x: 4, y: 6, w: 2, h: 4 };
	assert.deepEqual(seatAt({ x: 5, y: 9 }, [o]), { pose: "lie", x: 4.5, y: 7.5, turn: 0 });
	assert.equal(seatAt({ x: 6, y: 9 }, [o]), null);
	assert.equal(seatAt({ x: 4, y: 6 }, [{ ...o, plan: "huette" }]), null);
});

test("the kind one names is sat on, a step gets up; the stores list every chest with its things", { timeout: 200_000 }, async () => {
	const srv = await startServer();
	try {
		const s = srv.stack.space, p = new Player(srv.url);
		assert.equal((await p.post("/api/register", { name: "Ole", password: "geheim-123" })).status, 200);
		const me = (await p.play()).me.charId, at = async () => (await s.readAll({ type: "Character", fields: { charId: me } }))[0]!.fields;
		const does = async (line: string, text: string) => { const from = p.frames.length; p.send(line); await p.until((f) => f.t === "msg" && (f as Extract<ServerFrame, { t: "msg" }>).m.text.includes(text), 30_000, from); };
		const c = await at(), x = Number(c.x), y = Number(c.y);
		const house = (buildId: string, plan: string, bx: number, by: number) => s.write({ type: "Building", fields: { buildId, plan, name: plan, room: c.room!, x: bx, y: by, w: 1, h: 1, owner: me, ownerName: "Ole", accountId: c.accountId!, beaconId: "", points: 0, by: {}, untilWorldMs: 9e15, builtAt: 0 } as never }, null, FOREVER);
		await does("setzen", "nichts zum Sitzen");
		await house("a-chair", "gartensessel", x, y + 1); await house("b-lounger", "strandliege", x, y - 1); await house("hut", "huette", x + 9, y);
		await does("setzen liege", "legt sich auf die Strandliege");
		assert.deepEqual([(await at()).x, (await at()).y], [x, y - 1]);
		await does("setzen", "schon bequem");
		await does("drehe liege", "Gedreht"); await does("drehe liege", "Gedreht");
		assert.equal((await s.readAll({ type: "Building", fields: { buildId: "b-lounger" } }))[0]!.fields.turn, 2);
		for (const proto of ["moehre", "moehre", "brot"]) await spawn(s, null, w, (await eventually(() => resolvePrototype(s, proto), 10_000, proto))!, { location: "hut", x: -1, y: -1 });
		const got = (await (await fetch(`${srv.url}/api/lager`, { headers: { cookie: p.cookie } })).json()) as StoresView;
		assert.deepEqual(got.places.map((q) => [q.id, q.things]), [["hut", [{ name: "Brot", icon: "/assets/leuchtfeuer/items/brot.png", n: 1 }, { name: "Möhre", icon: "/assets/leuchtfeuer/items/moehre.png", n: 2 }]]]);
	} finally { await srv.close(); }
});
