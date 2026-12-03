// Events of the authorization server (docs/mcp-contract.en.md, section 5): ids, reasons, scopes and the time only;
// never tokens, codes, secrets, assertions, cookies, park ids or upstream tokens. Every refusal emits exactly one.

type Base = { time: number; clientId?: string; grantId?: string; sub?: string };

export type McpAuthEvent = Base & (
	| { type: "client.registered" }
	| { type: "grant.created"; scopes: readonly string[] }
	/** consent skipped: a grant with the same or wider rights exists */
	| { type: "grant.extended"; scopes: readonly string[] }
	| { type: "grant.revoked"; reason: string }
	| { type: "refresh.replay" }
	| { type: "code.replay" }
	| { type: "cimd.rejected"; reason: string; fetch?: string }
	| { type: "dcr.rejected"; reason: string }
	| { type: "upstream.revoked" }
	| { type: "upstream.failed" }
	| { type: "ratelimit.hit"; reason: string }
	| { type: "authorize.rejected"; reason: string; error?: string }
	| { type: "token.rejected"; reason: string; error: string }
	| { type: "access.rejected"; reason: string }
	| { type: "revoke.rejected"; reason: string; error: string }
);

export type McpAuthEventType = McpAuthEvent["type"];
export type EventHook = (e: McpAuthEvent) => void;
export type EventWithoutTime = McpAuthEvent extends infer E ? (E extends McpAuthEvent ? Omit<E, "time"> : never) : never;

/** Hands an event to the hook; errors of the hook never break the sign-in. */
export function emit(hook: EventHook | undefined, now: number, e: EventWithoutTime): void {
	if (!hook) return;
	try { hook({ ...e, time: now } as McpAuthEvent); } catch { /* observation never disturbs */ }
}
