// The observatory (server/engine/commands/stars.ts) and the goal it is built by (goal.ts `more`).
import "./test-env.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { FOREVER } from "phi-spaces";
import type { ServerFrame } from "../server/gateway.ts";
import { resolvePrototype, spawn } from "../server/engine/prototypes.ts";
import { loadWorld } from "../server/engine/world.ts";
import type { GoalView } from "../shared/frames.ts";
import { Player, startServer } from "./stack.ts";

const w = await loadWorld(), d = w.sky!;
async function does(p: Player, line: string, text: string | RegExp, ms = 30_000): Promise<string> {
	const from = p.frames.length;
	p.send(line);
	return ((await p.until((f) => f.t === "msg" && (typeof text === "string" ? f.m.text.includes(text) : text.test(f.m.text)), ms, from)) as Extract<ServerFrame, { t: "msg" }>).m.text;
}

test("every season has its constellations, each a page with a drawing; the lines join stars that are there", () => {
	for (const s of [0, 1, 2, 3]) assert.ok(d.figures.filter((f) => f.seasons.includes(s)).length >= 5, String(s));
	for (const f of d.figures) {
		assert.ok(f.lines.every(([a, b]) => f.stars[a] && f.stars[b]) && f.stars.every(([x, y]) => x >= 0 && x <= 100 && y >= 0 && y <= 100), f.key);
		assert.ok(w.nature!.pages.some((p) => p.key === f.key && p.chapter === "sternbilder") && existsSync(new URL(`../worlds/leuchtfeuer/assets/nature/${f.key}.svg`, import.meta.url)), f.key);
	}
});

test("the observatory is a goal beside the other; at night its telescope shows the season's figures, and one looked at is a page", { timeout: 200_000 }, async () => {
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
		assert.match(await does(p, "sterne", "heute Nacht"), /Großer Wagen.*Orion/, "winter");
		await does(p, "sterne schwan", "Schau wieder im Sommer oder im Herbst");
		assert.match(await does(p, "sterne orion", "Gürtel"), /^Orion \(Orion\)/);
		await p.heard("Neue Seite im Naturbuch: Orion");
	} finally { await srv.close(); }
});
