// The frozen TypeScript engine as a process (docs/rust-portierung.en.md, R8.2): one JSON line in, one JSON line out, so the
// Rust engine (rust/mmo-engine, tests/engine_walk.rs) can be held against it step by step on a space of its own.
//
//   node --experimental-strip-types --no-warnings tests/r8/engine-driver.ts <oracle root> <space address> <seed> <clock ms>
//
// The engine is imported from the oracle (the frozen commit, unpacked by rust/mmo-engine/tests/common); the clock and chance are a seeded source
// (server/engine/source.ts) whose clock is the driver's, moved by the steps. The environment (SPACES_MMO_*) is the
// caller's: rust/mmo-engine/tests/common sets it for both engines.
// In:  {"op": "clock", "at": ms} | {"op": "load", "world": "leuchtfeuer", "replace"?: bool} | {"op": "dump"}
//      | {"op": "tick", "world": "leuchtfeuer", "job": "fire" | "fog" | "flood" | "orders" | "market" | "wind" | "epoch"}: a recurring job as the world worker runs
//      it (server/world-host.ts `runs`: in stableTerrain, on spatialWorld), its messages kept MSG_LEASE_MS (10 min)
//      | {"op": "player", "account": {...}, "char": {...}, "session"?: id}: an account, its character and its token as the
//      accounts write them (server/accounts.ts; given whole, so neither side draws from the source), a Session when online
//      | {"op": "write", "entry": {...}, "lease"?: ms}: an entry written as it is (the state a walk needs: a Spot, an Offer)
//      | {"op": "take", "template": {...}}: one entry taken away (true when there was one)
//      | {"op": "call", "fn": "settlementTick" | "epochTick" | "motionTick" | "stormRaisesWind" | "stormTurnsMills" | "showTick" | "loanTick" | "gardenTick" | "treeTick" | "fieldTick" | "stormFillsBarrels" | "wildTick" | "cartTick", "room"?}: one tick of a job
//      alone, in stableTerrain on spatialWorld as the job runs it; what it returned
//      | {"op": "region", "id"}: with regions, every later op goes to that region's space and world (regionWorld)
//      | {"op": "deliver"}: with regions, one round of the region's orders out of it (handovers, then couriers, as
//      world-host.ts's deliver and carryCouriers carry them: carryOne for each waiting, at most 8 of a kind); how many
//      | {"op": "cmd", "charId", "intentId", "line", "step"?, "asked"?, "lang"?}: an Intent as the gateway (or the model
//      process, with `asked`) writes it, then the character's
//      oldest intent served as the world worker does (server/world-host.ts `serve`, copied below): "ran", "held",
//      "refused: <text>" or "failed: <text>". R8_SERVE=plain|batch|mirror (default mirror, as in production) picks its path.
// Out: {"ok": true, "result"?: ...} or {"ok": false, "error": "<message>"}; "dump": every entry as the JSON text of
//      [type, types, fields] with the keys sorted, in the order the space lists them.
// With regions the address is a list, "west=unix:/a.sock,nord=unix:/b.sock": a space per region, the first one current;
// a command runs with the others as `elsewhere`, a load with the world host's `elsewhere` (a thing in another region's
// space or on a ferry is not placed again). One seeded source serves all of them.
import { createInterface } from "node:readline";
import { pathToFileURL } from "node:url";
import { join } from "node:path";

const [root, address, seedText, clockText] = process.argv.slice(2);
if (!root || !address || !seedText || !clockText) throw new Error("usage: engine-driver.ts <oracle root> <space address> <seed> <clock ms>");
const from = (p: string) => import(pathToFileURL(join(root, "spaces-mmo", p)).href);

const source = await from("server/engine/source.ts");
const { loadWorld } = await from("server/engine/world.ts");
const { loadIntoSpace } = await from("server/engine/loader.ts");
const { WORLD_LOCK } = await from("server/model.ts");
const { connectSpace } = await from("server/space.ts");
const { stableTerrain, spatialWorld } = await from("server/engine/room-growth.ts");
const { fireTick, chainTick, fogTick, floodTick, stormTick } = await from("server/engine/fire.ts");
const { ordersTick, marketTick } = await from("server/engine/commands/trade.ts");
// an oracle before the winter store has no such module
const { careTick } = await from("server/engine/commands/care.ts").catch(() => ({}));
const { feastTick } = await from("server/engine/commands/village.ts").catch(() => ({}));
const { shipCallTick } = await from("server/engine/commands/depot.ts").catch(() => ({}));
const { windTick, stormRaisesWind } = await from("server/engine/commands/wind.ts");
const { settlementTick } = await from("server/engine/commands/settlement.ts");
const { epochTick } = await from("server/engine/commands/epoch.ts");
const { roadTick } = await from("server/engine/commands/road.ts");
const { motionTick } = await from("server/engine/commands/townhall.ts");
const { stormTurnsMills } = await from("server/engine/commands/mill.ts");
const { showTick } = await from("server/engine/commands/festival.ts");
const { loanTick } = await from("server/engine/commands/shop.ts");
const { growthTick } = await from("server/engine/commands/growth.ts");
const { commonsTick, gardenTick, stormFillsBarrels } = await from("server/engine/commands/garden.ts");
const { treeTick } = await from("server/engine/commands/trees.ts");
const { fieldTick } = await from("server/engine/commands/field.ts");
const { wildTick } = await from("server/engine/commands/wild.ts");
const { goalTick } = await from("server/engine/commands/goal.ts").catch(() => ({}));
const { welcomeTick } = await from("server/engine/commands/welcome.ts").catch(() => ({}));
const { postTick } = await from("server/engine/commands/post.ts").catch(() => ({}));
const { meadowTick } = await from("server/engine/commands/meadow.ts").catch(() => ({}));
const { cartTick } = await from("server/engine/commands/cart.ts");
const { passageTick } = await from("server/engine/commands/passage.ts");
const { seasonTick, syncRates } = await from("server/engine/clock.ts");
const { sweepTick } = await from("server/engine/sweep.ts");
const { byPeoplesPace } = await from("server/engine/clock.ts");
const { execute, CommandError } = await from("server/engine/commands.ts");
// AskModel: since the oracle at the commit that aborts a command whose NotUnderstood goes to the model (none before it)
const { msg, AskModel } = await from("server/engine/context.ts");
const { pinTerrain } = await from("server/engine/room-growth.ts");
const { actorToken, fieldsOf } = await from("server/model.ts");
const { batching, bufferedTxn, Mirror } = await from("server/space.ts");
const { regionWorld } = await from("server/engine/regions.ts");
const { handovers } = await from("server/engine/handover.ts");
const { couriers } = await from("server/engine/courier.ts");
const { carryOne } = await from("server/engine/transfer.ts");
const { FOREVER, NO_WAIT } = await import("phi-spaces");

let clock = Number(clockText);
const MSG_LEASE_MS = 600_000;
const regional = address.includes("=");
const addresses: Array<[string, string]> = regional ? address.split(",").map((p) => [p.slice(0, p.indexOf("=")), p.slice(p.indexOf("=") + 1)]) : [["", address]];
const spaces = new Map<string, { space: any; batch: any; mirror: any }>();
let cur = addresses[0]![0];
let space: any = null;

const canon = (v: unknown): unknown => (Array.isArray(v) ? v.map(canon) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([k, x]) => [k, canon(x)])) : v);
const SERVE = process.env.R8_SERVE ?? "mirror";
const TXN_MS = 15_000;

// server/world-host.ts at the frozen commit: begin, finishing, one, refuse and serve, as they are there (`refused` and
// `failed` returned instead of logged)
let batch: any = null;
let mirror: any = null;
for (const [id, a] of addresses) {
	const s = connectSpace(a).space;
	const b = SERVE === "plain" ? null : await batching(s);
	spaces.set(id, { space: s, batch: b, mirror: b && SERVE === "mirror" ? new Mirror(s) : null });
}
const use = (id: string) => { const s = spaces.get(id); if (!s) throw new Error(`no region ${id}`); cur = id; ({ space, batch, mirror } = s); };
use(cur);
/** The other regions' spaces, in the order of the address list (world-host.ts `others`). */
const others = () => new Map([...spaces].filter(([id]) => id !== cur).map(([id, s]) => [id, s.space]));
/** world-host.ts `elsewhere`. */
const elsewhere = async (itemId: string) => {
	for (const s of [space, ...others().values()]) {
		if (s !== space && (await s.readAll({ type: "Item", fields: { itemId } }, { limit: 1 })).length) return true;
		if ((await s.readAll({ type: "Handover" })).some((h: any) => ((h.fields.items ?? []) as Array<{ fields: { itemId?: unknown } }>).some((i) => i.fields.itemId === itemId))) return true;
	}
	return false;
};
const claim = async (txn: string, charId: string) => {
	if (!(await space.takeIfExists(actorToken(charId), NO_WAIT, { txn }))) return null;
	const e = await space.takeIfExists({ type: "Intent", fields: { charId } }, NO_WAIT, { txn });
	return e ? fieldsOf(e) : null;
};
const begin = async (charId: string) => {
	if (!batch) {
		const txn = (await space.createTransaction(TXN_MS)).id;
		try { await pinTerrain(space, txn); return { txn, intent: await claim(txn, charId) }; }
		catch (e) { await space.abort(txn).catch(() => {}); throw e; }
	}
	const [t, terrain, token] = await batch.batch([{ op: "begin", lease: TXN_MS }, { op: "read", template: WORLD_LOCK, txn: "$" }, { op: "take", template: actorToken(charId), txn: "$" }]);
	if (!terrain.entry || !token.entry) return { txn: t.id, intent: null };
	const intent = await space.takeIfExists({ type: "Intent", fields: { charId } }, NO_WAIT, { txn: t.id });
	return { txn: t.id, intent: intent ? fieldsOf(intent) : null };
};
const finishing = (txn: string, charId: string) => {
	if (!batch) return { space, async commit() { await space.write(actorToken(charId), txn, FOREVER); await space.commit(txn); } };
	const b = bufferedTxn(batch, txn, mirror);
	return { space: b.space, commit: () => b.commit([{ op: "write", entry: actorToken(charId), txn, lease: FOREVER }]) };
};
const one = async (tmpl: { type: string; fields: Record<string, unknown> }, waitMs: number) =>
	(mirror ? mirror.readAll(tmpl, 1) : await space.readAll(tmpl, { limit: 1 }))[0] ?? (await space.readIfExists(tmpl, waitMs));
const refuse = async (actor: Record<string, unknown>, text: string, ask?: Record<string, unknown>) => {
	let txn: string | null = null;
	try {
		const b = await begin(String(actor.charId));
		txn = b.txn;
		if (!b.intent) { await space.abort(txn); return; }
		const end = finishing(txn!, String(actor.charId));
		if (ask) await end.space.write({ type: "Translate", fields: ask as never }, txn, 60_000);
		await msg({ space: end.space, txn, actor, msgLeaseMs: MSG_LEASE_MS }, actor.charId, ask ? "info" : "error", text);
		await end.commit();
	} catch { if (txn) await space.abort(txn).catch(() => {}); }
};
const serve = async (w: unknown, charId: string): Promise<string> => {
	const { txn, intent } = await begin(charId);
	let actor: Record<string, unknown> | null = null;
	try {
		if (!intent) { await space.abort(txn); return "held"; }
		await mirror?.fresh();
		const a = await one({ type: "Character", fields: { charId } }, 5_000);
		const end = finishing(txn, charId);
		if (a) {
			actor = fieldsOf(a);
			const accountId = actor!.accountId;
			const loadAccount = async () => { const e = await one({ type: "Account", fields: { accountId } }, 2_000); return e ? fieldsOf(e) : null; };
			const account = /^step\s/.test(intent.line) ? null : await loadAccount();
			const away = others();
			await execute({ space: end.space, txn, world: await spatialWorld(end.space, w), actor, account, ...(account ? {} : { loadAccount }), msgLeaseMs: MSG_LEASE_MS, cache: {}, ...(regional && away.size ? { elsewhere: away } : {}), ...(intent.asked ? { asked: intent.asked } : {}), ...(intent.lang ? { lang: intent.lang } : {}), ...(intent.step ? { step: intent.step } : {}) }, intent.line);
		}
		await end.commit();
		return "ran";
	} catch (e) {
		await space.abort(txn).catch(() => {});
		if (e instanceof CommandError) { const m = (e as Error).message; if (actor) await refuse(actor, m, AskModel && e instanceof AskModel ? (e as { translate: Record<string, unknown> }).translate : undefined); return `refused: ${m}`; }
		return `failed: ${(e as Error).message}`;
	}
};

const worlds = new Map<string, unknown>();
const full = async (id: string) => { if (!worlds.has(id)) worlds.set(id, await loadWorld(id)); return worlds.get(id); };
const world = async (id: string) => { if (!regional) return full(id); const k = `${id}/${cur}`; if (!worlds.has(k)) worlds.set(k, regionWorld(await full(id), cur)); return worlds.get(k); };

async function step(line: Record<string, unknown>): Promise<unknown> {
	switch (line.op) {
		case "clock": clock = Number(line.at); return null;
		case "load": {
			const w = await world(String(line.world));
			if (!(await space.readIfExists(WORLD_LOCK, 0))) await space.write({ type: WORLD_LOCK.type, fields: { ...WORLD_LOCK.fields } }, null, FOREVER); // the space process writes it
			return await loadIntoSpace(space, w, { replace: !!line.replace, ...(regional ? { elsewhere } : {}) });
		}
		case "tick": {
			const w = await world(String(line.world)), msgLeaseMs = MSG_LEASE_MS;
			const job = (fn: (live: unknown) => Promise<void>) => () => stableTerrain(space, async () => fn(await spatialWorld(space, w)));
			// server/world-host.ts at the frozen commit, the jobs ported so far
			const runs: Record<string, () => Promise<void>> = {
				fire: job(async (live) => { await fireTick(space, live, msgLeaseMs); await chainTick(space, live, msgLeaseMs); }),
				fog: job((live) => fogTick(space, live, msgLeaseMs)),
				flood: job(async (live) => { if (await byPeoplesPace(space)) await floodTick(space, live, msgLeaseMs); }),
				sweep: job(async (live) => { await syncRates(space); await sweepTick(space, live); }),
				orders: job(async (live) => { await ordersTick(space, live); await feastTick?.(space, live); await goalTick?.(space, live, [], msgLeaseMs); }),
				market: job(async (live) => { await marketTick(space, live); await shipCallTick?.(space, live, msgLeaseMs); await postTick?.(space, live, others().values()); await welcomeTick?.(space, live, others().values()); }),
				storm: job(async (live) => { if (!(await byPeoplesPace(space))) return; const room = await stormTick(space, live, msgLeaseMs); await stormFillsBarrels(space, live, room); await stormTurnsMills(space, live, room); await stormRaisesWind(space, live, room, msgLeaseMs); }),
				wind: job(async (live) => { if (process.env.SPACES_MMO_WIND !== "0") await windTick(space, live, msgLeaseMs); }),
				garden: job(async (live) => { await gardenTick(space, live); await commonsTick(space, live); await treeTick(space, live); await fieldTick(space, live, msgLeaseMs); await cartTick(space, live, msgLeaseMs); await passageTick(space, msgLeaseMs); await careTick?.(space, live); }),
				wild: job(async (live) => { await wildTick(space, live, msgLeaseMs); await meadowTick?.(space, live, msgLeaseMs); }),
				epoch: async () => {
					await job(async (live) => { await epochTick(space, live, msgLeaseMs); await settlementTick(space, live, msgLeaseMs); await roadTick(space, live, msgLeaseMs); await motionTick(space, live, msgLeaseMs); await showTick(space, live, msgLeaseMs); await loanTick(space, live, msgLeaseMs); await seasonTick(space, live, msgLeaseMs); })();
					await growthTick(space, w, msgLeaseMs);
				},
			};
			const run = runs[String(line.job)];
			if (!run) throw new Error(`unknown job ${String(line.job)}`);
			await run();
			return null;
		}
		case "player": {
			const txn = (await space.createTransaction(10_000)).id;
			try {
				await pinTerrain(space, txn);
				await space.write({ type: "Account", fields: line.account }, txn, FOREVER);
				await space.write({ type: "Character", fields: line.char }, txn, FOREVER);
				await space.write(actorToken((line.char as { charId: string }).charId), txn, FOREVER);
				await space.commit(txn);
			} catch (e) { await space.abort(txn).catch(() => {}); throw e; }
			if (line.session) await space.write({ type: "Session", fields: { sessionId: line.session, charId: (line.char as { charId: string }).charId, accountId: (line.account as { accountId: string }).accountId } }, null, FOREVER);
			return null;
		}
		case "cmd": {
			const w = await world(String(line.world ?? "leuchtfeuer"));
			await space.write({ type: "Intent", fields: { intentId: line.intentId, charId: line.charId, line: line.line, at: clock, ...(line.step ? { step: line.step } : {}), ...(line.asked ? { asked: line.asked } : {}), ...(line.lang ? { lang: line.lang } : {}) } }, null, 30_000);
			return await serve(w, String(line.charId));
		}
		case "region": use(String(line.id)); return null;
		case "deliver": {
			const w = await full(String(line.world ?? "leuchtfeuer"));
			let n = 0;
			for (const carrier of [handovers(w), couriers(w)]) for (const e of await space.readAll({ type: carrier.type }, { limit: 8 })) { await carryOne(space, others(), carrier, e); n++; }
			return n;
		}
		case "write": await space.write(line.entry, null, line.lease ?? FOREVER); return null;
		case "take": return !!(await space.takeIfExists(line.template, NO_WAIT));
		case "call": {
			// one of the ticks a job runs, alone (the walks hold it before its job is ported whole), as the job would
			const w = await world(String(line.world ?? "leuchtfeuer")), msgLeaseMs = MSG_LEASE_MS;
			const calls: Record<string, (live: never) => Promise<unknown>> = {
				settlementTick: (live) => settlementTick(space, live, msgLeaseMs),
				epochTick: (live) => epochTick(space, live, msgLeaseMs),
				motionTick: (live) => motionTick(space, live, msgLeaseMs),
				stormRaisesWind: (live) => stormRaisesWind(space, live, line.room ?? null, msgLeaseMs),
				stormTurnsMills: (live) => stormTurnsMills(space, live, line.room ?? null),
				showTick: (live) => showTick(space, live, msgLeaseMs),
				loanTick: (live) => loanTick(space, live, msgLeaseMs),
				gardenTick: (live) => gardenTick(space, live),
				treeTick: (live) => treeTick(space, live),
				fieldTick: (live) => fieldTick(space, live, msgLeaseMs),
				stormFillsBarrels: (live) => stormFillsBarrels(space, live, line.room ?? null),
				wildTick: (live) => wildTick(space, live, msgLeaseMs),
				cartTick: (live) => cartTick(space, live, msgLeaseMs),
			};
			const call = calls[String(line.fn)];
			if (!call) throw new Error(`unknown call ${String(line.fn)}`);
			let out: unknown = null;
			await stableTerrain(space, async () => { out = (await call((await spatialWorld(space, w)) as never)) ?? null; });
			return out;
		}
		case "dump": return (await space.readAll({})).map((e: { type: string; types: string[]; fields: unknown }) => JSON.stringify([e.type, e.types, canon(e.fields)]));
		default: throw new Error(`unknown op ${String(line.op)}`);
	}
}

await source.withSource(source.seeded(Number(seedText), () => clock), async () => {
	for await (const text of createInterface({ input: process.stdin })) {
		if (!text.trim()) continue;
		let out: unknown;
		try { out = { ok: true, result: await step(JSON.parse(text)) }; }
		catch (e) { out = { ok: false, error: e instanceof Error ? e.message : String(e) }; }
		process.stdout.write(JSON.stringify(out) + "\n");
	}
});
process.exit(0);
