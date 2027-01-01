// The common goal (docs/vogelinsel-plan-2026-12-31.en.md): an island in the fog that everybody frees together, part by part. `ziel` tells
// what it is and what is still missing, `ziel gib` sends things there from anywhere.
//
// - What an account gave lies as one entry a part (GoalGift) in the space of the region it gave it in; the sum is taken over all
//   regions, so nobody has to travel to help. A day takes at most `perDay` pieces from one account: everyone gets to help.
// - The tick of each region writes GoalDone when the sum is full and tells its rooms; from then on the way there is open, for good.
//   A room of a part (RoomDef.goal) is closed before: its ferry does not leave (default.ts traverse).
// - Nothing given is ever lost or taken back, and there is no date by which it must be done.
import { FOREVER, type SpaceLike } from "phi-spaces";
import { basePrice, dayOf } from "../../../shared/tradeship.ts";
import { fieldsOf, type ContributionFields, type DeedFields, type GoalDoneFields, type GoalGiftFields, type NatureBookFields, type ParkCareFields } from "../../model.ts";
import type { GoalView, MeView } from "../../../shared/frames.ts";
import { peek } from "../../space.ts";
import type { Command } from "../cmdsets.ts";
import { CommandError, inventory, itemsNamed, msg, NotUnderstood, type CommandCtx } from "../context.ts";
import { creditFor, DAY_MOST, deedList, helpToday } from "../deeds.ts";
import { timeNow } from "../source.ts";
import type { GoalDef, GoalPart, WorldDef } from "../world.ts";
import { amount, human } from "./build.ts";
import { consume } from "./trade.ts";

type Gifts = GoalGiftFields[];
const today = () => dayOf(timeNow()).day;
const nameOf = (w: WorldDef, proto: string) => w.prototypes.find((p) => p.key === proto)?.name ?? proto;
const giftsIn = async (spaces: Iterable<SpaceLike>, partKey: string): Promise<Gifts> => (await Promise.all([...spaces].map((s) => s.readAll({ type: "GoalGift", fields: { part: partKey } })))).flat().map((e) => fieldsOf<GoalGiftFields>(e));
const sumOf = (gifts: Gifts, proto: string) => gifts.reduce((n, g) => n + (g.gave[proto] ?? 0), 0);
const pieces = (g: GoalGiftFields) => Object.values(g.gave).reduce((a, b) => a + b, 0);
const full = (p: GoalPart, gifts: Gifts) => !!p.needs?.length && p.needs.every((n) => sumOf(gifts, n.proto) >= n.count);
export const freed = async (space: SpaceLike, partKey: string): Promise<boolean> => !!(await peek(space, { type: "GoalDone", fields: { part: partKey } }));
/** Who gave, the most first, one account once. */
function helpers(gifts: Gifts): Array<{ name: string; n: number }> {
	const by = new Map<string, { name: string; n: number }>();
	for (const g of gifts) by.set(g.accountId, { name: g.name, n: (by.get(g.accountId)?.n ?? 0) + pieces(g) });
	return [...by.values()].sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));
}
/** The goals of the world: each is freed part by part, beside the others. */
export const goalsIn = (w: Pick<WorldDef, "goal">): GoalDef[] => (w.goal ? [w.goal, ...(w.goal.more ?? [])] : []);
const goalsOf = (c: CommandCtx): GoalDef[] => { const d = goalsIn(c.world); if (!d.length) throw new CommandError("In dieser Welt gibt es kein gemeinsames Ziel."); return d; };
const spacesOf = (c: CommandCtx) => [c.space, ...(c.elsewhere?.values() ?? [])];
/** The part being freed now, or null when all that can be freed yet is. */
async function current(space: SpaceLike, d: GoalDef): Promise<GoalPart | null> {
	for (const p of d.parts) if (!(await freed(space, p.key))) return p.needs?.length ? p : null;
	return null;
}

/** Refuses the way to a part of the goal that still lies in the fog. */
export async function refuseVeiled(c: CommandCtx, roomId: string): Promise<void> {
	const part = (c.world.allRooms ?? c.world.rooms).find((r) => r.roomId === roomId)?.goal;
	const d = part && goalsIn(c.world).find((g) => g.parts.some((p) => p.key === part));
	if (part && d && !(await freed(c.space, part))) throw new CommandError(`Dort liegt die ${d.name} noch im Nebel; kein Kahn findet hin. Ihr holt sie gemeinsam heraus: „ziel“ zeigt, was fehlt.`);
}

async function give(c: CommandCtx, goals: GoalDef[], arg: string): Promise<void> {
	if (!c.account || c.account.guest) throw new CommandError("Gäste können noch nichts beisteuern; registriere dich dafür.");
	if (!human(c)) throw new CommandError("Das machen die Menschen der Inseln.");
	const w = c.world, now: Array<{ d: GoalDef; part: GoalPart }> = [];
	for (const d of goals) { const part = await current(c.space, d); if (part) now.push({ d, part }); }
	if (!now.length) throw new CommandError("Gerade wird nichts gebraucht. Der nächste Teil der Insel kommt bald.");
	const all = now.flatMap((x) => x.part.needs!), wanted = [...new Set(all.map((n) => nameOf(w, n.proto)))].join(", ");
	const { n: asked, name } = amount(arg), inv = (await inventory(c)).filter((i) => all.some((n) => n.proto === i.f.proto) && !i.f.variety), hit = name ? itemsNamed(w, inv, name)[0] : undefined;
	if (!hit) throw new NotUnderstood(name ? `Davon trägst du nichts, oder es wird gerade nicht gebraucht. Gebraucht werden: ${wanted}.` : `Was gibst du? Gebraucht werden: ${wanted}. Zum Beispiel: ziel gib 10 ${wanted.split(", ")[0]!.toLowerCase()}`);
	// the first goal that still lacks it, else the first that wanted it
	const proto = hit.f.proto, mine = inv.filter((i) => i.f.proto === proto), takes = now.filter((x) => x.part.needs!.some((n) => n.proto === proto));
	let at = takes[0]!, gifts = await giftsIn(spacesOf(c), at.part.key);
	const lacks = (x: { part: GoalPart }, g: Gifts) => x.part.needs!.find((n) => n.proto === proto)!.count - sumOf(g, proto);
	for (const x of takes.slice(1)) { if (lacks(at, gifts) > 0) break; at = x; gifts = await giftsIn(spacesOf(c), x.part.key); }
	const { d, part } = at, needs = part.needs!, missing = lacks(at, gifts);
	if (missing <= 0) throw new CommandError(`${nameOf(w, proto)} ist schon genug da. Gebraucht werden noch: ${needs.filter((n) => sumOf(gifts, n.proto) < n.count).map((n) => nameOf(w, n.proto)).join(", ") || "nichts"}.`);
	if ((asked ?? 1) < 1 || (asked ?? 0) > mine.length) throw new CommandError(`Davon trägst du nur ${mine.length}.`);
	const accountId = c.account.accountId, day = today(), left = d.perDay - gifts.filter((g) => g.accountId === accountId && g.day === day).reduce((n, g) => n + g.today, 0);
	if (left <= 0) throw new CommandError(`Heute hast du schon ${d.perDay} Stück gegeben. Mehr nimmt der Kahn von jedem am Tag nicht mit, damit alle mithelfen können. Morgen geht es weiter.`);
	const n = Math.min(asked ?? mine.length, missing, left), key = { type: "GoalGift", fields: { part: part.key, accountId } };
	const held = await c.space.takeIfExists(key, 5_000, { txn: c.txn }), had = held ? fieldsOf<GoalGiftFields>(held) : null;
	for (const i of mine.slice(0, n)) await consume(c, i.f, c.actor.charId);
	const gave = { ...had?.gave, [proto]: (had?.gave[proto] ?? 0) + n }, worth = (had?.worth ?? 0) + n * basePrice(w, proto);
	const f: GoalGiftFields = { part: part.key, accountId, name: c.actor.name, gave, worth, day, today: (had?.day === day ? had.today : 0) + n };
	try { await c.space.write({ type: "GoalGift", fields: f as never }, c.txn, FOREVER, held ? {} : { unique: ["part", "accountId"] }); }
	catch (e) { if (/unique entry already exists/.test((e as Error).message)) throw new CommandError("Das ging gerade nicht; bitte noch einmal."); throw e; }
	// a point for every 10 coins of worth, the first with the first piece
	const points = Math.ceil(worth / 10) - Math.ceil((had?.worth ?? 0) / 10);
	if (points > 0) await creditFor(c.space, c.txn, accountId, c.actor.name, "ziel", points);
	await msg(c, "*", "info", `$you() $conj(gibst|gibt) ${n}× ${nameOf(w, proto)} für die ${d.name}.`, { templ: true });
	const have = (p: string) => sumOf(gifts, p) + (p === proto ? n : 0);
	const open = needs.filter((x) => have(x.proto) < x.count).map((x) => `${x.count - have(x.proto)} ${nameOf(w, x.proto)}`);
	await msg(c, c.actor.charId, "info", open.length ? `Danke! Für den Teil „${part.name}“ fehlen noch: ${open.join(", ")}.${left - n > 0 ? "" : " Für heute hast du genug gegeben; morgen geht es weiter."}` : `Das war das letzte Stück für „${part.name}“! Gleich lichtet sich dort der Nebel.`);
}

const ziel: Command = {
	key: "ziel", aliases: ["gemeinsames-ziel", "vogelinsel-ziel", "goal"],
	help: "ziel – was alle gemeinsam erreichen wollen: eine Insel aus dem Nebel holen, was dafür fehlt und wer geholfen hat (ziel gib [n|alle] <ding>: etwas beisteuern, von überall)",
	async func(c, arg) {
		const goals = goalsOf(c), [word = "", ...rest] = arg.trim().split(/\s+/);
		if (word) {
			if (!/^(?:gib|geben|spende|spenden|give)$/i.test(word)) throw new NotUnderstood("So geht es: ziel, ziel gib [n|alle] <ding>.");
			return give(c, goals, rest.join(" "));
		}
		const lines: string[] = [];
		for (const d of goals) {
		if (lines.length) lines.push("");
		lines.push(d.text);
		const part = await current(c.space, d);
		if (part) {
			const gifts = await giftsIn(spacesOf(c), part.key);
			lines.push(`Teil ${d.parts.indexOf(part) + 1} von ${d.parts.length}: ${part.name}. ${part.desc}`);
			for (const n of part.needs!) lines.push(`${nameOf(c.world, n.proto)}: ${Math.min(n.count, sumOf(gifts, n.proto))} von ${n.count}`);
			lines.push("„ziel gib 10 treibholz“ schickt etwas hin, von jedem Ort aus.");
			if (gifts.length) lines.push(`Geholfen haben: ${helpers(gifts).map((h) => h.name).join(", ")}.`);
		} else if (!d.parts.every((p) => p.needs?.length)) lines.push("Was sich bis jetzt befreien lässt, ist befreit. Der nächste Teil der Insel kommt bald.");
		else lines.push("Geschafft! Das habt ihr gemeinsam gebaut.");
		}
		await msg(c, c.actor.charId, "look", lines.join("\n"));
	},
};
export const GOAL_COMMANDS: Command[] = [ziel];

/** Each region's job (with the orders): a part whose sum over all regions is full is freed here, and everyone here is told. */
export async function goalTick(space: SpaceLike, w: WorldDef, others: Iterable<SpaceLike>, leaseMs: number): Promise<number> {
	let done = 0;
	const all = [space, ...others];
	for (const d of goalsIn(w)) done += await freeNext(space, w, d, all, leaseMs);
	return done;
}
async function freeNext(space: SpaceLike, w: WorldDef, d: GoalDef, all: SpaceLike[], leaseMs: number): Promise<number> {
	const part = await current(space, d);
	if (!part || !full(part, await giftsIn(all, part.key))) return 0;
	const txn = (await space.createTransaction(10_000)).id;
	try {
		await space.write({ type: "GoalDone", fields: { part: part.key, at: timeNow() } satisfies GoalDoneFields as never }, txn, FOREVER, { unique: ["part"] });
		for (const r of w.rooms) await space.write({ type: "Msg", fields: { room: r.roomId, to: "*", kind: "world", text: part.done!, from: "", at: timeNow() } as never }, txn, leaseMs);
		await space.commit(txn);
		return 1;
	} catch (e) { await space.abort(txn).catch(() => {}); if (/unique entry already exists/.test((e as Error).message)) return 0; throw e; }
}

/** The goal as the book shows it (GET /api/ziel), for an account. */
export async function goalView(w: WorldDef, spaces: SpaceLike[], accountId: string): Promise<GoalView | null> {
	const views = await Promise.all(goalsIn(w).map((d) => oneGoal(w, d, spaces, accountId)));
	return views.length ? { ...views[0]!, ...(views.length > 1 ? { more: views.slice(1) } : {}) } : null;
}
async function oneGoal(w: WorldDef, d: GoalDef, spaces: SpaceLike[], accountId: string): Promise<GoalView> {
	const done = new Set((await Promise.all(spaces.map((s) => s.readAll({ type: "GoalDone" })))).flat().map((e) => fieldsOf<GoalDoneFields>(e).part)), day = today();
	let open = true, left = d.perDay;
	const parts: GoalView["parts"] = [];
	for (const p of d.parts) {
		const isDone = done.has(p.key), now = open && !isDone && !!p.needs?.length, gifts = isDone || now ? await giftsIn(spaces, p.key) : [];
		if (now) left -= gifts.filter((g) => g.accountId === accountId && g.day === day).reduce((n, g) => n + g.today, 0);
		if (!isDone) open = false;
		parts.push({ name: p.name, desc: p.desc, state: isDone ? "done" : now ? "now" : "later", needs: (p.needs ?? []).map((n) => ({ name: nameOf(w, n.proto), icon: `/assets/${w.id}/${w.prototypes.find((x) => x.key === n.proto)?.icon ?? ""}`, have: Math.min(n.count, sumOf(gifts, n.proto)), count: n.count })), helpers: helpers(gifts) });
	}
	return { name: d.name, text: d.text, perDay: d.perDay, left: Math.max(0, left), parts };
}

/** One's own page of the book (GET /api/ich): the reputation by what it came from, the rank, what a day still counts. */
export async function meView(w: WorldDef, spaces: SpaceLike[], me: { charId: string; accountId: string; name: string; guest: boolean }): Promise<MeView> {
	const all = async <T extends object>(type: string, fields: Record<string, string>) => (await Promise.all(spaces.map((s) => s.readAll({ type, fields }).catch(() => [])))).flat().map((e) => fieldsOf<T>(e));
	const deeds = await all<DeedFields>("Deed", { accountId: me.accountId }), wood = (await all<ContributionFields>("Contribution", { charId: me.charId })).reduce((n, x) => n + x.pieces, 0), parks = (await all<ParkCareFields>("ParkCare", { accountId: me.accountId })).reduce((n, x) => n + Number(x.points), 0);
	const points = [...(wood ? [{ label: "Holz in Leuchtfeuer gelegt", n: wood }] : []), ...(parks ? [{ label: "Parks gepflegt", n: parks }] : []), ...deedList(deeds)].sort((a, b) => b.n - a.n);
	const total = points.reduce((n, p) => n + p.n, 0), ranks = w.ranks ?? [], rank = ranks.filter((r) => total >= r.points).at(-1), next = ranks.find((r) => total < r.points);
	// a day's most counts in each region by itself (deeds.ts): here that of the region the figure stands in
	const home = (await Promise.all(spaces.map(async (s) => ((await s.count({ type: "Character", fields: { charId: me.charId } })) ? s : null)))).find((s) => s), today = home ? (await home.readAll({ type: "Deed", fields: { accountId: me.accountId } })).map((e) => fieldsOf<DeedFields>(e)) : deeds;
	const pages = new Set((await all<NatureBookFields>("NatureBook", { charId: me.charId })).flatMap((b) => b.pages));
	return { name: me.name, guest: me.guest, ranks, total, points, ...(rank ? { rank: rank.name } : {}), ...(next ? { next: { name: next.name, missing: next.points - total } } : {}), help: { most: DAY_MOST, left: Math.max(0, DAY_MOST - helpToday(today)) }, pages: { found: pages.size, of: w.nature?.pages.length ?? 0 } };
}
