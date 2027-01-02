// What one has built and planted (GET /api/bauten, engine/commands/holdings.ts), on the page "Ich".
import { test } from "node:test";
import assert from "node:assert/strict";
import { FOREVER } from "phi-spaces";
import type { HoldingsView } from "../shared/frames.ts";
import { Player, startServer } from "./stack.ts";

test("the list of one's own: by island and place, a bed's plants, a field's crop, a site's needs, trees together, the inside of a hut", { timeout: 120_000 }, async () => {
	const srv = await startServer();
	try {
		const s = srv.stack.space, p = new Player(srv.url);
		assert.equal((await p.post("/api/register", { name: "Ole", password: "geheim-123" })).status, 200);
		const me = (await p.play()).me.charId, accountId = (await s.readAll({ type: "Character", fields: { charId: me } }))[0]!.fields.accountId as string;
		const get = async () => (await (await fetch(`${srv.url}/api/bauten`, { headers: { cookie: p.cookie } })).json()) as HoldingsView;
		assert.deepEqual((await get()).items, []);
		assert.equal((await fetch(`${srv.url}/api/bauten`)).status, 401);
		const put = (type: string, fields: Record<string, unknown>) => s.write({ type, fields: { owner: me, ownerName: "Ole", accountId, beaconId: "", points: 0, x: 3, y: 4, w: 2, h: 2, at: 0, untilWorldMs: 9e15, ...fields } } as never, null, FOREVER);
		const plant = (sort: string, stage: number, x: number) => ({ x, y: 4, sort, stage, dueWorldMs: 9e15 }), bed = { sponsors: [], wateredWorldMs: 0, dueWorldMs: 9e15 };
		await put("Building", { buildId: "b-hut", plan: "huette", name: "Hütte", room: "duenen", by: {}, builtAt: 0 });
		await put("Room", { roomId: "in-b-hut", name: "In der Hütte", desc: "", ground: ["..."], building: { buildId: "b-hut", name: "Hütte", room: "duenen", x: 3, y: 4, w: 2, h: 2, accountId, ownerName: "Ole" } });
		await put("Bed", { ...bed, bedId: "b-in", room: "in-b-hut", plants: [], weedy: false });
		await put("Bed", { ...bed, bedId: "b-bed", room: "graue-bucht", plants: [plant("moehre", 2, 3), plant("strandkohl", 3, 4), plant("moehre", 0, 5)], weedy: true });
		await put("Bed", { ...bed, bedId: "b-other", room: "graue-bucht", plants: [], weedy: false, accountId: "somebody", owner: "somebody" });
		await put("Field", { fieldId: "b-field", room: "graue-bucht", stage: "waechst", crop: "weizen", seeds: 4, seedNeed: 4, work: 0, workNeed: 2, yields: [], soil: 1, by: {}, human: 0, other: 0, lastGroup: null, tired: 0, lastHarvestWorldMs: 0, dueWorldMs: 9e15 });
		await put("Site", { buildId: "b-site", plan: "regentonne", name: "Regentonne", room: "graue-bucht", needs: [{ proto: "treibholz", name: "Treibholz", count: 4, have: 1 }, { proto: "tangseil", name: "Tangseil", count: 1, have: 1 }], work: 2, workNeed: 10, human: 2, other: 0, by: {} });
		for (const [i, ripe] of [true, false, true].entries()) await put("Tree", { treeId: `b-tree-${i}`, sort: "apfelbaum", room: "graue-bucht", x: i, stage: 2, dueWorldMs: 9e15, ...(ripe ? { ripe: true } : {}) });
		const got = (await get()).items;
		assert.ok(got.every((x) => x.island === "Graue Insel"), JSON.stringify(got.map((x) => x.island)));
		assert.deepEqual(got.map((x) => [x.place, x.kind, x.n, x.things.map((t) => `${t.n} ${t.name}`), x.notes, x.x]), [
			["Dünen", "building", 1, [], [], 3],
			["Dünen: Hütte", "bed", 1, [], ["leer"], 3],
			["Graue Bucht", "site", 1, ["3 Treibholz", "8 Arbeit"], ["es fehlt noch"], 3],
			["Graue Bucht", "bed", 1, ["2 Möhre", "1 Strandkohl"], ["1 reif", "1 verwelkt", "Unkraut wächst"], 3],
			["Graue Bucht", "field", 1, ["1 Weizen"], ["wächst"], 3],
			["Graue Bucht", "tree", 3, [], ["2 reif"], undefined],
		]);
		await p.leave();
	} finally { await srv.close(); }
});
