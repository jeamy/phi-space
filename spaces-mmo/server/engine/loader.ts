// Loading a world definition into the space (Evennia's batch processors; docs/evennia-abbildung.en.md). Under the world
// lock and in one transaction: rooms, exits, prototypes and help topics are written when missing, or replaced when the
// space holds an older version of the world (or `replace` is asked for); a placed item is spawned only while no item
// with its itemId exists anywhere, so a restart never brings back what a player picked up, and two world workers
// starting together cannot both spawn it. Rooms and things builders made are never touched; NPCs the world no longer
// has are taken out.
import { FOREVER, NO_WAIT, type SpaceLike } from "phi-spaces";
import { timeScale } from "./time.ts";
import { ensureSchedule } from "./schedule.ts";
import { worldSchedules } from "./worldevents.ts";
import { decayNowOf } from "./clock.ts";
import { DEFAULT_START_HOUR, initialClock, patience, worldNow } from "./worldtime.ts";
import { ensureIslandLock, ensureRoomLock, holdRoom } from "./room-lock.ts";
import { cellKey, claimedIn, freeCellNear, footprint, footprintCells, writeFootprint } from "./occupancy.ts";
import { SUPPORTED_OCCUPANCY, type GridFormatFields } from "../../shared/grid-format.ts";
import { actorToken, fieldsOf, WORLD_LOCK, type AccountFields, type BeaconFields, type CharacterFields, type ExitFields, type FogFields, type RoomFields, type RoomGrowthFields, type WorldClockFields, type WorldLoadedFields } from "../model.ts";
import { grownDecor, grownGround, grownPoint } from "./room-growth.ts";
import { readExisting, StillHeld, peek } from "../space.ts";
import { resolveFrom, spawn } from "./prototypes.ts";
import { draftOf } from "./typeclasses.ts";
import type { WorldDef } from "./world.ts";
import { timeNow } from "./source.ts";
import { FREE_CELL_RADIUS } from "../../shared/rules.ts";

export type LoadResult = { loaded: boolean; version: number; spawned: string[] };

/** Writes the missing actor tokens (one per character), under the world lock so two workers never write two tokens for
 *  one character. A token held right now by a worker exists. */
export async function ensureTokens(space: SpaceLike): Promise<number> {
	const txn = (await space.createTransaction(30_000)).id;
	try {
		if (!(await space.take(WORLD_LOCK, 20_000, { txn }))) throw new Error("the world lock stayed taken");
		const wanted = (await space.readAll({ type: "Character" })).map((e) => actorToken(String(e.fields.charId)));
		let written = 0;
		for (const token of wanted) {
			try { if (await readExisting(space, token, { txn })) continue; } catch (e) { if (e instanceof StillHeld) continue; throw e; }
			await space.write(token, txn, FOREVER);
			written++;
		}
		await space.write({ type: WORLD_LOCK.type, fields: { ...WORLD_LOCK.fields } }, txn, FOREVER);
		await space.commit(txn);
		return written;
	} catch (e) { await space.abort(txn).catch(() => {}); throw e; }
}

/** Rooms (and exits) one transaction of the load writes at most: a whole world in one would outgrow a commit
 *  (maxCommitBytes, which a frame of the change stream must carry). */
/** Rooms one transaction writes at most: one grown to 80 × 56 is some 10 KiB, counted as taken and as written, and a commit carries 192 KiB. With
 *  twelve the worlds of West and Ost did not start any more once their rooms had grown (big, 2027-01-02). */
const ROOMS_PER_TXN = 4;
/** Prototypes and help topics one transaction writes at most (200 prototypes outgrew a commit, version 72). */
const TEXTS_PER_TXN = 80;
/** The things in the packs of the NPCs per transaction. */
const THINGS_PER_TXN = 100;

/** `fn` in a transaction of its own that holds the world lock. */
async function underLock<T>(space: SpaceLike, txnMs: number, fn: (txn: string) => Promise<T>): Promise<T> {
	const txn = (await space.createTransaction(txnMs)).id;
	try {
		if (!(await space.take(WORLD_LOCK, 20_000, { txn }))) throw new Error("the world lock stayed taken");
		const v = await fn(txn);
		await space.write({ type: WORLD_LOCK.type, fields: { ...WORLD_LOCK.fields } }, txn, FOREVER);
		await space.commit(txn);
		return v;
	} catch (e) { await space.abort(txn).catch(() => {}); throw e; }
}

/** Once, when a store of an older world is loaded (BuildingDef.grace): a player's building or estate whose term is over gets a
 *  new one, so nothing a stuck sweep left standing falls with the update that mends the sweep. A load cut off half way does it
 *  again: what has its new term is not overdue then. */
async function graceOverdue(space: SpaceLike, w: WorldDef, txnMs: number): Promise<void> {
	const g = w.building?.grace, marker = await peek(space, { type: "WorldLoaded", fields: { worldId: w.id } });
	if (!g || !marker || fieldsOf<WorldLoadedFields>(marker).version >= g.version) return;
	const now = await decayNowOf(space);
	const late = [...(await space.readAll({ type: "Building" })), ...(await space.readAll({ type: "Estate" }))].filter((e) => Number(e.fields.untilWorldMs) <= now && !String(e.fields.accountId).startsWith("npc-"));
	for (let i = 0; i < late.length; i += ROOMS_PER_TXN) await underLock(space, txnMs, async (txn) => {
		for (const l of late.slice(i, i + ROOMS_PER_TXN)) {
			const e = await space.takeIfExists({ type: l.type, id: l.id }, 5_000, { txn });
			if (e) await space.write({ type: e.type, types: e.types.slice(1), fields: { ...e.fields, untilWorldMs: now + g.ms } as never }, txn, FOREVER);
		}
	});
	if (late.length) console.warn(`[world] ${late.length} overdue buildings and estates get a new term`);
}

/** `elsewhere`: whether a thing exists outside this space (in a region: in another region's space, or in a character
 *  crossing on a ferry). A placed thing or an NPC's purse is spawned only where it exists nowhere at all. */
export async function loadIntoSpace(space: SpaceLike, w: WorldDef, o: { replace?: boolean; txnMs?: number; elsewhere?: (itemId: string) => Promise<boolean> } = {}): Promise<LoadResult> {
	const txnMs = o.txnMs ?? 30_000;
	const growthAt = async (txn: string, roomId: string): Promise<RoomGrowthFields> => {
		const e = await peek(space, { type: "RoomGrowth", fields: { roomId } }, { txn });
		return e ? fieldsOf<RoomGrowthFields>(e) : { roomId, east: 0, south: 0 };
	};
	const at = async <T extends { x: number; y: number }>(txn: string, roomId: string, p: T): Promise<T> => grownPoint(p, await growthAt(txn, roomId));
	const elsewhere = o.elsewhere ?? (async () => false);
	/** Writes `draft` keyed by `key` in `txn`: when missing, or (replacing) instead of what is there. */
	const upsert = async (txn: string, replace: boolean, type: string, key: Record<string, string>, draft: Parameters<SpaceLike["write"]>[0]) => {
		const old = await peek(space, { type, fields: key }, { txn });
		if (old && !replace) return;
		if (old) await space.take({ type, id: old.id }, NO_WAIT, { txn });
		await space.write(draft, txn, FOREVER);
	};
	// whether this load replaces: the marker of the version loaded, which only the last transaction writes (a load cut
	// off half way is done again in full by the next start)
	const replace = await underLock(space, txnMs, async (txn) => {
		const marker = await peek(space, { type: "WorldLoaded", fields: { worldId: w.id } }, { txn });
		// an empty store takes this binary's grid format (shared/grid-format.ts; the start check refused any other)
		if (!marker && !(await peek(space, { type: "GridFormat" }, { txn }))) {
			const format: GridFormatFields = { worldId: w.id, gridScale: w.gridScale ?? 1, ...(w.derivedFrom !== undefined ? { derivedFrom: w.derivedFrom } : {}), occupancy: SUPPORTED_OCCUPANCY, state: "complete" };
			await space.write({ type: "GridFormat", fields: format as never }, txn, FOREVER);
		}
		return !!o.replace || (marker ? fieldsOf<WorldLoadedFields>(marker).version : 0) < w.version;
	});
	for (let i = 0; i < w.rooms.length; i += ROOMS_PER_TXN) await underLock(space, txnMs, async (txn) => {
		for (const r of w.rooms.slice(i, i + ROOMS_PER_TXN)) {
			const grown = await peek(space, { type: "RoomGrowth", fields: { roomId: r.roomId } }, { txn }), g = grown ? fieldsOf<RoomGrowthFields>(grown) : { east: 0, south: 0 }, decor = grownDecor(r.decor, g); // what a room grew stays
			await upsert(txn, replace, "Room", { roomId: r.roomId }, draftOf("Room", w.typeclasses, { roomId: r.roomId, name: r.name, desc: r.desc, ground: grownGround(r.ground, g, w.growth?.tile ?? ","), ...(decor ? { decor } : {}), spawn: grownPoint(r.spawn, g), ...(r.map ? { map: r.map } : {}), ...(r.island ? { island: r.island } : {}) } satisfies RoomFields));
			// the room's lock (room-lock.ts), with the room; and its island's, once
			await ensureRoomLock(space, txn, r.roomId);
			if (r.island) await ensureIslandLock(space, txn, r.island);
		}
	});
	// a room the game made before the locks were there (a dug room, an inside) gets its lock too. The room is taken first,
	// so one being dropped (its lock taken in the dropper's transaction, interior.ts dropInterior) is left alone: taken
	// already, it is passed over; not yet, the dropper finds it held and leaves it, with the one lock written here; a lock
	// the dropper holds already is there (ensureRoomLock)
	const locked = new Set((await space.readAll({ type: "RoomLock" })).map((e) => String(e.fields.room)));
	const lockless = (await space.readAll({ type: "Room" })).map((e) => String(e.fields.roomId)).filter((r) => !locked.has(r));
	for (let i = 0; i < lockless.length; i += ROOMS_PER_TXN) await underLock(space, txnMs, async (txn) => {
		for (const roomId of lockless.slice(i, i + ROOMS_PER_TXN)) {
			const room = await space.takeIfExists({ type: "Room", fields: { roomId } }, NO_WAIT, { txn });
			if (!room) continue;
			await space.write({ type: room.type, types: room.types.slice(1), fields: room.fields as never }, txn, FOREVER);
			await ensureRoomLock(space, txn, roomId);
		}
	});
	for (let i = 0; i < w.exits.length; i += ROOMS_PER_TXN * 4) await underLock(space, txnMs, async (txn) => {
		for (const e of w.exits.slice(i, i + ROOMS_PER_TXN * 4)) {
			const { room, ...rest } = await at(txn, e.room, e);
			const destGrowth = await growthAt(txn, e.destination);
			await upsert(txn, replace, "Exit", { exitId: e.exitId }, draftOf("Exit", w.typeclasses, { ...rest, arrive: grownPoint(e.arrive, destGrowth), arriveGrowthRevision: destGrowth.steps?.length ?? 0, location: room, locks: e.locks ?? "" } satisfies ExitFields));
		}
	});
	// prototypes and help topics in transactions of their own too: with the things and dates below they
	// outgrow one commit
	for (let i = 0; i < w.prototypes.length; i += TEXTS_PER_TXN) await underLock(space, txnMs, async (txn) => { for (const p of w.prototypes.slice(i, i + TEXTS_PER_TXN)) await upsert(txn, replace, "Prototype", { key: p.key }, { type: "Prototype", fields: p as never }); });
	for (let i = 0; i < w.help.length; i += TEXTS_PER_TXN) await underLock(space, txnMs, async (txn) => { for (const h of w.help.slice(i, i + TEXTS_PER_TXN)) await upsert(txn, replace, "HelpEntry", { key: h.key }, { type: "HelpEntry", fields: h as never }); });
	// the NPCs in transactions of their own as well, a dozen at a time: with what they carry they outgrow one commit
	// in a region (engine/regions.ts) an NPC is created where it starts, once: a marker stays when it walks on into
	// another region, so this region does not make it a second time
	const here = new Set(w.rooms.map((r) => r.roomId));
	const packs: Array<{ charId: string; proto: string; itemId: string }> = [];
	for (let i = 0; i < w.npcs.length; i += ROOMS_PER_TXN) await underLock(space, txnMs, async (txn) => {
		for (const n of w.npcs.slice(i, i + ROOMS_PER_TXN)) {
			if (w.region && !here.has(n.room)) continue;
			const charId = `npc-${n.npcId}`;
			let exists: boolean;
			try { exists = !!(await readExisting(space, { type: "Character", fields: { charId } }, { txn })); } catch (e) { if (e instanceof StillHeld) continue; throw e; }
			if (!exists && w.region && (await peek(space, { type: "NpcBorn", fields: { charId } }, { txn }))) continue;
			if (!exists && w.region) await space.write({ type: "NpcBorn", fields: { charId } }, txn, FOREVER);
			if (!exists) {
				const now = timeNow();
				await space.write({ type: "Account", fields: { accountId: charId, name: n.name, guest: false, admin: false, npc: true, ...(n.settler ? { settler: true } : {}), createdAt: now, touchedAt: now } satisfies AccountFields as never }, txn, FOREVER);
				await space.write({ type: "Character", fields: { charId, accountId: charId, name: n.name, room: n.room, ...await at(txn, n.room, { x: n.x, y: n.y }), skin: n.skin, guest: false } satisfies CharacterFields as never }, txn, FOREVER);
				await space.write(actorToken(charId), txn, FOREVER);
			}
			if (!exists || replace) for (const c of n.carry ?? []) for (let k = 1; k <= c.count; k++) packs.push({ charId, proto: c.proto, itemId: `${charId}-${c.proto}-${k}` });
		}
	});
	// what they have in their packs from the start (a trader's purse), each thing by a fixed itemId: with the character,
	// and with a newer world version again what exists nowhere any more (sold on and used up, it comes back like a
	// placed thing), so a new thing in the world file reaches an NPC that is already there. In transactions of their own:
	// one trader's wares alone may come near one commit's limit. A start cut short between them has no marker of this
	// version yet, so the next one fills up the rest
	for (let i = 0; i < packs.length; i += THINGS_PER_TXN) await underLock(space, txnMs, async (txn) => {
		for (const { charId, proto, itemId } of packs.slice(i, i + THINGS_PER_TXN)) {
			try { if (await readExisting(space, { type: "Item", fields: { itemId } }, { txn })) continue; } catch (e) { if (e instanceof StillHeld) continue; throw e; }
			if (await elsewhere(itemId)) continue;
			await spawn(space, txn, w, resolveFrom(w.prototypes, proto)!, { itemId, location: charId, x: -1, y: -1 });
		}
	});
	await graceOverdue(space, w, txnMs);
	const txn = (await space.createTransaction(txnMs)).id;
	try {
		if (!(await space.take(WORLD_LOCK, 20_000, { txn }))) throw new Error("the world lock stayed taken");
		const marker = await peek(space, { type: "WorldLoaded", fields: { worldId: w.id } }, { txn });
		// placed items, when the definition is (re)loaded: only those that exist nowhere (one held right now, being picked
		// up, counts as existing). Between reloads an item a player used up stays gone.
		const spawned: string[] = [];
		if (replace) for (const obj of w.objects) {
			let there: unknown;
			try { there = await readExisting(space, { type: "Item", fields: { itemId: obj.itemId } }, { txn }); } catch (e) { if (e instanceof StillHeld) continue; throw e; }
			if (there || (await elsewhere(obj.itemId))) continue;
			// where somebody built or dug meanwhile it lies beside that; with no free cell near it waits for the next version
			let to: { x: number; y: number } | null = await at(txn, obj.room, { x: obj.x, y: obj.y });
			const claimed = await claimedIn(space, obj.room, txn);
			if (claimed.has(cellKey(to))) to = freeCellNear(w, ((await space.readAll({ type: "Room", fields: { roomId: obj.room } }, { txn }))[0]?.fields.ground as string[] | undefined) ?? [], to, claimed, FREE_CELL_RADIUS);
			if (!to) continue;
			// resolved from the definition, as everywhere in this transaction
			await spawn(space, txn, w, resolveFrom(w.prototypes, obj.proto)!, { itemId: obj.itemId, location: obj.room, x: to.x, y: to.y });
			spawned.push(obj.itemId);
		}
		// Phase 2: beacons (a reload keeps whether one burns), the fog of the rooms they cover, the tickers, the NPCs (with
		// what they carry)
		for (const b of w.beacons) {
			const old = await space.readIfExists({ type: "Beacon", fields: { beaconId: b.beaconId } }, 2_000, { txn });
			if (old && !replace) continue;
			if (old) await space.take({ type: "Beacon", id: old.id }, NO_WAIT, { txn });
			await space.write({ type: "Beacon", fields: { ...await at(txn, b.room, b), lit: old ? !!old.fields.lit : false } satisfies BeaconFields as never }, txn, FOREVER);
		}
		// the scenery: once, and never again what was cleared or on land someone built on meanwhile. What stands on cells
		// of its own is placed under its room's lock (room-lock.ts: a sweep of another worker may change the room), checked
		// against the footprints as the space holds them; a lock held past LOCK_WAIT_MS leaves it to the next start
		const held = new Map<string, boolean>();
		for (const base of w.scenery ?? []) {
			const s = await at(txn, base.room, base);
			if (await space.readIfExists({ type: "Scenery", fields: { sceneryId: s.sceneryId } }, 2_000, { txn }) || await space.readIfExists({ type: "SceneryGone", fields: { sceneryId: s.sceneryId } }, 2_000, { txn })) continue;
			if (!s.through) {
				if (!held.has(s.room)) held.set(s.room, await holdRoom(space, txn, s.room));
				if (!held.get(s.room)) continue;
				const claimed = await claimedIn(space, s.room, txn);
				if (footprintCells(s).some((c) => claimed.has(cellKey(c)))) continue;
			}
			await space.write({ type: "Scenery", fields: { ...s, left: s.work } as never }, txn, FOREVER);
			if (!s.through) await writeFootprint(space, txn, footprint(s.room, s.sceneryId, s));
		}
		for (const room of new Set(w.beacons.flatMap((b) => b.covers))) {
			if (!(await space.readIfExists({ type: "Fog", fields: { room } }, 2_000, { txn }))) await space.write({ type: "Fog", fields: { room, level: w.fog.start } satisfies FogFields as never }, txn, FOREVER);
		}
		// an NPC whose role left the world: its character, account and token go; what it carried lies where it stood
		if (replace) for (const e of await space.readAll({ type: "Character" })) {
			const ch = fieldsOf<CharacterFields>(e);
			if (!ch.charId.startsWith("npc-") || w.npcs.some((n) => `npc-${n.npcId}` === ch.charId)) continue;
			const token = await space.takeIfExists(actorToken(ch.charId), NO_WAIT, { txn });
			if (!token) continue; // a worker runs a command of it right now: the next load
			for (const it of await space.readAll({ type: "Item", fields: { location: ch.charId } }, { txn })) {
				const item = await space.take({ type: "Item", id: it.id }, NO_WAIT, { txn });
				if (item) await space.write({ type: item.type, types: item.types.slice(1), fields: { ...item.fields, location: ch.room, x: ch.x, y: ch.y } as never }, txn, FOREVER);
			}
			await space.take({ type: "Character", id: e.id }, NO_WAIT, { txn });
			await space.takeIfExists({ type: "Account", fields: { accountId: ch.charId } }, NO_WAIT, { txn });
		}
		if (replace) {
			if (marker) await space.take({ type: "WorldLoaded", id: marker.id }, NO_WAIT, { txn });
			await space.write({ type: "WorldLoaded", fields: { worldId: w.id, version: w.version, at: timeNow() } satisfies WorldLoadedFields as never }, txn, FOREVER);
		}
		// the world's clock: made once, with the world (a reload and a restart keep it, so the world goes on where it was)
		let clock = (await peek(space, { type: "WorldClock", fields: { worldId: w.id } }, { txn }))?.fields as unknown as WorldClockFields | undefined;
		if (!clock) { clock = initialClock(w.id, w.startHour ?? DEFAULT_START_HOUR, timeNow(), timeScale()); await space.write({ type: "WorldClock", fields: clock as never }, txn, FOREVER); }
		// a fire from before the world had a clock is dated in real milliseconds, which in world time is far beyond what a fire can
		// hold (`fire.maxMs` of the decay clock, so that many times `patience` in world time): such a flame goes out (the keepers light it
		// again). Without the factor every start put out nearly all fires of a world that lives faster than it decays (big, 2027-01-02)
		for (const f of await space.readAll({ type: "Flame" }, { txn })) if (Number(f.fields.until) > worldNow(clock, timeNow()) + 2 * w.fire.maxMs * patience(clock)) await space.takeIfExists({ type: "Flame", id: f.id }, NO_WAIT, { txn });
		// and its dates in world time (the evening); a date that exists is left to its schedule
		for (const { f, refresh } of worldSchedules(w, clock.epoch, worldNow(clock, timeNow()))) await ensureSchedule(space, txn, f, { refresh });
		await space.write({ type: WORLD_LOCK.type, fields: { ...WORLD_LOCK.fields } }, txn, FOREVER);
		await space.commit(txn);
		return { loaded: replace, version: w.version, spawned };
	} catch (e) { await space.abort(txn).catch(() => {}); throw e; }
}
