// The tavern (docs/naturliste-2026-12-31.en.md, "Wishes of imgrid"): beside one, `runde` stands everybody a round of something to eat or drink, and
// `prost` takes a portion of it. A round waits until it is used up, so nobody has to be there at the same hour; what is left its host takes back.
// - The portions are out of the host's pack at once and counted in the Round; whoever takes one is sated as by eating it (food.ts).
// - For each guest with an account of its own the host gains a point of reputation, one a guest and day (RoundThanks, which lapses by itself), within
//   the day's most for all help (deeds.ts).
import { FOREVER, NO_WAIT } from "phi-spaces";
import { fieldsOf, type BuildingFields, type RoundFields } from "../../model.ts";
import { SITE_REACH } from "../../../shared/rules.ts";
import type { Command } from "../cmdsets.ts";
import { CommandError, inventory, itemsNamed, msg, NotUnderstood, type CommandCtx } from "../context.ts";
import { creditFor } from "../deeds.ts";
import { resolvePrototype, spawn } from "../prototypes.ts";
import { randomBytes, timeNow } from "../source.ts";
import { distTo } from "./build.ts";
import { sate } from "./food.ts";
import { consume } from "./trade.ts";

const TAVERN = "schenke";
/** Rounds one host has standing at a time, and the portions of one. */
export const MAX_ROUNDS = 3, MAX_PORTIONS = 20;
/** How long a guest's thanks keep the host from another point by the same guest. */
const THANKS_MS = 24 * 3600_000;

async function tavernNear(c: CommandCtx): Promise<BuildingFields | null> {
	return (await c.space.readAll({ type: "Building", fields: { room: c.actor.room, plan: TAVERN } })).map((e) => fieldsOf<BuildingFields>(e)).filter((b) => distTo(c.actor, b) <= SITE_REACH).sort((a, b) => distTo(c.actor, a) - distTo(c.actor, b) || a.buildId.localeCompare(b.buildId))[0] ?? null;
}
const roundsHere = async (c: CommandCtx): Promise<RoundFields[]> => (await c.space.readAll({ type: "Round", fields: { room: c.actor.room } }, { txn: c.txn })).map((e) => fieldsOf<RoundFields>(e)).sort((a, b) => a.at - b.at || a.roundId.localeCompare(b.roundId));
const shown = (r: RoundFields) => `${r.left}× ${r.name} von ${r.hostName}`;

const runde: Command = {
	key: "runde", aliases: ["round", "spendiere"],
	help: "runde [n] <ding> – an einer Schenke eine Runde ausgeben, zum Beispiel runde 5 bier: Wer vorbeikommt, nimmt sich mit „prost“ eine Portion, und du bekommst je Gast einen Punkt Ruf (runde allein: was hier steht; runde zurück: den Rest wieder einpacken)",
	async func(c, arg) {
		const a = arg.trim(), mine = (r: RoundFields) => !!c.account && r.accountId === c.account.accountId;
		// what is left of one's own: also where the tavern is gone
		if (/^(?:zurück|zurueck|back)$/i.test(a)) {
			const own = (await roundsHere(c)).filter(mine);
			if (!own.length) throw new CommandError("Hier steht keine Runde von dir.");
			const got: string[] = [];
			for (const r of own) {
				const p = await resolvePrototype(c.space, r.proto);
				if (!p || !(await c.space.takeIfExists({ type: "Round", fields: { roundId: r.roundId } }, NO_WAIT, { txn: c.txn }))) throw new CommandError("Davon nimmt gerade jemand; bitte noch einmal.");
				for (let i = 0; i < r.left; i++) await spawn(c.space, c.txn, c.world, p, { location: c.actor.charId, x: -1, y: -1 });
				got.push(`${r.left}× ${r.name}`);
			}
			return msg(c, c.actor.charId, "info", `Du packst den Rest wieder ein: ${got.join(", ")}.`);
		}
		const b = await tavernNear(c);
		if (!b) throw new CommandError("Eine Runde gibt man an einer Schenke aus; hier steht keine („bau schenke“, ab Epoche Dorf).");
		const here = await roundsHere(c);
		if (!a) return msg(c, c.actor.charId, "look", here.length ? `In der Schenke stehen bereit: ${here.map(shown).join(", ")}. „prost“ nimmt eine Portion.` : "In der Schenke steht gerade nichts bereit. „runde 5 bier“ gibt eine Runde aus.");
		if (!c.account || c.account.guest) throw new CommandError("Gäste dürfen mittrinken, aber keine Runde ausgeben; registriere dich dafür.");
		const foods = c.world.food?.foods ?? {}, m = /^(?:(\d+)\s+)?(.+)$/.exec(a)!;
		const hits = itemsNamed(c.world, await inventory(c), m[2]!);
		if (!hits.length) throw new NotUnderstood(`Du trägst nichts, was „${m[2]!.slice(0, 30)}“ heißt.`);
		const first = hits[0]!.f;
		if (!foods[first.proto]) throw new CommandError(`${first.name} kann man nicht ausgeben: Eine Runde ist etwas zu essen oder zu trinken.`);
		if (here.filter(mine).length >= MAX_ROUNDS) throw new CommandError(`Hier stehen schon ${MAX_ROUNDS} Runden von dir. Lass sie erst leer werden, oder nimm sie mit „runde zurück“ wieder mit.`);
		const stock = (await inventory(c)).filter((i) => i.f.proto === first.proto), n = Math.min(Number(m[1] ?? 1), MAX_PORTIONS);
		if (n < 1) throw new NotUnderstood("Wie viele? Zum Beispiel: runde 5 bier");
		if (stock.length < n) throw new CommandError(`Du hast nur ${stock.length}× ${first.name} bei dir.`);
		for (const i of stock.slice(0, n)) await consume(c, i.f, c.actor.charId);
		const r: RoundFields = { roundId: `round-${randomBytes(6).toString("hex")}`, room: c.actor.room, buildId: b.buildId, hostId: c.actor.charId, hostName: c.actor.name, accountId: c.account.accountId, proto: first.proto, name: first.name, left: n, by: [], at: timeNow() };
		await c.space.write({ type: "Round", fields: r as never }, c.txn, FOREVER);
		await msg(c, "*", "emote", `${c.actor.name} gibt eine Runde aus: ${n}× ${first.name}. „prost“ nimmt eine Portion.`);
		const ch = c.world.storm?.channel;
		if (ch) await msg(c, `#${ch}`, "channel", `[${ch}] ${c.actor.name} gibt in der Schenke eine Runde aus: ${n}× ${first.name}, ${c.world.rooms.find((x) => x.roomId === c.actor.room)?.name ?? c.actor.room}.`);
	},
};
const prost: Command = {
	key: "prost", aliases: ["cheers", "zugreifen"],
	help: "prost [ding] – an einer Schenke eine Portion von einer Runde nehmen, die jemand ausgegeben hat (von jeder Runde eine); sie macht satt",
	async func(c, arg) {
		if (!(await tavernNear(c))) throw new CommandError("Hier ist keine Schenke in der Nähe.");
		const here = await roundsHere(c), said = arg.trim().toLowerCase(), who = c.account?.accountId ?? c.actor.charId;
		if (!here.length) throw new CommandError("In der Schenke steht gerade nichts bereit. „runde 5 bier“ gibt eine Runde aus.");
		const named = said ? here.filter((r) => r.name.toLowerCase() === said || r.proto === said) : here;
		if (!named.length) throw new NotUnderstood(`Das steht hier nicht bereit. Es gibt: ${here.map(shown).join(", ")}.`);
		const r = named.find((x) => !x.by.includes(who));
		if (!r) throw new CommandError("Von jeder Runde nimmt man eine Portion; du hattest deine schon.");
		const e = await c.space.takeIfExists({ type: "Round", fields: { roundId: r.roundId } }, NO_WAIT, { txn: c.txn });
		if (!e) throw new CommandError("Da greift gerade jemand anders zu; bitte noch einmal.");
		const now = fieldsOf<RoundFields>(e);
		if (now.left > 1) await c.space.write({ type: e.type, types: e.types.slice(1), fields: { ...now, left: now.left - 1, by: [...now.by, who] } as never }, c.txn, FOREVER);
		await sate(c, now.proto);
		await msg(c, "*", "emote", `${c.actor.name} nimmt ${now.name} und prostet ${now.hostId === c.actor.charId ? "allen" : now.hostName} zu.`);
		if (!c.account || c.account.guest || now.accountId === who) return;
		const key = { hostId: now.accountId, guestId: who };
		if (await c.space.readIfExists({ type: "RoundThanks", fields: key }, NO_WAIT, { txn: c.txn })) return;
		await c.space.write({ type: "RoundThanks", fields: key as never }, c.txn, THANKS_MS);
		await creditFor(c.space, c.txn, now.accountId, now.hostName, "schenke", 1);
	},
};
export const TAVERN_COMMANDS: Command[] = [runde, prost];
