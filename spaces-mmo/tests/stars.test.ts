// The observatory (server/engine/commands/stars.ts) and the goal it is built by (goal.ts `more`).
import "./test-env.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { FOREVER } from "phi-spaces";
import type { ServerFrame } from "../server/gateway.ts";
import { resolvePrototype, spawn } from "../server/engine/prototypes.ts";
import { loadWorld } from "../server/engine/world.ts";
import { natureView } from "../server/engine/commands/nature.ts";
import { aimed } from "../server/engine/commands/stars.ts";
import { CITIES } from "../client/sky/cities.ts";
import { iauOf } from "../client/sky/view.ts";
import { seenFrom } from "../shared/sky.ts";
import type { GoalView } from "../shared/frames.ts";
import { Player, startServer } from "./stack.ts";

const w = await loadWorld(), d = w.sky!;
async function does(p: Player, line: string, text: string | RegExp, ms = 30_000): Promise<string> {
	const from = p.frames.length;
	p.send(line);
	return ((await p.until((f) => f.t === "msg" && (typeof text === "string" ? f.m.text.includes(text) : text.test(f.m.text)), ms, from)) as Extract<ServerFrame, { t: "msg" }>).m.text;
}

test("the cities of the page are those of the world, and what each finds: all from somewhere, the southern ones only from the south; each is a page with a drawing", () => {
	assert.deepEqual(d.cities.map((c) => [c.key, c.name, c.lat]), CITIES.map((c) => [c.key, c.name, c.lat]));
	const from = (key: string) => d.figures.filter((f) => seenFrom(f.dec, d.cities.find((c) => c.key === key)!.lat)).map((f) => f.key);
	for (const f of d.figures) assert.ok(d.cities.some((c) => seenFrom(f.dec, c.lat)) && iauOf(f.key), f.key);
	assert.equal(d.figures.slice(0, 14).every((f) => from("wien").includes(f.key)), true, "the first fourteen all from Vienna");
	assert.ok(!from("wien").includes("kreuz-des-suedens") && from("honolulu").includes("kreuz-des-suedens") && from("honolulu").includes("kleiner-wagen"));
	assert.ok(!from("sydney").includes("grosser-wagen") && from("sydney").includes("zentaur"));
	for (const b of d.bodies) assert.ok(w.nature!.pages.some((p) => p.key === b.key && p.chapter === "planeten") && existsSync(new URL(`../worlds/leuchtfeuer/assets/nature/${b.key}.svg`, import.meta.url)), b.key);
	const at = (line: string) => { const a = aimed(d, line); return [a.what, a.city.key]; };
	assert.deepEqual(["", "orion", "orion sydney", "Orion von Sydney aus", "von New York aus", "kreuz des südens cape town", "großer wagen"].map(at), [["", "wien"], ["orion", "wien"], ["orion", "sydney"], ["orion", "sydney"], ["", "new-york"], ["kreuz des südens", "kapstadt"], ["großer wagen", "wien"]]);
	for (const f of d.figures) {
		assert.ok(f.lines.every(([a, b]) => f.stars[a] && f.stars[b]) && f.stars.every(([x, y]) => x >= 0 && x <= 100 && y >= 0 && y <= 100), f.key);
		assert.ok(w.nature!.pages.some((p) => p.key === f.key && (p.chapter === "sternbilder" || p.chapter === "suedhimmel")) && existsSync(new URL(`../worlds/leuchtfeuer/assets/nature/${f.key}.svg`, import.meta.url)), f.key);
	}
});

test("everything in the sky has its story, told on a page once it is found", () => {
	const sky = w.nature!.pages.filter((p) => ["sternbilder", "suedhimmel", "planeten"].includes(p.chapter));
	assert.equal(sky.length, d.figures.length + d.bodies.length);
	for (const p of sky) assert.ok(p.story && p.story.length > 150 && p.story.length < 360, `${p.key}: ${p.story?.length}`);
	const view = natureView(w, ["orion"]).chapters.flatMap((c) => c.pages);
	assert.match(view.find((p) => p.key === "orion")!.story!, /Skorpion/);
	assert.equal(view.find((p) => p.key === "stier")!.story, undefined);
});

test("the observatory is a goal beside the other; at night its telescope shows the sky over a city, and what is looked at is a page", { timeout: 200_000 }, async () => {
	const srv = await startServer({ worldEnv: { SPACES_MMO_YEAR_DAYS: "56" } });
	try {
		const s = srv.stack.space, p = new Player(srv.url);
		assert.equal((await p.post("/api/register", { name: "Sternguckerin", password: "geheim-123" })).status, 200);
		const me = (await p.play()).me.charId, give = async (proto: string, n: number) => { const x = (await resolvePrototype(s, proto))!; for (let i = 0; i < n; i++) await spawn(s, null, w, x, { location: me, x: -1, y: -1 }); };
		assert.match(await does(p, "ziel", "Sternwarte"), /Kiesstrand[\s\S]*Stein: 0 von 80/);
		await give("stein", 3); await give("bohle", 2);
		assert.match(await does(p, "ziel gib 3 stein", "Danke"), /„Sternwarte“ fehlen noch: 77 Stein/);
		assert.match(await does(p, "ziel gib 2 bohle", "Danke"), /„Kiesstrand“/, "both want planks: the first goal first");
		const view = (await (await fetch(`${srv.url}/api/ziel`, { headers: { cookie: p.cookie } })).json()) as GoalView;
		assert.deepEqual([view.name, view.more!.map((g) => [g.name, g.left])], ["Vogelinsel", [["Sterneninsel", 27]]]);
		await does(p, "sterne", "steht in der Sternwarte");
		const clockAt = async (day: number, hour: number) => { const e = (await s.take({ type: "WorldClock" }, 5_000))!; await s.write({ type: "WorldClock", fields: { ...e.fields, worldAnchorMs: (day * 24 + hour) * 3600_000, realAnchorMs: Date.now() } } as never, null, FOREVER); };
		const e = (await s.take({ type: "Character", fields: { charId: me } }, 10_000))!;
		await s.write({ type: "Character", fields: { ...e.fields, room: d.room, x: 12, y: 11 } } as never, null, FOREVER);
		await p.until((f) => f.t === "hello" && f.room.roomId === d.room, 15_000);
		await clockAt(50, 12);
		await does(p, "sterne", "jetzt ist es 12 Uhr");
		await clockAt(50, 23);
		assert.match(await does(p, "sterne", "Himmel über"), /über Wien\. .*Großer Wagen.*Orion.*Dazu Mond, Merkur/);
		assert.match(await does(p, "sterne sydney", "Himmel über Sydney"), /Kreuz des Südens/);
		assert.match(await does(p, "sterne kreuz des südens", "nie hoch genug"), /über Wien .* zum Beispiel von Sydney|über Wien .* zum Beispiel von Kapstadt/);
		await does(p, "sterne kreuz des südens sydney", "ein kleines Kreuz");
		await does(p, "sterne dings", "kennt das Himmelsbuch nicht");
		await does(p, "sterne jupiter", "vier kleine Monde");
		await p.heard("Neue Seite im Naturbuch: Jupiter");
		assert.match(await does(p, "sterne orion", "Gürtel"), /^Orion \(Orion\)/);
		await p.heard("Neue Seite im Naturbuch: Orion");
	} finally { await srv.close(); }
});
