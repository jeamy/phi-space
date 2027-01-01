// Presents by post (docs/naturliste-2026-12-31.en.md): a thing for a player who is elsewhere or not playing. `schicke` packs up to
// `perParcel` of a kind with a few words, `post` tells what waits, `auspacken` opens a parcel, wherever one stands.
//
// - A Parcel lies in the space of one region, its things at `parcelId`, out of anyone's reach. The tick of each region (job "market") carries
//   it to the region its receiver stands in (transfer.ts: things written there first, then taken here, the Parcel last) and tells them once.
// - Nobody loses anything: one not opened for `keepMs` (real time) goes back to its sender and then waits for good. What spoils or grows
//   stands still on the way: its remaining time is kept in `turnsAtMs` without `turns`, so no sweep finds it, and runs on once unpacked.
// - An account sends at most `perDay` a day (PostDay, one a region, summed over all).
import { FOREVER, NO_WAIT, type SpaceLike, type Taken } from "phi-spaces";
import { dayOf } from "../../../shared/tradeship.ts";
import { fieldsOf, type CharacterFields, type ItemFields, type ParcelFields, type PostDayFields } from "../../model.ts";
import type { PostView } from "../../../shared/frames.ts";
import { decayNowOf } from "../clock.ts";
import type { Command } from "../cmdsets.ts";
import { check, CommandError, inventory, itemsNamed, msg, NotUnderstood, toPlayer, type CommandCtx } from "../context.ts";
import { holdersOf, type HandoverFields } from "../handover.ts";
import { randomBytes, timeNow } from "../source.ts";
import { moveThings } from "../transfer.ts";
import type { PostDef, WorldDef } from "../world.ts";
import { amount, human } from "./build.ts";

const today = () => dayOf(timeNow()).day;
const spacesOf = (c: CommandCtx) => [c.space, ...(c.elsewhere?.values() ?? [])];
const postOf = (c: CommandCtx): PostDef => { const d = c.world.post; if (!d) throw new CommandError("In dieser Welt gibt es keine Post."); return d; };
/** The registered players' figures of all regions, also those on a ferry; by name. */
async function players(spaces: Iterable<SpaceLike>): Promise<CharacterFields[]> {
	const by = new Map<string, CharacterFields>();
	for (const s of spaces) {
		for (const e of await s.readAll({ type: "Handover" })) { const ch = fieldsOf<HandoverFields>(e).character; by.set(ch.charId, ch); }
		for (const e of await s.readAll({ type: "Character" })) { const ch = fieldsOf<CharacterFields>(e); by.set(ch.charId, ch); }
	}
	return [...by.values()].filter((ch) => !ch.guest && !ch.charId.startsWith("npc-")).sort((a, b) => a.name.localeCompare(b.name));
}
const sentToday = async (spaces: Iterable<SpaceLike>, accountId: string): Promise<number> => {
	let n = 0;
	for (const s of spaces) for (const e of await s.readAll({ type: "PostDay", fields: { accountId } })) { const f = fieldsOf<PostDayFields>(e); if (f.day === today()) n += f.n; }
	return n;
};
const parcelsOf = async (spaces: Iterable<SpaceLike>, by: { holder: string } | { from: string }): Promise<ParcelFields[]> =>
	(await Promise.all([...spaces].map((s) => s.readAll({ type: "Parcel", fields: by })))).flat().map((e) => fieldsOf<ParcelFields>(e)).sort((a, b) => a.at - b.at || a.parcelId.localeCompare(b.parcelId));
const whatOf = (p: ParcelFields) => `${p.count}× ${p.name}`;
/** What its receiver is told when it is there. */
const arrived = (p: ParcelFields) => (p.back ? `Dein Päckchen an ${p.toName} ist zurück: ${whatOf(p)}. Es wurde nicht abgeholt. „auspacken“ öffnet es.` : `Ein Päckchen von ${p.fromName} ist da! „auspacken“ öffnet es.`);
const tell = (space: SpaceLike, txn: string, room: string, p: ParcelFields) => toPlayer(space, { room, to: p.holder, kind: "info", text: arrived(p), from: "Geschenkpost", fromId: "post", at: timeNow() }, txn);
const anew = (e: Taken, { turns, ...f }: ItemFields) => ({ type: e.type, types: e.types.slice(1), fields: (turns ? { ...f, turns } : f) as never });

const schicke: Command = {
	key: "schicke", aliases: ["verschicke", "verschicken", "sende", "send"],
	help: "schicke [n|alle] <ding> an <person>: <ein paar Worte> – ein Geschenk per Post schicken, von überall, auch wenn die Person gerade nicht spielt (nicht als Gast)",
	async func(c, arg) {
		const d = postOf(c);
		if (!c.account || c.account.guest) throw new CommandError("Gäste können noch nichts verschicken; registriere dich dafür.");
		if (!human(c)) throw new CommandError("Die Post ist für die Menschen der Inseln.");
		const m = /^(.+?)\s+(?:an|to|für)\s+([^:]+?)\s*(?::\s*(.*))?$/i.exec(arg.trim());
		if (!m) throw new NotUnderstood("So geht es: schicke [n|alle] <ding> an <person>: <ein paar Worte>");
		const { n: asked, name } = amount(m[1]!), hits = itemsNamed(c.world, await inventory(c), name), item = hits[0];
		if (!item) throw new NotUnderstood(`Du trägst nichts, was „${name.slice(0, 30)}“ heißt.`);
		const same = hits.filter((i) => i.f.proto === item.f.proto), n = asked ?? Math.min(same.length, d.perParcel);
		if (n < 1 || n > d.perParcel) throw new CommandError(`In ein Päckchen passen 1 bis ${d.perParcel} Stück.`);
		if (same.length < n) throw new CommandError(`Du trägst nur ${same.length}× ${item.f.name}.`);
		const spaces = spacesOf(c), who = (await players(spaces)).find((ch) => ch.name.toLowerCase() === m[2]!.toLowerCase());
		if (!who) throw new NotUnderstood(`Eine Mitspielerin oder einen Mitspieler namens „${m[2]!.slice(0, 30)}“ gibt es nicht.`);
		if (who.charId === c.actor.charId) throw new CommandError("Dir selbst brauchst du nichts zu schicken.");
		await check(c, item.f.locks, "give", `${item.f.name} lässt sich nicht weitergeben.`);
		if ((await sentToday(spaces, c.account.accountId)) >= d.perDay) throw new CommandError(`Heute hast du schon ${d.perDay} Päckchen verschickt. Morgen geht es weiter.`);
		const parcelId = `pak-${randomBytes(6).toString("hex")}`, kept = await decayNowOf(c.space, c.txn);
		for (const one of same.slice(0, n)) {
			const e = await c.space.take({ type: "Item", fields: { itemId: one.f.itemId, location: c.actor.charId } }, NO_WAIT, { txn: c.txn });
			if (!e) throw new CommandError(`${item.f.name} ist gerade nicht greifbar.`);
			const f = fieldsOf<ItemFields>(e);
			await c.space.write(anew(e, { ...f, location: parcelId, x: -1, y: -1, ...(f.turns && f.turnsAtMs !== undefined ? { turns: undefined, turnsAtMs: Math.max(0, f.turnsAtMs - kept) } : {}) }), c.txn, FOREVER);
		}
		const words = (m[3] ?? "").trim().slice(0, d.words), here = (await c.space.readAll({ type: "Character", fields: { charId: who.charId } }))[0];
		const p: ParcelFields = { parcelId, holder: who.charId, from: c.actor.charId, fromName: c.actor.name, fromAccount: c.account.accountId, toName: who.name, proto: item.f.proto, name: item.f.name, count: n, words, at: timeNow(), told: !!here };
		await c.space.write({ type: "Parcel", fields: p as never }, c.txn, FOREVER);
		const day = { type: "PostDay", fields: { accountId: c.account.accountId } }, had = await c.space.takeIfExists(day, 5_000, { txn: c.txn }), was = had ? fieldsOf<PostDayFields>(had) : null;
		const now: PostDayFields = { accountId: c.account.accountId, day: today(), n: (was?.day === today() ? was.n : 0) + 1 };
		await c.space.write({ type: "PostDay", fields: now as never }, c.txn, FOREVER);
		if (here) await tell(c.space, c.txn, fieldsOf<CharacterFields>(here).room, p);
		await msg(c, c.actor.charId, "info", `Dein Päckchen mit ${whatOf(p)} ist unterwegs zu ${who.name}.`);
	},
};

const post: Command = {
	key: "post", aliases: ["päckchen", "geschenkpost", "parcels"],
	help: "post – welche Päckchen auf dich warten und welche von dir noch nicht ausgepackt sind",
	async func(c) {
		const d = postOf(c), spaces = spacesOf(c), mine = await parcelsOf(spaces, { holder: c.actor.charId }), sent = (await parcelsOf(spaces, { from: c.actor.charId })).filter((p) => !p.back);
		const lines = mine.length ? mine.map((p) => (p.back ? `Zurück von ${p.toName}: ${whatOf(p)}.` : `Ein Päckchen von ${p.fromName}.`)) : ["Für dich ist gerade kein Päckchen da."];
		if (mine.length) lines.push("„auspacken“ öffnet das älteste.");
		for (const p of sent) lines.push(`Noch nicht ausgepackt: ${whatOf(p)} an ${p.toName}.`);
		if (c.account && !c.account.guest) lines.push(`Heute kannst du noch ${Math.max(0, d.perDay - (await sentToday(spaces, c.account.accountId)))} Päckchen verschicken: „schicke muschel an <person>: viele Grüße“.`);
		await msg(c, c.actor.charId, "look", lines.join("\n"));
	},
};

const auspacken: Command = {
	key: "auspacken", aliases: ["auspacke", "unpack", "unwrap"],
	help: "auspacken [person] – ein Päckchen öffnen, das für dich da ist (ohne Namen: das älteste)",
	async func(c, arg) {
		postOf(c);
		const from = arg.trim().replace(/^(?:von|from)\s+/i, "").toLowerCase(), fits = (p: ParcelFields) => !from || (p.back ? p.toName : p.fromName).toLowerCase() === from;
		const p = (await parcelsOf([c.space], { holder: c.actor.charId })).find(fits);
		if (!p) throw new CommandError((await parcelsOf(spacesOf(c), { holder: c.actor.charId })).some(fits) ? "Das Päckchen ist noch unterwegs zu dir. Gleich ist es da." : "Für dich ist gerade kein Päckchen da.");
		if (!(await c.space.takeIfExists({ type: "Parcel", fields: { parcelId: p.parcelId } }, 5_000, { txn: c.txn }))) throw new CommandError("Das ging gerade nicht; bitte noch einmal.");
		const kept = await decayNowOf(c.space, c.txn);
		for (const one of await c.space.readAll({ type: "Item", fields: { location: p.parcelId } }, { txn: c.txn })) {
			const e = await c.space.take({ type: "Item", fields: { itemId: one.fields.itemId, location: p.parcelId } }, NO_WAIT, { txn: c.txn });
			if (!e) throw new CommandError("Das ging gerade nicht; bitte noch einmal.");
			const f = fieldsOf<ItemFields>(e);
			await c.space.write(anew(e, { ...f, location: c.actor.charId, x: -1, y: -1, ...(!f.turns && f.turnsAtMs !== undefined ? { turns: true, turnsAtMs: kept + f.turnsAtMs } : {}) }), c.txn, FOREVER);
		}
		await msg(c, c.actor.charId, "info", p.back ? `Du packst dein Päckchen an ${p.toName} wieder aus: ${whatOf(p)}.` : `Du packst das Päckchen von ${p.fromName} aus: ${whatOf(p)}.`);
		if (p.words && !p.back) await msg(c, c.actor.charId, "info", `Dabei liegt ein Zettel von ${p.fromName}: „${p.words}“`);
	},
};
export const POST_COMMANDS: Command[] = [schicke, post, auspacken];

/** Each region's job (with the market): every parcel here is told, carried after its receiver, or sent back when nobody fetched it. */
export async function postTick(space: SpaceLike, w: WorldDef, others: Iterable<SpaceLike>): Promise<number> {
	const d = w.post, rest = [...others];
	if (!d) return 0;
	let did = 0;
	for (const seen of await space.readAll({ type: "Parcel" })) {
		const was = fieldsOf<ParcelFields>(seen), late = !was.back && timeNow() - was.at > d.keepMs;
		const p: ParcelFields = late ? { ...was, holder: was.from, back: true, told: false } : was, where = { type: "Character", fields: { charId: p.holder } };
		const here = (await space.readAll(where))[0];
		let there: SpaceLike | undefined;
		if (!here) for (const s of rest) if (await s.count(where)) { there = s; break; }
		if (!late && (here ? p.told : !there)) continue; // lies where it belongs, or its receiver is on a ferry just now
		const txn = (await space.createTransaction(60_000)).id;
		try {
			if (!(await space.takeIfExists({ id: seen.id }, NO_WAIT, { txn }))) { await space.abort(txn); continue; } // opened or carried right now
			if (there) {
				// an earlier try may have got as far as writing it there, and it may be opened since: then nothing of it is left here
				await moveThings(space, there, p.parcelId, p.parcelId, { holders: holdersOf(w), anywhere: true });
				if (!(await there.count({ type: "Parcel", fields: { parcelId: p.parcelId } })) && (await there.count({ type: "Item", fields: { location: p.parcelId } }))) await there.write({ type: "Parcel", fields: { ...p, told: false } as never }, null, FOREVER);
			} else {
				if (here) await tell(space, txn, fieldsOf<CharacterFields>(here).room, p);
				await space.write({ type: "Parcel", fields: { ...p, told: !!here } as never }, txn, FOREVER);
			}
			await space.commit(txn);
			did++;
		} catch (e) { await space.abort(txn).catch(() => {}); throw e; }
	}
	return did;
}

/** The post as its page shows it (GET /api/post). */
export async function postView(w: WorldDef, spaces: SpaceLike[], me: { charId: string; accountId: string; guest: boolean }): Promise<PostView | null> {
	const d = w.post;
	if (!d) return null;
	const icon = (proto: string) => `/assets/${w.id}/${w.prototypes.find((p) => p.key === proto)?.icon ?? ""}`;
	return {
		left: me.guest ? 0 : Math.max(0, d.perDay - (await sentToday(spaces, me.accountId))), perParcel: d.perParcel, words: d.words, days: Math.round(d.keepMs / (24 * 3600_000)),
		people: (await players(spaces)).filter((ch) => ch.charId !== me.charId).map((ch) => ch.name),
		mine: (await parcelsOf(spaces, { holder: me.charId })).map((p) => ({ id: p.parcelId, from: p.back ? p.toName : p.fromName, ...(p.back ? { back: true as const, what: whatOf(p), icon: icon(p.proto) } : {}) })),
		sent: (await parcelsOf(spaces, { from: me.charId })).filter((p) => !p.back).map((p) => ({ id: p.parcelId, to: p.toName, what: whatOf(p), icon: icon(p.proto) })),
	};
}
