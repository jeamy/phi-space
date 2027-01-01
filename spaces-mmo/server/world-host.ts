// The world worker (docs/architektur.en.md): loads the world definition into the space (engine/loader.ts), takes
// intents oldest first and runs each command in a transaction together with taking its intent, and removes the
// characters of lapsed guest accounts. It holds no state of its own: a world worker that dies loses at most the
// command it was running, whose intent comes back when the transaction lapses. Several may run; each intent is taken
// by exactly one (an intent another one holds is invisible, so each takes the next).
//
//   SPACES_MMO_SPACE              the world space (default unix:/tmp/spaces-mmo-world.sock)
//   SPACES_MMO_WORLD              which world to load (default leuchtfeuer)
//   SPACES_MMO_MSG_LEASE_MS       how long a message stays (default 2 min: every message is an entry, and every call
//                                 costs the space time in proportion to its entries; pages get messages at once)
//   SPACES_MMO_CLEANUP_MS         how often lapsed guests are looked for (default 60 s)
//   SPACES_MMO_NPC_PACK_MAX       how many things of one kind an NPC keeps (default 24; SPACES_MMO_NPC_COIN_MAX coins, 50); the rest goes every
//                                 SPACES_MMO_NPC_PACK_MS, default 10 min, at most 500 a round)
//   SPACES_MMO_TXN_MS             lease of a command's transaction: how soon the work of a dead process returns (15 s)
//   SPACES_MMO_WORLD_LANES        how many characters this worker serves at once (default 16; each one's commands in order)
//   SPACES_MMO_WORLD_INTENTS=0    this worker runs no commands, only the world's dates and the sweeps: a command makes about
//                                 a dozen calls to the space one after another, so it belongs next to the space (nano)
//   SPACES_MMO_SLOW_MS            log commands answered later than this after they were typed (default off)
//   SPACES_MMO_TIME_SCALE         the starting rate of a new world's clock (docs/weltzeit.en.md); an existing clock keeps its rate
//   SPACES_MMO_REGION             the region this worker runs (engine/regions.ts): SPACES_MMO_SPACE is its space, and
//                                 SPACES_MMO_REGIONS names every region's (a ferry to another hands the character over)
import { pinTerrain, spatialWorld, stableTerrain } from "./engine/room-growth.ts";
import "./env.ts";
import { pathToFileURL } from "node:url";
import { FOREVER, NO_WAIT, type SpaceLike, type Taken } from "phi-spaces";
import { CommandError, execute } from "./engine/commands.ts";
import { AskModel, msg } from "./engine/context.ts";
import { careTick } from "./engine/commands/care.ts";
import { feastTick } from "./engine/commands/village.ts";
import { shipCallTick } from "./engine/commands/depot.ts";
import { marketTick, ordersTick } from "./engine/commands/trade.ts";
import { chainTick, fireTick, floodTick, fogTick, stormTick } from "./engine/fire.ts";
import { sweepTick } from "./engine/sweep.ts";
import { LOCK_WAIT_MS } from "./engine/room-lock.ts";
import { commonsTick, gardenTick, stormFillsBarrels } from "./engine/commands/garden.ts";
import { treeTick } from "./engine/commands/trees.ts";
import { stormTurnsMills } from "./engine/commands/mill.ts";
import { wildTick } from "./engine/commands/wild.ts";
import { goalTick } from "./engine/commands/goal.ts";
import { postTick } from "./engine/commands/post.ts";
import { welcomeTick } from "./engine/commands/welcome.ts";
import { meadowTick } from "./engine/commands/meadow.ts";
import { epochTick } from "./engine/commands/epoch.ts";
import { settlementTick } from "./engine/commands/settlement.ts";
import { roadTick } from "./engine/commands/road.ts";
import { motionTick } from "./engine/commands/townhall.ts";
import { showTick } from "./engine/commands/festival.ts";
import { byPeoplesPace, seasonTick, syncRates } from "./engine/clock.ts";
import { growthTick } from "./engine/commands/growth.ts";
import { checkGridFormat } from "./engine/grid-format.ts";
import { cartTick } from "./engine/commands/cart.ts";
import { passageTick } from "./engine/commands/passage.ts";
import { loanTick } from "./engine/commands/shop.ts";
import { stormRaisesWind, windTick } from "./engine/commands/wind.ts";
import { fieldTick } from "./engine/commands/field.ts";
import { ensureTokens, loadIntoSpace } from "./engine/loader.ts";
import { ClockGuard, runSchedules } from "./engine/schedule.ts";
import { sweepSpots } from "./engine/occupancy.ts";
import { SCHEDULE_HANDLERS, tickHandler } from "./engine/worldevents.ts";
import { loadWorld, type WorldDef } from "./engine/world.ts";
import { regionAddresses, regionOfRoom, regionWorld } from "./engine/regions.ts";
import { abortableSleep } from "./abort-sleep.ts";
import { seeded, withSource } from "./engine/source.ts";
import { deliver } from "./engine/handover.ts";
import { carryCouriers } from "./engine/courier.ts";
import { GROWTH_TURN, MAX_WAITING_INTENTS as INTENT_WINDOW_MAX, WORLD_LOCK, actorToken, fieldsOf, type AccountFields, type CharacterFields, type IntentFields, type TranslateFields } from "./model.ts";
import { announce, awaitWork, batching, bufferedTxn, connectSpace, DEFAULT_SPACE, envMs, Mirror, readExisting, StillHeld } from "./space.ts";
import { compactChests, stacked } from "./engine/stacks.ts";

export async function startWorld(o: { space?: string; world?: WorldDef; region?: string } = {}) {
	const full = o.world ?? (await loadWorld());
	const region = o.region ?? (process.env.SPACES_MMO_REGION || "");
	const w = region ? regionWorld(full, region) : full;
	const conn = connectSpace(o.space ?? (process.env.SPACES_MMO_SPACE || DEFAULT_SPACE));
	// the rules see the things of stacks like any other thing (engine/stacks.ts); `conn.space` is the space itself
	const space = stacked(conn.space);
	const msgLeaseMs = envMs("SPACES_MMO_MSG_LEASE_MS", 2 * 60_000);
	const TXN_MS = envMs("SPACES_MMO_TXN_MS", 15_000);
	const halt = new AbortController();
	const SLOW_MS = Number(process.env.SPACES_MMO_SLOW_MS ?? 0);

	// the world's recurring jobs run as dates in world time (engine/schedule.ts, worldevents.ts tickJobs): whichever worker
	// takes a due date runs the job, once
	const job = (fn: (live: WorldDef) => Promise<void>) => () => stableTerrain(space, async () => fn(await spatialWorld(space, w)));
	const runs: Record<string, () => Promise<void>> = {
		fire: job(async (live) => { await fireTick(space, live, msgLeaseMs); await chainTick(space, live, msgLeaseMs); }),
		fog: job((live) => fogTick(space, live, msgLeaseMs)),
		flood: job(async (live) => { if (await byPeoplesPace(space)) await floodTick(space, live, msgLeaseMs); }),
		sweep: job(async (live) => { await syncRates(space); await sweepTick(space, live); }),
		orders: job(async (live) => { await ordersTick(space, live); await feastTick(space, live); await goalTick(space, live, others.values(), msgLeaseMs); }),
		market: job(async (live) => { await marketTick(space, live); await shipCallTick(space, live, msgLeaseMs); await postTick(space, live, others.values()); await welcomeTick(space, live, others.values()); }),
		storm: job(async (live) => { if (!(await byPeoplesPace(space))) return; const room = await stormTick(space, live, msgLeaseMs); await stormFillsBarrels(space, live, room); await stormTurnsMills(space, live, room); await stormRaisesWind(space, live, room, msgLeaseMs); }),
		wind: job(async (live) => { if (process.env.SPACES_MMO_WIND !== "0") await windTick(space, live, msgLeaseMs); }),
		garden: job(async (live) => { await gardenTick(space, live); await commonsTick(space, live); await treeTick(space, live); await fieldTick(space, live, msgLeaseMs); await cartTick(space, live, msgLeaseMs); await passageTick(space, msgLeaseMs); await careTick(space, live); }),
		wild: job(async (live) => { await wildTick(space, live, msgLeaseMs); await meadowTick(space, live, msgLeaseMs); }),
		epoch: async () => {
			await job(async (live) => { await epochTick(space, live, msgLeaseMs); await settlementTick(space, live, msgLeaseMs); await roadTick(space, live, msgLeaseMs); await motionTick(space, live, msgLeaseMs); await showTick(space, live, msgLeaseMs); await loanTick(space, live, msgLeaseMs); await seasonTick(space, live, msgLeaseMs); })();
			// decided on the copy of the world first, without a lock (growth.ts); the copy is made below, before any job runs
			await growthTick(space, w, msgLeaseMs, mirror ? { readAll: (t) => mirror.readAll(t), fresh: () => mirror.fresh() } : space);
		},
	};
	const handlers = { ...SCHEDULE_HANDLERS, tick: tickHandler(runs) };
	// a region's world worker reaches the other regions: to deliver the characters that took a ferry out of it
	// (engine/handover.ts), and so its loader spawns no thing that exists in another region already
	const others = new Map<string, SpaceLike>(), otherConns: Array<{ close: () => void }> = [];
	if (region) for (const [id, address] of regionAddresses(full, "")) if (id !== region) { const c = connectSpace(address); others.set(id, stacked(c.space)); otherConns.push(c); }
	const elsewhere = async (itemId: string) => {
		for (const s of [space, ...others.values()]) {
			if (s !== space && (await s.readAll({ type: "Item", fields: { itemId } }, { limit: 1 })).length) return true;
			// a thing on a ferry: in a Handover, in neither region's things
			if ((await s.readAll({ type: "Handover" })).some((h) => ((h.fields.items ?? []) as Array<{ fields: { itemId?: unknown } }>).some((i) => i.fields.itemId === itemId))) return true;
		}
		return false;
	};
	await refuseOtherWorld(space, full, region).catch((e) => { conn.close(); for (const c of otherConns) c.close(); throw e; });
	await checkGridFormat(space, w).catch((e) => { conn.close(); for (const c of otherConns) c.close(); throw e; });
	const loaded = await loadIntoSpace(space, w, region ? { elsewhere } : {}).catch((e) => { conn.close(); for (const c of otherConns) c.close(); throw e; });
	const proc = announce(space, "world");
	const delivering = region ? deliver(space, others, full, halt.signal) : Promise.resolve();
	// what a player sends to a chest in another region (engine/courier.ts)
	const couriering = region ? carryCouriers(space, others, full, halt.signal) : Promise.resolve();
	if (loaded.loaded) console.log(`[world] loaded ${w.id} version ${w.version}${loaded.spawned.length ? `, placed ${loaded.spawned.join(", ")}` : ""}`);
	// the islands count at once: one that qualified before the epochs came need not wait for the job's first date
	await epochTick(space, w, msgLeaseMs).catch((e) => console.error("[world] epoch count", e));
	const tokens = await ensureTokens(space);
	if (tokens) console.log(`[world] wrote ${tokens} missing tokens`);

	/** In `txn`: the character's token and its oldest intent, or null (another worker has the token, or no intent is
	 *  left). Only the token's holder takes a character's intents, so all of them are visible here; a take finds the
	 *  oldest match first. */
	const claim = async (txn: string, charId: string): Promise<IntentFields | null> => {
		if (!(await space.takeIfExists(actorToken(charId), NO_WAIT, { txn }))) return null;
		const e = await space.takeIfExists({ type: "Intent", fields: { charId } }, NO_WAIT, { txn });
		return e ? fieldsOf<IntentFields>(e) : null;
	};

	/** A new transaction holding the character's token and its oldest intent (claim); the intent is null when either is
	 *  missing (the transaction is then only aborted). The intent is taken only with the token in hand, in a call of its
	 *  own: a worker that held it for a moment without the token would hide it, and the token's holder would run the next one. */
	// Batching needs a space that offers it (an older one refuses): asked once.
	const batch = await batching(conn.space);
	// a copy of the world in this process answers the commands' snapshot reads (Mirror); it needs batching (the reads go
	// through bufferedTxn)
	const mirror = batch && process.env.SPACES_MMO_WORLD_INTENTS !== "0" && process.env.SPACES_MMO_MIRROR !== "0" ? new Mirror(conn.space) : null;
	await mirror?.ready();
	const begin = async (charId: string): Promise<{ txn: string; intent: IntentFields | null }> => {
		if (!batch) {
			const txn = (await space.createTransaction(TXN_MS)).id;
			try { await pinTerrain(space, txn); return { txn, intent: await claim(txn, charId) }; }
			catch (e) { await space.abort(txn).catch(() => {}); throw e; }
		}
		const [t, terrain, token] = (await batch.batch([{ op: "begin", lease: TXN_MS }, { op: "read", template: WORLD_LOCK, txn: "$" }, { op: "take", template: actorToken(charId), txn: "$" }])) as [{ id: string }, { entry: Taken | null }, { entry: Taken | null }];
		if (!terrain.entry || !token.entry) return { txn: t.id, intent: null };
		const intent = await space.takeIfExists({ type: "Intent", fields: { charId } }, NO_WAIT, { txn: t.id });
		return { txn: t.id, intent: intent ? fieldsOf<IntentFields>(intent) : null };
	};
	/** The space for the rest of a command under `txn`, and how it ends: with batching its writes go with the commit (the
	 *  character's token written back last) in one call. */
	const finishing = (txn: string, charId: string): { space: SpaceLike; commit(): Promise<void> } => {
		if (!batch) return { space, async commit() { await space.write(actorToken(charId), txn, FOREVER); await space.commit(txn); } };
		const b = bufferedTxn(batch, txn, mirror);
		return { space: stacked(b.space), commit: () => b.commit([{ op: "write", entry: actorToken(charId), txn, lease: FOREVER }]) };
	};

	/** One entry by template from the snapshot (no commit); only when none is visible, a read that waits while another
	 *  transaction holds it (a character being moved by a give, an account in the middle of its registration). */
	const one = async (tmpl: { type: string; fields: Record<string, unknown> }, waitMs: number) =>
		(mirror ? mirror.readAll(tmpl as never, 1) : await space.readAll(tmpl as never, { limit: 1 }))[0] ?? (await space.readIfExists(tmpl as never, waitMs));

	/** A refusal: in a transaction of its own (again holding the token), the intent is consumed and the actor told. */
	const refuse = async (actor: CharacterFields, text: string, ask?: TranslateFields) => {
		let txn: string | null = null;
		try {
			const b = await begin(actor.charId);
			txn = b.txn;
			if (!b.intent) { await space.abort(txn); return; }
			const end = finishing(txn, actor.charId);
			if (ask) await end.space.write({ type: "Translate", fields: ask as never }, txn, 60_000);
			await msg({ space: end.space, txn, actor, msgLeaseMs }, actor.charId, ask ? "info" : "error", text);
			await end.commit();
		} catch { if (txn) await space.abort(txn).catch(() => {}); }
	};

	/** Runs the oldest intent of one character. "ran"; "held": another worker serves this character right now. */
	const serve = async (charId: string): Promise<"ran" | "held"> => {
		const t0 = Date.now(), { txn, intent } = await begin(charId);
		let actor: CharacterFields | null = null;
		try {
			// another worker serves this character right now (tokens are written with every character, and for older
			// ones when a worker starts)
			if (!intent) { await space.abort(txn); return "held"; }
			await mirror?.fresh();
			const a = await one({ type: "Character", fields: { charId } }, 5_000);
			const end = finishing(txn, charId);
			if (a) {
				actor = fieldsOf<CharacterFields>(a);
				// a step reads the account only if a lock asks (no command sets, no lock of its own): one read less on the
				// path players use most
				const accountId = actor.accountId;
				const loadAccount = async () => { const e = await one({ type: "Account", fields: { accountId } }, 2_000); return e ? fieldsOf<AccountFields>(e) : null; };
				const account = /^step\s/.test(intent.line) ? null : await loadAccount();
				await execute({ space: end.space, txn, world: await spatialWorld(end.space, w), actor, account, ...(account ? {} : { loadAccount }), msgLeaseMs, cache: {}, ...(others.size ? { elsewhere: others } : {}), ...(intent.asked ? { asked: intent.asked } : {}), ...(intent.lang ? { lang: intent.lang } : {}), ...(intent.step ? { step: intent.step } : {}) }, intent.line);
			}
			await end.commit();
			if (SLOW_MS && Date.now() - intent.at > SLOW_MS) console.error(`[world] slow: ${charId} "${intent.line.slice(0, 40)}" ${Date.now() - intent.at} ms after it was typed, ${Date.now() - t0} ms to run`);
			return "ran";
		} catch (e) {
			await space.abort(txn).catch(() => {});
			// a refusal is told and its intent consumed (it would only fail again); anything else (the space busy, a
			// conflict) leaves the intent for another try a moment later, and one that keeps failing lapses with its lease
			if (e instanceof CommandError) { if (actor) await refuse(actor, e.message, e instanceof AskModel ? e.translate : undefined); return "ran"; }
			// a command that would write more than one commit carries fails the same way every time: told, not tried again
			if (/could write \d+ bytes; the limit is/.test((e as Error).message)) {
				console.error("[world] command too large:", charId, intent?.line.slice(0, 60), (e as Error).message);
				if (actor) await refuse(actor, "Das ist zu viel auf einmal. Versuch es mit einer kleineren Menge.");
				return "ran";
			}
			console.error("[world] command failed:", (e as Error).message);
			await new Promise((r) => setTimeout(r, 500));
			return "ran";
		}
	};

	// Lanes: up to LANES characters are served at once (each character's commands one after another, in order). Every
	// character with waiting intents gets a lane in turn, the one waiting longest first, so a character that types a
	// lot holds one lane and no one waits behind its queue.
	const LANES = Math.max(1, Math.floor(envMs("SPACES_MMO_WORLD_LANES", 16)));
	const busy = new Set<string>(); // characters a lane of this worker serves now
	const heldElsewhere = new Map<string, number>(); // character -> until when another worker is assumed to serve it
	let laneDone: () => void = () => {};
	const takesIntents = process.env.SPACES_MMO_WORLD_INTENTS !== "0";
	const loop = (async () => {
		while (takesIntents && !halt.signal.aborted) {
			try {
				const free = LANES - busy.size;
				const settled = new Promise<void>((r) => (laneDone = r));
				if (free > 0) {
					// a growth run's turn (model.ts GROWTH_TURN): no new command until it is over, read from the copy of the
					// world (no call to the space) or, without one, from the space
					if (mirror ? mirror.readAll(GROWTH_TURN, 1).length : await space.count(GROWTH_TURN)) {
						await Promise.race([settled, new Promise((r) => setTimeout(r, 20))]);
						continue;
					}
					// the oldest intents, a few per free lane; when they belong to fewer characters than there are free lanes (one
					// character's many waiting commands, or those of characters already served), a wider window, up to what every
					// lane's character may have waiting (the gateway's MAX_WAITING): one character's queue never hides the others
					// (code audit 2026-11-30, finding 12: the gateway's rate alone did not prevent it)
					let limit = Math.max(8, free * 4), pending: Awaited<ReturnType<typeof space.readAll>>, chars: string[];
					for (;;) {
						pending = await space.readAll({ type: "Intent" }, { limit });
						const now = Date.now();
						chars = [];
						for (const p of pending) {
							const charId = String(p.fields.charId);
							if (busy.has(charId) || chars.includes(charId) || (heldElsewhere.get(charId) ?? 0) > now) continue;
							chars.push(charId);
							if (chars.length >= free) break;
						}
						if (chars.length >= free || pending.length < limit || limit >= INTENT_WINDOW_MAX * (LANES + 1)) break;
						limit = Math.min(limit * 4, INTENT_WINDOW_MAX * (LANES + 1));
					}
					if (!pending.length && !busy.size) { await awaitWork(space, { type: "Intent" }, halt.signal); continue; }
					for (const charId of chars) {
						busy.add(charId);
						void serve(charId).then((r) => { if (r === "held") heldElsewhere.set(charId, Date.now() + 20); else heldElsewhere.delete(charId); }, () => {})
							.finally(() => { busy.delete(charId); laneDone(); });
					}
					if (chars.length) continue; // look for more work while these run
					// every waiting character is served (here or by another worker): wait for a lane or a moment
					await Promise.race([settled, new Promise((r) => setTimeout(r, busy.size ? 50 : 20))]);
					continue;
				}
				await settled;
			} catch (e) {
				if (halt.signal.aborted) break;
				console.error("[world] intent loop:", (e as Error).message);
				await new Promise((r) => setTimeout(r, 1000));
			}
		}
		while (busy.size) await new Promise<void>((r) => { laneDone = r; setTimeout(r, 100); });
	})();

	// the world's dates (engine/schedule.ts): whichever worker takes a due one serves it, once
	const guard = new ClockGuard({ toleranceMs: envMs("SPACES_MMO_CLOCK_TOLERANCE_MS", 5 * 60_000) });
	const scheduling = (async () => {
		while (!halt.signal.aborted) {
			let wait = 1000;
			try { wait = await runSchedules(space, handlers, { txnMs: TXN_MS, maxWaitMs: 1000, guard }); }
			catch (e) { if (!halt.signal.aborted) console.error("[world] schedules:", (e as Error).message); }
			await abortableSleep(halt.signal, wait);
		}
	})();

	/** Characters of guest accounts that lapsed are removed, with what they carried, their cell, what they gave to
	 *  the fires and how they travelled (else every guest that ever played would stay in the space, and every read of
	 *  a type would read them). A fire's contributions stay in the fire's region, so with regions they are taken
	 *  there too. Of a registered account nothing is ever deleted — no contribution, no reputation, no trips: its
	 *  account still exists, so this loop never sees its character, and a character not found for a round (held by a
	 *  transaction, say) is no reason to take anything of anyone. An account held by a transaction (a registration
	 *  in progress) is skipped this round. */
	const all = [space, ...others.values()];
	const cleanup = async () => {
		for (const c of await space.readAll({ type: "Character", fields: { guest: true } })) {
			const ch = fieldsOf<CharacterFields>(c);
			try {
				if (await readExisting(space, { type: "Account", fields: { accountId: ch.accountId } })) continue;
			} catch (e) { if (e instanceof StillHeld) continue; throw e; }
			await space.takeIfExists({ type: "Character", id: c.id }, NO_WAIT);
			await space.takeIfExists(actorToken(ch.charId), NO_WAIT);
			for (const type of ["Item", "Spot", "Contribution", "Travel"]) {
				const key: Record<string, string> = type === "Item" ? { location: ch.charId } : { charId: ch.charId };
				for (const s of type === "Contribution" ? all : [space]) for (const e of await s.readAll({ type, fields: key })) await s.takeIfExists({ type, id: e.id }, NO_WAIT);
			}
			// its services to the community (engine/deeds.ts) lie where they were done, by account
			for (const s of all) for (const e of await s.readAll({ type: "Deed", fields: { accountId: ch.accountId } })) await s.takeIfExists({ type: "Deed", id: e.id }, NO_WAIT);
		}
	};
	/** What an NPC carries beyond `packMax` of one kind spoils, coins beyond `coinMax` go back into the world's purse: the
	 *  settlers harvest more than they sell and the gardener gathers seeds every world hour, and every thing is an entry
	 *  that each read of the things reads (a region held 18,000 of them). Players keep all they have. At most `budget` go
	 *  a round, so a large heap goes over a few rounds. */
	const packMax = Number(process.env.SPACES_MMO_NPC_PACK_MAX ?? 24), coinMax = Number(process.env.SPACES_MMO_NPC_COIN_MAX ?? 50);
	const spoil = async (budget = 500) => {
		for (const ch of await space.readAll({ type: "Character" })) {
			const id = String(ch.fields.charId);
			if (!id.startsWith("npc-")) continue;
			const kinds = new Map<string, string[]>();
			for (const e of await space.readAll({ type: "Item", fields: { location: id } })) kinds.set(String(e.fields.proto), [...(kinds.get(String(e.fields.proto)) ?? []), e.id]);
			for (const [proto, ids] of kinds) for (const e of ids.slice(proto === w.currency ? coinMax : packMax)) {
				if (budget-- <= 0) return;
				await space.takeIfExists({ type: "Item", id: e }, NO_WAIT);
			}
		}
	};
	// the jobs of the intervals that run now: close waits for them, so none is cut off inside its transaction (a cut one
	// keeps what it took held until its lease runs out, also for the next start on the same store)
	const running = new Set<Promise<void>>();
	const periodic = (run: () => Promise<unknown>, what: string) => () => { if (halt.signal.aborted) return; const p = run().then(() => {}, (e) => console.error(`[world] ${what}:`, (e as Error).message)).finally(() => running.delete(p)); running.add(p); };
	const spoiling = setInterval(periodic(spoil, "npc packs"), envMs("SPACES_MMO_NPC_PACK_MS", 10 * 60_000));
	spoiling.unref?.();
	const sweep = setInterval(periodic(cleanup, "cleanup"), envMs("SPACES_MMO_CLEANUP_MS", 60_000));
	sweep.unref?.();
	// the cells of characters that went offline (engine/occupancy.ts): they block nobody, but every read of a room's cells reads them
	const spots = setInterval(periodic(() => sweepSpots(space), "spots"), envMs("SPACES_MMO_SPOT_SWEEP_MS", 30_000));
	spots.unref?.();
	// like things in chests into stacks (docs/stapel-plan-2026-12-25.en.md): off unless SPACES_MMO_STACKS=1
	const stacking = process.env.SPACES_MMO_STACKS === "1" ? setInterval(periodic(() => compactChests(conn.space, full), "stacks"), envMs("SPACES_MMO_STACKS_MS", 5 * 60_000)) : null;
	stacking?.unref?.();

	return {
		space,
		cleanup,
		spoil,
		async close() { halt.abort(); clearInterval(sweep); clearInterval(spots); clearInterval(spoiling); if (stacking) clearInterval(stacking); await Promise.all(running); await loop; await scheduling; await delivering; await couriering; mirror?.close(); await proc.stop(); for (const c of otherConns) c.close(); conn.close(); },
	};
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
	// started together with the space (the dev runner restarts both on a change): wait until its socket is there
	let world: Awaited<ReturnType<typeof startWorld>> | undefined;
	// SPACES_MMO_SEED: the worker's chance from that seed (the arena's episodes, codemode-chat/docs/codemode-planung.en.md); the clock stays real
	const seed = process.env.SPACES_MMO_SEED ? Number(process.env.SPACES_MMO_SEED) : null;
	if (seed !== null && !(Number.isInteger(seed) && seed >= 0 && seed <= 0xffffffff)) throw new Error("SPACES_MMO_SEED: an integer from 0 to 2^32 - 1");
	const begin = () => (seed === null ? startWorld() : withSource(seeded(seed, () => Date.now()), () => startWorld()));
	for (let tries = 0; !world; tries++) {
		try { world = await begin(); }
		catch (e) {
			// a job of a process that was killed pins the terrain until its lease ends (stableTerrain): the next start waits
			const locked = /world lock stayed taken/.test((e as Error).message);
			if (tries >= 30 || !(locked || /ENOENT|ECONNREFUSED/.test((e as Error).message))) throw e;
			if (!tries) console.log(`[world] waiting for the ${locked ? "world lock" : "space"} …`);
			await new Promise((r) => setTimeout(r, 1000));
		}
	}
	// the close waits for the job that runs (a sweep, a command); cut off it would leave what it took held until its lease
	// runs out, also for the next start: the deadline lies past a job's wait for a lock (LOCK_WAIT_MS)
	const shutdown = async () => { setTimeout(() => process.exit(0), LOCK_WAIT_MS + 5_000).unref(); await world.close(); process.exit(0); };
	process.on("SIGINT", () => void shutdown());
	process.on("SIGTERM", () => void shutdown());
	// the starter and the tests wait for this line; it comes after the handlers, since whoever reads it may signal at once
	console.log(`[world] ready (${process.env.SPACES_MMO_WORLD || "leuchtfeuer"}${process.env.SPACES_MMO_REGION ? `, region ${process.env.SPACES_MMO_REGION}` : ""})`);
}

/** A world worker loads its own part of the world only (2026-11-11, docs/rust-portierung.en.md R8.6): once a worker that was
 *  told no region loaded the whole world into a region's space, and its rooms, fires, fog and NPCs of the other regions
 *  stayed there. Without a region it refuses a space that is a region's (an NPC was born there) or when the regions are
 *  configured; in a region, a space that holds a room of another region. */
export async function refuseOtherWorld(space: SpaceLike, full: WorldDef, region: string): Promise<void> {
	if (!region) {
		if (process.env.SPACES_MMO_REGIONS?.trim()) throw new Error("SPACES_MMO_REGIONS names regions but SPACES_MMO_REGION none: a world worker without a region would load the whole world into one region's space");
		if ((await space.readAll({ type: "NpcBorn" }, { limit: 1 })).length) throw new Error("this space is a region's (it holds NpcBorn markers): start the world worker with SPACES_MMO_REGION");
		return;
	}
	for (const e of await space.readAll({ type: "Room" })) {
		const owner = regionOfRoom(full, String(e.fields.roomId));
		if (owner !== null && owner !== region) throw new Error(`this space holds the room ${String(e.fields.roomId)} of the region ${owner}, not one of ${region}: the wrong space, or one the whole world was loaded into`);
	}
}
