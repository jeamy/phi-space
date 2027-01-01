// The welcome (server/engine/commands/welcome.ts): a newcomer is asked, heard in another region, accompanied; a first hut gets bread and salt.
import "./test-env.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { FOREVER } from "phi-spaces";
import type { ServerFrame } from "../server/gateway.ts";
import { resolvePrototype, spawn } from "../server/engine/prototypes.ts";
import { welcomeTick } from "../server/engine/commands/welcome.ts";
import { worldNowOf } from "../server/engine/clock.ts";
import { loadWorld } from "../server/engine/world.ts";
import type { MeView, WelcomeView } from "../shared/frames.ts";
import { eventually, Player, startServer } from "./stack.ts";

const w = await loadWorld();
async function does(p: Player, line: string, text: string): Promise<string> {
	const from = p.frames.length;
	p.send(line);
	return ((await p.until((f) => f.t === "msg" && f.m.text.includes(text), 30_000, from)) as Extract<ServerFrame, { t: "msg" }>).m.text;
}
const api = async <T>(url: string, p: Player, path: string) => (await (await fetch(`${url}/api/${path}`, { headers: { cookie: p.cookie } })).json()) as T;
const join = async (url: string, name: string) => { const p = new Player(url); assert.equal((await p.post("/api/register", { name, password: "geheim-123" })).status, 200); const me = (await p.play()).me; return { p, me }; };

test("a newcomer is asked once, heard, accompanied and helped; a first hut is greeted", { timeout: 300_000 }, async () => {
	const srv = await startServer();
	try {
		const s = srv.stack.space, a = await join(srv.url, "Neue"), b = await join(srv.url, "Helfer"), see = (p: Player) => api<WelcomeView>(srv.url, p, "willkommen");
		assert.equal((await see(a.p)).fresh, true);
		await does(a.p, "willkommen ja", "Schön, dass du da bist");
		assert.deepEqual([(await see(a.p)).fresh, (await see(a.p)).wants], [false, true]);
		const heard = b.p.frames.length;
		await does(b.p, "willkommen begleite", "Danke!");
		await welcomeTick(s, w, []);
		await b.p.until((f) => f.t === "msg" && f.m.text.includes("Neue ist neu auf den Inseln"), 20_000, heard);
		assert.deepEqual((await see(b.p)).waiting, ["Neue"]);
		const told = a.p.frames.length;
		await does(b.p, "willkommen nimm neue", "Du begleitest jetzt Neue");
		await welcomeTick(s, w, []);
		await a.p.until((f) => f.t === "msg" && f.m.text.includes("Helfer begleitet dich"), 20_000, told);
		const ask = b.p.frames.length;
		await does(a.p, "willkommen hilf Wo finde ich Salz?", "Deine Frage ist unterwegs");
		await welcomeTick(s, w, []);
		await b.p.until((f) => f.t === "msg" && f.m.text.includes("„Wo finde ich Salz?“"), 20_000, ask);
		assert.equal((await see(a.p)).helper, "Helfer");
		const at = (await s.readAll({ type: "Character", fields: { charId: b.me.charId } }))[0]!.fields, acc = (await s.readAll({ type: "Character", fields: { charId: a.me.charId } }))[0]!.fields;
		await s.write({ type: "Building", fields: { buildId: "h-w", plan: "huette", name: "Hütte", room: at.room!, x: Number(at.x) + 1, y: at.y!, w: 2, h: 2, owner: a.me.charId, ownerName: "Neue", accountId: acc.accountId!, beaconId: "", builtAt: await worldNowOf(s), condition: 100, conditionAt: await worldNowOf(s), slots: 20 } }, null, FOREVER);
		for (let i = 0; i < 2; i++) await welcomeTick(s, w, []);
		const chest = (proto: string) => s.count({ type: "Item", fields: { location: "h-w", proto } });
		assert.deepEqual([await chest("brot"), await chest("salz")], [1, 1], "once");
		await does(b.p, "begrüße", "1 Brot und 1 Salz");
		for (const proto of ["brot", "salz"]) await spawn(s, null, w, (await eventually(() => resolvePrototype(s, proto), 10_000, proto))!, { location: b.me.charId, x: -1, y: -1 });
		await does(b.p, "begrüße", "bringt Neue Brot und Salz");
		assert.deepEqual([await chest("brot"), await chest("salz")], [2, 2]);
		await does(b.p, "begrüße", "schon Brot und Salz gebracht");
		const rep = async () => (await api<MeView>(srv.url, b.p, "ich")).points;
		assert.deepEqual(await rep(), [{ label: "Neue willkommen geheißen", n: 8 }]);
		// the newcomer ends it: the companion hears, and no tick brings it back
		const over = b.p.frames.length;
		await does(a.p, "willkommen nein", "ab jetzt gehst du allein weiter");
		for (let i = 0; i < 2; i++) await welcomeTick(s, w, []);
		await b.p.until((f) => f.t === "msg" && f.m.text.includes("Neue schaut sich jetzt allein weiter um"), 20_000, over);
		assert.deepEqual([(await see(a.p)).helper, (await see(a.p)).wants, (await see(b.p)).charges, (await see(b.p)).waiting], [undefined, false, [], []]);
		// on again: found again, taken on again, no second reputation
		await does(a.p, "willkommen ja", "Schön, dass du da bist");
		assert.deepEqual((await see(b.p)).waiting, ["Neue"]);
		await does(b.p, "willkommen nimm neue", "Du begleitest jetzt Neue");
		await welcomeTick(s, w, []);
		assert.equal((await see(a.p)).helper, "Helfer");
		assert.deepEqual(await rep(), [{ label: "Neue willkommen geheißen", n: 8 }]);
		// the companion stops: the wish stands again
		await does(b.p, "willkommen ruhe", "Du begleitest jetzt keine Neuen mehr");
		await welcomeTick(s, w, []);
		assert.deepEqual([(await see(a.p)).helper, (await see(a.p)).wants, (await see(a.p)).companions, (await see(b.p)).offers], [undefined, true, 0, false]);
	} finally { await srv.close(); }
});
