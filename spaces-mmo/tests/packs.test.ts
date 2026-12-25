import "./test-env.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { packObjs, unpackObjs } from "../shared/packs.ts";
import { PROTOCOL, type ObjView, type ServerFrame } from "../shared/frames.ts";
import { resolvePrototype, spawn } from "../server/engine/prototypes.ts";
import { loadWorld } from "../server/engine/world.ts";
import { eventually, Player, startServer } from "./stack.ts";

const item = (id: string, name: string, location: string) => ({ id, kind: "item", name, location, x: -1, y: -1 }) as ObjView;

test("like things outside the room are written once and come apart again as they were; the room's stay", () => {
	const objs = [item("a", "Kohl", "me"), item("b", "Kohl", "me"), item("c", "Möhre", "me"), item("d", "Kohl", "room"), item("e", "Kohl", "room"), item("f", "Kohl", "chest"), item("g", "Kohl", "me")];
	const packed = packObjs(objs, "room");
	assert.deepEqual(packed.map((o) => [o.id, o.more]), [["a", ["b", "g"]], ["c", undefined], ["d", undefined], ["e", undefined], ["f", undefined]]);
	const back = unpackObjs(packed);
	assert.deepEqual([...back].sort((x, y) => x.id.localeCompare(y.id)), objs);
	assert.deepEqual(unpackObjs(objs), objs);
});

test("the web process gathers a pack for a page that asks, and sends it whole to one that does not", async () => {
	const srv = await startServer();
	try {
		const p = new Player(srv.url);
		await p.post("/api/guest");
		const me = (await p.play()).me.charId;
		const space = srv.stack.space, world = await loadWorld();
		const proto = (await eventually(() => resolvePrototype(space, "treibholz"), 10_000, "the prototypes"))!;
		for (let i = 0; i < 5; i++) await spawn(space, null, world, proto, { location: me, x: -1, y: -1 });
		const carried = (objs: Array<{ kind: string; location: string }>) => objs.filter((o) => o.kind === "item" && o.location === me);
		await p.leave();
		const whole = await eventually(async () => { const hello = await p.play(); if (carried(hello.objs).length === 5) return hello; await p.leave(); return null; }, 10_000, "the pack");
		await p.leave();
		const ws = new WebSocket(srv.url.replace(/^http/, "ws") + `/ws?v=${PROTOCOL}&packs=1`, { headers: { cookie: p.cookie } } as never);
		const packed = await new Promise<Extract<ServerFrame, { t: "hello" }>>((ok, fail) => { ws.onmessage = (e) => { const f = JSON.parse(String(e.data)) as ServerFrame; if (f.t === "hello") ok(f); }; ws.onerror = () => fail(new Error("no socket")); });
		ws.close();
		assert.equal(carried(packed.objs).length, 1);
		const ids = (objs: Array<{ id: string }>) => carried(objs as never).map((o) => (o as unknown as { id: string }).id).sort();
		assert.deepEqual(ids(unpackObjs(packed.objs)), ids(whole.objs));
		assert.equal(carried(unpackObjs(packed.objs)).length, 5);
	} finally { await srv.close(); }
});
