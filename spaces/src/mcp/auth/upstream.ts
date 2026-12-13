// The check of the access at the identity provider per grant (docs/mcp-contract.en.md, section 5), as the template's
// upstream.ts; it is the `upstreamCheck` of `tokenRequest` and `checkAccess`.
//
// - Checked when the last successful check is older than `interval` (900 s); else `ok` without the network.
// - A new upstream token is sealed into the grant at once, even when the rest fails.
// - A confirmed revocation (`invalid_grant`, no role, another `sub`) gives `revoked` (the caller revokes the grant).
//   A race lost to another check (the token rotated meanwhile) never counts as a revocation.
// - An outage gives `outage` while the last successful check is younger than `outageGrace` (3600 s), then
//   `outage-blocked` (401 without revocation).
// - At most one check per grant runs in the process (single flight).
//
// The layer never calls the provider itself: the application passes `refresh` (its refresh against phi-idp).
import { open, seal } from "./crypto.ts";
import type { UpstreamResult } from "./token.ts";
import type { McpAuthConfig, McpAuthStore, McpGrantEntry, UpstreamAccess } from "./types.ts";

export type UpstreamAnswer =
	| { kind: "ok"; refreshToken: string; claims: Record<string, unknown> }
	| { kind: "revoked"; reason?: string }
	| { kind: "outage"; reason?: string; refreshToken?: string };

export type UpstreamCheckerOptions = {
	config: Pick<McpAuthConfig, "sealing">;
	store: Pick<McpAuthStore, "grantGet" | "upstreamSet">;
	refresh: (refreshToken: string) => Promise<UpstreamAnswer>;
	/** whether the claims still carry this instance's role */
	roleHolds: (claims: Record<string, unknown>, grant: McpGrantEntry) => boolean;
	/** seconds between two checks; 900 */
	interval?: number;
	/** seconds an outage is tolerated after the last successful check; 3600 */
	outageGrace?: number;
	/** seconds after an outage in which the same grant is not asked again; 60 */
	outagePause?: number;
	now?: () => number;
};

export const UPSTREAM_INTERVAL = 15 * 60;
export const UPSTREAM_OUTAGE_GRACE = 60 * 60;
export const UPSTREAM_OUTAGE_PAUSE = 60;

export type UpstreamChecker = (grant: McpGrantEntry) => Promise<UpstreamResult>;

export function upstreamChecker(o: UpstreamCheckerOptions): UpstreamChecker {
	const interval = (o.interval ?? UPSTREAM_INTERVAL) * 1000, grace = (o.outageGrace ?? UPSTREAM_OUTAGE_GRACE) * 1000;
	const pause = (o.outagePause ?? UPSTREAM_OUTAGE_PAUSE) * 1000, now = o.now ?? Date.now;
	const running = new Map<string, Promise<UpstreamResult>>();
	/** the last outage per grant (in the process), so an outage does not make every call wait */
	const lastOutage = new Map<string, number>();

	const fresh = (u: UpstreamAccess | undefined, t: number) => u?.checkedAt !== undefined && t - u.checkedAt < interval;
	const outage = (u: UpstreamAccess, t: number): UpstreamResult => u.checkedAt === undefined || t - u.checkedAt >= grace ? "outage-blocked" : "outage";

	async function once(grant: McpGrantEntry, attempt: number): Promise<UpstreamResult> {
		const t = now(), u = grant.upstream;
		// without a token (no `offline_access`) the access cannot be checked: closed
		if (!u) return "revoked";
		if (fresh(u, t)) return "ok";
		const last = lastOutage.get(grant.id);
		if (last !== undefined && t - last < pause) return outage(u, t);

		let old: string;
		try { old = open(o.config.sealing, u.refreshToken); } catch { return "revoked"; }
		let answer: UpstreamAnswer;
		try { answer = await o.refresh(old); } catch { answer = { kind: "outage", reason: "refresh-error" }; }

		const newToken = answer.kind === "ok" || answer.kind === "outage" ? answer.refreshToken : undefined;
		const token = newToken && newToken !== old ? seal(o.config.sealing, newToken) : u.refreshToken;
		lastOutage.delete(grant.id);
		if (answer.kind === "ok") {
			const ok = answer.claims.sub === grant.sub && o.roleHolds(answer.claims, grant);
			const set = await o.store.upstreamSet(grant.id, { refreshToken: token, ...(ok ? { checkedAt: t } : u.checkedAt !== undefined ? { checkedAt: u.checkedAt } : {}), outageSince: null });
			if (!set) return "revoked";
			return ok ? "ok" : "revoked";
		}
		if (answer.kind === "outage") {
			lastOutage.set(grant.id, t);
			if (lastOutage.size > 10_000) lastOutage.delete(lastOutage.keys().next().value as string);
			await o.store.upstreamSet(grant.id, { ...u, refreshToken: token, outageSince: u.outageSince ?? t });
			return outage(u, t);
		}
		// `invalid_grant`: when another check rotated the token meanwhile, it was a lost race
		const current = await o.store.grantGet(grant.id);
		if (!current || current.status !== "active") return "revoked";
		const n = current.upstream;
		if (n && JSON.stringify(n.refreshToken) !== JSON.stringify(u.refreshToken)) {
			if (fresh(n, now())) return "ok";
			if (attempt === 0) return once(current, 1);
			return outage(n, now());
		}
		return "revoked";
	}

	return (grant) => {
		const before = running.get(grant.id);
		if (before) return before;
		const p = once(grant, 0).finally(() => running.delete(grant.id));
		running.set(grant.id, p);
		return p;
	};
}
