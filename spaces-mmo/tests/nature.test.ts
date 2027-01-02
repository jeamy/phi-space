// The nature book, the soil that peas and beans feed, and the new term of what a stuck sweep left standing
// (docs/handel-plan-2026-12-29.en.md, plants and the nature book).
import "./test-env.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { FOREVER, PhiSpaces, openOwnMemoryHost, type SpaceLike } from "phi-spaces";
import { BACKGROUND_CONTEXT as ctx } from "phi-spaces/context";
import type { ServerFrame } from "../server/gateway.ts";
import { cropOf, soilFor } from "../server/engine/commands/field.ts";
import { natureView } from "../server/engine/commands/nature.ts";
import { decayNowOf } from "../server/engine/clock.ts";
import { FIGURE_STATES } from "../server/engine/handover.ts";
import { loadIntoSpace } from "../server/engine/loader.ts";
import { resolvePrototype, spawn } from "../server/engine/prototypes.ts";
import { loadWorld } from "../server/engine/world.ts";
import type { DeedFields, NatureBookFields } from "../server/model.ts";
import { WORLD_LOCK } from "../shared/model.ts";
import type { NatureView } from "../shared/frames.ts";
import { eventually, Player, startServer } from "./stack.ts";

const w = await loadWorld(), d = w.nature!;
async function does(p: Player, line: string, text: string | RegExp, ms = 30_000): Promise<string> {
	const from = p.frames.length;
	p.send(line);
	const f = await p.until((f) => f.t === "msg" && (typeof text === "string" ? f.m.text.includes(text) : text.test(f.m.text)), ms, from);
	return (f as Extract<ServerFrame, { t: "msg" }>).m.text;
}
const give = async (s: SpaceLike, at: string, proto: string, n = 1) => { const p = (await eventually(() => resolvePrototype(s, proto), 10_000, proto))!; for (let i = 0; i < n; i++) await spawn(s, null, w, p, { location: at, x: -1, y: -1 }); };

test("the book has a page for every plant one can grow and every animal one can keep or meet, each with a picture and a fact", () => {
	const about = new Set(d.pages.flatMap((p) => p.of));
	for (const x of [...w.garden!.sorts, ...w.fields!.crops, ...w.trees!.sorts]) assert.ok(about.has(x.seed), x.key);
	for (const x of [...w.animals!.kinds, ...(w.wild!.keepers ?? [])]) assert.ok(about.has(x.proto), x.key);
	for (const k of ["hase", ...w.wild!.prey!.map((p) => p.key)]) assert.ok(about.has(k), k);
	assert.equal(new Set(d.pages.map((p) => p.key)).size, d.pages.length);
	for (const p of d.pages) {
		assert.ok(d.chapters.some((c) => c.key === p.chapter) && p.fact.length > 40 && p.fact.length < 200, p.key);
		assert.ok(existsSync(new URL(`../worlds/leuchtfeuer/assets/${p.icon}`, import.meta.url)), p.icon);
	}
	for (const c of d.chapters) assert.ok(w.prototypes.some((p) => p.key === c.gift.proto), c.key);
	const view = natureView(w, ["hase"]).chapters.flatMap((c) => c.pages);
	assert.ok(view.find((p) => p.name === "Hase")!.fact, "found");
	assert.equal(view.find((p) => p.name === "Reh")!.fact, undefined, "what is not found yet stays a riddle");
	assert.ok((FIGURE_STATES as readonly string[]).includes("NatureBook"), "it travels with the figure");
});

test("peas and beans feed the soil for the next crop of another kind; sown again after each other they tire it like any", () => {
	const f = w.fields!, wheat = cropOf(f, "weizen")!, pea = cropOf(f, "erbse")!, bean = cropOf(f, "bohne")!, after = (lastGroup: string | null, tired = 0) => ({ lastGroup, tired, lastHarvestWorldMs: 0 });
	assert.equal(soilFor(f, after(pea.group), wheat, 1).factor, 1.25);
	assert.equal(soilFor(f, after(pea.group), wheat, f.fallowWorldMs * 5).factor, 1.25, "a rest does not take it away");
	assert.equal(soilFor(f, after(pea.group), bean, 1).factor, f.tired[1]);
	assert.equal(soilFor(f, after(pea.group), bean, f.fallowWorldMs * 5).factor, 1);
	assert.equal(soilFor(f, after("Flachs"), wheat, 1).factor, 1);
	assert.equal(soilFor(f, after(null), pea, 1).factor, 1);
});

test("a page is found with what one carries, gathers or scares off; a full chapter gives its gift and reputation once", { timeout: 180_000 }, async () => {
	const srv = await startServer();
	try {
		const s = srv.stack.space, p = new Player(srv.url);
		assert.equal((await p.post("/api/register", { name: "Forscherin", password: "geheim-123" })).status, 200);
		const me = (await p.play()).me.charId, book = async () => ((await s.readAll({ type: "NatureBook", fields: { charId: me } }))[0]?.fields as unknown as NatureBookFields | undefined)?.pages ?? [];
		const web = async () => ((await (await fetch(`${srv.url}/api/naturbuch`, { headers: { cookie: p.cookie } })).json()) as NatureView).chapters.flatMap((c) => c.pages).filter((x) => x.found).map((x) => x.name);
		assert.match(await does(p, "naturbuch", "Dein Naturbuch hat"), /hat 0 von \d+ Seiten/);
		assert.match(await does(p, "naturbuch hase", "noch nicht gefunden"), /Hase.*aus dem Nebel/);
		await give(s, me, "tomate");
		assert.match(await does(p, "naturbuch", "Neue Seite"), /Tomate\. Sie kommt aus Südamerika/);
		assert.match(await does(p, "naturbuch die tomate", "Tomate:"), /Südamerika/);
		assert.deepEqual(await web(), ["Tomate"]);
		// the other wild ones are in the book already: the hare fills the chapter
		await s.takeIfExists({ type: "NatureBook", fields: { charId: me } }, 0);
		const at = (await s.readAll({ type: "Character", fields: { charId: me } }))[0]!.fields;
		await s.write({ type: "NatureBook", fields: { charId: me, accountId: String(at.accountId), pages: ["tomate", "reh", "fuchs", "maus", "moewe", "hirsch", "wildschwein"] } }, null, FOREVER);
		const hare = () => s.write({ type: "Animal", fields: { animalId: "hase-1", kind: "hase", name: "Hase", room: at.room, x: at.x, y: at.y, target: "none", eatsAtWorldMs: FOREVER, at: 0 } as never }, null, FOREVER);
		await hare();
		assert.match(await does(p, "scheuche hase", "vollständig"), /„Wilde Tiere“.*10 Punkte Ruf und 3× Nebelblumensamen/);
		assert.equal(await s.count({ type: "Item", fields: { location: me, proto: "samen-nebelblume" } }), 3);
		const points = async () => ((await s.readAll({ type: "Deed", fields: { kind: "natur" } }))[0]?.fields as unknown as DeedFields | undefined)?.points;
		assert.equal(await points(), 10);
		await hare();
		await does(p, "scheuche hase", "scheucht");
		await does(p, "naturbuch", "Dein Naturbuch hat");
		assert.equal(await points(), 10, "once");
		assert.deepEqual((await book()).sort(), ["fuchs", "hase", "hirsch", "maus", "moewe", "nebelblume", "reh", "tomate", "wildschwein"], "the gift is a page of its own when the book is opened");
		await p.leave();
	} finally { await srv.close(); }
});

test("a guest keeps no book", { timeout: 120_000 }, async () => {
	const srv = await startServer();
	try {
		const p = new Player(srv.url);
		await p.post("/api/guest", {});
		const me = (await p.play()).me.charId;
		await give(srv.stack.space, me, "tomate");
		await does(p, "naturbuch", "registrierte Spieler");
		assert.equal(await srv.stack.space.count({ type: "NatureBook" }), 0);
		await p.leave();
	} finally { await srv.close(); }
});

test("an older world loaded gives overdue buildings and estates of players a new term, once", async () => {
	const host = openOwnMemoryHost(), s = new PhiSpaces(host, ctx), g = w.building!.grace!;
	try {
		await s.write({ type: WORLD_LOCK.type, fields: { ...WORLD_LOCK.fields } }, null, FOREVER);
		await loadIntoSpace(s, w);
		const now = await decayNowOf(s), until = async (id: string) => Number((await s.readAll({ type: "Building", fields: { buildId: id } }))[0]!.fields.untilWorldMs);
		const b = (buildId: string, accountId: string, untilWorldMs: number) => s.write({ type: "Building", fields: { buildId, plan: "huette", name: "Hütte", room: "duenen", x: 1, y: 1, w: 2, h: 2, accountId, owner: "c", ownerName: "O", untilWorldMs } as never }, null, FOREVER);
		await b("late", "a", now - 5_000); await b("fine", "a", now + 9e8); await b("npc", "npc-siedler-1", now - 5_000);
		await s.write({ type: "Estate", fields: { estateId: "est", accountId: "a", room: "duenen", name: "Hütte", ownerName: "O", untilWorldMs: now - 1 } as never }, null, FOREVER);
		await loadIntoSpace(s, w);
		assert.equal(await until("late"), now - 5_000, "the same version: nothing");
		const older = async () => { const m = (await s.takeIfExists({ type: "WorldLoaded" }, 0))!; await s.write({ type: "WorldLoaded", fields: { ...m.fields, version: g.version - 1 } as never }, null, FOREVER); };
		await older();
		await loadIntoSpace(s, w);
		assert.ok((await until("late")) >= now + g.ms && (await until("late")) < now + g.ms + 60_000);
		assert.deepEqual([await until("fine"), await until("npc")], [now + 9e8, now - 5_000]);
		assert.ok(Number((await s.readAll({ type: "Estate" }))[0]!.fields.untilWorldMs) >= now + g.ms);
		const term = await until("late");
		await loadIntoSpace(s, w);
		assert.equal(await until("late"), term);
	} finally { await host.close(ctx); }
});

test("every page names its plant or animal scientifically, but the flower of this world", () => {
	assert.deepEqual(w.nature!.pages.filter((p) => !p.latin).map((p) => p.key).filter((k) => !w.nature!.pages.some((p) => p.key === k && (p.chapter === "strandfunde" || p.chapter === "schaetze" || p.chapter === "planeten"))), ["nebelblume"]);
	for (const p of w.nature!.pages) if (p.latin) assert.match(p.latin, /^[A-Z][a-z]+( [A-Za-z×-]+){0,2}$/, p.key);
});

test("a grey page says how it is found; a chapter made by dividing another gives its gift though its pages were there before", { timeout: 120_000 }, async () => {
	const srv = await startServer();
	try {
		const s = srv.stack.space, p = new Player(srv.url);
		assert.equal((await p.post("/api/register", { name: "Baumfreundin", password: "geheim-123" })).status, 200);
		const me = (await p.play()).me.charId, at = (await eventually(async () => (await s.readAll({ type: "Character", fields: { charId: me } }))[0], 10_000, "the figure"))!.fields, trees = w.nature!.pages.filter((x) => x.chapter === "baeume").map((x) => x.key);
		const view = (await (await fetch(`${srv.url}/api/naturbuch`, { headers: { cookie: p.cookie } })).json()) as NatureView, all = view.chapters.flatMap((c) => c.pages), how = (n: string) => all.find((x) => x.name === n)?.how ?? "";
		assert.deepEqual(view.chapters.map((c) => [c.key, c.part]), w.nature!.chapters.map((c) => [c.key, c.part]));
		assert.ok(view.chapters.every((c) => c.part) && all.every((x) => w.nature!.pages.some((y) => y.key === x.key && y.name === x.name)));
		assert.deepEqual(all.filter((x) => !x.found && !x.how).map((x) => x.name), []);
		for (const [n, re] of [["Hopfen", /Wächst wild auf: Nebelholm/], ["Ammonit", /Inselschatz.*Vogelklippen/], ["Amsel", /Sucht: drei/], ["Rothirsch", /Glück zu sehen: Köhlerwald/], ["Tomate", /Gesa/]] as const) assert.match(how(n), re, n);
		await s.takeIfExists({ type: "NatureBook", fields: { charId: me } }, 0);
		await s.write({ type: "NatureBook", fields: { charId: me, accountId: String(at.accountId), pages: trees } }, null, FOREVER);
		await give(s, me, "salzblume");
		await does(p, "naturbuch aufschlagen", "Das Kapitel „Bäume“ ist vollständig");
		await p.send("naturbuch aufschlagen"); await does(p, "naturbuch", "Dein Naturbuch hat");
		assert.equal(await s.count({ type: "Item", fields: { location: me, proto: "eichel" } }), 2, "once");
	} finally { await srv.close(); }
});
