// Presents by post (server/engine/commands/post.ts): to someone in another region who is not playing, opened there, or back again.
import "./test-env.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { FOREVER, type SpaceLike } from "phi-spaces";
import type { ServerFrame } from "../server/gateway.ts";
import { postTick } from "../server/engine/commands/post.ts";
import { resolvePrototype, spawn } from "../server/engine/prototypes.ts";
import { loadWorld } from "../server/engine/world.ts";

import type { PostView } from "../shared/frames.ts";
import { sendLine, unpacked } from "../client/cellActions.ts";
import { eventually, Player, startRegions, startServer, startWeb } from "./stack.ts";

const w = await loadWorld(), DAY = 24 * 3600_000;
async function does(p: Player, line: string, text: string | RegExp, ms = 30_000): Promise<string> {
	const from = p.frames.length;
	p.send(line);
	return ((await p.until((f) => f.t === "msg" && (typeof text === "string" ? f.m.text.includes(text) : text.test(f.m.text)), ms, from)) as Extract<ServerFrame, { t: "msg" }>).m.text;
}
const give = async (s: SpaceLike, at: string, proto: string, n = 1) => { const p = (await eventually(() => resolvePrototype(s, proto), 10_000, proto))!; for (let i = 0; i < n; i++) await spawn(s, null, w, p, { location: at, x: -1, y: -1 }); };
const has = (s: SpaceLike, at: string, proto: string) => s.count({ type: "Item", fields: { location: at, proto } });
const post = async (url: string, p: Player) => (await (await fetch(`${url}/api/post`, { headers: { cookie: p.cookie } })).json()) as PostView;
const join = async (url: string, name: string) => { const p = new Player(url); assert.equal((await p.post("/api/register", { name, password: "geheim-123" })).status, 200); return { p, me: (await p.play()).me.charId }; };
assert.equal(sendLine(2, "Muschel", "Bert", " viele\nGrüße "), "schicke 2 Muschel an Bert: viele Grüße");
// what the post's page shows of an opened parcel, from the server's words
{
	const one = unpacked([], "Du packst das Päckchen von Anna aus: 3× Rote Farbe."), note = unpacked(one, "Dabei liegt ein Zettel von Anna: „Für dich, liebe Bert: „Hallo“!“");
	assert.deepEqual(one, [{ from: "Anna", what: "Rote Farbe", count: 3 }]);
	assert.deepEqual(note, [{ from: "Anna", what: "Rote Farbe", count: 3, words: "Für dich, liebe Bert: „Hallo“!" }]);
	assert.deepEqual(unpacked(note, "Du packst dein Päckchen an Bert wieder aus: 20× Muschel.")[1], { from: "Bert", what: "Muschel", count: 20, back: true });
	assert.equal(unpacked(note, "Du kommst herein."), note);
}

test("a present waits for its receiver, is opened once, comes back when nobody fetches it; a day is bounded; what spoils stands still", { timeout: 300_000 }, async () => {
	const srv = await startServer();
	try {
		const s = srv.stack.space, a = await join(srv.url, "Anna"), b = await join(srv.url, "Bert"), g = new Player(srv.url);
		await give(s, a.me, "setzforelle", 2); await give(s, a.me, "muschel", 30); await give(s, a.me, "ziegenfleisch", 1);
		await does(a.p, "schicke muschel an Niemand", "gibt es nicht");
		await does(a.p, "schicke muschel an Gesa", "gibt es nicht");
		await does(a.p, "schicke muschel an Anna", "Dir selbst");
		await does(a.p, "schicke 21 muschel an Bert", "1 bis 20");
		await does(a.p, "schicke 3 setzforelle an Bert", "nur 2");
		await does(a.p, "auspacken", "kein Päckchen");
		const from = b.p.frames.length;
		await does(a.p, "schicke 2 setzforelle an bert: Für deinen Teich: viel Freude!", "Dein Päckchen mit 2× Setzforelle ist unterwegs zu Bert");
		await b.p.until((f) => f.t === "msg" && f.m.text.includes("Ein Päckchen von Anna ist da!"), 20_000, from);
		assert.deepEqual([await has(s, a.me, "setzforelle"), await has(s, b.me, "setzforelle")], [0, 0]);
		const seen = await post(srv.url, b.p), mine = await post(srv.url, a.p);
		assert.deepEqual([seen.mine.map((x) => [x.from, x.what]), seen.left, seen.people], [[["Anna", undefined]], 5, ["Anna"]], "what it is, is a surprise");
		assert.deepEqual([mine.sent.map((x) => [x.to, x.what]), mine.left], [[["Bert", "2× Setzforelle"]], 4]);
		const text = await does(b.p, "auspacken", "Du packst");
		assert.match(text, /von Anna aus: 2× Setzforelle/);
		assert.deepEqual(unpacked([], text), [{ from: "Anna", what: "Setzforelle", count: 2 }], "the post's page reads it");
		await b.p.until((f) => f.t === "msg" && f.m.text.includes("„Für deinen Teich: viel Freude!“"), 10_000, from);
		assert.equal(await has(s, b.me, "setzforelle"), 2);
		await does(b.p, "auspacken", "kein Päckchen");
		// meat keeps in the parcel: no sweep finds it, and it has as long left afterwards
		const meat = async (at: string) => (await s.readAll({ type: "Item", fields: { location: at, proto: "ziegenfleisch" } }))[0]!.fields, before = Number((await meat(a.me)).turnsAtMs);
		await does(a.p, "schicke ziegenfleisch an Bert", "ist unterwegs");
		const pid = String((await s.readAll({ type: "Parcel" }))[0]!.fields.parcelId);
		assert.ok((await meat(pid)).turns === undefined && Number((await meat(pid)).turnsAtMs) < before);
		await does(b.p, "auspacken anna", "1× ");
		assert.ok((await meat(b.me)).turns === true && Math.abs(Number((await meat(b.me)).turnsAtMs) - before) < 120_000);
		// five a day; not fetched for two weeks it goes back, once, and stays there
		for (let i = 0; i < 3; i++) await does(a.p, "schicke alle muschel an Bert", "ist unterwegs").catch(() => assert.equal(i, 2));
		assert.equal((await post(srv.url, a.p)).left, 1);
		for (const e of await s.readAll({ type: "Parcel" })) { await s.take({ id: e.id }, 5_000); await s.write({ type: "Parcel", fields: { ...e.fields, at: Date.now() - 15 * DAY } } as never, null, FOREVER); }
		const n = a.p.frames.length;
		await postTick(s, w, []);
		await a.p.until((f) => f.t === "msg" && f.m.text.includes("Dein Päckchen an Bert ist zurück"), 20_000, n);
		await postTick(s, w, []);
		await does(b.p, "auspacken", "kein Päckchen");
		await does(a.p, "auspacken", "wieder aus: 20×");
		await does(a.p, "auspacken bert", "wieder aus: 10×");
		assert.equal(await has(s, a.me, "muschel"), 30, "nothing lost");
		assert.equal(await s.count({ type: "Parcel" }), 0);
		await does(a.p, "schicke muschel an Bert", "ist unterwegs");
		await does(a.p, "schicke muschel an Bert", "schon 5 Päckchen");
		assert.equal((await g.post("/api/guest", {})).status, 200);
		const guest = (await g.play()).me.charId;
		await give(s, guest, "muschel");
		await does(g, "schicke muschel an Bert", "Gäste");
	} finally { await srv.close(); }
});

test("to another region: the parcel follows its receiver, also while it is not playing", { timeout: 300_000 }, async () => {
	const r = await startRegions(), srv = await startWeb({ port: 0, space: "unix:/nowhere", accounts: r.accounts, regions: r.list });
	try {
		const a = await join(srv.url, "Anna"), b = await join(srv.url, "Bert"), regionOf = async (id: string) => { for (const i of r.ids) if (await r.space(i).count({ type: "Character", fields: { charId: id } })) return i; throw new Error(id); };
		const s = r.space(await regionOf(a.me)), far = r.ids.find((i) => r.space(i) !== s)!, t = r.space(far), home = r.space(await regionOf(b.me));
		await b.p.leave();
		// Bert stands in another region, away from the game
		const e = (await home.take({ type: "Character", fields: { charId: b.me } }, 10_000))!, acc = (await home.take({ type: "Account", fields: { accountId: e.fields.accountId } }, 10_000))!;
		const room = w.rooms.find((x) => (w.regions ?? []).find((g) => g.regionId === far)!.islands.includes(x.island ?? ""))!;
		await t.write({ type: "Account", fields: acc.fields } as never, null, FOREVER);
		await t.write({ type: "Character", fields: { ...e.fields, room: room.roomId, ...room.spawn } } as never, null, FOREVER);
		await give(s, a.me, "setzforelle", 1);
		await does(a.p, "schicke setzforelle an Bert: Hallo", "ist unterwegs zu Bert");
		await eventually(async () => (await t.count({ type: "Parcel", fields: { holder: b.me } })) === 1 && (await s.count({ type: "Parcel" })) === 0, 90_000, "the parcel in the other region");
		const pid = String((await t.readAll({ type: "Parcel" }))[0]!.fields.parcelId);
		assert.deepEqual([await has(t, pid, "setzforelle"), await s.count({ type: "Item", fields: { location: pid } })], [1, 0]);
		assert.deepEqual((await post(srv.url, a.p)).sent.map((x) => x.to), ["Bert"]);
		await eventually(async () => (await t.count({ type: "Notice", fields: { charId: b.me } })) > 0, 90_000, "Bert is told when he comes");
	} finally { await srv.close(); await r.close(); }
});
