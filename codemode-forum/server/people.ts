// The persons of this installation for its administrators (Settings → Persons): everyone who signed in at least once
// (auth.ts ForumUser), with what FORUM holds of them: the first sign-in, the newest session, the rooms they own and are
// members or viewers of, whether they set up model access of their own (payer.ts OwnAccess) and whom they are connected
// to GitHub as (github.ts GithubLink). Never a session key, an address, a token or a key: names, times and counts.
// Accounts at the identity provider that never signed in here are not known to FORUM.
import type { SpaceLike } from "phi-spaces";
import type { ForumUser } from "./auth.ts";
import type { GithubLink } from "./github.ts";
import type { RoomAccess } from "./rooms.ts";

export type Person = { userId: string; name: string; first: number; last: number | null; admin: boolean; owns: number; joined: number; ownAccess: boolean; github: string | null };

/** The most persons listed; `more` says when there are more. */
const MAX = 5000;

export async function people(space: SpaceLike, isAdmin: (userId: string) => boolean): Promise<{ people: Person[]; total: number; more: boolean }> {
	const users = (await space.readAll({ type: "ForumUser" }, { limit: MAX + 1 })).map((e) => e.fields as unknown as ForumUser);
	const more = users.length > MAX;
	const last = new Map<string, number>();
	for (const e of await space.readAll({ type: "UserSession" }, { limit: 50_000 })) {
		const s = e.fields as { userId?: string; ts?: number };
		if (s.userId && typeof s.ts === "number" && s.ts > (last.get(s.userId) ?? 0)) last.set(s.userId, s.ts);
	}
	const owns = new Map<string, number>(), joined = new Map<string, number>();
	for (const e of await space.readAll({ type: "RoomAccess" }, { limit: 50_000 })) {
		const r = e.fields as unknown as RoomAccess;
		owns.set(r.owner, (owns.get(r.owner) ?? 0) + 1);
		for (const u of new Set([...(r.members ?? []), ...(r.viewers ?? [])])) joined.set(u, (joined.get(u) ?? 0) + 1);
	}
	const own = new Set((await space.readAll({ type: "OwnAccess" }, { limit: 50_000 })).map((e) => String((e.fields as { owner?: unknown }).owner)));
	const gh = new Map((await space.readAll({ type: "GithubLink" }, { limit: 50_000 })).map((e) => { const l = e.fields as unknown as GithubLink; return [l.owner, l.login] as const; }));
	const list = users.slice(0, MAX).map((u): Person => ({
		userId: u.userId, name: u.name, first: u.first, last: last.get(u.userId) ?? null, admin: isAdmin(u.userId),
		owns: owns.get(u.userId) ?? 0, joined: joined.get(u.userId) ?? 0, ownAccess: own.has(u.userId), github: gh.get(u.userId) ?? null,
	})).sort((a, b) => b.first - a.first);
	return { people: list, total: users.length, more };
}
