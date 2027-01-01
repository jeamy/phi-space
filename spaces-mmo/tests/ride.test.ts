// Riding (server/engine/commands/ride.ts): the horse is the same thing afterwards, others see the rider, and the page's pace is one the gateways let through.
import "./test-env.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import type { ServerFrame } from "../server/gateway.ts";
import { resolvePrototype, spawn } from "../server/engine/prototypes.ts";
import { loadWorld } from "../server/engine/world.ts";
import { RIDE_MS, WALK_MS } from "../client/walk.ts";
import { eventually, Player, startServer } from "./stack.ts";

const w = await loadWorld();
test("on a horse and off again: seen by others, quicker, out of the pack and back as the same one", { timeout: 200_000 }, async () => {
	assert.ok(RIDE_MS < WALK_MS && RIDE_MS >= 100, "the gateways refill a step every 100 ms");
	const srv = await startServer();
	try {
		const s = srv.stack.space, p = new Player(srv.url), q = new Player(srv.url);
		for (const [x, name] of [[p, "Ole"], [q, "Ida"]] as const) assert.equal((await x.post("/api/register", { name, password: "geheim-123" })).status, 200);
		const me = (await p.play()).me.charId; await q.play();
		const does = async (line: string, text: string) => { const from = p.frames.length; p.send(line); await p.until((f) => f.t === "msg" && (f as Extract<ServerFrame, { t: "msg" }>).m.text.includes(text), 30_000, from); };
		const horses = async () => (await s.readAll({ type: "Item", fields: { location: me, proto: "pferd" } })).map((e) => e.fields.itemId);
		await does("reite", "kein Pferd bei dir");
		await spawn(s, null, w, (await eventually(() => resolvePrototype(s, "pferd"), 10_000, "pferd"))!, { location: me, x: -1, y: -1 });
		const had = await horses(), from = q.frames.length;
		await does("reite", "Ole steigt aufs Pferd");
		assert.deepEqual(await horses(), []);
		await q.until((f) => f.t === "char" && f.c.charId === me && f.c.rides === true, 10_000, from);
		await does("setzen", "Steig erst vom Pferd");
		const down = q.frames.length;
		await does("absteigen", "steigt vom Pferd");
		assert.deepEqual(await horses(), had);
		await q.until((f) => f.t === "char" && f.c.charId === me && !f.c.rides, 10_000, down);
	} finally { await srv.close(); }
});
