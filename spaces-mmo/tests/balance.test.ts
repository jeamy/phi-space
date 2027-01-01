// An island in balance (server/engine/commands/balance.ts): who serves nobody counts nothing, what stood counts as ever, and what an island lacks is worth more.
import "./test-env.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { FOREVER } from "phi-spaces";
import type { ServerFrame } from "../server/gateway.ts";
import { isNear, weighed } from "../server/engine/commands/balance.ts";
import { decayNowOf } from "../server/engine/clock.ts";
import { loadWorld } from "../server/engine/world.ts";
import type { IslandView, MeView } from "../shared/frames.ts";
import { lightFire, Player, startServer } from "./stack.ts";

const w = await loadWorld(), reach = w.epochs!.balance!.reach.vogelscheuche!;
const b = (buildId: string, x: number, o: object = {}) => ({ buildId, plan: "vogelscheuche", room: "r", x, y: 0, w: 1, h: 1, points: 1, builtAt: 5, ...o });
const counts = (buildings: ReturnType<typeof b>[], beds: number[]) => Object.fromEntries(weighed(w, buildings, beds.map((x) => ({ room: "r", x, y: 0, w: 2, h: 2 }))));

test("a scarecrow counts where it guards what none guards yet; what stood before counts in any case", () => {
	assert.deepEqual(counts([b("a", 0), b("b", 1)], []), { a: 1, b: 1 }, "old ones");
	assert.deepEqual(counts([b("a", 0, { near: true })], []), { a: 0 }, "a new one with no bed");
	assert.deepEqual(counts([b("a", 0, { near: true })], [reach]), { a: 1 });
	assert.deepEqual(counts([b("a", 0, { near: true })], [1 + reach]), { a: 0 }, "a step too far");
	assert.deepEqual(counts([b("a", 0, { near: true }), b("b", 4, { near: true, builtAt: 9 })], [1]), { a: 1, b: 0 }, "the older one guards it");
	assert.deepEqual(counts([b("a", 0, { near: true, builtAt: 1 }), b("b", 4, { builtAt: 9 })], [1]), { a: 0, b: 1 }, "one that counts as ever guards first");
	assert.deepEqual(counts([b("a", 0, { near: true }), b("b", 4, { near: true, builtAt: 9 })], [1, 6]), { a: 1, b: 1 }, "a second bed");
	assert.deepEqual(counts([b("a", 0, { plan: "huette", extra: 1 })], []), { a: 2 });
	assert.deepEqual([isNear(w, "vogelscheuche", "a-1"), isNear(w, "vogelscheuche", "npc-siedler-1"), isNear(w, "huette", "a-1")], [true, false, false]);
	for (const k of [...w.epochs!.balance!.wants, ...Object.keys(w.epochs!.balance!.reach)]) assert.ok(w.building!.plans.some((p) => p.key === k), k);
});

test("as a player: the island tells what it lacks, building it gives a point more, a scarecrow without a bed is told of", { timeout: 240_000 }, async () => {
	const srv = await startServer();
	try {
		const s = srv.stack.space, p = new Player(srv.url);
		assert.equal((await p.post("/api/register", { name: "Ole", password: "geheim-123" })).status, 200);
		const me = (await p.play()).me.charId;
		const does = async (line: string, text: string) => { const from = p.frames.length; p.send(line); return ((await p.until((f) => f.t === "msg" && f.m.text.includes(text), 30_000, from)) as Extract<ServerFrame, { t: "msg" }>).m.text; };
		const api = async <T>(path: string) => (await (await fetch(`${srv.url}/api/${path}`, { headers: { cookie: p.cookie } })).json()) as T;
		await lightFire(s, 600_000, "feuer-bucht");
		const before = await api<IslandView>("insel");
		assert.deepEqual([before.island, before.stage, before.points, before.next, before.lacks.map((l) => l.key)], ["Graue Insel", "Fischerdorf", 0, { stage: "Dorf", points: 15 }, ["regentonne", "vogelscheuche", "huehnerstall"]]);
		await does("epoche", "Graue Insel fehlt noch: Regentonne, Vogelscheuche, Hühnerstall. Wer so etwas baut");
		await does("bau vogelscheuche 16 12", "Hier bewacht sie kein Beet");
		// the site as good as done: the last piece of work finishes it
		const site = (await s.take({ type: "Site" }, 5_000))!, f = site.fields as Record<string, unknown>;
		await s.write({ type: "Site", fields: { ...f, needs: (f.needs as Array<{ count: number }>).map((n) => ({ ...n, have: n.count })), work: Number(f.workNeed) - 1 } as never }, null, FOREVER);
		p.send("move 15 12");
		await does("arbeite", "Genau das hat Graue Insel gefehlt: ein Punkt extra für die Insel und für Ole.");
		const crow = (await s.readAll({ type: "Building" }))[0]!.fields;
		assert.deepEqual([crow.near, crow.extra], [true, 1]);
		assert.deepEqual([(await api<IslandView>("insel")).points, (await api<IslandView>("insel")).lacks.map((l) => l.key)], [0, ["regentonne", "huehnerstall", "komposthaufen"]], "it guards nothing yet");
		await s.write({ type: "Bed", fields: { bedId: "b-1", room: crow.room!, x: Number(crow.x) + 1, y: crow.y!, w: 2, h: 2, points: 1, owner: me, ownerName: "Ole", accountId: crow.accountId!, beaconId: "", untilWorldMs: (await decayNowOf(s)) + 9e9, plants: [], sponsors: [], waterWorldMs: 0, tendedWorldMs: 0 } as never }, null, FOREVER);
		assert.equal((await api<IslandView>("insel")).points, 3, "with a bed it counts after all: the bed, the scarecrow and the point more");
		assert.deepEqual((await api<MeView>("ich")).points, [{ label: "Gebaut, was einer Insel fehlte", n: 1 }]);
	} finally { await srv.close(); }
});
