// As many animals are seen in a house as live in it: the numbers the gateway tells (server/gateway.ts #view) and the models (props3d.ts, fish3d.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import * as t from "three";
import { FOREVER } from "phi-spaces";
import { buildingGeometry } from "../client/props3d.ts";
import { pondFish } from "../client/fish3d.ts";
import type { ServerFrame } from "../shared/frames.ts";
import { Player, startServer } from "./stack.ts";

test("a pen, a coop and a pond show each animal, a young one smaller", () => {
	const faces = (plan: string, herd: string | undefined, n?: number, young?: number) => buildingGeometry(t, plan, 2, plan === "gehege" ? 2 : 1, 0x9a7a4a, 0, herd, n, young).getAttribute("position").count;
	for (const [plan, herd, most] of [["gehege", "schaf", 4], ["gehege", "pferd", 4], ["gehege", "gans", 4], ["gehege", "kaninchen", 4], ["huehnerstall", "huhn", 6]] as const) {
		const none = faces(plan, herd, 0), one = faces(plan, herd, 1) - none;
		assert.ok(one > 0, herd);
		for (let n = 2; n <= most; n++) assert.equal(faces(plan, herd, n) - none, n * one, `${n} × ${herd}`);
		assert.equal(faces(plan, herd, 2, 1) - none, 3 * one, `a young ${herd}`);
	}
	const pen = buildingGeometry(t, "gehege", 2, 2, 0x9a7a4a, 0, "pferd", 4); pen.computeBoundingBox();
	assert.ok(pen.boundingBox!.max.x <= 1.02 && pen.boundingBox!.min.x >= -1.02 && pen.boundingBox!.max.z <= 1.02 && pen.boundingBox!.min.z >= -1.02, "all inside the fence");
	for (const n of [0, 1, 3, 6]) assert.equal(pondFish(t, "forelle", 2, 2, 5, new t.MeshBasicMaterial(), n).group.children.length, n);
});

test("the page hears how many live in a house, and again when one comes or goes", { timeout: 120_000 }, async () => {
	const srv = await startServer();
	try {
		const s = srv.stack.space, p = new Player(srv.url);
		assert.equal((await p.post("/api/register", { name: "Hirtin", password: "geheim-123" })).status, 200);
		const me = (await p.play()).me.charId, c = (await s.readAll({ type: "Character", fields: { charId: me } }))[0]!.fields;
		const beast = (itemId: string, proto: string, location: string) => s.write({ type: "Item", fields: { itemId, name: proto, aliases: [], desc: "", location, x: -1, y: -1, glyph: { shape: "circle", color: "#fff" }, locks: "", proto } } as never, null, FOREVER);
		await beast("s-1", "schwein", "pen-1"); await beast("s-2", "schwein", "pen-1"); await beast("f-1", "ferkel", "pen-1"); await beast("x-1", "hund", "pen-1");
		await s.write({ type: "Building", fields: { buildId: "pen-1", plan: "gehege", name: "Gehege", room: c.room!, x: 3, y: 3, w: 4, h: 4, owner: me, ownerName: "Hirtin", accountId: c.accountId!, beaconId: "", points: 0, by: {}, untilWorldMs: 9e15, builtAt: 0, herd: { kind: "schwein", fedUntilWorldMs: 9e15, atWorldMs: 0, goods: 0, bred: 0 } } } as never, null, FOREVER);
		const seen = (n: number, young: number | undefined, from = 0) => p.until((f: ServerFrame) => f.t === "obj" && f.o.id === "pen-1" && f.o.herdCount === n && f.o.herdYoung === young, 15_000, from);
		await seen(2, 1);
		let from = p.frames.length;
		await beast("s-3", "schwein", "pen-1"); await seen(3, 1, from);
		from = p.frames.length;
		await s.take({ type: "Item", fields: { itemId: "f-1" } }, 5_000); await seen(3, undefined, from);
		// a new page is told so with its first look
		await p.leave();
		const again = await p.play();
		assert.equal(again.objs.find((o) => o.id === "pen-1")?.herdCount, 3);
		await p.leave();
	} finally { await srv.close(); }
});
