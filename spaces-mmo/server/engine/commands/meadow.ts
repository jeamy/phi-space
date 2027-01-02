// The meadow's animals (docs/handel-plan-2026-12-29.en.md, meadow animals): birds, insects, a hedgehog and frogs settle in a place by
// themselves where someone made room for them: grown trees and shrubs, blossom, a compost heap, fallow land, a pond.
//
// - The tick (with the wild, world-host.ts) looks at each place: a kind whose needs are met comes now and then, one of each
//   kind a place. When its home is gone it stays for `stayMs` more, then moves on. A coming, a going and the date between are
//   its only writes. Nothing is ever taken from anyone.
// - They help where they live: some keep pests and weeds off the beds, some pollinate (now and then one more at the harvest),
//   the little owl keeps the mice from the chests.
// - `wiese` tells who lives here and what the others look for; `beobachte` watches one, which is a page in the nature book.
// - Whoever made the home of a new animal gets a point of reputation (deeds.ts, bounded a day like care).
import { FOREVER, NO_WAIT, type SpaceLike } from "phi-spaces";
import { claimedIn } from "../occupancy.ts";
import { fieldsOf, type BedFields, type BuildingFields, type FieldFields, type GoalDoneFields, type MeadowFields, type TreeFields } from "../../model.ts";
import { decayNowOf, worldNowOf } from "../clock.ts";
import type { Command } from "../cmdsets.ts";
import { CommandError, msg, msgOptions, NotUnderstood, roomOf, type CommandCtx } from "../context.ts";
import { creditFor } from "../deeds.ts";
import { random, randomBytes, timeNow } from "../source.ts";
import { walkable, type MeadowDef, type MeadowKind, type MeadowNeed, type WorldDef } from "../world.ts";
import { ARTICLE, distTo, giveBack, type Rect } from "./build.ts";
import { calendar } from "../../../shared/worldtime.ts";
import { SITE_REACH } from "../../../shared/rules.ts";
import { noteNature } from "./nature.ts";
import { beside } from "./wild.ts";

/** A thing that is a home: where it stands and whose it is. */
type Home = Rect & { accountId: string; ownerName: string };
type Seen = { beds: BedFields[]; trees: TreeFields[]; fields: FieldFields[]; buildings: BuildingFields[]; /** the places of the common goal that are freed */ open: ReadonlySet<string> };
const cap = (t: string) => t[0]!.toUpperCase() + t.slice(1);

/** What of a place counts for a need, each piece once (a bed as often as plants in it count). */
function homes(w: WorldDef, n: MeadowNeed, room: string, s: Seen): Home[] {
	const sortOf = (t: TreeFields) => w.trees?.sorts.find((x) => x.key === t.sort);
	if (n.what === "tree" || n.what === "shrub") return s.trees.filter((t) => t.room === room && t.stage === 2 && !!sortOf(t)?.bush === (n.what === "shrub") && (!n.of || n.of.includes(t.sort)));
	if (n.what === "building") return s.buildings.filter((b) => b.room === room && !!n.of?.includes(b.plan));
	if (n.what === "place") return n.of?.includes(room) && s.open.has(room) ? [{ x: -1, y: -1, w: 1, h: 1, accountId: "npc-", ownerName: "" }] : [];
	if (n.what === "wild") return n.of?.includes(room) ? [{ x: -1, y: -1, w: 1, h: 1, accountId: "npc-", ownerName: "" }] : [];
	if (n.what === "fallow") return s.fields.filter((f) => f.room === room && f.stage === "brach");
	const counts = (sort: string, stage: number) => n.what === "flower" ? stage === 2 && w.garden?.sorts.find((x) => x.key === sort)?.kind === "zier" : (stage === 1 || stage === 2) && (!n.of || n.of.includes(sort));
	return s.beds.filter((b) => b.room === room).flatMap((b) => b.plants.filter((p) => counts(p.sort, p.stage)).map(() => b));
}
/** The pieces a kind lives by in a place, or null when a need is not met. */
export function homeOf(w: WorldDef, k: MeadowKind, room: string, s: Seen): Home[] | null {
	const out: Home[] = [];
	for (const n of k.needs) { const h = homes(w, n, room, s); if (h.length < n.count) return null; out.push(...h.slice(0, n.count)); }
	return out;
}

/** A cell of a place to live beside, any of its land. */
function somewhere(w: WorldDef, room: string, rnd: () => number, grass: boolean): Rect {
	const g = (w.allRooms ?? w.rooms).find((r) => r.roomId === room)?.ground ?? [], land: Array<{ x: number; y: number }> = [];
	for (let y = 0; y < g.length; y++) for (let x = 0; x < [...g[y]!].length; x++) if (walkable(w, g, x, y) && (!grass || g[y]![x] === ",")) land.push({ x, y });
	const p = land[Math.floor(rnd() * land.length) % Math.max(1, land.length)] ?? { x: 0, y: 0 };
	return { ...p, w: 1, h: 1 };
}
/** The cells of a place's lakes (water the sea at the rim does not reach) no farther than `reach` from where one can stand. */
export function lakeCells(w: WorldDef, ground: string[], reach: number): Array<{ x: number; y: number }> {
	const h = ground.length, wide = ground[0]?.length ?? 0, wet = (x: number, y: number) => x >= 0 && y >= 0 && x < wide && y < h && !walkable(w, ground, x, y), sea = new Set<number>(), todo: number[] = [];
	const push = (x: number, y: number) => { if (wet(x, y) && !sea.has(y * wide + x)) { sea.add(y * wide + x); todo.push(y * wide + x); } };
	for (let x = 0; x < wide; x++) { push(x, 0); push(x, h - 1); }
	for (let y = 0; y < h; y++) { push(0, y); push(wide - 1, y); }
	while (todo.length) { const c = todo.pop()!, x = c % wide, y = Math.floor(c / wide); push(x + 1, y); push(x - 1, y); push(x, y + 1); push(x, y - 1); }
	const near = (x: number, y: number) => { for (let dy = -reach; dy <= reach; dy++) for (let dx = -reach; dx <= reach; dx++) if (walkable(w, ground, x + dx, y + dy)) return true; return false; };
	const out: Array<{ x: number; y: number }> = [];
	for (let y = 0; y < h; y++) for (let x = 0; x < wide; x++) if (wet(x, y) && !sea.has(y * wide + x) && near(x, y)) out.push({ x, y });
	return out;
}
/** The kinds one may meet in a place: those of the island in the fog and the wild ones only where they live. */
const kindsOf = (d: MeadowDef, room: string) => d.kinds.filter((k) => k.needs.every((n) => (n.what !== "place" && n.what !== "wild") || n.of?.includes(room)));
const isWild = (k: MeadowKind) => k.needs.some((n) => n.what === "wild");
/** Dark enough for what shines: from nine in the evening to four. */
const isNight = (worldMs: number) => { const h = calendar(worldMs).hour; return h >= 21 || h < 4; };

async function tell(space: SpaceLike, leaseMs: number, room: string, text: string, txn: string): Promise<void> {
	await space.write({ type: "Msg", fields: { room, to: "*", kind: "world", text, from: "", at: timeNow() } as never }, txn, leaseMs, await msgOptions(space, { to: "*", kind: "world" }));
}
const meadowIn = async (space: SpaceLike, room?: string) => (await space.readAll({ type: "Meadow", ...(room ? { fields: { room } } : {}) })).map((e) => fieldsOf<MeadowFields>(e));

/** The job (with the wild): who has a home comes now and then, who lost it leaves after a while. */
export async function meadowTick(space: SpaceLike, w: WorldDef, leaseMs: number, rnd: () => number = random): Promise<{ came: number; left: number }> {
	const d = w.meadow, out = { came: 0, left: 0 };
	if (!d) return out;
	const all = async <T extends object>(type: string) => (await space.readAll({ type })).map((e) => fieldsOf<T>(e));
	const s: Seen = { beds: await all<BedFields>("Bed"), trees: await all<TreeFields>("Tree"), fields: await all<FieldFields>("Field"), buildings: await all<BuildingFields>("Building"), open: new Set() };
	const done = new Set((await all<GoalDoneFields>("GoalDone")).map((g) => g.part)), places = new Set(w.rooms.filter((r) => r.goal && done.has(r.goal)).map((r) => r.roomId));
	s.open = places;
	const live = await meadowIn(space), kept = await decayNowOf(space), night = isNight(await worldNowOf(space));
	/** One change of one animal: its entry taken (when it is there) and what follows, in one transaction. */
	const change = async (m: MeadowFields | null, then: (txn: string) => Promise<void>) => {
		const txn = (await space.createTransaction(10_000)).id;
		try {
			if (m && !(await space.takeIfExists({ type: "Meadow", fields: { meadowId: m.meadowId } }, NO_WAIT, { txn }))) { await space.abort(txn); return false; }
			await then(txn);
			await space.commit(txn);
			return true;
		} catch (e) { await space.abort(txn).catch(() => {}); if (/unique entry already exists/.test((e as Error).message)) return false; throw e; }
	};
	for (const m of live) {
		const k = d.kinds.find((x) => x.key === m.kind), home = !!k && !!homeOf(w, k, m.room, s);
		if (k?.visit) {
			// one that only passes: gone when its time is up, or with the dark; nobody has lost anything by it
			if (((m.untilWorldMs ?? 0) <= kept || (k.visit.night && !night)) && (await change(m, async () => {}))) out.left++;
			continue;
		}
		if (home && m.untilWorldMs !== undefined) await change(m, async (txn) => { const { untilWorldMs: _, ...stays } = m; await space.write({ type: "Meadow", fields: stays as never }, txn, FOREVER); });
		else if (!home && m.untilWorldMs === undefined) await change(m, async (txn) => { await space.write({ type: "Meadow", fields: { ...m, untilWorldMs: kept + d.stayMs } as never }, txn, FOREVER); });
		else if (!home && m.untilWorldMs! <= kept && (await change(m, async (txn) => { if (k) await tell(space, leaseMs, m.room, `${cap(k.the)} zieht weiter und sucht anderswo: ${k.wish}.`, txn); }))) out.left++;
	}
	const wild = d.kinds.flatMap((k) => k.needs.flatMap((n) => (n.what === "wild" ? (n.of ?? []).filter((r) => w.rooms.some((x) => x.roomId === r)) : [])));
	const rooms = [...new Set([...s.beds, ...s.trees, ...s.fields, ...s.buildings].map((x) => x.room).concat([...places], wild))].filter((r) => !r.startsWith("in-")).sort();
	const seats = live.map((m) => ({ room: m.room, cell: `${m.x},${m.y}` })); // each sits on a cell of its own
	for (const room of rooms) for (const k of d.kinds) {
		if (live.some((m) => m.room === room && m.kind === k.key)) continue;
		const home = homeOf(w, k, room, s);
		if (!home || (k.visit?.night && !night) || rnd() >= (k.visit?.chance ?? d.chance)) continue;
		const covered = new Set([...(await claimedIn(space, room)).keys(), ...seats.filter((x) => x.room === room).map((x) => x.cell)]);
		const lake = k.swims ? lakeCells(w, w.rooms.find((r) => r.roomId === room)?.ground ?? [], d.reach - 1).filter((c) => !covered.has(`${c.x},${c.y}`)) : [];
		const at = k.swims ? lake[Math.floor(rnd() * lake.length) % Math.max(1, lake.length)] : beside(w, room, home[0]!.x < 0 ? somewhere(w, room, rnd, isWild(k)) : home[0]!, covered, rnd);
		if (!at) continue;
		const m: MeadowFields = { meadowId: `${k.key}-${randomBytes(5).toString("hex")}`, kind: k.key, name: k.name, room, ...at, at: await worldNowOf(space), ...(k.visit ? { untilWorldMs: kept + k.visit.stayMs } : {}) };
		if (await change(null, async (txn) => {
			await space.write({ type: "Meadow", fields: m as never }, txn, FOREVER, { unique: ["room", "kind"] });
			await tell(space, leaseMs, room, `${k.comes} („beobachte ${k.key}“)`, txn);
			const makers = new Map(home.filter((h) => !h.accountId.startsWith("npc-")).map((h) => [h.accountId, h.ownerName]));
			for (const [accountId, name] of makers) await creditFor(space, txn, accountId, name, "wiese", 1);
		})) { out.came++; seats.push({ room, cell: `${m.x},${m.y}` }); }
	}
	return out;
}

/** How many kinds that help in this way live in a place. */
export async function meadowHelp(space: SpaceLike, w: WorldDef, room: string, helps: MeadowKind["helps"]): Promise<MeadowKind[]> {
	const d = w.meadow;
	if (!d) return [];
	const live = new Set((await meadowIn(space, room)).map((m) => m.kind));
	return d.kinds.filter((k) => k.helps === helps && live.has(k.key));
}
/** The chance that a ripe plant gives one more for its pollinators. */
export const pollinated = (d: MeadowDef, kinds: number) => Math.min(d.harvestMost, d.harvest * kinds);
/** What is left of the chance that weeds come up with those that keep the beds healthy. */
export const weedsLeft = (d: MeadowDef, kinds: number) => Math.max(1 - d.weedsMost, 1 - d.weeds * kinds);
/** The places where an animal keeps the mice away, with what it does (wild.ts guards). */
export async function owlRooms(space: SpaceLike, w: WorldDef): Promise<Map<string, string>> {
	const owls = new Map((w.meadow?.kinds ?? []).filter((k) => k.helps === "mice").map((k) => [k.key, `${cap(k.the)} ruft`]));
	return owls.size ? new Map((await meadowIn(space)).filter((m) => owls.has(m.kind)).map((m) => [m.room, owls.get(m.kind)!])) : new Map();
}

const meadow = (c: CommandCtx): MeadowDef => { const d = c.world.meadow; if (!d) throw new CommandError("In dieser Welt gibt es keine Wiesentiere."); return d; };
const HELPS: Record<string, string> = { weeds: "Hilft hier: weniger Schädlinge und Unkraut in den Beeten.", harvest: "Hilft hier: bestäubt die Beete, bei der Ernte gibt es manchmal eins mehr.", mice: "Hilft hier: keine Mäuse an den Truhen.", "": "Hilft keinem Beet, ist aber schön anzusehen." };

const beobachte: Command = {
	key: "beobachte", aliases: ["beobachten", "watch", "observe"],
	help: "beobachte [tier] – ein Tier der Wiese in deiner Nähe in Ruhe ansehen; es kommt in dein Naturbuch",
	async func(c, arg) {
		const d = meadow(c), word = arg.trim().toLowerCase().replace(ARTICLE, "");
		const named = word ? d.kinds.find((k) => k.key === word || k.name.toLowerCase() === word || k.aliases.includes(word)) : undefined;
		if (word && !named) throw new NotUnderstood(`Beobachten kannst du die Tiere der Wiese: ${d.kinds.map((k) => k.name).join(", ")}.`);
		const near = (await meadowIn(c.space, c.actor.room)).filter((m) => !named || m.kind === named.key).sort((a, b) => distTo(c.actor, { ...a, w: 1, h: 1 }) - distTo(c.actor, { ...b, w: 1, h: 1 }) || a.meadowId.localeCompare(b.meadowId))[0];
		if (!near) throw new CommandError(named ? (isWild(named) ? `Hier ist gerade ${named.none} zu sehen. Halte Ausschau: ${named.wish}.` : `Hier lebt ${named.none}. Das Tier sucht: ${named.wish}.`) : "Hier lebt noch kein Tier der Wiese. „wiese“ zeigt, was sie suchen.");
		const k = d.kinds.find((x) => x.key === near.kind)!;
		if (distTo(c.actor, { ...near, w: 1, h: 1 }) > d.reach) throw new NotUnderstood(`Geh leise näher heran: ${k.the} ist zu weit weg (höchstens ${d.reach} Schritte).`);
		const latin = c.world.nature?.pages.find((p) => p.key === k.key)?.latin;
		await msg(c, c.actor.charId, "look", `${k.name}${latin ? ` (${latin})` : ""}\n${k.look}\n${k.hint ?? HELPS[k.helps ?? ""]}`);
		await noteNature(c, [k.key]);
	},
};
/** How many kinds `wiese` tells the wishes of; the nature book has them all. */
const WISHES = 12;
const wiese: Command = {
	key: "wiese", aliases: ["wiesentiere", "natur", "meadow"],
	help: "wiese – welche Tiere der Wiese hier leben und was die anderen suchen (Bäume, Sträucher, Blumen, einen Teich …); wer hier lebt, hilft den Beeten",
	async func(c) {
		const d = meadow(c), room = await roomOf(c), island = c.world.rooms.find((r) => r.roomId === c.actor.room)?.island;
		const all = await meadowIn(c.space), here = new Set(all.filter((m) => m.room === c.actor.room).map((m) => m.kind));
		const on = new Set(all.filter((m) => island && c.world.rooms.find((r) => r.roomId === m.room)?.island === island).map((m) => m.kind));
		const kinds = kindsOf(d, c.actor.room), lives = kinds.filter((k) => here.has(k.key)), seeks = kinds.filter((k) => !here.has(k.key));
		// first those that lack the least here, as what one could do next
		const inRoom = async <T extends object>(type: string) => (await c.space.readAll({ type, fields: { room: c.actor.room } })).map((e) => fieldsOf<T>(e));
		const s: Seen = { beds: await inRoom<BedFields>("Bed"), trees: await inRoom<TreeFields>("Tree"), fields: await inRoom<FieldFields>("Field"), buildings: await inRoom<BuildingFields>("Building"), open: new Set() };
		const lacks = (k: MeadowKind) => k.needs.filter((n) => homes(c.world, n, c.actor.room, s).length < n.count).length;
		const wishes = seeks.filter((k) => !isWild(k)).map((k) => ({ k, n: lacks(k) })).sort((a, b) => a.n - b.n).map((x) => x.k), passing = seeks.filter(isWild);
		await msg(c, c.actor.charId, "look", [
			`${room.name}: ${here.size} von ${kinds.length} Arten der Wiese leben hier${on.size > here.size ? `, auf der ganzen Insel ${on.size}` : ""}.`,
			...(lives.length ? [`Hier leben: ${lives.map((k) => k.name).join(", ")}.`] : []),
			...wishes.slice(0, WISHES).map((k) => `${k.name} sucht: ${k.wish}.`),
			...(wishes.length > WISHES ? [`Was die anderen ${wishes.length - WISHES} Arten suchen, steht im Naturbuch.`] : []),
			...(passing.length ? [`Manchmal zeigen sich hier: ${passing.map((k) => k.name).join(", ")}.`] : []),
		].join("\n"));
	},
};
const pilz: Command = {
	key: "pilz", aliases: ["pilze", "mushroom", "mushrooms"],
	help: "pilz [name] – einen essbaren Pilz neben dir in deine Tasche sammeln; giftige bleiben stehen",
	async func(c, arg) {
		const d = meadow(c), word = arg.trim().toLowerCase().replace(ARTICLE, "");
		const named = word ? d.kinds.find((k) => k.key === word || k.name.toLowerCase() === word || k.aliases.includes(word)) : undefined;
		if (named && !named.pick) throw new CommandError(named.hint ?? `${cap(named.the)} ist kein Pilz zum Sammeln.`);
		if (word && !named) throw new NotUnderstood(`Sammeln kannst du: ${d.kinds.filter((k) => k.pick).map((k) => k.name).join(", ")}.`);
		const near = (await meadowIn(c.space, c.actor.room)).filter((m) => (named ? m.kind === named.key : !!d.kinds.find((k) => k.key === m.kind)?.pick)).sort((a, b) => distTo(c.actor, { ...a, w: 1, h: 1 }) - distTo(c.actor, { ...b, w: 1, h: 1 }) || a.meadowId.localeCompare(b.meadowId))[0];
		if (!near) throw new CommandError("Hier steht gerade kein Pilz zum Sammeln. Pilze wachsen im Wald und auf Wiesen.");
		const k = d.kinds.find((x) => x.key === near.kind)!;
		if (distTo(c.actor, { ...near, w: 1, h: 1 }) > SITE_REACH) throw new NotUnderstood(`Geh näher heran (höchstens zwei Schritte): ${cap(k.the)} steht weiter weg.`);
		if (!(await c.space.takeIfExists({ type: "Meadow", fields: { meadowId: near.meadowId } }, NO_WAIT, { txn: c.txn }))) throw new CommandError("Den hat gerade jemand anderes gesammelt.");
		const got = await giveBack(c, [k.pick!]);
		await msg(c, c.actor.charId, "info", `Du drehst den Pilz vorsichtig aus dem Boden: ${got.join(", ")}. In ein paar Stunden wächst vielleicht ein neuer nach.`);
		await noteNature(c, [k.key]);
	},
};
export const MEADOW_COMMANDS: Command[] = [beobachte, wiese, pilz];
