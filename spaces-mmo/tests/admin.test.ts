// The operator's window (client/AdminPanel.tsx, server/settings.ts): only an admin reads and changes the settings; a
// saved value comes from the space, a reset goes back to the .env or the default; every process follows without a
// restart; the model choice switches model calls off and names the allowed models.
import { test } from "node:test";
import assert from "node:assert/strict";
import { FOREVER } from "phi-spaces";
import { eventually, Player, startServer, startStack } from "./stack.ts";
import type { ServerFrame } from "../server/gateway.ts";

process.env.SPACES_MMO_SETTINGS_MS = "200"; // the processes look at the settings this often (tests: at once)

async function player(url: string, name: string, token?: string): Promise<{ p: Player; me: string }> {
	const p = new Player(url);
	assert.equal((await p.post("/api/register", { name, password: "geheim-123", ...(token ? { setupToken: token } : {}) })).status, 200);
	return { p, me: (await p.play()).me.charId };
}
const settings = async (p: Player, body?: unknown) => {
	const r = await fetch(p.base + "/api/admin/settings", body === undefined ? { headers: { cookie: p.cookie } } : { method: "POST", headers: { "content-type": "application/json", "x-mmo": "1", cookie: p.cookie }, body: JSON.stringify(body) });
	return { status: r.status, body: await r.json() as any };
};
const field = (s: any, key: string) => s.fields.find((f: any) => f.key === key);

test("the window: only an admin; a saved value comes from the space, a reset goes back; values out of range are refused", async () => {
	const srv = await startServer({ accountOptions: { setupToken: "t" } });
	try {
		const admin = await player(srv.url, "Betreiberin", "t"), other = await player(srv.url, "Spielerin");
		assert.equal((await settings(other.p)).status, 403);
		assert.equal((await settings(other.p, { values: { "llm.perMin": 3 } })).status, 403);
		const before = (await settings(admin.p)).body;
		assert.deepEqual([field(before, "llm.perMin").value, field(before, "llm.perMin").source], [20, "default"]);
		assert.equal(field(before, "cmd.burst").source, "env", "tests/test-env.ts sets it");
		const saved = await settings(admin.p, { values: { "llm.perMin": 7 } });
		assert.equal(saved.status, 200);
		assert.deepEqual([field(saved.body, "llm.perMin").value, field(saved.body, "llm.perMin").source], [7, "space"]);
		assert.equal((await srv.stack.space.readAll({ type: "Setting", fields: { key: "llm.perMin" } })).length, 1, "kept in the space");
		assert.equal((await settings(admin.p, { values: { "llm.perMin": 100_000 } })).status, 400);
		assert.equal((await settings(admin.p, { values: { "keine.einstellung": 1 } })).status, 400);
		const reset = (await settings(admin.p, { values: { "llm.perMin": null } })).body;
		assert.deepEqual([field(reset, "llm.perMin").value, field(reset, "llm.perMin").source], [20, "default"]);
		await admin.p.leave(); await other.p.leave();
	} finally { await srv.close(); }
});

test("a saved limit holds at once, without a restart: two typed commands at once, the third is refused", async () => {
	const srv = await startServer({ accountOptions: { setupToken: "t" } });
	try {
		const admin = await player(srv.url, "Drossel", "t");
		assert.equal((await settings(admin.p, { values: { "cmd.burst": 2, "cmd.perSec": 1 } })).status, 200);
		const b = await player(srv.url, "Vieltipper"); // a new page: its account starts with the new burst
		const from = b.p.frames.length;
		for (let i = 1; i <= 4; i++) b.p.send(`say ${i}`);
		await b.p.until((f) => f.t === "msg" && f.m.kind === "error" && /Zu viele Befehle/.test(f.m.text), 10_000, from);
		await new Promise((r) => setTimeout(r, 600));
		const said = b.p.frames.slice(from).filter((f) => f.t === "msg" && (f as Extract<ServerFrame, { t: "msg" }>).m.kind === "say").length;
		assert.ok(said >= 2 && said <= 3, `two at once (and what refilled meanwhile), not four: ${said}`);
		await admin.p.leave(); await b.p.leave();
	} finally { await srv.close(); }
});

test("the models: the model process publishes what it can use; the admin allows them or switches model calls off", async () => {
	const stack = await startStack({ worldEnv: { SPACES_MMO_LLM: "1", SPACES_MMO_LLM_MODULE: "tests/fake-llm.ts", SPACES_MMO_SETTINGS_MS: "200" } });
	const srv = await startServer({ stack, accountOptions: { setupToken: "t" } });
	try {
		await stack.modelProcess();
		const admin = await player(srv.url, "Modellwahl", "t");
		const m = await eventually(async () => { const s = (await settings(admin.p)).body; return s.models.published ? s.models : null; }, 10_000, "the models published");
		assert.equal(m.enabled, true);
		assert.deepEqual(m.available.map((x: any) => x.label), ["scripted/scripted"]);
		assert.deepEqual([m.allowed, m.model, m.custom], [["scripted/scripted"], "scripted/scripted", false]);
		assert.equal((await settings(admin.p, { models: { on: true, allowed: ["nirgends/kein-modell"], model: null } })).status, 400);
		assert.equal((await settings(admin.p, { models: { on: true, allowed: [], model: null } })).status, 400);
		// switched off: a sentence the rules miss is not translated, and says why
		const off = (await settings(admin.p, { models: { on: false, allowed: ["scripted/scripted"], model: "scripted/scripted" } })).body;
		assert.deepEqual([off.models.on, off.models.custom], [false, true]);
		await new Promise((r) => setTimeout(r, 400)); // the model process reads the settings again
		const from = admin.p.frames.length;
		admin.p.send("zeig mir doch bitte alles");
		await admin.p.until((f) => f.t === "msg" && /nicht übersetzen/.test(f.m.text), 15_000, from);
		// the window says why: the problem with what to do, and the refusal the model process noted
		const why = (await settings(admin.p)).body.status;
		assert.ok(why.some((r: any) => r.problems.some((p: any) => /im Fenster ausgeschaltet/.test(p.text) && /Haken/.test(p.fix))), JSON.stringify(why));
		assert.match(why.map((r: any) => r.last?.text ?? "").join(" "), /im Fenster ausgeschaltet/);
		assert.equal((await settings(admin.p, { models: null })).body.models.custom, false, "Standard: the default choice again");
		assert.deepEqual((await settings(admin.p)).body.status.flatMap((r: any) => r.problems), [], "nothing in the way with the default choice");
		await admin.p.leave();
	} finally { await srv.close(); await stack.close(); }
});

test("subadmins: the first admin makes and unmakes them, they have an admin's rights but this one; the first stays admin", { timeout: 120_000 }, async () => {
	const srv = await startServer({ accountOptions: { setupToken: "t" } });
	const admins = async (p: Player, body?: unknown) => {
		const r = await fetch(p.base + "/api/admin/admins", body === undefined ? { headers: { cookie: p.cookie } } : { method: "POST", headers: { "content-type": "application/json", "x-mmo": "1", cookie: p.cookie }, body: JSON.stringify(body) });
		return { status: r.status, body: await r.json() as any };
	};
	try {
		// older than the first admin: who is first goes by who was made an admin by whom, not by the age of the account
		const third = await player(srv.url, "Dritte"), first = await player(srv.url, "Chefin", "t"), sub = await player(srv.url, "Helfer");
		const may = async (p: Player, name: string) => { const from = p.frames.length; p.send(`perm ${name} = Player`); const f = await p.until((x) => x.t === "msg" && (x.m.kind === "error" || /ist jetzt Player/.test(x.m.text)), 10_000, from); return (f as Extract<ServerFrame, { t: "msg" }>).m.kind !== "error"; };
		const guest = new Player(srv.url); await guest.post("/api/guest");
		assert.deepEqual((await admins(first.p)).body, { mayChange: true, admins: [{ name: "Chefin", first: true }], players: [{ name: "Dritte" }, { name: "Helfer" }] }, "to choose from: the registered players, no guest and no figure of the game");
		assert.deepEqual([(await admins(sub.p)).status, (await admins(sub.p, { name: "Helfer", admin: true })).status, await may(sub.p, "Dritte")], [403, 403, false], "a player neither sees nor makes admins");
		assert.equal((await fetch(srv.url + "/api/admin/admins")).status, 403);

		// made one, by the name it shows, however it is written
		assert.equal((await sub.p.post("/api/alias", { alias: "Ahilfe" })).status, 200);
		assert.deepEqual((await admins(first.p)).body.players, [{ name: "Helfer", alias: "Ahilfe" }, { name: "Dritte" }], "by the name they show");
		const made = await admins(first.p, { name: " ahilfe ", admin: true });
		assert.deepEqual([made.status, made.body.admins], [200, [{ name: "Chefin", first: true }, { name: "Helfer", alias: "Ahilfe", first: false }]]);
		assert.deepEqual(made.body.players, [{ name: "Dritte" }], "who is one is not offered again");
		await sub.p.until((f) => f.t === "msg" && /Du bist jetzt Subadmin/.test(f.m.text), 10_000);
		assert.equal((await sub.p.me()).account.admin, true);
		assert.deepEqual([(await settings(sub.p)).status, await may(sub.p, "Dritte")], [200, true], "an admin's rights on the page and in the world");
		assert.deepEqual([(await admins(sub.p)).status, (await admins(sub.p)).body.mayChange, (await admins(sub.p)).body.players], [200, false, undefined]);
		for (const body of [{ name: "Dritte", admin: true }, { name: "Chefin", admin: false }, { name: "Helfer", admin: false }]) assert.equal((await admins(sub.p, body)).status, 403, `a subadmin: ${JSON.stringify(body)}`);

		// the first admin stays one; nonsense is refused
		assert.equal((await admins(first.p, { name: "Chefin", admin: false })).status, 409);
		assert.equal((await admins(first.p, { name: "Niemand", admin: true })).status, 404);
		for (const body of [{ name: "Dritte" }, { name: "", admin: true }, { name: 5, admin: true }, { name: "Dritte", admin: "ja" }]) assert.equal((await admins(first.p, body)).status, 400, JSON.stringify(body));
		assert.equal((await fetch(srv.url + "/api/admin/admins", { method: "POST", headers: { "content-type": "application/json", cookie: first.p.cookie }, body: JSON.stringify({ name: "Dritte", admin: true }) })).status, 403, "without the header another site cannot set");

		// the operator's token makes a subadmin where there is a first admin already
		assert.equal((await third.p.post("/api/login", { name: "Dritte", password: "geheim-123", setupToken: "t" })).status, 200);
		assert.deepEqual((await admins(first.p)).body.admins.map((a: any) => [a.name, a.first]), [["Chefin", true], ["Dritte", false], ["Helfer", false]]);
		assert.equal((await admins(third.p)).body.mayChange, false);

		// the first admin on a ferry between two regions, its account in the order that carries it: it is the first all the same
		const acc = (await srv.stack.space.take({ type: "Account", fields: { name: "Chefin" } }, 5_000))!;
		await srv.stack.space.write({ type: "Handover", fields: { handoverId: "h-test", charId: "c-none", from: "a", to: "nowhere", character: {}, account: acc.fields, at: 0 } as never }, null, FOREVER);
		assert.deepEqual((await admins(third.p)).body.admins.map((x: any) => [x.name, x.first]), [["Chefin", true], ["Dritte", false], ["Helfer", false]]);
		await srv.stack.space.take({ type: "Handover", fields: { handoverId: "h-test" } }, 5_000);
		await srv.stack.space.write({ type: "Account", fields: acc.fields }, null, FOREVER);

		// taken back: at once, on the page and in the world, with the session and the socket still open
		assert.equal((await admins(first.p, { name: "Helfer", admin: false })).status, 200);
		await sub.p.until((f) => f.t === "msg" && /Du bist kein Subadmin mehr/.test(f.m.text), 10_000);
		assert.deepEqual([(await settings(sub.p)).status, (await admins(sub.p)).status, await may(sub.p, "Dritte"), (await sub.p.me()).account.admin], [403, 403, false, false]);
		assert.equal((await admins(first.p, { name: "Dritte", admin: false })).status, 200);
		assert.deepEqual((await admins(first.p, { name: "Dritte", admin: false })).body.admins, [{ name: "Chefin", first: true }], "again: nothing changes");
		assert.equal((await srv.stack.space.readAll({ type: "Account", fields: { name: "Helfer" } }))[0]!.fields.adminBy, undefined);
		await Promise.all([first.p.leave(), sub.p.leave(), third.p.leave()]);
	} finally { await srv.close(); }
});
