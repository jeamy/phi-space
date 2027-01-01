// The nature book (docs/handel-plan-2026-12-29.en.md, plants and the nature book): one page for each plant and animal of the
// world, with its picture and a short true fact. A page is found by harvesting or gathering the plant, by keeping the
// animal, or by meeting a wild one closely enough to scare it off; a full chapter gives rare seeds and reputation once.
//
// - The book is one entry a figure (NatureBook, by its charId) and goes along to another region (handover.ts FIGURE_STATES).
// - `noteNature` is called with what one just got or met; it reads the book only when a page is about one of these, and
//   writes it only when a page is new.
// - Opening the book also looks at what one carries and keeps, so what one had before there was a book counts.
import { FOREVER, NO_WAIT } from "phi-spaces";
import { fieldsOf, type BedFields, type BuildingFields, type FieldFields, type NatureBookFields, type TreeFields } from "../../model.ts";
import { peek } from "../../space.ts";
import type { Command } from "../cmdsets.ts";
import { CommandError, inventory, msg, NotUnderstood, type CommandCtx } from "../context.ts";
import { creditFor } from "../deeds.ts";
import { resolvePrototype, spawn } from "../prototypes.ts";
import type { NatureDef, NaturePage, WorldDef } from "../world.ts";
import { ARTICLE } from "./build.ts";

/** Registered players keep a book; the actor alone tells, a command may run without its account loaded. */
const reads = (c: CommandCtx) => !c.actor.guest && !c.actor.charId.startsWith("npc-");
async function bookOf(c: CommandCtx): Promise<Pick<NatureBookFields, "pages" | "gifts">> {
	const e = await peek(c.space, { type: "NatureBook", fields: { charId: c.actor.charId } }, { txn: c.txn });
	return e ? fieldsOf<NatureBookFields>(e) : { pages: [] };
}
const chapterFull = (d: NatureDef, chapter: string, pages: ReadonlySet<string>) => d.pages.every((p) => p.chapter !== chapter || pages.has(p.key));

/** A page's last line: the scientific name, as one learns it with the thing. */
export const latinLine = (p: NaturePage | undefined): string => (p?.latin ? `\nWissenschaftlicher Name: ${p.latin}` : "");

/** The pages about any of `what` (prototypes, or a kind of wild) that the figure has not found yet are found now. */
export async function noteNature(c: CommandCtx, what: Iterable<string>): Promise<void> {
	const d = c.world.nature;
	if (!d || !reads(c)) return;
	const got = new Set(what), about = d.pages.filter((p) => p.of.some((x) => got.has(x)));
	if (!about.length) return;
	const book = await bookOf(c), had = new Set(book.pages), fresh = about.filter((p) => !had.has(p.key)), now = new Set([...had, ...fresh.map((p) => p.key)]), gifts = book.gifts ?? [];
	const due = d.chapters.filter((ch) => chapterFull(d, ch.key, now) && (!chapterFull(d, ch.key, had) || (ch.split && !gifts.includes(ch.key)))), given = [...new Set([...gifts, ...due.filter((ch) => ch.split).map((ch) => ch.key)])];
	if (!fresh.length && !due.length) return;
	await c.space.takeIfExists({ type: "NatureBook", fields: { charId: c.actor.charId } }, NO_WAIT, { txn: c.txn });
	await c.space.write({ type: "NatureBook", fields: { charId: c.actor.charId, accountId: c.actor.accountId, pages: [...now], ...(given.length ? { gifts: given } : {}) } satisfies NatureBookFields as never }, c.txn, FOREVER);
	if (fresh.length) await msg(c, c.actor.charId, "info", fresh.length === 1 ? `Neue Seite im Naturbuch: ${fresh[0]!.name}. ${fresh[0]!.fact}${latinLine(fresh[0])}` : `${fresh.length} neue Seiten im Naturbuch: ${fresh.map((p) => p.name).join(", ")}.`);
	for (const ch of due) {
		const p = await resolvePrototype(c.space, ch.gift.proto);
		if (p) for (let i = 0; i < ch.gift.count; i++) await spawn(c.space, c.txn, c.world, p, { location: c.actor.charId, x: -1, y: -1 });
		await creditFor(c.space, c.txn, c.actor.accountId, c.actor.name, "natur", d.points);
		await msg(c, c.actor.charId, "info", `Das Kapitel „${ch.name}“ ist vollständig! Du bekommst ${d.points} Punkte Ruf${p ? ` und ${ch.gift.count}× ${p.name}` : ""}.`);
	}
}

/** What the figure carries and what of its beds, fields, trees and animals stands in this region. */
async function around(c: CommandCtx): Promise<Set<string>> {
	const w = c.world, out = new Set((await inventory(c)).map((i) => i.f.proto)), key = { accountId: c.actor.accountId };
	for (const e of await c.space.readAll({ type: "Bed", fields: key })) for (const p of fieldsOf<BedFields>(e).plants) { const s = w.garden?.sorts.find((x) => x.key === p.sort); if (s) out.add(s.seed); }
	for (const e of await c.space.readAll({ type: "Field", fields: key })) { const s = w.fields?.crops.find((x) => x.key === fieldsOf<FieldFields>(e).crop); if (s) out.add(s.seed); }
	for (const e of await c.space.readAll({ type: "Tree", fields: key })) { const s = w.trees?.sorts.find((x) => x.key === fieldsOf<TreeFields>(e).sort); if (s) out.add(s.seed); }
	for (const e of await c.space.readAll({ type: "Building", fields: key })) {
		const b = fieldsOf<BuildingFields>(e), herd = b.herd && w.animals?.kinds.find((k) => k.key === b.herd!.kind), keeper = b.keeper && w.wild?.keepers?.find((k) => k.key === b.keeper!.kind);
		if (herd) out.add(herd.proto);
		if (keeper) out.add(keeper.proto);
	}
	return out;
}

const pageNamed = (d: NatureDef, said: string): NaturePage | undefined => { const n = said.trim().toLowerCase().replace(ARTICLE, ""); return d.pages.find((p) => p.key === n || p.name.toLowerCase() === n); };
const naturbuch: Command = {
	key: "naturbuch", aliases: ["naturheft", "nature-book", "naturebook"],
	help: "naturbuch – dein Buch der Pflanzen und Tiere: welche Seiten du gefunden hast (naturbuch <name>: eine Seite lesen); neue Seiten findest du beim Ernten, Sammeln und Tierehalten und wenn du ein wildes Tier verscheuchst",
	async func(c, arg) {
		const d = c.world.nature;
		if (!d) throw new CommandError("In dieser Welt gibt es kein Naturbuch.");
		if (!reads(c)) throw new CommandError("Ein Naturbuch führen registrierte Spieler; registriere dich dafür.");
		await noteNature(c, await around(c));
		// the page's button only wants what one carries looked at (client/NaturePanel.tsx)
		if (/^(?:aufschlagen|open)$/i.test(arg.trim())) return;
		const had = new Set((await bookOf(c)).pages);
		if (arg.trim()) {
			const p = pageNamed(d, arg);
			if (!p) throw new NotUnderstood(`Eine Seite „${arg.trim().slice(0, 30)}“ gibt es im Naturbuch nicht.`);
			if (!had.has(p.key)) throw new CommandError(`Die Seite „${p.name}“ hast du noch nicht gefunden. ${p.how ?? d.chapters.find((x) => x.key === p.chapter)?.hint ?? ""}`);
			return msg(c, c.actor.charId, "look", `${p.name}: ${p.fact}${p.story ? `\n${p.story}` : ""}${latinLine(p)}`);
		}
		await msg(c, c.actor.charId, "look", [`Dein Naturbuch hat ${had.size} von ${d.pages.length} Seiten.`, ...d.chapters.map((ch) => {
			const pages = d.pages.filter((p) => p.chapter === ch.key), found = pages.filter((p) => had.has(p.key));
			return `${ch.name}: ${found.length}/${pages.length}${found.length ? ` (${found.map((p) => p.name).join(", ")})` : ""}`;
		})].join("\n"));
	},
};
export const NATURE_COMMANDS: Command[] = [naturbuch];

/** The book as the page shows it (GET /api/naturbuch): a page not found yet has its name and picture, without the fact. */
export function natureView(w: WorldDef, found: readonly string[]): import("../../../shared/frames.ts").NatureView {
	const d = w.nature, had = new Set(found), wishes = new Map((w.meadow?.kinds ?? []).map((k) => [k.key, k.wish]));
	return { chapters: (d?.chapters ?? []).map((ch) => ({
		key: ch.key, ...(ch.part ? { part: ch.part } : {}), name: ch.name, hint: ch.hint, gift: `${ch.gift.count}× ${w.prototypes.find((p) => p.key === ch.gift.proto)?.name ?? ch.gift.proto}`, points: d!.points,
		pages: d!.pages.filter((p) => p.chapter === ch.key).map((p) => ({ key: p.key, name: p.name, ...(p.latin ? { latin: p.latin } : {}), icon: `/assets/${w.id}/${p.icon}`, found: had.has(p.key), ...(had.has(p.key) ? { fact: p.fact, ...(p.story ? { story: p.story } : {}) } : { how: p.how ?? (wishes.has(p.key) ? `Sucht: ${wishes.get(p.key)}.` : ch.hint) }) })),
	})) };
}
