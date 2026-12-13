// The folders of a consent (web/link.ts): whether each is there for the person signed in, a missing one made with that
// person's own rights, one level at a time, and which workspaces an agent would not reach. Every call is the person's
// own; nothing here grants anything, and only `makeFolders` writes.

export type Ask = { workspace: string; path: string; relation: "viewer" | "editor"; on: boolean;
	/** Proposed by the page itself, unticked: read on the whole workspace, without which a folder in it is not reached. */
	extra?: true };
export type Reply<T> = { ok: true; value: T } | { ok: false; error: { code: string; message: string } };
export type Call = <T>(op: string, args: Record<string, unknown>) => Promise<Reply<T>>;

/** `there`; `missing`: the paths to make, in order (or hidden from the person, which reads the same); `noWorkspace`: the
 *  person sees no such workspace; `refused`: what the service says of it (a file, a path that cannot be). */
export type Look = { is: "there" } | { is: "missing"; paths: string[] } | { is: "noWorkspace" } | { is: "refused"; why: string };

/** Every path from the first level to the folder itself: `a`, `a/b`, `a/b/c`. */
export const levels = (path: string): string[] => (path ? path.split("/").map((_, i, all) => all.slice(0, i + 1).join("/")) : []);

/** Looks at a folder, from itself up to the first one that is there. Writes nothing. */
export async function lookAt(call: Call, f: { workspace: string; path: string }): Promise<Look> {
	const all = levels(f.path);
	for (let n = all.length; n >= 0; n--) {
		const r = await call("listPage", { workspace: f.workspace, path: n ? all[n - 1] : ".", limit: 1 });
		if (r.ok) return n === all.length ? { is: "there" } : { is: "missing", paths: all.slice(n) };
		if (r.error.code !== "notFound") return { is: "refused", why: r.error.message };
	}
	return { is: "noWorkspace" };
}

/** Whether a missing folder can be made here: one the agent is to edit, in a workspace that is no mount. (Read below a
 *  workspace's root is granted on a restricted folder only, which a new one is not.) */
export const canMake = (a: Ask, look: Look | undefined): look is { is: "missing"; paths: string[] } =>
	look?.is === "missing" && a.relation === "editor" && !a.workspace.startsWith("@");

/** Makes the missing folders, each with an operation ID of its own. One that is there meanwhile is no failure; it stops
 *  at the first other refusal. `made`: what this call made, which stays whatever is answered later. */
export async function makeFolders(call: Call, workspace: string, paths: string[]): Promise<{ made: string[]; failed?: { path: string; why: string } }> {
	const made: string[] = [];
	for (const path of paths) {
		const id = await call<string[]>("issueOperationIds", { count: 1 });
		const r = id.ok ? await call("mkdir", { workspace, path, operationId: id.value[0] }) : id;
		if (r.ok) made.push(path);
		else if (r.error.code !== "alreadyExists") return { made, failed: { path, why: r.error.message } };
	}
	return { made };
}

/** Whether the agent holds a grant of its own on the workspace's root. Only its owner may look; otherwise false. */
export async function holdsRoot(call: Call, workspace: string, agent: string): Promise<boolean> {
	const r = await call<Array<{ subject: { kind: string; id: string } }>>("listGrants", { workspace, path: "." });
	return r.ok && r.value.some((g) => g.subject.kind === "agent" && g.subject.id === agent);
}

/** The workspaces of which a folder is ticked but the root is not, and whose root the agent does not hold (`held`): it
 *  would see nothing there, the folder included (server/policy.ts, resolve). */
export function unreached(asks: readonly Ask[], held: ReadonlySet<string>): string[] {
	const on = asks.filter((a) => a.on);
	return [...new Set(on.filter((a) => a.path && !held.has(a.workspace) && !on.some((b) => b.workspace === a.workspace && !b.path)).map((a) => a.workspace))];
}

/** The asks with the page's own proposals: read on the root of each workspace that needs it, unticked until the person
 *  ticks it, and gone once the root is named otherwise or no folder needs it. */
export function withRoots(asks: readonly Ask[], held: ReadonlySet<string>): Ask[] {
	const named = asks.filter((a) => !a.extra), kept = asks.filter((a) => a.extra);
	const need = unreached(named, held).filter((w) => !named.some((a) => a.workspace === w && !a.path));
	return [...named, ...need.map((w): Ask => kept.find((a) => a.workspace === w) ?? { workspace: w, path: "", relation: "viewer", on: false, extra: true })];
}
