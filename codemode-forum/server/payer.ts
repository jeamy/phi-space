// Whose model access pays for a call (docs/forum-byo-keys-plan-2026-11-29.en.md): the operator's, or that of the person
// who started it. A signed-in person who is not an administrator always pays with their own; administrators, scripts
// with the admin password and an installation without a sign-in use the operator's. No pi-ai here (the web, the agents
// and the sources process load this); the model process's side is own-access.ts.
//
//   OwnAccess   a provider a person has a key for and the models it reaches: written by the model process when a key is
//               added or removed and when it starts, kept until then (never the key). Only its owner is shown it
//   OwnCall     an LlmCall somebody's own access pays for: an entry type of its own, so these calls wait in a queue of
//               their own and never hold up the operator's
//   OwnSlot     an AgentSlot of such a run, worked on by agents of their own
//   OwnRunOf    that a person's run is going (one of a person: unique per owner), OwnPlace which of the FORUM_OWN_RUNS
//               places it has (unique per place); both are written with the run, and go once the run is gone (places.ts)
// The models a person chose among those they reach are a ForumSetting (`own:<userId>`): only these are offered.
import type { SpaceLike } from "phi-spaces";
import type { LlmInfo, ModelFacts } from "./llm.ts";
import { modelInfoOf } from "./models.ts";
import { readSetting, writeSetting } from "./settings.ts";

export type Client = { ip: string; admin: boolean };
/** The person whose own access pays for what `client` starts; null: the operator's does. */
export const payerOf = (client: Client | undefined | null): string | null => (client && !client.admin && client.ip.startsWith("user:") ? client.ip.slice("user:".length) : null);
/** The entry type of a call. */
export const callType = (call: { client?: Client }): "LlmCall" | "OwnCall" => (payerOf(call.client) ? "OwnCall" : "LlmCall");
/** The entry type of a run's agent slots. */
export const slotType = (run: { client?: Client }): "AgentSlot" | "OwnSlot" => (payerOf(run.client) ? "OwnSlot" : "AgentSlot");
/** Whom a paid call is booked on: a call on a person's own access never counts against what the operator allows them. */
export const bookedOn = (client: Client | undefined): string => { const o = payerOf(client); return o ? `own:${o}` : client?.ip ?? "local"; };

/** A provider a person may bring a key for. */
export type OwnProvider = { id: string; name: string; apiKey: string; models: number };
type Packed = [id: string, name: string, images: 0 | 1, usdPerM: number];
export type OwnAccess = { owner: string; host: string; provider: string; models: Packed[]; ts: number };
export const packOwn = (provider: string, l: ModelFacts[]): Packed[] => l.map((m) => [m.label.slice(provider.length + 1), m.name === m.id ? "" : m.name, m.images ? 1 : 0, m.usdPerM ?? 0]);

/** Most models a person may have chosen: what the start form and the sets work with. */
export const MAX_CHOSEN = 40;
export type OwnModel = { label: string; provider: string; id: string; name: string; images?: boolean; usdPerM?: number };

/** The providers a person has a key for, with the models each reaches. */
export async function accessOfPerson(space: SpaceLike, owner: string): Promise<{ providers: string[]; models: OwnModel[] }> {
	const rows = (await space.readAll({ type: "OwnAccess", fields: { owner } }, { limit: 50 })).map((e) => e.fields as unknown as OwnAccess).sort((a, b) => b.ts - a.ts);
	const models = new Map<string, OwnModel>();
	for (const r of rows) for (const [id, name, images, usd] of r.models) {
		const label = `${r.provider}/${id}`;
		if (!models.has(label)) models.set(label, { label, provider: r.provider, id, name: name || id, ...(images ? { images: true } : {}), ...(usd ? { usdPerM: usd } : {}) });
	}
	return { providers: [...new Set(rows.map((r) => r.provider))], models: [...models.values()].sort((a, b) => a.provider.localeCompare(b.provider) || a.id.localeCompare(b.id)) };
}

const key = (owner: string) => `own:${owner}`;
export const chosenOf = async (space: SpaceLike, owner: string): Promise<string[]> => (await readSetting<string[]>(space, key(owner))) ?? [];
/** A person chooses among the models they reach. */
export async function choose(space: SpaceLike, owner: string, raw: unknown): Promise<string[]> {
	const labels = [...new Set((Array.isArray(raw) ? raw : []).map(String))];
	if (labels.length > MAX_CHOSEN) throw new Error(`At most ${MAX_CHOSEN} models`);
	const reach = new Set((await accessOfPerson(space, owner)).models.map((m) => m.label));
	for (const l of labels) if (!reach.has(l)) throw new Error(`Model not available: ${l.slice(0, 100)}`);
	await writeSetting(space, key(owner), labels, owner);
	return labels;
}

/** The models that take pictures, of the access that pays: for a person all they reach, so a model taken off their
 *  choice while a run works still gets the run's pictures. */
export async function seeingModels(space: SpaceLike, client: Client | undefined | null): Promise<Set<string>> {
	const owner = payerOf(client), models = owner ? (await accessOfPerson(space, owner)).models : (await modelInfoOf(space)).info.models;
	return new Set(models.filter((m) => m.images).map((m) => m.label));
}

/** The models whoever `client` is may start a run with: the operator's allowed ones, or the person's own choice. The
 *  administrator's switch (model calls on or off) holds for both. */
export async function modelsFor(space: SpaceLike, client: Client | undefined | null): Promise<LlmInfo> {
	const { info } = await modelInfoOf(space), owner = payerOf(client);
	if (!owner) return info;
	const chosen = new Set(await chosenOf(space, owner));
	const models = chosen.size ? (await accessOfPerson(space, owner)).models.filter((m) => chosen.has(m.label)) : [];
	return { enabled: info.enabled, on: info.on, models: models.map((m) => ({ id: m.id, label: m.label, ...(m.images ? { images: true } : {}), ...(m.usdPerM ? { usdPerM: m.usdPerM } : {}) })) };
}
