// Known clients by their full `client_id` (docs/mcp-contract.en.md, section 5). Claude and Claude Code share a host, so
// the whole address counts. The fixtures of their documents are in test/fixtures/mcp-cimd/.
import type { ClientKind } from "./types.ts";

export type KnownClient = { clientId: string; slug: string; name: string };

export const KNOWN_CLIENTS: readonly KnownClient[] = [
	{ clientId: "https://claude.ai/oauth/mcp-oauth-client-metadata", slug: "claude", name: "Claude" },
	{ clientId: "https://claude.ai/oauth/claude-code-client-metadata", slug: "claude-code", name: "Claude Code" },
	{ clientId: "https://chatgpt.com/oauth/client.json", slug: "chatgpt", name: "ChatGPT" },
	{ clientId: "https://vscode.dev/oauth/client-metadata.json", slug: "vscode", name: "VS Code" },
];

const BY_ID = new Map(KNOWN_CLIENTS.map((c) => [c.clientId, c]));

/** ChatGPT without RFC 9207: `https://chatgpt.com/oauth/<callback_id>/client.json`. */
const CHATGPT_PER_CONNECTION = /^https:\/\/chatgpt\.com\/oauth\/[A-Za-z0-9_-]{1,128}\/client\.json$/;

/** The known client of a `client_id`, or null; ChatGPT's per-connection ids give the entry of its fixed id. */
export function knownClient(clientId: string): KnownClient | null {
	const hit = BY_ID.get(clientId);
	if (hit) return hit;
	if (CHATGPT_PER_CONNECTION.test(clientId)) return BY_ID.get("https://chatgpt.com/oauth/client.json") ?? null;
	return null;
}

const SLUG = /^[a-z0-9][a-z0-9.-]{0,62}$/;

/** The slug of `source`: a known client's, another CIMD client's host (else `cimd`), `dcr` for DCR. */
export function slugFor(clientId: string, kind: ClientKind): string {
	if (kind === "dcr") return "dcr";
	const known = knownClient(clientId);
	if (known) return known.slug;
	let host: string;
	try { host = new URL(clientId).hostname.toLowerCase(); } catch { return "cimd"; }
	return SLUG.test(host) ? host : "cimd";
}
