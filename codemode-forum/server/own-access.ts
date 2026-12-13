// Model access of a person's own (docs/forum-byo-keys-plan-2026-11-29.en.md, section 2), the model process's side: one
// credential file per person (FORUM_OWN_AUTH_DIR, default `people/` beside the operator's file), mode 600, named by
// their ID (a hash of issuer and subject, auth.ts userIdOf), never in the space. Each person gets pi-ai Models of their
// own on that file:
//   - never filled from the pi CLI's login, and read again on every use, so a removed key is gone at the next call;
//   - only the providers of OWN_PROVIDERS, with keys only (a subscription's sign-in on a hosted service is not cleared
//     with the providers' terms), each at its fixed address;
//   - no credential from the environment (`ambient: false`).
// Some SDKs read further variables by themselves, whatever pi-ai is told: OpenAI's adds an organization and headers,
// Anthropic's headers, Google's may turn to Vertex. While such a variable is set in this process, the providers that
// use that SDK are not offered to persons and no call of theirs goes there.
// A person's calls go to whichever model process takes them: an installation has one, or all share this directory. One
// that does not have a person's file refuses their call; none ever falls back to the operator's credentials.
import { existsSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { authFile, extraProviders, modelFacts, type ModelFacts } from "./llm.ts";
import type { OwnProvider } from "./payer.ts";

const OPENAI = ["OPENAI_ORG_ID", "OPENAI_PROJECT_ID", "OPENAI_CUSTOM_HEADERS", "OPENAI_ADMIN_KEY"];
const ANTHROPIC = ["ANTHROPIC_CUSTOM_HEADERS"];
const GOOGLE = ["GOOGLE_GENAI_USE_VERTEXAI", "GOOGLE_GENAI_USE_ENTERPRISE", "GOOGLE_CLOUD_PROJECT", "GOOGLE_CLOUD_LOCATION"];
/** The providers a person may bring a key for, each read for this in pi-ai 1.6.1 (2026-11-29): a fixed address, the
 *  stored key always passed on; with the variables its SDK reads by itself. */
export const OWN_PROVIDERS: Record<string, readonly string[]> = {
	anthropic: ANTHROPIC, openai: OPENAI, google: GOOGLE, mistral: [],
	openrouter: [...OPENAI, ...ANTHROPIC], groq: OPENAI, xai: OPENAI, deepseek: OPENAI,
};

/** The listed providers a variable of this process keeps from persons, each with the variables. */
export function blockedProviders(env: Record<string, string | undefined> = process.env): Record<string, string[]> {
	const out: Record<string, string[]> = {};
	for (const [id, vars] of Object.entries(OWN_PROVIDERS)) { const set = vars.filter((v) => env[v]); if (set.length) out[id] = set; }
	return out;
}

const dir = () => process.env.FORUM_OWN_AUTH_DIR || join(dirname(authFile()), "people");
const OWNER = /^u[A-Za-z0-9_-]{22}$/;
const fileOf = (owner: string) => { if (!OWNER.test(owner)) throw new Error("No such person"); return join(dir(), `${owner}.json`); };

/** Everyone with a credential file here. */
export const owners = (): string[] => { try { return readdirSync(dir()).filter((f) => f.endsWith(".json")).map((f) => f.slice(0, -5)).filter((o) => OWNER.test(o)); } catch { return []; } };

const cache = new Map<string, Promise<any>>();
const MAX_CACHED = 100;

async function make(file: string): Promise<any> {
	const { fileModels } = await import("../../spaces/agent/src/live-models.ts");
	const extra = (await extraProviders()) as Array<{ id: string }>, blocked = blockedProviders();
	return fileModels(file, { providers: extra, seedFrom: null, reread: true, ambient: false, only: [...Object.keys(OWN_PROVIDERS).filter((id) => !blocked[id]), ...extra.map((p) => p.id)] });
}

/** A person's Models (made on first use; their file only with their first key). */
export function ownModels(owner: string): Promise<any> {
	const file = fileOf(owner);
	let m = cache.get(owner);
	if (!m) {
		if (cache.size >= MAX_CACHED) cache.delete(cache.keys().next().value!);
		cache.set(owner, (m = make(file)));
		m.catch(() => cache.delete(owner));
	}
	return m;
}

/** The providers offered to persons here, the same for everyone (never anybody's state). */
export async function ownProviders(): Promise<OwnProvider[]> {
	const models = await make(join(dir(), "nobody.json")); // no such person: the file is never made
	return models.getProviders().filter((p: any) => p.auth?.apiKey?.login).map((p: any) => ({ id: String(p.id), name: String(p.name ?? p.id), apiKey: String(p.auth.apiKey.name ?? "API key"), models: p.getModels().length })).sort((a: OwnProvider, b: OwnProvider) => a.name.localeCompare(b.name));
}

/** What a person reaches: each provider with a key of theirs, and its models. */
export async function ownReach(owner: string): Promise<Array<{ provider: string; models: ModelFacts[] }>> {
	if (!existsSync(fileOf(owner))) return [];
	const models = await ownModels(owner), out: Array<{ provider: string; models: ModelFacts[] }> = [];
	for (const p of models.getProviders()) if (await models.checkAuth(p.id)) out.push({ provider: String(p.id), models: (await models.getAvailable(p.id)).map(modelFacts) });
	return out;
}

/** What a person types into a key login is a key: the token of a subscription's sign-in is refused (Anthropic's is
 *  told apart by its prefix, and pi-ai would use it as the sign-in). */
export function refuseToken(value: string): void {
	if (/sk-ant-oat/i.test(value)) throw new Error("This is the token of a subscription's sign-in, not an API key; only API keys can be used here");
}
