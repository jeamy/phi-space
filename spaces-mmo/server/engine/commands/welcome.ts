// The welcome (docs/naturliste-2026-12-31.en.md): who is new may have company for the first days, whoever needs help asks for it with one line, and a
// first house is greeted with bread and salt.
//
// - A Newcomer (one a figure) says whether it wants company, and carries a call for help; a Companion offers company and keeps whom it took on. Both go
//   along to another region with their figure (handover.ts FIGURE_STATES), so each lies where its figure is.
// - The tick of each region (job "market") reads both kinds of all regions and tells those who are here: a companion of newcomers and calls since it last
//   heard (`heard`), a newcomer who will accompany it. Nobody is told twice, and no command writes into another region.
// - A player's first hut of the last day gets a HouseWelcome: the neighbours lay bread and salt in it, and for a week anyone brings some more (`begrüße`).
import { FOREVER, NO_WAIT, type SpaceLike } from "phi-spaces";
import { fieldsOf, type AccountFields, type BuildingFields, type CompanionFields, type HouseWelcomeFields, type NewcomerFields } from "../../model.ts";
import type { WelcomeView } from "../../../shared/frames.ts";
import { patienceOf, worldNowOf } from "../clock.ts";
import type { Command } from "../cmdsets.ts";
import { CommandError, inventory, msg, NotUnderstood, toPlayer, type CommandCtx } from "../context.ts";
import { creditFor } from "../deeds.ts";
import { resolvePrototype, spawn } from "../prototypes.ts";
import { timeNow } from "../source.ts";
import type { WorldDef } from "../world.ts";
import { distTo, human } from "./build.ts";
import { BESIDE } from "../../../shared/rules.ts";

const DAY = 24 * 3600_000;
/** How long one counts as new, a call for company is passed on, and a house is greeted (real time). */
export const NEW_MS = 7 * DAY;
const CALL_MAX = 160;
const GIFTS = ["brot", "salz"];
const spacesOf = (c: CommandCtx) => [c.space, ...(c.elsewhere?.values() ?? [])];
const allOf = async <T extends object>(spaces: Iterable<SpaceLike>, type: string): Promise<T[]> => (await Promise.all([...spaces].map((s) => s.readAll({ type })))).flat().map((e) => fieldsOf<T>(e));
/** The actor's own entry of `type`, taken in the transaction. */
async function own<T extends object>(c: CommandCtx, type: string): Promise<T | null> { const e = await c.space.takeIfExists({ type, fields: { charId: c.actor.charId } }, 5_000, { txn: c.txn }); return e ? fieldsOf<T>(e) : null; }
const write = (c: CommandCtx, type: string, f: object) => c.space.write({ type, fields: f as never }, c.txn, FOREVER);
const who = (c: CommandCtx) => ({ charId: c.actor.charId, accountId: c.account!.accountId, name: c.actor.name });

const willkommen: Command = {
	key: "willkommen", aliases: ["welcome", "begleitung", "hilferuf"],
	help: "willkommen – Begleitung für die ersten Tage und Hilfe (willkommen ja/nein: als Neue oder Neuer Begleitung möchten; willkommen hilf <frage>: andere um Hilfe bitten; willkommen begleite/ruhe: selbst Neue begleiten; willkommen nimm <name>)",
	async func(c, arg) {
		if (!c.account || c.account.guest) throw new CommandError("Begleitung und Hilfe gibt es mit einem Konto; registriere dich dafür.");
		if (!human(c)) throw new CommandError("Das ist für die Menschen der Inseln.");
		const [word = "", ...rest] = arg.trim().split(/\s+/), said = rest.join(" ").trim(), me = c.actor.charId, now = timeNow();
		if (/^(?:ja|yes|nein|no)$/i.test(word)) {
			const wants = /^(?:ja|yes)$/i.test(word), had = await own<NewcomerFields>(c, "Newcomer");
			// an answer given already stands, and so does the company found by it
			if (wants && had?.wants && (had.helper || now - had.at < 2 * NEW_MS)) { await write(c, "Newcomer", { ...had, ...who(c) }); return msg(c, me, "info", had.helper ? `Dich begleitet schon ${had.helperName}.` : "Dein Wunsch steht schon. Sobald sich jemand findet, bekommst du eine Nachricht."); }
			const { helper, helperName, ...kept } = had ?? {};
			await write(c, "Newcomer", { ...kept, ...who(c), wants, at: now } satisfies NewcomerFields);
			if (helper) return msg(c, me, "info", `Alles klar, ab jetzt gehst du allein weiter. ${helperName} erfährt davon. Unter „Willkommen und Hilfe“ kannst du dir jederzeit wieder Begleitung wünschen.`);
			return msg(c, me, "info", wants ? "Schön, dass du da bist! Wer gerade Neue begleitet, erfährt jetzt von dir. Sobald sich jemand findet, bekommst du eine Nachricht." : "Alles klar, schau dich in Ruhe um. Wenn du einmal Hilfe brauchst, schreib „willkommen hilf“ und deine Frage.");
		}
		if (/^(?:hilf|hilfe|help)$/i.test(word)) {
			if (!said) throw new NotUnderstood("Was möchtest du fragen? Zum Beispiel: willkommen hilf wie baue ich ein Beet?");
			const had = await own<NewcomerFields>(c, "Newcomer");
			await write(c, "Newcomer", { ...had, ...who(c), wants: had?.wants ?? false, at: had?.at ?? 0, help: said.slice(0, CALL_MAX), helpAt: now } satisfies NewcomerFields);
			return msg(c, me, "info", "Deine Frage ist unterwegs zu allen, die gern helfen. Wer antwortet, schreibt dir im Chat.");
		}
		if (/^(?:begleite|begleiten|accompany)$/i.test(word)) {
			const had = await own<CompanionFields>(c, "Companion");
			await write(c, "Companion", { ...who(c), at: had?.at ?? now, heard: had?.heard ?? 0, charges: had?.charges ?? [] } satisfies CompanionFields);
			return msg(c, me, "info", "Danke! Du erfährst jetzt, wenn jemand Neues Begleitung möchte oder um Hilfe bittet. „willkommen ruhe“ beendet es.");
		}
		if (/^(?:ruhe|rest|stop)$/i.test(word)) {
			const had = await own<CompanionFields>(c, "Companion");
			if (!had || had.off) throw new CommandError("Du begleitest gerade niemanden.");
			await write(c, "Companion", { ...had, charges: [], off: true } satisfies CompanionFields);
			return msg(c, me, "info", "Du begleitest jetzt keine Neuen mehr. Danke für deine Hilfe!");
		}
		if (/^(?:nimm|take)$/i.test(word)) {
			const news = await allOf<NewcomerFields>(spacesOf(c), "Newcomer"), n = news.find((x) => x.name.toLowerCase() === said.toLowerCase());
			if (!n || n.charId === me || !n.wants) throw new NotUnderstood(`„${said.slice(0, 30)}“ sucht gerade keine Begleitung.`);
			if (n.helper) throw new CommandError(n.helper === me ? `Du begleitest ${n.name} schon.` : `${n.name} wird schon von ${n.helperName} begleitet.`);
			if ((await allOf<CompanionFields>(spacesOf(c), "Companion")).some((x) => x.charId !== me && x.charges.some((y) => y.charId === n.charId && holds(news, y)))) throw new CommandError(`${n.name} hat gerade schon jemanden gefunden.`);
			const had = await own<CompanionFields>(c, "Companion");
			await write(c, "Companion", { ...who(c), at: had?.at ?? now, heard: had?.heard ?? now, charges: [...(had?.charges ?? []).filter((x) => x.charId !== n.charId), { charId: n.charId, name: n.name, at: now }] } satisfies CompanionFields);
			return msg(c, me, "info", `Du begleitest jetzt ${n.name}. Schreib ${n.name} am besten gleich im Chat.`);
		}
		if (word) throw new NotUnderstood("So geht es: willkommen ja, willkommen nein, willkommen hilf <frage>, willkommen begleite, willkommen ruhe, willkommen nimm <name>.");
		const news = await allOf<NewcomerFields>(spacesOf(c), "Newcomer"), mine = news.find((x) => x.charId === me), others = await allOf<CompanionFields>(spacesOf(c), "Companion"), offer = others.find((x) => x.charId === me && !x.off), charges = (offer?.charges ?? []).filter((y) => holds(news, y));
		const waiting = waitingFor(news, others, me, now);
		await msg(c, me, "look", [mine?.helper ? `Dich begleitet ${mine.helperName}.` : mine?.wants ? "Du hast dir Begleitung gewünscht; noch hat sich niemand gefunden." : "„willkommen hilf <frage>“ bittet andere um Hilfe.",
			offer ? `Du begleitest Neue${charges.length ? `: ${charges.map((x) => x.name).join(", ")}` : ""}.` : "„willkommen begleite“: Du hilfst Neuen in den ersten Tagen.",
			...(waiting.length ? [`Es warten: ${waiting.map((x) => x.name).join(", ")}. „willkommen nimm <name>“ nimmt sich Zeit für jemanden.`] : [])].join("\n"));
	},
};
/** Does this charge hold? Not when the newcomer answered anew since; one not found is on its way between regions, and keeps it. */
const holds = (news: NewcomerFields[], y: { charId: string; at: number }) => { const n = news.find((x) => x.charId === y.charId); return !n || (n.wants && y.at >= n.at); };
/** Who still looks for company, the longest waiting first. */
const waitingFor = (news: NewcomerFields[], companions: CompanionFields[], me: string, now: number) => news.filter((x) => x.charId !== me && x.wants && !x.helper && now - x.at < 2 * NEW_MS && !companions.some((k) => k.charges.some((y) => y.charId === x.charId && holds(news, y)))).sort((a, b) => a.at - b.at || a.charId.localeCompare(b.charId));

const begruesse: Command = {
	key: "begrüße", aliases: ["begruesse", "begrüßen", "begruessen", "greet"],
	help: "begrüße – jemanden mit Brot und Salz im neuen Haus willkommen heißen: neben dem Haus, in der ersten Woche (1 Brot, 1 Salz)",
	async func(c) {
		if (!c.account || c.account.guest) throw new CommandError("Gäste können noch niemanden begrüßen; registriere dich dafür.");
		if (!human(c)) throw new CommandError("Das ist für die Menschen der Inseln.");
		const accountId = c.account.accountId, now = timeNow();
		const near = (await c.space.readAll({ type: "Building", fields: { room: c.actor.room } })).map((e) => fieldsOf<BuildingFields>(e)).filter((b) => distTo(c.actor, b) <= BESIDE);
		const houses = (await c.space.readAll({ type: "HouseWelcome", fields: { room: c.actor.room } })).map((e) => fieldsOf<HouseWelcomeFields>(e)).filter((h) => near.some((b) => b.buildId === h.buildId) && now - h.at < NEW_MS);
		const h = houses.find((x) => x.accountId !== accountId && !x.by.includes(accountId));
		if (!h) throw new CommandError(houses.some((x) => x.by.includes(accountId)) ? "Hier hast du schon Brot und Salz gebracht." : houses.length ? "Das ist dein eigenes Haus. Willkommen!" : "Neben dir steht kein Haus, das gerade erst bezogen wurde.");
		const inv = await inventory(c), gifts = GIFTS.map((proto) => inv.find((i) => i.f.proto === proto));
		if (gifts.some((x) => !x)) throw new CommandError("Zum Begrüßen brauchst du 1 Brot und 1 Salz.");
		const held = await c.space.takeIfExists({ type: "HouseWelcome", fields: { buildId: h.buildId } }, 5_000, { txn: c.txn });
		if (!held) throw new CommandError("Das ging gerade nicht; bitte noch einmal.");
		for (const g of gifts) {
			const e = await c.space.take({ type: "Item", fields: { itemId: g!.f.itemId, location: c.actor.charId } }, NO_WAIT, { txn: c.txn });
			if (!e) throw new CommandError("Das ging gerade nicht; bitte noch einmal.");
			await c.space.write({ type: e.type, types: e.types.slice(1), fields: { ...e.fields, location: h.buildId, x: -1, y: -1 } as never }, c.txn, FOREVER);
		}
		const f = fieldsOf<HouseWelcomeFields>(held);
		await write(c, "HouseWelcome", { ...f, by: [...f.by, accountId] });
		await creditFor(c.space, c.txn, accountId, c.actor.name, "willkommen", 3);
		await msg(c, h.charId, "info", `${c.actor.name} bringt dir Brot und Salz zu deinem neuen Haus. Beides liegt in der Truhe.`);
		await msg(c, "*", "emote", `${c.actor.name} bringt ${h.ownerName} Brot und Salz: Möge in diesem Haus nie etwas fehlen!`);
	},
};
export const WELCOME_COMMANDS: Command[] = [willkommen, begruesse];

/** Each region's job (with the market): companions hear of who is new or asks, newcomers who accompanies them, first huts get bread and salt. */
export async function welcomeTick(space: SpaceLike, w: WorldDef, others: Iterable<SpaceLike>): Promise<number> {
	const all = [space, ...others], now = timeNow();
	const mine = await space.readAll({ type: "Companion" }), here = await space.readAll({ type: "Newcomer" });
	const news = mine.length ? await allOf<NewcomerFields>(all, "Newcomer") : [], companions = mine.length || here.length ? await allOf<CompanionFields>(all, "Companion") : [];
	let did = 0;
	/** In a transaction of its own: the entry as it is now, rewritten with what was told. */
	const tell = async (type: string, charId: string, lines: string[], change: (f: never) => object, also?: (txn: string) => Promise<void>) => {
		const room = (await space.readAll({ type: "Character", fields: { charId } }))[0]?.fields.room;
		if (typeof room !== "string") return; // on a ferry just now: the next round, where it lands
		const txn = (await space.createTransaction(10_000)).id;
		try {
			const e = await space.takeIfExists({ type, fields: { charId } }, NO_WAIT, { txn });
			if (!e) { await space.abort(txn); return; }
			await space.write({ type, fields: change(e.fields as never) as never }, txn, FOREVER);
			for (const text of lines) await toPlayer(space, { room, to: charId, kind: "info", text, from: "Willkommen", fromId: "willkommen", at: now }, txn);
			await also?.(txn);
			await space.commit(txn);
			did++;
		} catch (err) { await space.abort(txn).catch(() => {}); throw err; }
	};
	for (const e of mine) {
		const k = fieldsOf<CompanionFields>(e), lines: string[] = [];
		if (k.off) continue;
		for (const y of k.charges) if (!holds(news, y)) lines.push(`${y.name} schaut sich jetzt allein weiter um. Danke, dass du ${y.name} begleitet hast!`);
		for (const n of waitingFor(news, companions, k.charId, now)) if (n.at > k.heard) lines.push(`${n.name} ist neu auf den Inseln und freut sich über Begleitung. „willkommen nimm ${n.name}“, wenn du Zeit hast.`);
		for (const n of news) if (n.charId !== k.charId && n.help && (n.helpAt ?? 0) > k.heard && (!n.helper || n.helper === k.charId)) lines.push(`${n.name} bittet um Hilfe: „${n.help}“ Antworte im Chat.`);
		if (lines.length) await tell("Companion", k.charId, lines, (f: CompanionFields) => ({ ...f, heard: now, charges: f.charges.filter((y) => holds(news, y)) }));
	}
	for (const e of here) {
		const n = fieldsOf<NewcomerFields>(e), mate = companions.find((x) => x.charId === n.helper);
		// its companion stopped: the wish stands anew, and all who accompany hear of it
		if (mate?.off) { await tell("Newcomer", n.charId, [`${mate.name} kann dich gerade nicht weiter begleiten. Dein Wunsch steht wieder; sobald sich jemand findet, bekommst du eine Nachricht.`], ({ helper, helperName, ...f }: NewcomerFields) => ({ ...f, at: now })); continue; }
		const k = n.helper || !n.wants ? undefined : companions.find((x) => x.charges.some((y) => y.charId === n.charId && y.at >= n.at));
		if (k) await tell("Newcomer", n.charId, [`${k.name} begleitet dich in deinen ersten Tagen. Frag ruhig alles, am besten im Chat!`], (f: NewcomerFields) => ({ ...f, helper: k.charId, helperName: k.name, thanked: [...new Set([...(f.thanked ?? []), k.accountId])] }), async (txn) => { if (!n.thanked?.includes(k.accountId)) await creditFor(space, txn, k.accountId, k.name, "willkommen", 5); }); // once for each two
	}
	return did + (await greetHouses(space, w, all, now));
}
async function greetHouses(space: SpaceLike, w: WorldDef, all: SpaceLike[], now: number): Promise<number> {
	const world = await worldNowOf(space), since = world - DAY * (await patienceOf(space));
	const fresh = (await space.readAll({ type: "Building", fields: { plan: "huette" } })).map((e) => fieldsOf<BuildingFields>(e)).filter((b) => b.builtAt > since && !b.accountId.startsWith("npc-") && !b.owner.startsWith("npc-"));
	if (!fresh.length) return 0;
	const known = new Set((await allOf<HouseWelcomeFields>(all, "HouseWelcome")).map((h) => h.accountId));
	let did = 0;
	for (const b of fresh.sort((x, y) => x.builtAt - y.builtAt || x.buildId.localeCompare(y.buildId))) {
		if (known.has(b.accountId)) continue;
		known.add(b.accountId);
		const txn = (await space.createTransaction(10_000)).id;
		try {
			const f: HouseWelcomeFields = { accountId: b.accountId, charId: b.owner, ownerName: b.ownerName, buildId: b.buildId, room: b.room, by: [], at: now };
			await space.write({ type: "HouseWelcome", fields: f as never }, txn, FOREVER, { unique: ["accountId"] });
			for (const proto of GIFTS) { const p = await resolvePrototype(space, proto); if (p) await spawn(space, txn, w, p, { location: b.buildId, x: -1, y: -1 }); }
			await toPlayer(space, { room: b.room, to: b.owner, kind: "info", text: `Willkommen in deiner neuen ${b.name}! Die Nachbarn haben dir Brot und Salz in die Truhe gelegt: Möge in diesem Haus nie etwas fehlen.`, from: "Willkommen", fromId: "willkommen", at: now }, txn);
			await space.commit(txn);
			did++;
		} catch (err) { await space.abort(txn).catch(() => {}); if (!/unique entry already exists/.test((err as Error).message)) throw err; }
	}
	return did;
}

/** The welcome as its page shows it (GET /api/willkommen). `fresh`: new, and not asked yet. */
export async function welcomeView(spaces: SpaceLike[], me: { charId: string; accountId: string; guest: boolean }): Promise<WelcomeView> {
	const now = timeNow(), news = await allOf<NewcomerFields>(spaces, "Newcomer"), companions = await allOf<CompanionFields>(spaces, "Companion"), mine = news.find((x) => x.charId === me.charId), offer = companions.find((x) => x.charId === me.charId && !x.off);
	const account = (await Promise.all(spaces.map((s) => s.readAll({ type: "Account", fields: { accountId: me.accountId } })))).flat().map((e) => fieldsOf<AccountFields>(e))[0];
	return {
		fresh: !me.guest && !mine && !!account && now - (account.registeredAt ?? account.createdAt) < NEW_MS, ...(mine ? { wants: mine.wants } : {}), ...(mine?.helperName ? { helper: mine.helperName } : {}), offers: !!offer,
		charges: (offer?.charges ?? []).filter((y) => holds(news, y)).map((x) => x.name), waiting: waitingFor(news, companions, me.charId, now).map((x) => x.name), companions: companions.filter((x) => x.charId !== me.charId && !x.off).length,
	};
}
