// The model process (docs/modell-npcs.en.md, "Kosten und Grenzen"): turns sentences no rule understood into commands. It
// takes a Translate entry, shows a cheap model the commands and what the player sees (exits, things, people, market),
// and writes the answer back as an Intent with `asked` (the original sentence), which a world worker runs like any
// command. An answer that is not a command is refused. Every call is counted (server/llm.ts): per account and day
// (SPACES_MMO_TRANSLATE_PER_DAY, default 200; guests SPACES_MMO_TRANSLATE_GUEST_PER_DAY, default 20) and shared limits.
// With SPACES_MMO_LLM unset this process only answers that translating is off. It also answers what the awake model NPCs
// ask (Think entries, server/model-npc.ts): the npc process makes no model call itself.
import "./env.ts";
import { randomBytes } from "node:crypto";
import { pathToFileURL } from "node:url";
import { NO_WAIT, type SpaceLike } from "phi-spaces";
import { DEFAULT_COMMANDS, helpLine } from "./engine/commands/default.ts";
import { TRADE_COMMANDS } from "./engine/commands/trade.ts";
import { msgOptions } from "./engine/context.ts";
import { gameFacts, isQuestion } from "./engine/facts.ts";
import { loadWorld, type WorldDef } from "./engine/world.ts";
import { availableModels, complete, llmEnabled } from "./llm.ts";
import { serveThinks } from "./model-npc.ts";
import { closeDurableNpcs } from "./npc/durable.ts";
import { setting, type ModelInfoFields } from "./settings.ts";
import { fieldsOf, type CharacterFields, type ExitFields, type IntentFields, type ItemFields, type ListingFields, type TranslateFields } from "./model.ts";
import { announce, awaitWork, connectSpace, DEFAULT_SPACE, envMs } from "./space.ts";
import { stacked } from "./engine/stacks.ts";

const COMMANDS = [...DEFAULT_COMMANDS, ...TRADE_COMMANDS].filter((c) => !c.hidden);
const VERBS = new Set(COMMANDS.flatMap((c) => [c.key, ...(c.aliases ?? [])].map((n) => n.toLowerCase())));

export const TRANSLATE_SYSTEM = "You turn what a player of a text adventure typed (German or English) into exactly one game command. Answer with the command alone on one line, no explanation, no quotes. Use the names of things, people and exits exactly as listed. When the player speaks to someone who is here (names them, greets them, asks them to do something), or greets anyone at all, that is talk, not a command for the player: answer say <the player's words, all of them, the name included>. If no command fits, answer ?. A question about the game that is not for a person here and that no command answers (where something is found, who sells it, how something works) you answer yourself instead: one line that starts with ANSWER: and then at most three short sentences (a question about a price: every trader's prices from the Facts, what it pays and what it asks and where, and how the prices vary, in up to five), in the language of the question, using only the Facts and Help topics given and nothing else; if they do not say, write ANSWER: and that you do not know it and that \"help\" lists the commands.";

/** What the model is shown: the commands, then what the player sees, then the sentence. */
export async function translatePrompt(space: SpaceLike, w: WorldDef, t: TranslateFields): Promise<string> {
	const names = (xs: Array<{ fields: Record<string, unknown> }>) => xs.map((e) => String(e.fields.name)).join(", ") || "–";
	const exits = (await space.readAll({ type: "Exit", fields: { location: t.room } })).map((e) => { const f = fieldsOf<ExitFields>(e); return `${f.name} (${[f.name, ...f.aliases].join("/")})`; });
	const here = await space.readAll({ type: "Item", fields: { location: t.room } });
	const carried = await space.readAll({ type: "Item", fields: { location: t.charId } });
	const people = (await space.readAll({ type: "Character", fields: { room: t.room } })).filter((e) => fieldsOf<CharacterFields>(e).charId !== t.charId);
	const listings = w.market.rooms.includes(t.room) ? (await space.readAll({ type: "Listing", fields: { room: t.room } })).map((e) => fieldsOf<ListingFields>(e)).sort((a, b) => a.at - b.at).map((l, i) => `${i + 1}. ${(l.count ?? 1) > 1 ? `${l.count}× ` : ""}${l.itemName} for ${l.price}`) : [];
	return [
		"Commands:", ...COMMANDS.map((c) => `  ${helpLine(c)}`),
		`Recipes for craft: ${w.recipes.map((r) => r.key).join(", ")}`,
		`Exits here: ${exits.join(", ") || "–"}`,
		`Things lying here: ${names(here)}`,
		`The player carries: ${carried.map((e) => fieldsOf<ItemFields>(e).name).join(", ") || "–"}`,
		`People here: ${names(people)}`,
		...(listings.length ? [`Market board: ${listings.join("; ")}`] : []),
		"",
		...(isQuestion(t.line) ? ["", ...gameFacts(w, t.line), `Answer language: ${t.lang === "en" ? "English" : "German"}`] : []),
		"",
		`The player typed: ${t.line}`,
	].join("\n");
}

/** The first line of an answer if it starts with a known command, else null. */
export function commandOf(text: string, exitNames: string[]): string | null {
	const line = (text.split("\n").map((l) => l.trim()).find(Boolean) ?? "").replace(/^[`"'„“]+|[`"'„“]+$/g, "").trim();
	const verb = line.split(/\s+/)[0]?.toLowerCase() ?? "";
	if (!line || line === "?" || line.length > 200) return null;
	// a one-letter name ("i", "l", "o") only as the whole answer: "I think you mean look" is prose, not inventory
	if (verb.length === 1 && line.length > 1) return null;
	return VERBS.has(verb) || exitNames.includes(verb) ? line : null;
}

export async function startModel(o: { space?: string; world?: WorldDef } = {}) {
	const w = o.world ?? (await loadWorld());
	const conn = connectSpace(o.space ?? (process.env.SPACES_MMO_SPACE || DEFAULT_SPACE));
	const space = stacked(conn.space), halt = new AbortController();
	const msgLeaseMs = envMs("SPACES_MMO_MSG_LEASE_MS", 2 * 60_000);
	const say = async (t: TranslateFields, text: string, txn: string, kind: "error" | "info" = "error") => space.write({ type: "Msg", fields: { room: t.room, to: t.charId, kind, text, from: "", at: Date.now(), ...(kind === "info" && t.lang ? { lang: t.lang } : {}) } as never }, txn, msgLeaseMs, await msgOptions(space, { to: t.charId, kind: "error" }));

	const step = async (): Promise<boolean> => {
		const [next] = await space.readAll({ type: "Translate" }, { limit: 1 });
		if (!next) return false;
		const txn = (await space.createTransaction(60_000)).id;
		try {
			const e = await space.takeIfExists({ type: "Translate", id: next.id }, NO_WAIT, { txn });
			if (!e) { await space.abort(txn); return true; }
			const t = fieldsOf<TranslateFields>(e);
			const perDay = await setting(space, t.guest ? "translate.guestPerDay" : "translate.perDay");
			const res = await complete(space, TRANSLATE_SYSTEM, await translatePrompt(space, w, t), { maxTokens: isQuestion(t.line) ? 220 : 60, own: { key: `translate:${t.accountId}`, perDay } }).catch((err) => { console.error("[model] translate:", (err as Error).message); return null; });
			const exitNames = (await space.readAll({ type: "Exit", fields: { location: t.room } })).flatMap((x) => [String(x.fields.name), ...((x.fields.aliases as string[]) ?? [])].map((n) => n.toLowerCase()));
			// talk is said as it was typed (the model may shorten it and drop the name of whom it is for)
			// a question about the game the model answered itself ("ANSWER: …"): told as information, not as a command
			const answer = res && /^\s*ANSWER:\s*(\S[\s\S]*)$/i.exec(res.text)?.[1]?.trim().slice(0, 600);
			const cmd = res && !answer && commandOf(res.text, exitNames);
			const line = cmd && /^(say|sag|sage)\s/i.test(cmd) ? `say ${t.line}` : cmd;
			// a command that refused the line said why ("Hier ist niemand namens Kalle"): that stays the answer
			if (answer) await say(t, answer, txn, "info");
			else if (!res) await say(t, t.why ? `${t.why} „help“ zeigt die Befehle.` : `„${t.line.slice(0, 80)}“ kann ich gerade nicht übersetzen (Modell aus oder Kontingent für heute aufgebraucht). „help“ zeigt die Befehle.`, txn);
			else if (!line) await say(t, t.why ? `${t.why} „help“ zeigt die Befehle.` : `„${t.line.slice(0, 80)}“ habe ich nicht verstanden. „help“ zeigt die Befehle.`, txn);
			else await space.write({ type: "Intent", fields: { intentId: randomBytes(8).toString("hex"), charId: t.charId, line, at: Date.now(), asked: t.line, ...(t.lang ? { lang: t.lang } : {}) } satisfies IntentFields as never }, txn, 30_000);
			await space.commit(txn);
		} catch (err) { await space.abort(txn).catch(() => {}); console.error("[model]", (err as Error).message); await new Promise((r) => setTimeout(r, 500)); }
		return true;
	};

	// what the admin's window offers: every model with credentials, published for the web process (it has none)
	const publish = async () => {
		const info: ModelInfoFields = { enabled: llmEnabled(), models: await availableModels(), at: Date.now() };
		const txn = (await space.createTransaction(10_000)).id;
		try {
			while (await space.takeIfExists({ type: "ModelInfo" }, NO_WAIT, { txn }));
			await space.write({ type: "ModelInfo", fields: info as never }, txn, 60_000);
			await space.commit(txn);
		} catch (e) { await space.abort(txn).catch(() => {}); throw e; }
	};
	void publish().catch((e) => console.error("[model] publish:", (e as Error).message));
	const beat = setInterval(() => void publish().catch((e) => console.error("[model] publish:", (e as Error).message)), 20_000);
	beat.unref?.();

	const loop = (async () => {
		while (!halt.signal.aborted) {
			try { if (!(await step())) await awaitWork(space, { type: "Translate" }, halt.signal); }
			catch (e) { if (halt.signal.aborted) break; console.error("[model] loop:", (e as Error).message); await new Promise((r) => setTimeout(r, 1000)); }
		}
	})();
	const thinks = serveThinks(space, halt.signal).catch((e) => console.error("[model] thinks:", (e as Error).message));
	const proc = announce(conn.space, "model");
	return { async close() { halt.abort(); clearInterval(beat); await loop; await thinks; await closeDurableNpcs(); await proc.stop(); conn.close(); } };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
	const m = await startModel();
	const shutdown = async () => { setTimeout(() => process.exit(0), 3000).unref(); await m.close(); process.exit(0); };
	process.on("SIGINT", () => void shutdown());
	process.on("SIGTERM", () => void shutdown());
	// the starter and the tests wait for this line; it comes after the handlers, since whoever reads it may signal at once
	console.log(`[model] ready (${process.env.SPACES_MMO_LLM === "1" ? "model calls on" : "model calls off"})`);
}
