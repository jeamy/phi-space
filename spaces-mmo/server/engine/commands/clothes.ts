// Clothes (docs/handel-plan-2026-12-29.en.md, clothes): a dress, a shirt and trousers of linen, dyed with what is made of woad, madder and
// dyer's chamomile. `trage` puts one on, `ausziehen` takes it off again, `färbe` gives one in the pack a colour.
//
// - A garment is a thing like any other; its colour is a field of the thing (`dye`) with a name and picture of its own, so it goes
//   along into chests, trades and other regions.
// - What one wears is no thing in the pack but part of the figure (CharacterFields.worn): it weighs nothing, cannot be sold or
//   dropped by mistake, and crosses with the figure. Taken off it is the same thing again, with its id.
import { FOREVER } from "phi-spaces";
import { fieldsOf, type CharacterFields, type ItemFields, type WornFields } from "../../model.ts";
import type { Command } from "../cmdsets.ts";
import { CommandError, inventory, itemsNamed, msg, NotUnderstood, type CommandCtx } from "../context.ts";
import { resolvePrototype, spawn } from "../prototypes.ts";
import type { ClothesDef, GarmentDef, WorldDef } from "../world.ts";
import { ARTICLE } from "./build.ts";
import { consume, move } from "./trade.ts";

const SLOTS = ["top", "legs"] as const;
const clothes = (c: CommandCtx): ClothesDef => { const d = c.world.clothes; if (!d) throw new CommandError("In dieser Welt gibt es keine Kleidung zum Anziehen."); return d; };
const garment = (d: ClothesDef, proto: string): GarmentDef | undefined => d.garments.find((g) => g.proto === proto);
const protoName = (w: WorldDef, key: string) => w.prototypes.find((p) => p.key === key)?.name ?? key;

/** What a garment of a colour is called and looks like: "Blaues Leinenkleid". */
export function dyedOwn(w: WorldDef, proto: string, dye: string): Partial<Pick<ItemFields, "name" | "aliases" | "glyph" | "icon" | "dye">> {
	const d = w.clothes!, g = garment(d, proto), k = d.colours.find((x) => x.key === dye), p = w.prototypes.find((x) => x.key === proto);
	if (!g || !k || !p) return {};
	return { name: `${k.adjective}${g.ending} ${p.name}`, aliases: p.aliases ?? [], glyph: { ...p.glyph, color: k.color }, icon: `items/${proto}-${dye}.png`, dye };
}
const wornName = (w: WorldDef, x: WornFields) => (x.dye ? dyedOwn(w, x.proto, x.dye).name : undefined) ?? protoName(w, x.proto);
/** What a figure wears, as the page shows and draws it. */
export function wornView(w: WorldDef, worn: CharacterFields["worn"]): import("../../../shared/frames.ts").WornView | undefined {
	const d = w.clothes;
	if (!d || !worn) return undefined;
	const out: import("../../../shared/frames.ts").WornView = {};
	for (const slot of SLOTS) {
		const x = worn[slot], g = x && garment(d, x.proto);
		if (x && g) out[slot] = { name: wornName(w, x), color: d.colours.find((k) => k.key === x.dye)?.color ?? d.plain, ...(g.dress ? { dress: true as const } : {}) };
	}
	return Object.keys(out).length ? out : undefined;
}

/** The figure's entry taken in the transaction, to write what it wears. */
async function figure(c: CommandCtx): Promise<CharacterFields> {
	const e = await c.space.take({ type: "Character", fields: { charId: c.actor.charId } }, 5_000, { txn: c.txn });
	if (!e) throw new CommandError("Deine Figur ist gerade nicht greifbar; bitte noch einmal.");
	return fieldsOf<CharacterFields>(e);
}
async function dress(c: CommandCtx, ch: CharacterFields, worn: NonNullable<CharacterFields["worn"]>): Promise<void> {
	const { worn: _old, ...rest } = ch;
	await c.space.write({ type: "Character", fields: { ...rest, ...(Object.keys(worn).length ? { worn } : {}) } as never }, c.txn, FOREVER);
}
/** A garment taken off is a thing in the pack again, the same one. */
async function intoPack(c: CommandCtx, x: WornFields): Promise<void> {
	const p = await resolvePrototype(c.space, x.proto);
	if (!p) throw new CommandError("Das lässt sich gerade nicht ausziehen; bitte noch einmal.");
	await spawn(c.space, c.txn, c.world, p, { itemId: x.itemId, location: c.actor.charId, x: -1, y: -1 }, x.dye ? dyedOwn(c.world, x.proto, x.dye) : {});
}
const wearing = (w: WorldDef, worn: CharacterFields["worn"]) => SLOTS.flatMap((s) => (worn?.[s] ? [wornName(w, worn[s])] : [])).join(" und ");

async function undress(c: CommandCtx, said: string): Promise<void> {
	clothes(c);
	const n = said.trim().toLowerCase().replace(ARTICLE, ""), all = !n || /^(?:alles|all|everything)$/.test(n);
	const ch = await figure(c), worn = { ...ch.worn };
	const off = SLOTS.filter((s) => { const x = worn[s]; if (!x) return false; const p = c.world.prototypes.find((q) => q.key === x.proto); return all || [x.proto, wornName(c.world, x), p?.name ?? "", ...(p?.aliases ?? [])].some((a) => a.toLowerCase() === n); });
	if (!off.length) throw new CommandError(all ? "Du trägst keine Kleidung, die du ausziehen kannst." : "Das hast du nicht an. „trage“ zeigt, was du trägst.");
	const names = off.map((s) => wornName(c.world, worn[s]!)).join(" und ");
	for (const s of off) { await intoPack(c, worn[s]!); delete worn[s]; }
	await dress(c, ch, worn);
	await msg(c, c.actor.charId, "info", `Ausgezogen: ${names}. Es liegt wieder in deinem Gepäck.`);
}

const trage: Command = {
	key: "trage", aliases: ["anziehen", "zieh", "ziehe", "wear"],
	help: "trage <kleidung> – ein Kleid, ein Hemd oder eine Hose aus deinem Gepäck anziehen; alle sehen es an deiner Figur (trage allein: was du anhast; ausziehen: wieder ins Gepäck)",
	async func(c, arg) {
		const d = clothes(c), m = /^(?:(.*?)\s+)?(an|aus|off|on)$/i.exec(arg.trim()), said = (m ? m[1] ?? "" : arg).trim().replace(ARTICLE, "");
		if (m && /^(?:aus|off)$/i.test(m[2]!)) return undress(c, said);
		if (!said) return msg(c, c.actor.charId, "info", c.actor.worn ? `Du trägst: ${wearing(c.world, c.actor.worn)}.` : `Du trägst noch keine eigene Kleidung. Am Webstuhl entstehen aus Leinen: ${d.garments.map((g) => protoName(c.world, g.proto)).join(", ")}.`);
		const hit = itemsNamed(c.world, (await inventory(c)).filter((i) => garment(d, i.f.proto)), said)[0];
		if (!hit) throw new NotUnderstood(`Du hast keine Kleidung im Gepäck, die „${said.slice(0, 30)}“ heißt.`);
		const slot = garment(d, hit.f.proto)!.slot, ch = await figure(c), before = ch.worn?.[slot];
		await consume(c, hit.f, c.actor.charId);
		if (before) await intoPack(c, before);
		await dress(c, ch, { ...ch.worn, [slot]: { itemId: hit.f.itemId, proto: hit.f.proto, ...(hit.f.dye ? { dye: hit.f.dye } : {}) } });
		await msg(c, "*", "emote", `${c.actor.name} zieht sich um: ${hit.f.name}.`);
		if (before) await msg(c, c.actor.charId, "info", `Wieder im Gepäck: ${wornName(c.world, before)}.`);
	},
};
const ausziehen: Command = {
	key: "ausziehen", aliases: ["undress"],
	help: "ausziehen [kleidung] – was du trägst, wieder ins Gepäck legen (ohne Namen: alles)",
	func: (c, arg) => undress(c, arg),
};
const faerbe: Command = {
	key: "färbe", aliases: ["faerbe", "färben", "faerben", "dye"],
	help: "färbe <kleidung> <farbe> – Kleidung in deinem Gepäck färben: Blau, Rot und Gelb aus je einer Farbe, Grün (Blau und Gelb), Orange (Rot und Gelb) und Violett (Blau und Rot) aus zweien",
	async func(c, arg) {
		const d = clothes(c), m = /^(.+?)\s+(?:in\s+|mit\s+)?(\S+)$/i.exec(arg.trim()), word = (m?.[2] ?? "").toLowerCase();
		const k = d.colours.find((x) => x.key === word || x.words.includes(word));
		if (!m || !k) throw new NotUnderstood(`Was färbst du, und wie? Zum Beispiel: färbe leinenkleid blau. Es gibt: ${d.colours.map((x) => x.name).join(", ")}.`);
		const inv = await inventory(c), said = m[1]!.replace(ARTICLE, "").trim(), hits = itemsNamed(c.world, inv.filter((i) => garment(d, i.f.proto)), said);
		const hit = hits.find((i) => i.f.dye !== k.key) ?? hits[0];
		if (!hit) throw new NotUnderstood(`Du hast keine Kleidung im Gepäck, die „${said.slice(0, 30)}“ heißt. Was du trägst, ziehst du vorher aus.`);
		if (hit.f.dye === k.key) throw new CommandError(`${hit.f.name} hat diese Farbe schon.`);
		const pots = k.needs.map((proto) => inv.find((i) => i.f.proto === proto));
		if (pots.some((x) => !x)) throw new CommandError(`Für ${k.name} brauchst du ${k.needs.map((x) => `1 ${protoName(c.world, x)}`).join(" und ")}. Farbe kochst du am Herd einer Hütte aus Färberpflanzen.`);
		for (const x of pots) await consume(c, x!.f, c.actor.charId);
		const own = dyedOwn(c.world, hit.f.proto, k.key);
		await move(c, hit.f, c.actor.charId, c.actor.charId, own);
		await msg(c, "*", "emote", `${c.actor.name} färbt Kleidung: ${own.name}.`);
	},
};
export const CLOTHES_COMMANDS: Command[] = [trage, ausziehen, faerbe];
