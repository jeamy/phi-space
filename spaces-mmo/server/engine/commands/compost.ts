// Compost and mowing (docs/handel-plan-2026-12-29.en.md step 3): what would be thrown away becomes strong fertiliser. A heap is a
// small building; `kompost fülle` puts waste, kelp, vegetables, bones on it, each worth some parts, and `per` parts ripen to
// one piece of fertiliser every `everyWorldMs`. Like a rain barrel's water nothing ticks: a command that touches the heap
// brings it up to now. Weeding gives green waste, spoiled food turns into it (sweep.ts), and `mähe` cuts grass for it.
import { fieldsOf, type BuildingFields, type CompostFields } from "../../model.ts";
import { worldNowOf } from "../clock.ts";
import type { Command } from "../cmdsets.ts";
import { CommandError, inventory, itemsNamed, msg, NotUnderstood, roomOf, type CommandCtx } from "../context.ts";
import type { CompostDef } from "../world.ts";
import { amount, atCell, distTo, giveBack, planOf, putBack, rested, takeNear, tire } from "./build.ts";
import { consume } from "./trade.ts";
import { BESIDE } from "../../../shared/rules.ts";

const nameOf = (c: CommandCtx, proto: string) => c.world.prototypes.find((p) => p.key === proto)?.name ?? proto;
const compostDef = (c: CommandCtx): CompostDef => { const d = c.world.compost; if (!d) throw new CommandError("In dieser Welt gibt es keinen Kompost."); return d; };
/** Pieces laid on a heap or taken from it at once (one transaction). */
const AT_ONCE = 60;

/** The heap brought up to `now`: every `everyWorldMs` turns `per` parts into a piece of fertiliser. */
export function compostNow(d: CompostDef, h: CompostFields | undefined, now: number): CompostFields {
	const at = h?.atWorldMs ?? now, raw = h?.raw ?? 0, ready = h?.ready ?? 0;
	const made = Math.min(Math.floor(raw / d.per), Math.max(0, Math.floor((now - at) / d.everyWorldMs))), left = raw - made * d.per;
	// the clock of the next piece starts when there is enough for it
	return { raw: left, ready: ready + made, atWorldMs: left >= d.per ? at + made * d.everyWorldMs : now };
}
const hours = (ms: number) => { const h = Math.round(ms / 3600_000); return h >= 1 ? `${h} ${h === 1 ? "Stunde" : "Stunden"}` : `${Math.max(1, Math.round(ms / 60_000))} Minuten`; };
function heapText(c: CommandCtx, d: CompostDef, b: BuildingFields, h: CompostFields, now: number): string {
	const makes = nameOf(c, d.makes);
	const next = h.raw >= d.per ? `das nächste in etwa ${hours(h.atWorldMs + d.everyWorldMs - now)}` : `für das nächste fehlt noch etwas (${h.raw}/${d.per})`;
	return `${b.name} von ${b.ownerName}: ${h.ready ? `${h.ready}× ${makes} fertig („kompost nimm“)` : `noch kein ${makes} fertig`}; ${next}.`;
}

const kompost: Command = {
	key: "kompost", aliases: ["komposthaufen", "compost"],
	help: "kompost – der Komposthaufen neben dir: was fertig ist (kompost fülle [n|alle] <ding>: Grünabfall, Tang, Gemüse, Obst oder Knochen darauf legen; kompost nimm: den Superdünger mitnehmen)",
	async func(c, arg) {
		const d = compostDef(c), [word = "", ...rest] = arg.trim().split(/\s+/), tail = rest.join(" ");
		const own = (b: BuildingFields) => b.accountId === c.account?.accountId;
		const mineNear = (await c.space.readAll({ type: "Building", fields: { room: c.actor.room, plan: d.plan } })).some((e) => { const b = fieldsOf<BuildingFields>(e); return own(b) && distTo(c.actor, b) <= BESIDE && atCell(c, b); });
		const r = await takeNear<BuildingFields>(c, "Building", "buildId", BESIDE, (b) => b.plan === d.plan && (!mineNear || own(b)));
		if (!("f" in r)) throw new NotUnderstood(`Geh direkt neben ${planOf(c.world, d.plan)?.dative?.replace(/^einem /, "einen ") ?? "einen Komposthaufen"} („bau komposthaufen“ steckt einen ab).`);
		const now = await worldNowOf(c.space, c.txn), b = r.f, h = compostNow(d, b.compost, now);
		if (!word) { await putBack(c, { ...b, compost: h }); return msg(c, c.actor.charId, "info", heapText(c, d, b, h, now)); }
		if (/^(?:fülle|fuelle|füllen|fill|add)$/i.test(word)) {
			// anyone may give, only the owner takes
			const { n, name } = amount(tail), inv = (await inventory(c)).filter((i) => d.takes[i.f.proto]);
			const hit = name ? itemsNamed(c.world, inv, name)[0] : undefined;
			if (!hit) throw new CommandError(`Auf den Kompost kommen: ${Object.keys(d.takes).map((p) => nameOf(c, p)).join(", ")}.${name ? ` Davon trägst du kein „${name.slice(0, 30)}“.` : ""}`);
			const have = inv.filter((i) => i.f.proto === hit.f.proto && !i.f.variety), worth = d.takes[hit.f.proto]!;
			const room = Math.floor((d.cap - h.raw) / worth);
			if (room < 1) throw new CommandError("Der Komposthaufen ist voll; lass ihn erst reifen.");
			const k = Math.min(n ?? Infinity, have.length, room, AT_ONCE);
			if (k < 1) throw new CommandError("Davon trägst du nichts Gewöhnliches.");
			for (const i of have.slice(0, k)) await consume(c, i.f, c.actor.charId);
			const raw = h.raw + k * worth, next = { ...h, raw, atWorldMs: h.raw >= d.per ? h.atWorldMs : now };
			await putBack(c, { ...b, compost: next });
			await msg(c, "*", "emote", `${c.actor.name} legt ${k} ${nameOf(c, hit.f.proto)} auf den Kompost.`);
			return msg(c, c.actor.charId, "info", heapText(c, d, b, next, now));
		}
		if (/^(?:nimm|nehmen|leere|leeren|take)$/i.test(word)) {
			if (!own(b)) throw new CommandError(`Der Komposthaufen gehört ${b.ownerName}; füllen darf ihn jeder, nehmen nur ${b.ownerName}.`);
			if (!h.ready) throw new CommandError(heapText(c, d, b, h, now));
			const k = Math.min(h.ready, AT_ONCE);
			await putBack(c, { ...b, compost: { ...h, ready: h.ready - k } });
			const got = await giveBack(c, [{ proto: d.makes, count: k }]);
			return msg(c, c.actor.charId, "info", `Du nimmst ${got.join(", ")} vom Kompost. Neben einem Beet oder Acker streut ihn „dünge“.`);
		}
		throw new NotUnderstood("So geht es: kompost, kompost fülle [n|alle] <ding>, kompost nimm.");
	},
};

const maehe: Command = {
	key: "mähe", aliases: ["maehe", "mähen", "maehen", "mow"],
	help: "mähe – das Gras, auf dem du stehst, mähen: gibt Grünabfall für den Kompost oder für einen Auftrag (danach ruhst du eine Weile)",
	async func(c) {
		const d = compostDef(c), room = await roomOf(c);
		if (c.actor.room.startsWith("in-") || room.ground[c.actor.y]?.[c.actor.x] !== d.grass) throw new CommandError("Hier wächst kein Gras; stell dich auf eine Wiese.");
		const { now, rest } = await rested(c);
		await tire(c, now, rest);
		const got = await giveBack(c, [{ proto: d.waste, count: d.mown }]);
		await msg(c, "*", "emote", `${c.actor.name} mäht ein Stück Wiese.`);
		await msg(c, c.actor.charId, "info", `Du hast ${got.join(", ")} gemäht.`);
	},
};

export const COMPOST_COMMANDS: Command[] = [kompost, maehe];
