// The places of runs on persons' own access (docs/forum-byo-keys-plan-2026-11-29.en.md, section 2.2). Every such run
// has a place, and an agents process has agents enough for all places (OWN_RUN_AGENTS each), apart from the operator's.
// An agent keeps its slot until its run is over, so a place and its agents only ever come free together: when the run
// ends. A run that takes too long (one in an encrypted room that was closed waits for a member) is ended for that.
import { FOREVER, NO_WAIT, UniqueConflict, type SpaceLike } from "phi-spaces";
import { endRun, type RunEntry } from "./run.ts";
import { readExisting } from "./space.ts";

const positive = (name: string, dflt: number) => { const n = Number(process.env[name] || dflt); return Number.isFinite(n) && n > 0 ? n : dflt; };
/** Runs on persons' own access at once, all persons together (FORUM_OWN_RUNS, default 4). */
export const ownRuns = () => Math.max(1, Math.floor(positive("FORUM_OWN_RUNS", 4)));
/** How long such a run may take (FORUM_OWN_RUN_HOURS, default 6): after that the next start of one ends it. */
export const ownRunMs = () => positive("FORUM_OWN_RUN_HOURS", 6) * 3600_000;
/** The agents such a run has at once at most: one per model (five), at two tables and for what follows them. */
export const OWN_RUN_AGENTS = 15;

/** Removes what is left of runs that are gone, and ends those over their time. */
async function clear(space: SpaceLike, ttl: number): Promise<void> {
	const rows = [...(await space.readAll({ type: "OwnRunOf" }, { limit: 200 })), ...(await space.readAll({ type: "OwnPlace" }, { limit: 200 }))];
	const gone = new Map<string, boolean>();
	const isGone = async (session: string, runId: string): Promise<boolean> => {
		const e = await readExisting(space, { type: "ForumRun", fields: { session, runId } });
		if (!e) return true;
		if (Date.now() - (e.fields as unknown as RunEntry).params.startedAt <= ownRunMs()) return false;
		const t = await space.createTransaction(30_000);
		try { const ended = await endRun(space, t.id, ttl, session, runId, "stopped"); await space.commit(t.id); return ended; } // false: somebody else ended it just now; the next start looks again
		catch (err) { await space.abort(t.id).catch(() => {}); throw err; }
	};
	for (const e of rows) {
		const { session, runId } = e.fields as { session: string; runId: string };
		// one an agent holds at this moment is not gone; the next start looks again
		if (!gone.has(runId)) gone.set(runId, await isGone(session, runId).catch((err) => { console.error("[places]", runId, (err as Error).message); return false; }));
		if (gone.get(runId)) await space.take({ id: e.id }, NO_WAIT).catch(() => null);
	}
}

/** Writes, in the transaction that starts a person's run, that it is going and the place it takes; refuses a second
 *  run of the person, and one more than there are places. */
export async function takePlace(space: SpaceLike, txn: string, ttl: number, run: { owner: string; session: string; runId: string }): Promise<void> {
	await clear(space, ttl);
	const write = async (type: string, more: Record<string, unknown>, unique: string) => {
		try { await space.write({ type, fields: { session: run.session, runId: run.runId, ...more, ts: Date.now() } as never }, txn, FOREVER, { unique: [unique] }); return true; }
		catch (e) { if (e instanceof UniqueConflict) return false; throw e; }
	};
	if (!(await write("OwnRunOf", { owner: run.owner }, "owner"))) throw new Error("A run of yours is going already: one at a time on your own model access");
	for (let place = 0; place < ownRuns(); place++) if (await write("OwnPlace", { place }, "place")) return;
	throw new Error("All places for runs on people's own model access are taken now; try again later");
}
