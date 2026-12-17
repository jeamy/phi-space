// The rooms of the forum as the web process serves them. It holds no data of its own: a room's run, its answers and
// its lines live in the shared space, and the agents and model processes do the work. The hub reads a room into a
// snapshot, pushes a fresh one to the room's WebSocket clients when the space changes, creates plan tasks (each a block
// of the room, with its document), and starts and stops runs.
// The pattern (change stream, debounced pushes, the room lock, the admin's choices) is taken over from
// codemode-chat/server/hub.ts.
import { createHash, randomBytes } from "node:crypto";
import { FOREVER, NO_WAIT, peek, UniqueConflict, type SpaceLike } from "phi-spaces";
import type { WsConnection } from "phi-spaces/ws";
import { MAX_AGENTS_PER_MODEL, MAX_MODELS, MIN_MODELS, today, ADDRESS_BUDGET_USED } from "./limits.ts";
import { ceilings, checkRoom, effectiveLimits, readLimits, readRoom, readSets, saveRoom, type RoomDefaults } from "./settings.ts";
import { modelSets, type SetId } from "../client/lib/model-sets.ts";
import { callType, modelsFor, payerOf, slotType, type Client } from "./payer.ts";
import { takePlace } from "./places.ts";
import { modelInfoOf, spentToday, spentTodayUsd, type ModelInfoView, type Spend } from "./models.ts";
import { DOC_LIMITS, DocRefused, fullDoc, headOf, StaleSection, versionsOf, writeVersion, type FullDoc, type PlanDoc, type Revision } from "./plandoc.ts";
import { criteriaOf, planTask, type PlanTask } from "./plantask.ts";
import { checkOf, sourceFiles } from "./check-host.ts";
import { webResultsOf } from "./research.ts";
import { addRef, citedLinks, citesOf, decideRef, proposeRefs, refsOf, refsOfTask, registerMarkdown, REGISTER_BLOCK, type Cite, type SourceRef, unacceptedLine } from "./register.ts";
import { askScript, codeProblem, pythonOff, pythonProblem, scriptFile, scriptFileName, scriptIdOf, scriptLimits, pruneScriptRuns, scriptRunOf, scriptRunsOf, scriptsIn, MAX_CITED_SCRIPTS, scriptsOn, SCRIPTS_BLOCK, type PythonOff, type ScriptRun, type ScriptSaved } from "./scripts.ts";
import type { Failure } from "./checks.ts";
import { askSources, indexPages, sourceWaitMs } from "./source-host.ts";
import { askGithub, codeFilesIn, GITHUB_REPO, PREVIEW_LEASE_MS, PUSH_BRANCH, pushBranchOf, pushDigest, pushPathProblem, pushProblem, type GithubIntent, type GithubPreview, type GithubPush, type GithubUpload, type TreeQuery, type PushOrder, type PushPayload, type PushRef } from "./github.ts";
import { remoteLimits } from "./remote.ts";
import { checkDocs, docsPack, indexHash, readable, textParts, type IndexEntry, type PlanSource } from "./sources.ts";
import { agentOf, askFiles, type CheckAnswer, checkFolder, type ConflictAnswer, copyManifest, type CopyManifest, fileNotes, filesInfo, type FilesInfo, filesWaitMs, folderName, PICTURE_TYPES, type PlanSave, readLink, type RoomLink, saveFileNote, saveLink, saveName, savesOf, UPLOAD, type UploadAnswer, type UploadDone, uploadName } from "./files.ts";
import { decisionsOf, messagesOf, newMsgId, owed, PERSON_TABLE, TALK_LIMITS, type PlanDecision, type PlanMessage } from "./talk.ts";
import { objectionsOf, type PlanObjection } from "./review.ts";
import { acceptOf, ballotsOf, type PlanAccept, type PlanBallot } from "./ballots.ts";
import { MAX_ROUNDS, runType, TABLE_SHARE, tableInfo } from "./run.ts";
import type { CallKind, LlmCall, LlmResultEntry } from "./calls.ts";
import { CALL_ID, DIRECT, callOf, directAnswer, directOf, worstUsd, type DirectCall, type DirectDone, type DirectView } from "./direct.ts";
import { forecast, sectionsGuess, type Forecast } from "./forecast.ts";
import { comparesOf, resultOf, standings, strategyOf, type PlanCompare, type PlanStrategyStat } from "./compare.ts";
import { classify, lightOf, oneLine, type Cause, type Light } from "./llm-errors.ts";
import { chosenOf, exportPlan, parseSaved, type Chosen, type Unaccepted } from "./export.ts";
import { drawAliases, endRun, rid, startSpaceRun, systemLine, type RollCall, type RunEntry, type RunInfo, type RunParams } from "./run.ts";
import { admitBlob, blobDir } from "./blobs.ts";
import type { ReadStep } from "./calls.ts";
import { addImage, allNotes, imageBytes, imagesOf, imageViews, noteImage, removeImage, type ImageNote, type ImageView, type TaskImage, pictureMode, describeMode, pictureLimit } from "./images.ts";
import { roomStateOf } from "./sealed-space.ts";
import { entryLeaseMs, keepAlive, readExisting, StillHeld, takeAll, takeExisting, type ProcessInfo } from "./space.ts";
import { newestOf } from "./util.ts";

const LIMITS = { sessions: 50, lines: 200, blocks: 30 };
type Table = "A" | "B";
const asTable = (v: unknown): Table | undefined => (v === "A" || v === "B" ? v : undefined);
/** A person's name as the room shows it: one line, at most 40 characters, "guest" for none. */
const authorOf = (by: unknown) => String(by ?? "").replace(/\s+/g, " ").trim().slice(0, 40) || "guest";
/** How long the slots of a new run may wait for an agents process before the page says so. */
const SLOT_GRACE_MS = 15_000;
/** The room lock's transaction lease (renewed while the operation runs), and how long an operation waits for it. */
const ROOM_LOCK_LEASE_MS = 30_000, ROOM_LOCK_WAIT_MS = 60_000;

/** A room as this web process serves it: its WebSocket clients, the push timer, the per-minute request windows.
 *  Everything else is read from the space. */
type Session = { id: string; clients: Set<WsConnection>; buckets: Map<string, number[]>; pushTimer?: ReturnType<typeof setTimeout>; pushing: boolean; pushAgain: boolean; loading: Promise<void>; lastUsed: number;
	/** Serializes the operations that change the room's run. */
	tail: Promise<unknown> };

export type Line = { text: string; ts: number };
/** A plan task of the room with the state of its document: the newest version's sections, without their texts. */
export type Block = Omit<PlanTask, "session"> & {
	/** The pictures the task holds for the models (images.ts). */
	images: number;
	/** The single calls over MCP on the task still kept (direct.ts); missing: none. */
	direct?: number;
	/** The newest save of the block's document to the workspace (files.ts PlanSave), if any. */
	saved: Pick<PlanSave, "workspace" | "path" | "fileVersion" | "docVersion" | "table" | "by" | "ts"> | null;
	/** The table whose document and discussion the block shows: the one of the newest run on it, else one that has a
	 *  document. */
	table: Table;
	/** The newest version of each table's document on this block (a table without a document is missing). */
	heads: Partial<Record<Table, number>>;
	/** The result of the newest run with both tables on this block: a table and a version of its document. */
	result: { table: Table; version: number } | null;
	/** The version the table (or the person) accepted; null: none yet. */
	accepted: Pick<PlanAccept, "version" | "by" | "who" | "approvals" | "of" | "round"> | null; sources: Array<Pick<PlanSource, "sourceId" | "kind" | "name" | "url" | "private" | "commit" | "ref" | "files" | "bytes" | "tenant" | "texts">>;
	/** The table's discussion in numbers: messages, decisions, and the questions to the person still open. */
	talk: { messages: number; otherMessages?: number; decisions: number; forPerson: number }; doc: { table: string; version: number; versions: number; bytes: number; sections: PlanDoc["sections"];
		/** The mechanical check of the newest version (checks.ts); null: not checked yet. */
		check: { ok: boolean; failures: Failure[] } | null } | null };
/** A version of a block's document with its texts, and the versions there are. */
export type PlanView = { blockId: string; doc: Omit<FullDoc, "session" | "slot">; check: { ok: boolean; failures: Failure[] } | null; versions: Array<Pick<PlanDoc, "version" | "author" | "model" | "changed" | "ts">> };
/** What the page shows of a room. `blocks`: oldest first; a run works on the block it names. */
export type Snapshot = { /** Over all runs with both tables: how often each table's document was the base of the result. */
	standings: { runs: number; A: number; B: number; tokens: Record<Table, number> }; session: string; blocks: Block[]; run: RunInfo | null; rollcall: Array<Omit<RollCall, "session">>; lines: Line[]; limits: { minModels: number; maxModels: number; maxPerModel: number; visitorTokens: number };
	/** The room owner's defaults for a run (settings.ts). */
	defaults?: RoomDefaults;
	/** What the run shown was expected to cost when it started (ForumForecast), beside what it used. */
	forecast?: Forecast | null;
	/** A member's largest run budget in dollars (0: none), for the start form. */
	visitorUsd?: number;
	/** The room's link to a spaces-files workspace (files.ts), if it has one. */
	link?: Pick<RoomLink, "tenant" | "read" | "project"> | null;
	/** An encrypted room (room-keys.ts): `locked` while its key is not here, and then the snapshot holds nothing else. */
	crypt?: { encrypted: boolean; locked: boolean } };

/** How long the check of a model waits for its answer. */
const CHECK_WAIT_MS = 90_000;
/** One model's check before a run (docs/forum-bedienung-plan-2026-11-29.en.md, 4.1): `reason` sorts a failure for the
 *  page (llm-errors.ts), `light` is what the page shows, `ts` when it was checked; kept for FORUM_CHECK_FRESH_S as a
 *  ModelCheck entry, so a second check while it is fresh calls no model. */
export type ModelCheck = { model: string; ok: boolean; light: Light; ms?: number; reason?: Cause | "access"; error?: string; ts: number };
/** How long a check's result stands (FORUM_CHECK_FRESH_S, default 5 minutes). */
const checkFreshMs = () => Number(process.env.FORUM_CHECK_FRESH_S || 300) * 1000;
/** A failed call's error, sorted (llm-errors.ts). */
export const checkReason = (e: string): Cause => classify(e);

/** How long the page's views take a room for one without a run after the Space said so (#runForView). */
const NO_RUN_MS = 60_000;

export class ForumHub {
	/** The shared space of all processes (a RemoteSpace on the space host's socket). */
	readonly host: SpaceLike;
	#sessions = new Map<string, Session>();
	#closed = false;
	/** Saves under way by save ID: a second save under the same ID (the button and the save on acceptance) waits for
	 *  the first and is answered as it is. */
	#saving = new Map<string, Promise<Awaited<ReturnType<ForumHub["save"]>>>>();
	/** GitHub pushes under way by push ID: a second try under the same ID waits for the first and makes no second commit. */
	#pushing = new Map<string, Promise<{ push: GithubPush; again: boolean }>>();
	/** Rooms the Space said have no run, and when; and how many runs this process started (#runForView). */
	#noRun = new Map<string, number>();
	#starts = 0;
	/** Lease of every room entry (FORUM_TTL_HOURS). */
	readonly #ttl: number;
	constructor(space: SpaceLike, o: { ttlMs?: number } = {}) {
		this.#ttl = o.ttlMs ?? entryLeaseMs(); this.host = space;
		void this.#watch();
	}

	/** The revision the space is at now: every page read names the revision of its snapshot (an empty one is enough). */
	async #currentRev(): Promise<number> { return (await this.host.readPage({ type: "-" }, { maxBytes: 1024 })).rev; }

	/** Follows the space's change stream (a long poll): a change to a room's entries, made by any process, pushes a fresh
	 *  snapshot to the room's clients. A removal names no room, so it pushes every watched room; the pushes are debounced. */
	async #watch(): Promise<void> {
		let rev = -1;
		while (!this.#closed) {
			try {
				if (rev < 0) { rev = await this.#currentRev(); for (const s of this.#sessions.values()) this.push(s); }
				const ch = await this.host.changes(rev, { waitMs: 20_000 });
				const rooms = new Set<string>(), accepted: PlanAccept[] = [];
				let removed = false;
				for (const b of ch.batches) for (const op of b.ops) {
					if (op.op === "del") removed = true;
					else {
						if (typeof (op.fields as { session?: unknown }).session === "string") rooms.add((op.fields as { session: string }).session);
						if (op.type === "PlanAccept") accepted.push(op.fields as unknown as PlanAccept);
					}
				}
				for (const a of accepted) void this.#saveAccepted(a);
				for (const s of this.#sessions.values()) if (s.clients.size && (removed || rooms.has(s.id))) this.push(s);
				rev = ch.next;
			} catch {
				if (this.#closed) return;
				rev = -1; // history dropped, or the space restarted: start again from where it is now
				await new Promise((r) => setTimeout(r, 1000));
			}
		}
	}

	/** A version just accepted, saved to the project folder when the room says so (its setting saveOnAccept, off by
	 *  default). One save ID per accepted version: seen twice, it is the same save. A failure is a line in the room. */
	async #saveAccepted(a: PlanAccept): Promise<void> {
		try {
			if (!(await readRoom(this.host, a.session)).saveOnAccept || !(await readLink(this.host, a.session))) return;
			const got = await this.save(a.session, a.blockId, { saveId: `acc-${a.blockId}-${a.table}-${a.version}`.slice(0, 40), by: "FORUM (on acceptance)" });
			if ("conflict" in got) await systemLine(this.host, null, this.#ttl, a.session, `Not saved on acceptance: ${got.conflict.gone ? `${got.conflict.path} was removed in the workspace` : `${got.conflict.path} was changed in the workspace`}; save it on the page`);
		} catch (e) {
			if (!this.#closed) await systemLine(this.host, null, this.#ttl, a.session, `Not saved on acceptance: ${String((e as Error).message ?? e).slice(0, 200)}`).catch(() => {});
		}
	}

	/** Closes the hub. A run is not stopped by this: its ForumRun stays in the space and goes on. */
	async close(): Promise<void> {
		this.#closed = true;
		for (const s of this.#sessions.values()) { for (const c of s.clients) c.close(); clearTimeout(s.pushTimer); }
		this.#sessions.clear();
	}

	/** Per-session sliding window: at most `max` events of kind `key` per minute. */
	#allow(s: Session, key: string, max: number): boolean {
		const now = Date.now(), list = (s.buckets.get(key) ?? []).filter((t) => now - t < 60_000);
		if (list.length >= max) { s.buckets.set(key, list); return false; }
		list.push(now); s.buckets.set(key, list); return true;
	}

	/** Runs `fn` under the room's lock (`RoomLock`, shared across web processes) for callers outside the hub (encrypting a room). */
	async inRoom<T>(id: string, fn: () => Promise<T>): Promise<T> { return this.#exclusive(await this.session(id), fn); }

	/** Runs `fn` after every earlier exclusive operation of the room, in this process and in every other web process. */
	#exclusive<T>(s: Session, fn: () => Promise<T>): Promise<T> {
		const work = s.tail.catch(() => {}).then(() => this.#roomLock(s, fn));
		s.tail = work;
		return work;
	}

	/** The room's lock in the space (RoomLock, `unique` per room): taken under a transaction while `fn` runs and written
	 *  back after it, so another web process waits for it. A process that dies lets the transaction lapse and the lock
	 *  comes back. `fn` writes outside the lock's transaction: the lock serializes, it does not make `fn` atomic. */
	async #roomLock<T>(s: Session, fn: () => Promise<T>): Promise<T> {
		const t = await this.host.createTransaction(ROOM_LOCK_LEASE_MS);
		const stop = keepAlive(this.host, t.id, ROOM_LOCK_LEASE_MS);
		const lock = { type: "RoomLock", fields: { session: s.id } };
		try {
			let took = false;
			for (const end = Date.now() + ROOM_LOCK_WAIT_MS; ; ) {
				try { took = !!(await takeExisting(this.host, lock, { txn: t.id })); }
				catch (e) { if (!(e instanceof StillHeld)) throw e; if (Date.now() > end) throw new Error("The room is busy; try again"); continue; } // another process holds it
				if (took) break;
				// no lock yet: this transaction makes it (a second process that does the same at once is refused, and waits)
				try { await this.host.write({ type: "RoomLock", fields: { session: s.id, ts: Date.now() } }, t.id, this.#ttl, { unique: ["session"] }); break; }
				catch (e) { if (!(e instanceof UniqueConflict)) throw e; }
			}
			const v = await fn();
			if (took) await this.host.write({ type: "RoomLock", fields: { session: s.id, ts: Date.now() } }, t.id, this.#ttl);
			await this.host.commit(t.id);
			return v;
		} catch (e) { await this.host.abort(t.id).catch(() => {}); throw e; }
		finally { stop(); }
	}

	/** Drops the least recently used room that nobody watches; its entries stay in the space. */
	#evictIdle(): void {
		let victim: Session | null = null;
		for (const s of this.#sessions.values()) {
			const idle = !s.clients.size && !s.pushTimer && !s.pushing;
			if (idle && (!victim || s.lastUsed < victim.lastUsed)) victim = s;
		}
		if (victim) this.#sessions.delete(victim.id);
	}

	async session(id: string): Promise<Session> {
		let s = this.#sessions.get(id);
		if (!s) {
			if (this.#sessions.size >= LIMITS.sessions) this.#evictIdle();
			if (this.#sessions.size >= LIMITS.sessions) throw new Error("Too many rooms");
			s = { id, clients: new Set(), buckets: new Map(), pushing: false, pushAgain: false, loading: Promise.resolve(), lastUsed: Date.now(), tail: Promise.resolve() };
			this.#sessions.set(id, s);
			s.loading = this.#load(s);
		}
		s.lastUsed = Date.now();
		try { await s.loading; } catch (e) { if (this.#sessions.get(id) === s) this.#sessions.delete(id); throw e; }
		return s;
	}

	async #load(s: Session): Promise<void> {
		if (!(await peek(this.host, { type: "ForumRoom", fields: { session: s.id } }))) await this.host.write({ type: "ForumRoom", fields: { session: s.id, ts: Date.now() } }, null, this.#ttl);
		// work items of runs that are gone (an item an agent held while the run was stopped comes back later)
		const gone = new Map<string, boolean>();
		for (const e of await this.host.readAll({ type: "WorkItem", fields: { session: s.id } }, { limit: 2000 })) {
			const runId = String((e.fields as { runId?: unknown }).runId);
			if (!gone.has(runId)) gone.set(runId, !(await readExisting(this.host, { type: runType(runId), fields: { session: s.id, runId } }).catch(() => true))); // held for long: not gone
			if (gone.get(runId)) await this.host.take({ id: e.id }, NO_WAIT);
		}
	}

	/** What the model processes say about the models (their ModelInfo entries, merged). */
	modelInfo(): Promise<ModelInfoView> { return modelInfoOf(this.host); }

	/** The admin's choices as saved in the space (what the model process takes over within 10 s). */
	async adminChoice(): Promise<{ allowed?: string[]; custom?: boolean; on?: boolean }> {
		const m = (await peek(this.host, { type: "ForumAdmin", fields: { key: "models" } }))?.fields as { allowed?: unknown } | undefined;
		const l = (await peek(this.host, { type: "ForumAdmin", fields: { key: "llm" } }))?.fields as { on?: unknown } | undefined;
		return { ...(Array.isArray(m?.allowed) ? { allowed: m!.allowed.map(String), custom: true } : {}), ...(typeof l?.on === "boolean" ? { on: l.on } : {}) };
	}

	/** The admin's switch, kept in the space for the model process (ForumAdmin "llm"). */
	async saveLlmOn(on: boolean): Promise<void> {
		await takeAll(this.host, { type: "ForumAdmin", fields: { key: "llm" } });
		await this.host.write({ type: "ForumAdmin", fields: { key: "llm", on, ts: Date.now() } }, null, FOREVER);
	}

	/** The administrator's switch for research (research.ts), kept in the space for the sources process. */
	async saveResearchOn(on: boolean, by: string): Promise<void> {
		await takeAll(this.host, { type: "ForumAdmin", fields: { key: "research" } });
		await this.host.write({ type: "ForumAdmin", fields: { key: "research", on, by, ts: Date.now() } }, null, FOREVER);
	}

	/** The admin's choice of models, kept in the space so it outlives a restart; null: the choice of FORUM_MODELS. */
	async saveAllowedModels(labels: string[] | null): Promise<void> {
		await takeAll(this.host, { type: "ForumAdmin", fields: { key: "models" } });
		if (labels) await this.host.write({ type: "ForumAdmin", fields: { key: "models", allowed: labels, ts: Date.now() } }, null, FOREVER);
	}

	/** The room's ForumRun for what the page shows, never for a decision. That there is none (and not one an agent holds)
	 *  is asked with a read that leaves a claim for a day, a list of rooms one for each; so that answer is used for
	 *  NO_RUN_MS. A run that can be seen shows at once. One started here forgets the answer, also one still on its way. */
	async #runForView(session: string) {
		const tmpl = { type: "ForumRun", fields: { session } };
		const seen = await peek(this.host, tmpl);
		if (seen) { this.#noRun.delete(session); return seen; }
		if (Date.now() - (this.#noRun.get(session) ?? -Infinity) < NO_RUN_MS) return null;
		const starts = this.#starts, e = await readExisting(this.host, tmpl);
		if (e || starts !== this.#starts) this.#noRun.delete(session);
		else {
			if (this.#noRun.size >= 4096) this.#noRun.clear();
			this.#noRun.set(session, Date.now());
		}
		return e;
	}

	/** The room's active run (one an agent holds for a moment is waited for; one held for longer throws StillHeld rather
	 *  than pass for no run). */
	async #runNow(s: Session, view = false): Promise<RunInfo | null> {
		const r = (view ? await this.#runForView(s.id) : await readExisting(this.host, { type: "ForumRun", fields: { session: s.id } }))?.fields as unknown as RunEntry | undefined;
		if (!r) return null;
		// slots no agents process took up: those agents' work waits, which the page says
		const waiting = await this.host.count({ type: slotType(r.params), fields: { session: s.id, ...(r.params.both ? {} : { runId: r.runId }) } });
		const late = waiting > 0 && Date.now() - r.params.startedAt > SLOT_GRACE_MS;
		// a run with both tables: the tables that still work are shown as they are now, and what they used so far counts
		// (read one by one: a table's entry an agent holds for a moment is waited for, not taken for gone)
		if (r.params.both) for (const t of ["A", "B", "F"]) {
			const k = (await readExisting(this.host, { type: "TableRun", fields: { session: s.id, runId: `${r.runId}-${t}` } }).catch(() => null))?.fields as unknown as RunEntry | undefined;
			if (!k) continue;
			if (k.params.final) r.info.final = { ...(r.info.final ?? { points: 0 }), active: tableInfo(k.info, true) };
			else r.info.tables = { ...r.info.tables, [k.params.table]: tableInfo(k.info, true) };
			r.info.usage = { tokens: r.info.usage.tokens + k.info.usage.tokens, costUsd: r.info.usage.costUsd + k.info.usage.costUsd };
		}
		return { ...r.info, startedAt: r.params.startedAt, active: true, ...(late ? { note: `${waiting} of ${r.params.models.length * r.params.perModel} agents wait for a free slot in an agents process (FORUM_AGENT_SLOTS); their work waits meanwhile` } : {}) };
	}

	/** What the page shows as the room's run: the active one, else how the last one ended. */
	async #runShown(s: Session): Promise<RunInfo | null> {
		const now = await this.#runNow(s, true);
		if (now) return now;
		const last = await newestOf<{ info: RunInfo; ts: number }>(this.host, { type: "ForumRunDone", fields: { session: s.id } }, 5);
		return last?.info ?? null;
	}

	/** Pushes a fresh snapshot to the room's pages (a room unlocked or closed). */
	refresh(id: string): void { const s = this.#sessions.get(id); if (s?.clients.size) this.push(s); }

	/** Whether the room's owner encrypted it (its RoomCrypt entry; the test mode FORUM_TEST_ENCRYPT seals every room
	 *  without one, and the page does not call those encrypted). */
	async #encrypted(id: string): Promise<boolean> { return !!(await peek(this.host, { type: "RoomCrypt", fields: { session: id } })); }

	/** Whether a page of the room is connected here now. */
	watching(id: string): boolean { return (this.#sessions.get(id)?.clients.size ?? 0) > 0; }

	async snapshot(id: string): Promise<Snapshot> {
		const s = await this.session(id);
		// an encrypted room whose key is not here: only that it is locked (sealed-space.ts)
		const crypt = await roomStateOf(this.host, s.id);
		if (crypt.encrypted && !crypt.key) return { standings: { runs: 0, A: 0, B: 0, tokens: { A: 0, B: 0 } }, session: s.id, blocks: [], run: null, rollcall: [], lines: [], limits: { minModels: MIN_MODELS, maxModels: MAX_MODELS, maxPerModel: MAX_AGENTS_PER_MODEL, visitorTokens: 0 }, link: null, crypt: { encrypted: true, locked: true } };
		// the run first: its end is then never shown without the lines and answers written with it
		const run = await this.#runShown(s);
		// (a run with both tables has a roll call at each: the one of table A is shown, else B's)
		// read by run: the room's first roll calls would miss a newer run once it has had many (code audit 3.6)
		const callsOf = (runId: string) => this.host.readAll({ type: "RollCall", fields: { session: s.id, runId } }, { limit: 50 });
		const first = run ? await callsOf(run.both ? `${run.runId}-A` : run.runId) : [];
		const calls = run?.both && !first.length ? await callsOf(`${run.runId}-B`) : first;
		const rollcall = calls.map((e) => { const { session: _s, ...rest } = e.fields as unknown as RollCall; return rest; }).sort((a, b) => a.alias.localeCompare(b.alias));
		const lines = (await this.host.readAll({ type: "ForumLine", fields: { session: s.id } }, { limit: LIMITS.lines + 50 })).map((e) => e.fields as unknown as Line & { session: string }).sort((a, b) => a.ts - b.ts).slice(-LIMITS.lines).map(({ text, ts }) => ({ text, ts }));
		const tasks = (await this.#tasks(s.id));
		const blocks = await Promise.all(tasks.map(async ({ session: _s, ...t }): Promise<Block> => {
			const TABLE = await this.#tableOf(s.id, t.blockId, run);
			const versions = await versionsOf(this.host, { session: s.id, blockId: t.blockId, table: TABLE }), head = versions.at(-1);
			const sources = (await this.host.readAll({ type: "PlanSource", fields: { session: s.id, blockId: t.blockId } }, { limit: 4 })).map((e) => e.fields as unknown as PlanSource).sort((a, b) => a.sourceId.localeCompare(b.sourceId))
				.map(({ sourceId, kind, name, url, private: priv, commit, ref, files, bytes, tenant, texts }) => ({ sourceId, kind, name, ...(url ? { url } : {}), ...(priv ? { private: true } : {}), ...(commit ? { commit } : {}), ...(ref ? { ref } : {}), ...(tenant ? { tenant } : {}), ...(texts !== undefined ? { texts } : {}), files, bytes }));
			const allMsgs = (await this.host.readAll({ type: "PlanMessage", fields: { session: s.id, blockId: t.blockId } }, { limit: 3000 })).map((e) => e.fields as unknown as PlanMessage).sort((a, b) => a.ts - b.ts || a.msgId.localeCompare(b.msgId));
			const d = { session: s.id, blockId: t.blockId, table: TABLE }, messages = allMsgs.filter((m) => m.table === TABLE || m.table === PERSON_TABLE), otherMessages = allMsgs.length - messages.length;
			const forPerson = new Set((["A", "B"] as const).flatMap((tb) => owed(allMsgs.filter((m) => m.table === tb || m.table === PERSON_TABLE), [], {}).person)).size;
			const talk = { messages: messages.length, ...(otherMessages > 0 ? { otherMessages } : {}), decisions: (await decisionsOf(this.host, d)).length, forPerson };
			const check = head ? await checkOf(this.host, d, head.version) : null;
			const acc = await acceptOf(this.host, d);
			const res = await resultOf(this.host, s.id, t.blockId);
			const heads: Block["heads"] = {};
			for (const x of ["A", "B"] as const) { const h = x === TABLE ? head : await headOf(this.host, { ...d, table: x }); if (h) heads[x] = h.version; }
			const sv = (await savesOf(this.host, s.id, t.blockId))[0];
			return { ...t, saved: sv ? { workspace: sv.workspace, path: sv.path, fileVersion: sv.fileVersion, docVersion: sv.docVersion, table: sv.table, by: sv.by, ts: sv.ts } : null, images: await this.host.count({ type: "TaskImage", fields: { session: s.id, blockId: t.blockId } }), ...(await this.host.count({ type: "DirectCall", fields: { session: s.id, blockId: t.blockId } }).then((n) => (n ? { direct: n } : {}))), table: TABLE, heads, result: res ? { table: res.table, version: res.version } : null, accepted: acc ? { version: acc.version, by: acc.by, ...(acc.who ? { who: acc.who } : {}), approvals: acc.approvals, of: acc.of, ...(acc.round ? { round: acc.round } : {}) } : null, sources, talk, doc: head ? { table: TABLE, version: head.version, versions: versions.length, bytes: head.bytes, sections: head.sections, check: check ? { ok: check.ok, failures: check.failures } : null } : null };
		}));
		return { crypt: { encrypted: crypt.encrypted && (await this.#encrypted(s.id)), locked: false }, standings: await standings(this.host), session: s.id, blocks, run, rollcall, lines, limits: { minModels: MIN_MODELS, maxModels: MAX_MODELS, maxPerModel: MAX_AGENTS_PER_MODEL, visitorTokens: effectiveLimits(await readLimits(this.host)).runBudgetTokens }, visitorUsd: effectiveLimits(await readLimits(this.host)).runBudgetUsd, forecast: run ? (((await peek(this.host, { type: "ForumForecast", fields: { session: s.id, runId: run.runId } }))?.fields as { forecast?: Forecast } | undefined)?.forecast ?? null) : null, defaults: await readRoom(this.host, s.id), link: await readLink(this.host, s.id).then((l) => (l ? { tenant: l.tenant, read: l.read, project: l.project } : null)) };
	}

	/** A room's state for a list of rooms, read without opening the room (no session, no ForumRoom entry): "waiting" while
	 *  a run waits for the person (a question to them, or stuck) or a question to them is open at a task's table, "running" while a run works, "ready" when a plan task has
	 *  an accepted version or a result, "idle" when it has tasks and none of these, "new" without a task. */
	async summary(id: string): Promise<{ state: "new" | "idle" | "running" | "waiting" | "ready" | "locked"; tasks: number; encrypted?: true }> {
		const crypt = await roomStateOf(this.host, id);
		if (crypt.encrypted && !crypt.key) return { state: "locked", tasks: 0, encrypted: true };
		return { ...(await this.#summary(id)), ...((await this.#encrypted(id)) ? { encrypted: true as const } : {}) };
	}
	/** The questions to the person still open in a room, at either table of each task: what a person answers with `say`
	 *  and the question's `thread` (an MCP client asks for them, mcp.ts). */
	async openQuestions(id: string): Promise<Array<{ blockId: string; thread: string; author: string; text: string; ts: number }>> {
		const s = await this.session(id), out: Array<{ blockId: string; thread: string; author: string; text: string; ts: number }> = [];
		for (const t of await this.#tasks(s.id)) {
			const all = (await this.host.readAll({ type: "PlanMessage", fields: { session: s.id, blockId: t.blockId } }, { limit: 3000 })).map((e) => e.fields as unknown as PlanMessage).sort((a, b) => a.ts - b.ts || a.msgId.localeCompare(b.msgId));
			const open = new Set((["A", "B"] as const).flatMap((tb) => owed(all.filter((m) => m.table === tb || m.table === PERSON_TABLE), [], {}).person));
			for (const m of all) if (open.has(m.thread) && m.msgId === m.thread) out.push({ blockId: t.blockId, thread: m.thread, author: m.author, text: m.text, ts: m.ts });
		}
		return out;
	}

	/** Open questions to the person at either table of a task. */
	async #openQuestions(session: string, blockId: string): Promise<number> {
		const all = (await this.host.readAll({ type: "PlanMessage", fields: { session, blockId } }, { limit: 3000 })).map((e) => e.fields as unknown as PlanMessage).sort((a, b) => a.ts - b.ts || a.msgId.localeCompare(b.msgId));
		return new Set((["A", "B"] as const).flatMap((tb) => owed(all.filter((m) => m.table === tb || m.table === PERSON_TABLE), [], {}).person)).size;
	}

	async #summary(id: string): Promise<{ state: "new" | "idle" | "running" | "waiting" | "ready"; tasks: number }> {
		const tasks = await this.#tasks(id);
		const r = await this.#runForView(id).catch(() => "held" as const);
		if (r) {
			if (r === "held") return { state: "running", tasks: tasks.length };
			const info = (r.fields as unknown as RunEntry).info;
			const owes = info.phase === "stalled" || (await this.#openQuestions(id, info.blockId)) > 0;
			return { state: owes ? "waiting" : "running", tasks: tasks.length };
		}
		// a question to the person stays open after a run ends: the room's page counts it (talk.forPerson), so does the list
		for (const t of tasks) if ((await this.#openQuestions(id, t.blockId)) > 0) return { state: "waiting", tasks: tasks.length };
		for (const t of tasks) if ((await acceptOf(this.host, { session: id, blockId: t.blockId, table: "A" })) || (await acceptOf(this.host, { session: id, blockId: t.blockId, table: "B" })) || (await resultOf(this.host, id, t.blockId))) return { state: "ready", tasks: tasks.length };
		return { state: tasks.length ? "idle" : "new", tasks: tasks.length };
	}

	/** The table of a block that is shown when none is asked for: the one the room's run (active or last) works at on
	 *  this block, else table B if it has a document, else A. */
	async #tableOf(session: string, blockId: string, run?: RunInfo | null): Promise<Table> {
		if (run === undefined) run = await this.#runShown(await this.session(session));
		if (run?.blockId === blockId) return run.table;
		return (await headOf(this.host, { session, blockId, table: "B" })) ? "B" : "A";
	}

	/** The room's plan tasks, oldest first. */
	async #tasks(session: string): Promise<PlanTask[]> {
		return (await this.host.readAll({ type: "PlanTask", fields: { session } }, { limit: LIMITS.blocks + 10 })).map((e) => e.fields as unknown as PlanTask).sort((a, b) => a.ts - b.ts);
	}

	/** The repositories the sources processes offer, by name (their SourceInfo entries). */
	async repos(): Promise<string[]> {
		return [...new Set((await this.host.readAll({ type: "SourceInfo" }, { limit: 20 })).flatMap((e) => (e.fields as { repos?: unknown }).repos as string[] ?? []))].sort();
	}

	/** The hosts a remote repository may be fetched from, as the sources processes say (FORUM_GIT_HOSTS there). */
	async gitHosts(): Promise<string[]> {
		return [...new Set((await this.host.readAll({ type: "SourceInfo" }, { limit: 20 })).flatMap((e) => (e.fields as { hosts?: unknown }).hosts as string[] ?? []))].sort();
	}

	/** A new plan task: a block of the room, with its sources fixed now: uploaded documents (`docs`: name and text
	 *  each), kept in the space, and a repository at a branch, tag or commit (`repo`: one of the sources process by its
	 *  `name`, or a remote one by its https `url`, which the sources process fetches now if its host is allowed; the
	 *  server lets only an admin name one: `admin`; or one of the signed-in `person`'s on GitHub, `github` as owner/name,
	 *  which their own connection fetches: github-host.ts). Its document begins with the first run on it. */
	async createTask(id: string, o: { brief?: unknown; lang?: unknown; outline?: unknown; criteria?: unknown; docs?: unknown; repo?: unknown; files?: unknown; room?: unknown; kind?: unknown; name?: unknown; pictures?: unknown; describe?: unknown; admin?: boolean; by?: string; person?: string }): Promise<{ blockId: string }> {
		const s = await this.session(id);
		const task = planTask(o), docs = checkDocs(o.docs), blockId = `b${Date.now().toString(36)}${rid()}`;
		const room = o.room === undefined || o.room === null ? [] : Array.isArray(o.room) ? [...new Set(o.room.map(String))] : (() => { throw new Error("room: the block IDs of the room's documents to read"); })();
		if (task.name && (await this.#tasks(s.id)).some((t) => t.name?.toLowerCase() === task.name!.toLowerCase())) throw new Error(`The room has a document named ${task.name} already`);
		const repo = o.repo && typeof o.repo === "object" ? { name: String((o.repo as { name?: unknown }).name ?? ""), url: String((o.repo as { url?: unknown }).url ?? "").trim(), github: String((o.repo as { github?: unknown }).github ?? "").trim(), ref: String((o.repo as { ref?: unknown }).ref ?? "").trim() || "HEAD" } : null;
		// a person's own GitHub repository is theirs to name; any other needs an admin
		if (repo?.github && (repo.name || repo.url)) throw new Error("Name one repository");
		if (repo?.github && !o.person) throw new Error("A GitHub repository as a source needs a sign-in");
		if (repo?.github && !GITHUB_REPO.test(repo.github)) throw new Error("A GitHub repository is named owner/name");
		if (repo && !repo.github && o.admin === false) throw new Error("A repository as a source needs the admin login");
		if (repo?.url && repo.name) throw new Error("Name a repository of the sources process or a remote one, not both");
		if (repo?.url && !/^https?:\/\//i.test(repo.url)) throw new Error("A remote repository is named by its https address");
		if (repo && !repo.url && !repo.github && !(await this.repos()).includes(repo.name)) throw new Error(`No such repository: ${repo.name.slice(0, 60)}`);
		const files = o.files === true;
		if (files && !(await readLink(this.host, s.id))) throw new Error("The room is not linked to a workspace");
		if (!this.#allow(s, "task", 6)) throw new Error("Too many tasks, slow down");
		await this.#trimLines(s);
		await this.#exclusive(s, async () => {
			if ((await this.#tasks(s.id)).length >= LIMITS.blocks) throw new Error(`A room holds at most ${LIMITS.blocks} plan tasks`);
			const sources: PlanSource[] = [], key = { session: s.id, blockId }, read: Array<{ path: string; blockId: string; version: number; how: string }> = [];
			// the repository first: its sources process resolves the commit and writes the pack's index, or says why not
			if (repo) {
				// a remote repository is fetched while this waits: as long as a fetch may take, and the usual wait on top
				const { opened } = repo.github
					? await askSources(this.host, { requestId: `open-${blockId}`, ...key, op: "open", github: repo.github, person: o.person!, ref: repo.ref, ttl: this.#ttl, ts: Date.now() }, sourceWaitMs() + remoteLimits().ms)
					: repo.url
					? await askSources(this.host, { requestId: `open-${blockId}`, ...key, op: "open", url: repo.url, ref: repo.ref, ttl: this.#ttl, ts: Date.now() }, sourceWaitMs() + remoteLimits().ms)
					: await askSources(this.host, { requestId: `open-${blockId}`, ...key, op: "open", repo: repo.name, ref: repo.ref, ttl: this.#ttl, ts: Date.now() });
				if (repo.github && opened?.private && (o.repo as { shareWithRoom?: unknown }).shareWithRoom !== true) throw new Error("Confirm sharing the private GitHub source with the room");
				sources.push({ ...key, sourceId: "repo", kind: "repo", ...opened!, ts: Date.now() });
			}
			// the room's workspace folders: the sources process copies them now, as they are (files.ts)
			if (files) {
				const { snapshot: c } = await askFiles(this.host, { requestId: `copy-${blockId}`, session: s.id, op: "snapshot", blockId, ttl: this.#ttl, ts: Date.now() }, sourceWaitMs() + filesWaitMs());
				sources.push({ ...key, sourceId: "files", kind: "files", name: "workspace", copy: c!.copy, tenant: c!.tenant, files: c!.files, texts: c!.texts, bytes: c!.bytes, indexHash: c!.indexHash, ts: Date.now() });
			}
			// the room's other documents: the version each stands at now, the accepted one where there is one, kept with
			// the task so a later version does not move under it
			if (room.length) {
				const tasks = await this.#tasks(s.id), copy = `r${rid()}${rid()}`, index: IndexEntry[] = [], said: string[] = [];
				for (const other of room) {
					const at = tasks.findIndex((t) => t.blockId === other);
					if (at < 0) throw new Error("A document to read is not a task of this room");
					const x = await exportPlan(this.host, s.id, other, { shown: await this.#tableOf(s.id, other) });
					if (!x) throw new Error(`${tasks[at]!.name ?? tasks[at]!.brief.split("\n")[0]!.slice(0, 60)}: no document yet to read`);
					const path = `${tasks[at]!.name ?? (at === 0 ? "plan" : `document-${at + 1}`)}.md`, text = x.plan;
					for (const [part, piece] of textParts(text).entries()) await this.host.write({ type: "SourceFile", fields: { ...key, sourceId: "room", copy, path, part, text: piece } }, null, this.#ttl);
					index.push([path, Buffer.byteLength(text)]);
					read.push({ path, blockId: other, version: x.chosen.version, how: x.chosen.how === "draft" ? "a draft" : "accepted" });
					said.push(`${path}: version ${x.chosen.version}, ${x.chosen.how === "draft" ? "a draft nobody accepted" : x.chosen.how === "person" ? "accepted by a person" : x.chosen.how === "majority" ? "accepted by its table" : "the result of a run with both tables"}`);
				}
				for (const [part, paths] of indexPages(index).entries()) await this.host.write({ type: "SourceIndex", fields: { ...key, sourceId: "room", copy, part, parts: 1, paths } as never }, null, this.#ttl);
				sources.push({ ...key, sourceId: "room", kind: "room", name: said.join("; "), copy, files: index.length, bytes: index.reduce((n, [, size]) => n + size, 0), indexHash: indexHash(index), ts: Date.now() });
			}
			if (docs.length) {
				const pack = docsPack(docs);
				// a document in parts of 12 000 characters: an entry stays under the space's 64 KiB whatever the letters
				for (const d of docs) for (const [part, piece] of textParts(d.text).entries()) await this.host.write({ type: "SourceFile", fields: { ...key, path: d.path, part, text: piece } }, null, this.#ttl);
				for (const [part, paths] of indexPages(pack.index).entries()) await this.host.write({ type: "SourceIndex", fields: { ...key, sourceId: "docs", part, parts: 1, paths } as never }, null, this.#ttl);
				sources.push({ ...key, sourceId: "docs", kind: "docs", name: "documents", files: pack.index.length, bytes: pack.index.reduce((n, [, size]) => n + size, 0), indexHash: indexHash(pack.index), ts: Date.now() });
			}
			for (const src of sources) await this.host.write({ type: "PlanSource", fields: src as never }, null, this.#ttl);
			const entry: PlanTask = { ...key, ...task, ts: Date.now() };
			await this.host.write({ type: "PlanTask", fields: entry as never }, null, this.#ttl);
			// each source the task reads is proposed for the room's register (register.ts); one read before is the same
			await proposeRefs(this.host, this.#ttl, s.id, o.by ?? "person", refsOfTask(blockId, sources, { docs: docs.map((d) => d.path), room: read }));
			const with_ = sources.map((x) => (x.kind === "repo" ? `${x.name} at ${x.commit!.slice(0, 12)} (${x.files} files)` : x.kind === "room" ? `the room's ${x.files} other document${x.files === 1 ? "" : "s"}` : x.kind === "files" ? `the workspace's ${x.files} file${x.files === 1 ? "" : "s"} (${x.texts} as text)` : `${x.files} document${x.files === 1 ? "" : "s"}`)).join(" and ");
			await systemLine(this.host, null, this.#ttl, s.id, `${task.kind === "document" ? `Document task "${task.name}"` : "Plan task"} created${with_ ? ` with ${with_}` : ""}: ${task.brief.replace(/\s+/g, " ").slice(0, 100)}${task.brief.length > 100 ? "…" : ""}`);
		});
		this.push(s);
		return { blockId };
	}

	/** A version of a block's document with its texts (the newest unless `version` names one); null: no such block or
	 *  version. A block without a document yet has none. */
	async plan(id: string, blockId: string, version?: number, table?: unknown): Promise<PlanView | null> {
		const d = { session: id, blockId, table: asTable(table) ?? (await this.#tableOf(id, blockId)) };
		const versions = await versionsOf(this.host, d), doc = version === undefined ? versions.at(-1) : versions.find((v) => v.version === version);
		if (!doc) return null;
		const { session: _s, slot: _k, ...full } = await fullDoc(this.host, doc);
		const check = await checkOf(this.host, d, doc.version);
		return { blockId, doc: full, check: check ? { ok: check.ok, failures: check.failures } : null, versions: versions.map(({ version, author, model, changed, ts }) => ({ version, author, model, changed, ts })) };
	}

	/** The discussion of a block: its messages, oldest first, and the decisions. */
	async talk(id: string, blockId: string, table?: unknown): Promise<{ table: Table; messages: Array<Omit<PlanMessage, "session">>; decisions: Array<Omit<PlanDecision, "session">>; objections: Array<Omit<PlanObjection, "session">>; ballots: Array<Omit<PlanBallot, "session" | "slot">>; criteria: string[] }> {
		const d = { session: id, blockId, table: asTable(table) ?? (await this.#tableOf(id, blockId)) };
		// the criteria the ballots number, in their order: the fixed ones, then the task's own
		const task = (await this.#tasks(id)).find((t) => t.blockId === blockId), criteria = task ? criteriaOf(task) : [];
		return { table: d.table, criteria, ballots: (await ballotsOf(this.host, d)).map(({ session: _s, slot: _k, ...b }) => b), objections: (await objectionsOf(this.host, d)).map(({ session: _s, ...o }) => o), messages: (await messagesOf(this.host, d)).map(({ session: _s, ...m }) => m), decisions: (await decisionsOf(this.host, d)).map(({ session: _s, ...x }) => x) };
	}

	/** What a person says to the table: an answer in a thread (`thread`: the id of the message it answers), or a note of
	 *  its own. Every model call after it has it in its context, before the table's decisions. */
	async say(id: string, o: { blockId?: unknown; thread?: unknown; text?: unknown; by?: unknown }): Promise<{ msgId: string }> {
		const s = await this.session(id);
		const text = String(o.text ?? "").replace(/\r\n/g, "\n").trim();
		if (!text) throw new Error("Say something");
		if (text.length > TALK_LIMITS.text) throw new Error(`A message has at most ${TALK_LIMITS.text} characters`);
		const task = (await this.#tasks(s.id)).find((t) => t.blockId === String(o.blockId ?? ""));
		if (!task) throw new Error("Unknown plan task");
		if (!this.#allow(s, "message", 20)) throw new Error("Too many messages, slow down");
		// said to the block: every table reads it (a thread may be of either table)
		const d = { session: s.id, blockId: task.blockId, table: PERSON_TABLE };
		const root = o.thread ? (await Promise.all((["A", "B"] as const).map((table) => messagesOf(this.host, { ...d, table })))).flat().find((m) => m.msgId === String(o.thread)) : undefined;
		if (o.thread && !root) throw new Error("Unknown message to answer");
		const msgId = newMsgId();
		const m: PlanMessage = { ...d, msgId, thread: root?.thread ?? msgId, kind: root?.kind === "question" ? "answer" : "note", author: authorOf(o.by), model: "human", text, round: 0, ts: Date.now() };
		await this.host.write({ type: "PlanMessage", fields: m as never }, null, this.#ttl);
		this.push(s);
		return { msgId };
	}

	/** A person accepts a version of a block's document (the newest unless `version` names one): their word is final.
	 *  A run on the block ends with it. */
	async accept(id: string, o: { blockId?: unknown; version?: unknown; by?: unknown; table?: unknown }): Promise<{ version: number }> {
		const s = await this.session(id), blockId = String(o.blockId ?? "");
		if (!(await this.#tasks(s.id)).some((t) => t.blockId === blockId)) throw new Error("Unknown plan task");
		const d = { session: s.id, blockId, table: asTable(o.table) ?? (await this.#tableOf(s.id, blockId)) };
		const doc = await headOf(this.host, d, o.version === undefined || o.version === null || o.version === "" ? undefined : Number(o.version));
		if (!doc) throw new Error("No such version to accept");
		const who = authorOf(o.by);
		const accept: PlanAccept = { ...d, version: doc.version, by: "person", who, approvals: [], of: 0, ts: Date.now() };
		// a table's newest word is the one that counts (`acceptOf`, which reads the first five): the older ones go
		const t = await this.host.createTransaction(30_000);
		try {
			await takeAll(this.host, { type: "PlanAccept", fields: d }, { txn: t.id });
			await this.host.write({ type: "PlanAccept", fields: accept as never }, t.id, this.#ttl);
			await this.host.commit(t.id);
		} catch (e) { await this.host.abort(t.id).catch(() => {}); throw e; }
		await systemLine(this.host, null, this.#ttl, s.id, `${who} accepted version ${doc.version} of table ${d.table}`);
		// the report on sources (register.ts): what the accepted version cites that the room has not accepted
		const not = await this.#unaccepted(s.id, blockId).catch(() => []);
		if (not.length) await systemLine(this.host, null, this.#ttl, s.id, unacceptedLine(doc.version, not));
		const run = await this.#runNow(s);
		if (run?.blockId === blockId) await this.stopRun(id);
		this.push(s);
		return { version: doc.version };
	}

	/** "Ergebnis übernehmen" (docs/forum-bedienung-plan-2026-11-29.en.md, 4.4): accepts a version (the one named, else
	 *  the block's result: chosenOf) and saves it into the project folder under the save ID the save on acceptance uses,
	 *  so the two write one file version together. A conflict comes back after the acceptance; a room without a project
	 *  folder accepts and says `notLinked`. */
	async adopt(id: string, o: { blockId?: unknown; table?: unknown; version?: unknown; by: string }): Promise<{ version: number; table: string; saved?: { path: string; fileVersion: number }; notLinked?: true; conflict?: ConflictAnswer & { text: string | null; mine: string } }> {
		const s = await this.session(id), blockId = String(o.blockId ?? "");
		const named = asTable(o.table), v = o.version === undefined || o.version === null || o.version === "" ? undefined : Number(o.version);
		// unnamed: the run's result (client/lib/adopt.ts adoptTarget, as the button names it), else the newest version
		const result = named && v !== undefined ? null : await chosenOf(this.host, s.id, blockId, named ?? undefined);
		const table = named ?? (await this.#tableOf(s.id, blockId)), head = named && v !== undefined ? null : await headOf(this.host, { session: s.id, blockId, table });
		const c = named && v !== undefined ? { table: named, version: v } : result?.how === "result" ? result : head ? { table, version: head.version } : null;
		if (!c) throw new Error("The task has no document yet");
		const { version } = await this.accept(id, { blockId, table: c.table, version: c.version, by: o.by });
		if (!(await readLink(this.host, s.id))) return { version, table: c.table, notLinked: true };
		const got = await this.save(id, blockId, { saveId: `acc-${blockId}-${c.table}-${version}`.slice(0, 40), by: o.by });
		if ("conflict" in got) return { version, table: c.table, conflict: got.conflict };
		return { version, table: c.table, saved: { path: got.save.path, fileVersion: got.save.fileVersion } };
	}

	/** A person writes a section of a block's document: a new revision of `sectionId` written against revision `base`
	 *  (the one the page showed), or a new section placed after `after`. The same rule as for a model: who wrote against
	 *  an older revision is not let in and gets the newer text (`stale`), and a model that revises afterwards is told
	 *  the person's text. */
	async writeSection(id: string, o: { blockId?: unknown; table?: unknown; sectionId?: unknown; base?: unknown; title?: unknown; text?: unknown; after?: unknown; by: string }): Promise<{ version: number } | { stale: { sectionId: string; rev: number; title: string; text: string; author: string } }> {
		const s = await this.session(id), blockId = String(o.blockId ?? "");
		if (!(await this.#tasks(s.id)).some((t) => t.blockId === blockId)) throw new Error("Unknown plan task");
		if (!this.#allow(s, "section", 30)) throw new Error("Too many changes, slow down");
		const d = { session: s.id, blockId, table: asTable(o.table) ?? (await this.#tableOf(s.id, blockId)) };
		const sectionId = o.sectionId === undefined || o.sectionId === null || o.sectionId === "" ? undefined : String(o.sectionId);
		const base = sectionId ? Number(o.base) : undefined;
		if (sectionId && !Number.isInteger(base)) throw new Error("Name the revision the change was written against");
		if (!sectionId && !String(o.title ?? "").trim()) throw new Error("A new section needs a title");
		const who = { author: authorOf(o.by), model: "human" };
		// a heading the task asks for (its outline) that the person renames: the outline follows, so the checks ask for
		// the new heading, also in a run going on now
		const newTitle = String(o.title ?? "").replace(/\s+/g, " ").trim(), task = (await this.#tasks(s.id)).find((x) => x.blockId === blockId)!;
		const oldTitle = sectionId && newTitle ? (await headOf(this.host, d))?.sections.find((x) => x.sectionId === sectionId)?.title : undefined;
		const renames = oldTitle && oldTitle.toLowerCase() !== newTitle.toLowerCase() && task.outline.some((h) => h.toLowerCase() === oldTitle.toLowerCase());
		const t = await this.host.createTransaction(30_000);
		try {
			if (renames) {
				await this.host.take({ type: "PlanTask", fields: { session: s.id, blockId } }, NO_WAIT, { txn: t.id });
				const outline = task.outline.map((h) => (h.toLowerCase() === oldTitle!.toLowerCase() ? newTitle : h));
				await this.host.write({ type: "PlanTask", fields: { ...task, outline } as never }, t.id, this.#ttl);
				// the other table's document has the heading as well: it is renamed there too, its text unchanged
				const other = { ...d, table: d.table === "A" ? "B" as const : "A" as const }, there = await headOf(this.host, other);
				const same = there?.sections.find((x) => x.title.toLowerCase() === oldTitle!.toLowerCase());
				if (there && same) {
					const text = (await fullDoc(this.host, there)).sections.find((x) => x.sectionId === same.sectionId)?.text ?? "";
					await writeVersion(this.host, t.id, this.#ttl, other, who, { changes: [{ sectionId: same.sectionId, base: same.rev, title: newTitle, text }] });
				}
			}
			const doc = await writeVersion(this.host, t.id, this.#ttl, d, who, { changes: [{ ...(sectionId ? { sectionId, base } : {}), ...(o.title !== undefined && String(o.title).trim() ? { title: String(o.title) } : {}), text: String(o.text ?? ""), ...(!sectionId && o.after !== undefined ? { after: o.after === null ? null : String(o.after) } : {}) }] });
			await this.host.commit(t.id);
			const title = doc.sections.find((x) => doc.changed.includes(x.sectionId))?.title ?? "";
			await systemLine(this.host, null, this.#ttl, s.id, renames ? `${who.author} renamed the section "${oldTitle}" to "${title}" (version ${doc.version} of table ${d.table}); the task's headings follow` : `${who.author} wrote the section "${title}" (version ${doc.version} of table ${d.table})`);
			this.push(s);
			return { version: doc.version };
		} catch (e) {
			await this.host.abort(t.id).catch(() => {});
			if (e instanceof StaleSection) return { stale: { sectionId: e.current.sectionId, rev: e.current.rev, title: e.current.title, text: e.current.text, author: e.current.author } };
			if (e instanceof DocRefused) throw new Error(e.message.replace(/^./, (c) => c.toUpperCase()));
			throw e;
		}
	}

	/** A person objects to a section of a block's document (`section`: its heading or id): an objection no reviser can
	 *  decline, and no version is accepted by the table while it is open. The next round of a run takes it up. */
	async object(id: string, o: { blockId?: unknown; section?: unknown; text?: unknown; fix?: unknown; by?: unknown; table?: unknown }): Promise<{ objId: string }> {
		const s = await this.session(id), blockId = String(o.blockId ?? ""), text = String(o.text ?? "").replace(/\s+/g, " ").trim();
		if (!text) throw new Error("Say what is wrong");
		if (text.length > 600) throw new Error("An objection has at most 600 characters");
		if (!this.#allow(s, "message", 20)) throw new Error("Too many messages, slow down");
		const d = { session: s.id, blockId, table: asTable(o.table) ?? (await this.#tableOf(s.id, blockId)) }, head = await headOf(this.host, d);
		const section = head?.sections.find((x) => x.sectionId === o.section || x.title.toLowerCase() === String(o.section ?? "").trim().toLowerCase());
		if (!section) throw new Error("Name the section the objection is about");
		const run = await this.#runNow(s);
		const objection: PlanObjection = { ...d, runId: run?.blockId === blockId ? run.runId : "", objId: `o${rid()}`, sectionId: section.sectionId, defect: text, fix: String(o.fix ?? "").replace(/\s+/g, " ").trim().slice(0, 600) || "as the person says", author: authorOf(o.by), model: "human", round: run?.round ?? 0, state: "open", ts: Date.now() };
		await this.host.write({ type: "PlanObjection", fields: objection as never }, null, this.#ttl);
		await systemLine(this.host, null, this.#ttl, s.id, `${objection.author} objects to "${section.title}": ${text.slice(0, 120)}`);
		this.push(s);
		return { objId: objection.objId };
	}

	/** A block's result as Markdown (export.ts): the plan and, unless `plain`, the generated appendix. Without `table`
	 *  and `version` the result: what a person accepted, else what the run with both tables ended with, else what a
	 *  table accepted, else the newest draft of the table shown. null: no document. */
	async planMarkdown(id: string, blockId: string, o: { table?: unknown; version?: number; plain?: boolean } = {}): Promise<string | null> {
		const table = asTable(o.table);
		const x = await exportPlan(this.host, id, blockId, { ...(table ? { table } : {}), ...(o.version !== undefined ? { version: o.version } : {}), shown: await this.#tableOf(id, blockId), unaccepted: await this.#unaccepted(id, blockId) });
		return x ? (o.plain ? x.plan : x.markdown) : null;
	}

	/** How the newest run with both tables on a block went: which version is the block's result and why, the run's
	 *  numbers, and every model's blind comparison (which document it preferred, why per criterion, what each does
	 *  better). `stat` is missing for a block no such run finished on; the comparisons of a run still at its final
	 *  round are there already. */
	async outcome(id: string, blockId: string): Promise<{ chosen: Chosen | null; stat: Omit<PlanStrategyStat, "session"> | null; compares: Array<Omit<PlanCompare, "session">> }> {
		const stat = await strategyOf(this.host, id, blockId);
		const newest = await newestOf<PlanCompare>(this.host, { type: "PlanCompare", fields: { session: id, blockId } }, 200);
		const compares = newest ? await comparesOf(this.host, id, newest.runId) : [];
		const chosen = await chosenOf(this.host, id, blockId, await this.#tableOf(id, blockId));
		const strip = <T extends { session: string }>({ session: _s, ...rest }: T) => rest;
		return { chosen, stat: stat ? strip(stat) : null, compares: compares.map(strip) };
	}

	/** Push a fresh snapshot to every client of the room (debounced, so a burst of writes sends one frame). One snapshot
	 *  is built at a time, so frames never overtake each other; a push during a build sends one more after it. */
	push(s: Session): void {
		if (this.#closed || s.pushTimer || !s.clients.size) return;
		s.pushTimer = setTimeout(async () => {
			s.pushTimer = undefined;
			if (s.pushing) { s.pushAgain = true; return; }
			s.pushing = true;
			try {
				if (this.#closed || !s.clients.size) return;
				const frame = { type: "snapshot", ...(await this.snapshot(s.id)) };
				for (const c of s.clients) c.send(frame);
			} catch (e) {
				if (!this.#closed) console.error("[forum] snapshot push failed", (e as Error).message);
			} finally {
				s.pushing = false;
				if (s.pushAgain) { s.pushAgain = false; this.push(s); }
			}
		}, 40);
	}

	async attach(id: string, ws: WsConnection): Promise<void> {
		const s = await this.session(id);
		s.clients.add(ws);
		ws.onClose(() => s.clients.delete(ws));
		ws.send({ type: "snapshot", ...(await this.snapshot(id)) });
	}

	/** Beyond the cap the oldest lines of a room give way. */
	async #trimLines(s: Session): Promise<void> {
		const tmpl = { type: "ForumLine", fields: { session: s.id } };
		if ((await this.host.count(tmpl)) < LIMITS.lines) return;
		const old = (await this.host.readAll(tmpl, { limit: LIMITS.lines + 50 })).sort((a, b) => Number((a.fields as { ts: number }).ts) - Number((b.fields as { ts: number }).ts));
		for (const e of old.slice(0, old.length - LIMITS.lines + 2)) await this.host.take({ id: e.id }, NO_WAIT);
	}

	/** The processes that are there, by host (their Process entries), and what the model calls of today used. */
	async systemInfo(): Promise<{ hosts: Array<{ name: string; roles: string[]; host: ProcessInfo }>; today: { calls: number; tokens: number; costUsd: number } }> {
		const procs = (await this.host.readAll({ type: "Process" }, { limit: 200 })).map((e) => e.fields as unknown as ProcessInfo);
		const hosts = new Map<string, { host: ProcessInfo; roles: Set<string> }>();
		for (const p of procs.sort((a, b) => a.startedAt - b.startedAt)) {
			const h = hosts.get(p.name) ?? { host: p, roles: new Set<string>() };
			h.roles.add(p.role); hosts.set(p.name, h);
		}
		const order = ["space", "web", "agents", "model", "sources", "checker"];
		const spends = (await this.host.readAll({ type: "Spend", fields: { day: today() } }, { limit: 5000 })).map((e) => e.fields as unknown as Spend);
		return {
			hosts: [...hosts.entries()].map(([name, { host, roles }]) => ({ name, roles: order.filter((r) => roles.has(r)), host })),
			today: { calls: spends.length, tokens: spends.reduce((n, x) => n + x.tokens, 0), costUsd: spends.reduce((n, x) => n + x.costUsd, 0) },
		};
	}

	/** Starts a run on a plan task of the room (`blockId`; else the newest): at least three models, the same number of
	 *  agents for each, a budget. A run so far: the roll call, in which every model says that it is there, then the
	 *  outline and the first draft of every section by one of them. The joint work follows with its phases.
	 *  The models write in the task's language. `way`: "parallel" for table B, where every model proposes an outline,
	 *  the sections are dealt out and the models review each other in `rounds` rounds; "turns" for table A, where one
	 *  model writes the first draft and the turn then goes round the table, `rounds` times at most, with ballots after
	 *  each round; "both" for a run with both tables at the same time, each on 45 % of the budget, after which the
	 *  models compare the two documents blind and a joint final round works what the other does better into the base
	 *  (compare.ts); without a way table A writes a first draft only (`rounds` 0 unless named).
	 *  `client` is set by the server, never from the request body: a visitor's run gets the default budget at most and
	 *  counts against the day's allowance of the address. Without it (tests, scripts in-process) it counts as admin. */
	async startRun(id: string, o: { bookBudget?: (txn: string, runId: string) => Promise<void>; blockId?: unknown; way?: unknown; rounds?: unknown; vote?: unknown; models?: unknown; perModel?: unknown; budgetTokens?: unknown; budgetUsd?: unknown; client?: { ip: string; admin: boolean }; /** the owner whose storage it adds to */ store?: string }): Promise<{ runId: string }> {
		const s = await this.session(id);
		// what the request leaves open comes from the room's defaults (settings.ts)
		const room = await readRoom(this.host, s.id), limitsNow = effectiveLimits(await readLimits(this.host));
		// the request's models, else the room's, else the room's set (model-sets.ts) made now
		const given = Array.isArray(o.models) && o.models.length ? o.models : room.models?.length ? room.models : room.set ? await this.#fromSet(s.id, room.set, o.blockId, o.client) : [];
		o = { ...o, way: o.way ?? room.way, rounds: o.rounds ?? room.rounds, perModel: o.perModel ?? room.perModel };
		const models = [...new Set(given.map(String))];
		if (models.length < MIN_MODELS) throw new Error(`A run needs at least ${MIN_MODELS} different models`);
		if (models.length > MAX_MODELS) throw new Error(`A run takes at most ${MAX_MODELS} models`);
		const info = await modelsFor(this.host, o.client);
		const allowed = info.enabled && info.on ? info.models.map((m) => m.label) : [];
		for (const m of models) if (!allowed.includes(m)) throw new Error(`Model not available: ${m}`);
		// on a person's own access one agent per model: two of their calls go at once, more agents would only hold places
		const perModel = payerOf(o.client) ? 1 : Math.min(MAX_AGENTS_PER_MODEL, Math.max(1, Math.floor(Number(o.perModel ?? 1)) || 1));
		const positive = (v: unknown) => { const n = Number(v); return v !== undefined && v !== null && v !== "" && Number.isFinite(n) && n > 0 ? n : undefined; };
		const visitor = o.client && !o.client.admin ? o.client : undefined;
		// a visitor's (a member's) run never goes without a token limit, and never above the largest one: the
		// administrator's within FORUM_RUN_BUDGET_TOKENS, and the room's when its owner set one
		const caps = [limitsNow.runBudgetTokens, room.budgetTokens ?? 0].filter((x) => x > 0);
		const cap = visitor && caps.length ? Math.min(...caps) : 0;
		const tokens = positive(o.budgetTokens) ? Math.floor(positive(o.budgetTokens)!) : room.budgetTokens;
		const budgetTokens = cap ? Math.min(tokens ?? cap, cap) : tokens;
		// in dollars the same: never above the administrator's largest (within FORUM_RUN_BUDGET_USD) and the room's
		const usdCaps = [limitsNow.runBudgetUsd, room.budgetUsd ?? 0].filter((x) => x > 0);
		const usdCap = visitor && usdCaps.length ? Math.min(...usdCaps) : 0;
		const usdGiven = positive(o.budgetUsd) ?? room.budgetUsd;
		const budgetUsd = usdCap ? Math.min(usdGiven ?? usdCap, usdCap) : usdGiven;
		const budget = { ...(budgetTokens ? { tokens: budgetTokens } : {}), ...(budgetUsd ? { usd: Math.round(budgetUsd * 100) / 100 } : {}) };
		if (!Object.keys(budget).length) throw new Error("A run needs a budget in tokens or dollars");
		// the day's allowance is the operator's: a run on a person's own access does not count against it
		const allowance = payerOf(o.client) ? undefined : visitor;
		if (allowance && limitsNow.personTokensPerDay && (await spentToday(this.host, allowance.ip)) >= limitsNow.personTokensPerDay) throw new Error(`${ADDRESS_BUDGET_USED} (FORUM_TOKENS_PER_IP_DAY); try again tomorrow`);
		if (allowance && limitsNow.personUsdPerDay && (await spentTodayUsd(this.host, allowance.ip)) >= limitsNow.personUsdPerDay) throw new Error("The dollars of today for your address are used up (FORUM_USD_PER_IP_DAY); try again tomorrow");
		// the way of working: the models take turns (table A), or all write at the same time and review each other
		// (table B), in at most `rounds` rounds
		const table: Table = o.way === "parallel" ? "B" : "A", rounds = Math.min(MAX_ROUNDS, Math.max(0, Math.floor(Number(o.rounds ?? (o.way === "parallel" || o.way === "turns" || o.way === "both" ? 2 : 0))) || 0)), both = o.way === "both";
		const tasks = await this.#tasks(s.id), task = o.blockId ? tasks.find((t) => t.blockId === String(o.blockId)) : tasks.at(-1);
		if (!task) throw new Error(o.blockId ? "Unknown plan task" : "No plan task yet: create one first");
		// a task with pictures: one model at the table describes them for the others, so one must take pictures
		if ((await imagesOf(this.host, s.id, task.blockId)).length && !models.some((m) => info.models.find((x) => x.label === m)?.images)) throw new Error("The task has pictures: at least one model at the table must take pictures");
		// a run that only votes: one round of ballots, the closing one, on the table's document as it is; every section
		// must be written (else there is nothing to vote on), and it is one table's vote, not both
		const vote = o.vote === true || o.vote === "true";
		if (vote) {
			if (both) throw new Error("A vote is held at one table: choose table A or B");
			const head = await headOf(this.host, { session: s.id, blockId: task.blockId, table });
			if (!head) throw new Error(`Table ${table} has no document to vote on yet`);
			if (head.sections.some((x) => x.rev === 1)) throw new Error(`The document of table ${table} still has sections that are not written; a vote needs every section written`);
		}
		// how the models get the task's pictures, fixed for the whole run (images.ts pictureMode, describeMode)
		const count = (await imagesOf(this.host, s.id, task.blockId)).length, mode = pictureMode(task, count);
		const pictureParams = count ? { pictures: mode, describe: describeMode(task, mode, count) } : {};
		const params: RunParams = { ...pictureParams, runId: `r${Date.now().toString(36)}${rid()}`, blockId: task.blockId, table, rounds: vote ? 1 : rounds, ...(vote ? { vote } : {}), startedAt: Date.now(), models, perModel, aliases: drawAliases(models), lang: task.lang, budget, ...(both ? { both } : {}), ...(o.store ? { store: o.store } : {}), ...(o.client ? { client: { ip: o.client.ip, admin: o.client.admin } } : {}), ...(room.personWaitS !== undefined ? { personWaitMs: room.personWaitS * 1000 } : {}) };
		// checked and written under the room's lock and in one transaction: the ForumRun is unique per room, so of two
		// requests only one starts a run; the agent processes carry it out (model calls by the model process)
		await this.#exclusive(s, async () => {
			const limits = [budget.tokens ? `${budget.tokens} tokens` : "", budget.usd ? `$${budget.usd}` : ""].filter(Boolean).join(" / ");
			const t = await this.host.createTransaction(30_000);
			try {
				await o.bookBudget?.(t.id, params.runId);
				if (await this.#runNow(s)) throw new Error("A run is already active");
				if (!this.#allow(s, "run", 6)) throw new Error("Too many runs, slow down");
				// what the run is expected to cost, kept beside it (the page shows it beside what it used)
				const expected = await this.forecast(s.id, { blockId: task.blockId, models, way: both ? "both" : table === "B" ? "parallel" : "turns", rounds, vote, budgetTokens: budget.tokens, budgetUsd: budget.usd }).catch(() => null);
				await this.#trimLines(s);
				const owner = payerOf(o.client);
				if (owner) await takePlace(this.host, t.id, this.#ttl, { owner, session: s.id, runId: params.runId });
				await startSpaceRun(this.host, t.id, this.#ttl, { session: s.id, params });
				if (expected) await this.host.write({ type: "ForumForecast", fields: { session: s.id, runId: params.runId, forecast: expected, ts: Date.now() } as never }, t.id, this.#ttl);
				await systemLine(this.host, t.id, this.#ttl, s.id, vote ? `Vote started at table ${table}: one closing round of ballots on the document as it is, no revisions: ${models.length} models, budget ${limits}` : both ? `Run started at both tables (A: the models take turns, B: all write; ${rounds} round${rounds === 1 ? "" : "s"} each, ${Math.round(TABLE_SHARE * 100)} % of the budget each, then the comparison and the final round): ${models.length} models, ${perModel} agent${perModel === 1 ? "" : "s"} each, budget ${limits}` : `Run started at table ${table} (${table === "B" ? `all write, ${rounds} review round${rounds === 1 ? "" : "s"}` : rounds ? `the models take turns, ${rounds} round${rounds === 1 ? "" : "s"}` : "one model writes"}): ${models.length} models, ${perModel} agent${perModel === 1 ? "" : "s"} each, budget ${limits}`);
				await this.host.commit(t.id);
			} catch (e) {
				await this.host.abort(t.id).catch(() => {});
				throw e instanceof UniqueConflict ? new Error("A run is already active") : e;
			} finally { this.#starts++; this.#noRun.delete(s.id); } // also when the commit's answer got lost
		});
		this.push(s);
		return { runId: params.runId };
	}

	/** A model as a single call (direct.ts) sees it, for whoever asks: whether it is theirs to call now, takes pictures,
	 *  its blended list price and whether the access is a subscription's sign-in (the installation's only). */
	async directModel(model: string, client: Client): Promise<{ model: string; available: boolean; images: boolean; usdPerM: number | null; subscription: boolean; pictures: number; maxTokens: number }> {
		const info = await modelsFor(this.host, client);
		const m = info.enabled && info.on ? info.models.find((x) => x.label === model) : undefined;
		return { model, available: !!m, images: !!m?.images, usdPerM: m?.usdPerM ?? null, subscription: !!m?.subscription, pictures: DIRECT.pictures, maxTokens: DIRECT.maxTokens };
	}

	/** Starts a single call (direct.ts): checked, its worst case booked against the client's cap, and written with its
	 *  call entry in one transaction. The same id again returns the call that has it (its owner's only). */
	async directStart(id: string, o: { callId: string; blockId: string; model: string; system: string; user: string; pictures: string[]; maxTokens: number; owner: string; client: Client; bookBudget: (usd: number, txn: string, callId: string) => Promise<void> }): Promise<{ callId: string; worstUsd: number; subscription: boolean; existed: boolean }> {
		if (!CALL_ID.test(o.callId)) throw new Error("A call's id is 8 to 64 letters, digits, - or _");
		const s = await this.session(id);
		const had = await directOf(this.host, o.callId);
		if (had) {
			if (had.owner !== o.owner || had.session !== s.id) throw new Error("This call id is taken");
			return { callId: had.callId, worstUsd: had.worstUsd, subscription: !!had.subscription, existed: true };
		}
		if (o.system.length > DIRECT.systemChars || o.user.length > DIRECT.userChars) throw new Error(`A call's system text takes at most ${DIRECT.systemChars} characters, its prompt ${DIRECT.userChars}`);
		if (!o.user.trim()) throw new Error("A call needs a prompt");
		if (o.pictures.length > DIRECT.pictures || new Set(o.pictures).size !== o.pictures.length) throw new Error(`A call carries at most ${DIRECT.pictures} pictures, each once`);
		const maxTokens = Math.floor(o.maxTokens);
		if (!(maxTokens >= 1 && maxTokens <= DIRECT.maxTokens)) throw new Error(`maxTokens is 1 to ${DIRECT.maxTokens}`);
		if (!(await this.#tasks(s.id)).some((t) => t.blockId === o.blockId)) throw new Error("Unknown plan task");
		const have = new Set((await imagesOf(this.host, s.id, o.blockId)).map((x) => x.imageId));
		const missing = o.pictures.filter((x) => !have.has(x));
		if (missing.length) throw new Error(`Not pictures of this task: ${missing.slice(0, 3).join(", ")}${missing.length > 3 ? ", …" : ""}`);
		const m = await this.directModel(o.model, o.client);
		if (!m.available) throw new Error(`Model not available: ${o.model}`);
		if (o.pictures.length && !m.images) throw new Error(`${o.model} takes no pictures`);
		if (!m.usdPerM) throw new Error(`${o.model} has no list price, so its calls cannot be held to the daily cap`);
		if (!this.#allow(s, "direct", DIRECT.perMinute)) throw new Error("Too many model calls, slow down");
		const worst = Math.round(worstUsd(m.usdPerM, o.system.length + o.user.length, o.pictures.length, maxTokens) * 1e6) / 1e6;
		const d: DirectCall = { callId: o.callId, session: s.id, blockId: o.blockId, owner: o.owner, model: o.model, system: o.system, user: o.user, pictures: o.pictures, maxTokens, worstUsd: worst, ...(m.subscription ? { subscription: true as const } : {}), client: o.client, ts: Date.now() };
		const t = await this.host.createTransaction(30_000);
		try {
			// the cap counts whole cents: a call's worst case is booked as at least one
			await o.bookBudget(Math.max(0.01, Math.ceil(worst * 100) / 100), t.id, o.callId);
			await this.host.write({ type: "DirectCall", fields: d as never }, t.id, DIRECT.keepMs, { unique: ["callId"] });
			await this.host.write({ type: callType(callOf(d)), fields: callOf(d) as never }, t.id, DIRECT.callMs);
			await this.host.commit(t.id);
		} catch (e) {
			await this.host.abort(t.id).catch(() => {});
			if (e instanceof UniqueConflict) return this.directStart(id, o); // a start of the same id at the same moment
			throw e;
		}
		return { callId: d.callId, worstUsd: worst, subscription: !!d.subscription, existed: false };
	}

	/** The answer of a single call, its owner's only: waits up to `waitMs` (at most DIRECT.waitMs). */
	async directResult(id: string, o: { callId: string; owner: string; waitMs: number }): Promise<{ state: "done"; done: DirectDone; subscription: boolean } | { state: "pending" | "lost" }> {
		const s = await this.session(id);
		const d = await directOf(this.host, o.callId);
		if (!d || d.owner !== o.owner || d.session !== s.id) throw new Error("No such call");
		const r = await directAnswer(this.host, d, Math.max(0, Math.min(DIRECT.waitMs, Math.floor(o.waitMs))));
		return r.state === "done" ? { ...r, subscription: !!d.subscription } : r;
	}

	/** A task's single calls (direct.ts) for the page, kept three days: each call's model, time, pictures, worst case
	 *  and state, what its answer used; the totals over them. Prompts and answers stay out (a client's own). At most
	 *  DIRECT.listed calls are read. */
	async directCalls(id: string, blockId: string): Promise<{ calls: DirectView[]; total: { calls: number; answered: number; failed: number; waiting: number; costUsd: number; worstUsd: number; tokensIn: number; tokensOut: number }; more: boolean }> {
		const s = await this.session(id);
		const all = (await this.host.readAll({ type: "DirectCall", fields: { session: s.id, blockId } }, { limit: DIRECT.listed + 1 })).map((e) => e.fields as unknown as DirectCall);
		const kept = all.sort((a, b) => b.ts - a.ts).slice(0, DIRECT.listed);
		const done = new Map((await this.host.readAll({ type: "DirectDone", fields: { session: s.id } }, { limit: 4 * DIRECT.listed })).map((e) => { const d = e.fields as unknown as DirectDone; return [d.callId, d] as const; }));
		const total = { calls: kept.length, answered: 0, failed: 0, waiting: 0, costUsd: 0, worstUsd: 0, tokensIn: 0, tokensOut: 0 };
		const calls = kept.map((c): DirectView => {
			const d = done.get(c.callId);
			const state: DirectView["state"] = d ? (d.ok ? "answered" : "failed") : Date.now() - c.ts < DIRECT.callMs ? "waiting" : "lost";
			if (state === "answered") total.answered++; else if (state === "waiting") total.waiting++; else total.failed++;
			const u = d?.usage;
			total.worstUsd += c.worstUsd;
			if (u) { total.costUsd += u.costUsd; total.tokensIn += u.input + u.cacheRead + u.cacheWrite; total.tokensOut += u.output; }
			return { callId: c.callId, model: c.model, ts: c.ts, pictures: c.pictures.length, worstUsd: c.worstUsd, state, ...(c.subscription ? { subscription: true as const } : {}), ...(u ? { tokensIn: u.input + u.cacheRead + u.cacheWrite, tokensOut: u.output, costUsd: u.costUsd } : {}) };
		});
		return { calls, total, more: all.length > DIRECT.listed };
	}

	/** The check of models before a run: each is asked for a word (a call of a few tokens, kind `ping`, booked like any
	 *  other on the day of whoever asks), at the same time; what answered, how fast, and for what did not why, sorted
	 *  into a reason the page can name. */
	async checkModels(id: string, o: { models?: unknown; cached?: unknown; client?: { ip: string; admin: boolean } }): Promise<{ results: ModelCheck[] }> {
		const s = await this.session(id);
		const models = [...new Set((Array.isArray(o.models) ? o.models : []).map(String))];
		if (!models.length) throw new Error("Choose the models to check");
		if (models.length > MAX_MODELS) throw new Error(`At most ${MAX_MODELS} models at a time`);
		// what was checked within FORUM_CHECK_FRESH_S stands: no model is asked again (`cached`: only those)
		const fresh = await this.#freshChecks(o.client), payer = payerOf(o.client) ?? "";
		if (o.cached === true) return { results: models.map((m) => fresh.get(m)).filter((c): c is ModelCheck => !!c) };
		const info = await modelsFor(this.host, o.client);
		const allowed = info.enabled && info.on ? info.models.map((m) => m.label) : [];
		const ask = models.filter((m) => !fresh.has(m) && allowed.includes(m));
		if (ask.length && !this.#allow(s, "check", 4)) throw new Error("Too many checks, slow down");
		const results = await Promise.all(models.map(async (model): Promise<ModelCheck> => {
			const had = fresh.get(model);
			if (had) return had;
			if (!allowed.includes(model)) return { model, ok: false, light: "red", reason: "catalog", error: "not allowed or not available now", ts: Date.now() };
			const callId = `k${Date.now().toString(36)}${rid()}`, t0 = Date.now();
			const call: LlmCall = { callId, session: s.id, kind: "ping", agent: 0, model, lang: "en", ...(o.client ? { client: o.client } : {}), ts: Date.now() };
			await this.host.write({ type: callType(call), fields: call as never }, null, CHECK_WAIT_MS + 30_000);
			const r = (await this.host.take({ type: "LlmResult", fields: { callId } }, CHECK_WAIT_MS))?.fields as unknown as LlmResultEntry | undefined;
			let c: ModelCheck;
			if (!r) { await this.host.take({ type: callType(call), fields: { callId } }, NO_WAIT).catch(() => null); c = { model, ok: false, light: "red", reason: "timeout", error: "no answer in time", ts: Date.now() }; }
			else if (r.ok) c = { model, ok: true, light: "green", ms: Date.now() - t0, ts: Date.now() };
			else { const reason = classify(r.error ?? ""); c = { model, ok: false, light: lightOf(false, reason), ms: Date.now() - t0, reason, error: oneLine(r.error ?? ""), ts: Date.now() }; }
			// kept for the next check while it is fresh; a 429 only briefly, so "check again soon" can
			await this.host.take({ type: "ModelCheck", fields: { model, payer } }, NO_WAIT).catch(() => null);
			await this.host.write({ type: "ModelCheck", fields: { ...c, payer } as never }, null, c.light === "yellow" ? Math.min(30_000, checkFreshMs()) : checkFreshMs());
			return c;
		}));
		return { results };
	}

	/** The checks of models that stand now (FORUM_CHECK_FRESH_S), newest by model, of the access that pays for whoever
	 *  asks ("": the operator's): a person never sees what another's key answers. */
	async #freshChecks(client?: Client): Promise<Map<string, ModelCheck>> {
		return new Map((await this.host.readAll({ type: "ModelCheck", fields: { payer: payerOf(client) ?? "" } }, { limit: 400 })).map((e) => { const { payer: _payer, ...c } = e.fields as unknown as ModelCheck & { payer: string }; return c as ModelCheck; }).filter((c) => Date.now() - c.ts < checkFreshMs()).sort((a, b) => a.ts - b.ts).map((c) => [c.model, c]));
	}

	/** A room's set of models made now: from the allowed models, their lights and the task's pictures, or the
	 *  administrator's set; one that cannot be made is refused with the reason. */
	async #fromSet(session: string, set: SetId, blockId: unknown, client?: Client): Promise<string[]> {
		const info = await modelsFor(this.host, client);
		const models = info.enabled && info.on ? info.models : [];
		const tasks = await this.#tasks(session), task = blockId ? tasks.find((t) => t.blockId === String(blockId)) : tasks.at(-1);
		const pictures = !!task && (await imagesOf(this.host, session, task.blockId)).length > 0;
		const lights = Object.fromEntries([...(await this.#freshChecks(client))].map(([m, c]) => [m, c.light]));
		const r = modelSets({ models, lights, pictures, min: MIN_MODELS, max: MAX_MODELS, named: payerOf(client) ? {} : await readSets(this.host) })[set];
		if (r.why) throw new Error(`The room's set ${set} cannot be made: ${r.why.code === "providers" ? `only ${r.why.n} provider${r.why.n === 1 ? "" : "s"} with access` : r.why.code === "models" ? `only ${r.why.n} model${r.why.n === 1 ? "" : "s"} that answer` : "no model that takes pictures"}`);
		return r.models;
	}

	/** What a run would cost (forecast.ts), for the start form: its calls, tokens and (at list prices) dollars, at least
	 *  and at most. */
	async forecast(id: string, o: { blockId?: unknown; models?: unknown; way?: unknown; rounds?: unknown; vote?: unknown; budgetTokens?: unknown; budgetUsd?: unknown; client?: { ip: string; admin: boolean } }): Promise<Forecast & { sections: number }> {
		const s = await this.session(id), tasks = await this.#tasks(s.id);
		const task = o.blockId ? tasks.find((t) => t.blockId === String(o.blockId)) : tasks.at(-1);
		const models = [...new Set((Array.isArray(o.models) ? o.models : []).map(String))];
		const way = o.way === "parallel" || o.way === "turns" ? o.way : "both", vote = o.vote === true;
		const rounds = Math.min(MAX_ROUNDS, Math.max(0, Math.floor(Number(o.rounds ?? 2)) || 0));
		const head = task ? await headOf(this.host, { session: s.id, blockId: task.blockId, table: way === "turns" ? "A" : "B" }) : null;
		// without an outline or a document: what the installation's last runs wrote (their ForumRunDone), else the default
		const sections = task?.outline.length || head?.sections.length || sectionsGuess((await this.host.readAll({ type: "ForumRunDone" }, { limit: 200 })).map((e) => e.fields as unknown as { info?: RunInfo; ts: number }).sort((a, b) => b.ts - a.ts).map((x) => x.info?.doc?.sections ?? 0));
		// what a call of each kind used lately in this installation (the Spend entries of the last day)
		const spends = (await this.host.readAll({ type: "Spend" }, { limit: 1000 })).map((e) => e.fields as unknown as Spend).filter((x) => x.tokens > 0);
		const measured: Partial<Record<CallKind, number>> = {};
		for (const k of new Set(spends.map((x) => x.kind))) { const of = spends.filter((x) => x.kind === k); if (of.length >= 3) measured[k as CallKind] = Math.round(of.reduce((a, x) => a + x.tokens, 0) / of.length); }
		const info = await modelsFor(this.host, o.client);
		const usdPerM = models.map((m) => info.models.find((x) => x.label === m)?.usdPerM ?? 0);
		const priced = models.map((label) => { const m = info.models.find((x) => x.label === label); return { label, ...(m?.usdPerM ? { usdPerM: m.usdPerM } : {}), ...(m?.subscription ? { subscription: true } : {}) }; });
		// the limits a start would hold the run to (startRun): its budget, a member's within the largest ones
		const room = await readRoom(this.host, s.id), lim = effectiveLimits(await readLimits(this.host)), member = o.client && !o.client.admin;
		const num = (v: unknown) => { const n = Number(v); return v !== undefined && v !== null && v !== "" && Number.isFinite(n) && n > 0 ? n : undefined; };
		const least = (xs: Array<number | undefined>) => { const ys = xs.filter((x): x is number => !!x && x > 0); return ys.length ? Math.min(...ys) : undefined; };
		const tokens = member ? least([num(o.budgetTokens) ?? room.budgetTokens ?? lim.runBudgetTokens, lim.runBudgetTokens, room.budgetTokens]) : num(o.budgetTokens) ?? room.budgetTokens;
		const usd = member ? least([num(o.budgetUsd) ?? room.budgetUsd ?? lim.runBudgetUsd, lim.runBudgetUsd, room.budgetUsd]) : num(o.budgetUsd) ?? room.budgetUsd;
		return { ...forecast({ models: Math.max(models.length, 1), way, rounds, vote, sections, written: !!head && !head.sections.some((x) => x.rev === 1), measured, usdPerM, priced, limits: { ...(tokens ? { tokens } : {}), ...(usd ? { usd } : {}) } }), sections };
	}

	/** The room's defaults for a run, with the limits a member's run is held to now. */
	async roomSettings(id: string, client?: Client): Promise<{ defaults: RoomDefaults; ceilings: { runBudgetTokens: number; runBudgetUsd: number; personWaitS: number }; allowed: string[] }> {
		const s = await this.session(id);
		const info = await modelsFor(this.host, client);
		const lim = effectiveLimits(await readLimits(this.host));
		return { defaults: await readRoom(this.host, s.id), ceilings: { runBudgetTokens: lim.runBudgetTokens, runBudgetUsd: lim.runBudgetUsd, personWaitS: ceilings().personWaitS }, allowed: info.enabled && info.on ? info.models.map((m) => m.label) : [] };
	}

	/** The owner sets the room's defaults (checked against the ceilings of now); a line in the room says who and what. */
	async saveRoomSettings(id: string, by: string, b: Record<string, unknown>, client?: Client): Promise<RoomDefaults> {
		const s = await this.session(id);
		const now = await this.roomSettings(s.id, client);
		const d = checkRoom(b, { allowed: now.allowed, runCeiling: now.ceilings.runBudgetTokens, usdCeiling: now.ceilings.runBudgetUsd });
		await saveRoom(this.host, s.id, by, d);
		const said = [d.models ? `models ${d.models.join(", ")}` : "", d.set ? `set ${d.set}` : "", d.way ? `way ${d.way}` : "", d.rounds !== undefined ? `${d.rounds} rounds` : "", d.perModel ? `${d.perModel} agents per model` : "", d.budgetTokens ? `budget ${d.budgetTokens} tokens` : "", d.budgetUsd ? `budget $${d.budgetUsd}` : "", d.personWaitS !== undefined ? `waits ${d.personWaitS} s for the person` : "", d.research ? "research allowed" : ""].filter(Boolean).join("; ");
		await systemLine(this.host, null, this.#ttl, s.id, `${by} set the room's defaults: ${said || "none"}`);
		this.push(s);
		return d;
	}

	/** The room's link to spaces-files: the agent that stands for it there, what the sources process is connected to,
	 *  and the link itself. */
	async roomLink(id: string): Promise<{ agent: string; files: FilesInfo; link: RoomLink | null }> {
		const s = await this.session(id);
		return { agent: agentOf(s.id), files: await filesInfo(this.host), link: await readLink(this.host, s.id) };
	}

	/** A task's pictures with the description that counts (images.ts). */
	async images(id: string, blockId: string): Promise<{ images: ImageView[] }> {
		const s = await this.session(id);
		return { images: await imageViews(this.host, s.id, blockId) };
	}
	/** A picture's bytes, for the page; null: no such picture. */
	async imageBytes(id: string, blockId: string, imageId: string): Promise<Buffer | null> {
		const s = await this.session(id);
		const img = (await imagesOf(this.host, s.id, blockId)).find((x) => x.imageId === imageId);
		return img ? imageBytes(this.host, img) : null;
	}
	/** A member adds a picture (the reduced copy the page made) to a task; sent again under the same ID it is one. */
	async addImage(id: string, blockId: string, o: { imageId: string; name: unknown; bytes: Buffer; by: string }): Promise<{ image: ImageView; again: boolean }> {
		const s = await this.session(id);
		if (!(await this.#tasks(s.id)).some((t) => t.blockId === blockId)) throw new Error("Unknown plan task");
		if (!this.#allow(s, "image", 240)) throw new Error("Too many pictures, slow down");
		// two adds or removes of one room one after the other, and all rooms together below FORUM_BLOB_MAX_MIB (blobs.ts)
		const { image: { session: _s, parts: _p, ...img }, again } = await this.#exclusive(s, async () => {
			const done = blobDir() ? await admitBlob(o.bytes.length + 32) : null;
			try {
				// as many as the task's picture mode allows (images.ts pictureLimit): 24 inline, 200 on request
				const task = (await this.#tasks(s.id)).find((t) => t.blockId === blockId);
				const got = await addImage(this.host, this.#ttl, { session: s.id, blockId, ...o, max: pictureLimit(task ?? {}) });
				done?.(got.again);
				return got;
			} catch (e) { done?.(true); throw e; }
		});
		if (!again) await systemLine(this.host, null, this.#ttl, s.id, `${o.by} added the picture ${img.name} (${img.width} × ${img.height}, ${Math.ceil(img.bytes / 1000)} kB) to a task`);
		this.push(s);
		return { image: { ...img, note: null }, again };
	}
	/** A person writes or corrects a picture's description. */
	async noteImage(id: string, blockId: string, imageId: string, text: unknown, by: string): Promise<{ ok: true }> {
		const s = await this.session(id);
		if (!this.#allow(s, "image-note", 60)) throw new Error("Too many changes, slow down");
		await noteImage(this.host, this.#ttl, { session: s.id, blockId, imageId, text, by });
		this.push(s);
		return { ok: true };
	}
	/** A member removes a picture with its descriptions. */
	async removeImage(id: string, blockId: string, imageId: string, by: string): Promise<{ ok: true }> {
		const s = await this.session(id);
		const img = await this.#exclusive(s, async () => {
			const found = (await imagesOf(this.host, s.id, blockId)).find((x) => x.imageId === imageId);
			if (!found || !(await removeImage(this.host, s.id, blockId, imageId))) throw new Error("No such picture");
			return found;
		});
		await systemLine(this.host, null, this.#ttl, s.id, `${by} removed the picture ${img.name}`);
		this.push(s);
		return { ok: true };
	}

	/** The files of a task's workspace copy, for the Files pane: path, size, and for a file not copied as text its kind. */
	async filesIndex(id: string, blockId: string): Promise<{ files: Array<{ path: string; size: number; kind: string; readable: boolean; note?: string }> }> {
		const s = await this.session(id);
		const notes = await fileNotes(this.host, s.id);
		const src = (await peek(this.host, { type: "PlanSource", fields: { session: s.id, blockId, sourceId: "files" } }))?.fields as unknown as PlanSource | undefined;
		if (!src?.copy) return { files: [] };
		const pages = await this.host.readAll({ type: "SourceIndex", fields: { session: s.id, blockId, sourceId: "files", copy: src.copy } }, { limit: 2000 });
		const index = pages.sort((a, b) => Number(a.fields.part) - Number(b.fields.part)).flatMap((e) => (e.fields as unknown as { paths: IndexEntry[] }).paths);
		return { files: index.map((e) => ({ path: e[0], size: e[1], kind: e[2] ?? "text", readable: readable(e), ...(notes.get(e[0]) ? { note: notes.get(e[0])! } : {}) })) };
	}
	/** What a task's copy of the workspace holds, for a client to check against what it wrote: each file with its path and
	 *  size in the folder; a file copied as text also with the length and SHA-256 of the copied text (UTF-8; the copy turns
	 *  CRLF into LF and keeps a BOM, so it matches the file's bytes when those are UTF-8 with LF line ends), any other with
	 *  its kind and its FILES version. Hashed when asked, from the parts the sources process wrote. */
	async filesManifest(id: string, blockId: string): Promise<CopyManifest | null> {
		const s = await this.session(id);
		if (!(await this.#tasks(s.id)).some((t) => t.blockId === blockId)) throw new Error("Unknown plan task");
		return copyManifest(this.host, s.id, blockId);
	}
	/** A task's verified pictures (missing or damaged files count as missing) with every description written of them, oldest first. */
	async imageRecord(id: string, blockId: string, o: { images?: boolean } = {}): Promise<{ images: Array<Omit<TaskImage, "session" | "parts" | "blockId">>; notes: Array<Omit<ImageNote, "session" | "blockId">>; views: Array<{ runId: string; itemId: string; step: number; by: string; views: string[]; ts: number }> }> {
		const s = await this.session(id);
		if (!(await this.#tasks(s.id)).some((t) => t.blockId === blockId)) throw new Error("Unknown plan task");
		// the pictures only when asked (each file is read and checked against its hash); a later page leaves them out
		const all = o.images === false ? [] : await imagesOf(this.host, s.id, blockId);
		// eight at a time: each check asks the space, and a connection takes at most 32 calls at once (200 pictures a task)
		const present: Array<TaskImage | null> = [];
		for (let i = 0; i < all.length; i += 8) present.push(...(await Promise.all(all.slice(i, i + 8).map(async (img) => ((await imageBytes(this.host, img)) ? img : null)))));
		const images = present.filter((x): x is TaskImage => x !== null).map(({ session: _s, parts: _p, blockId: _b, ...img }) => img);
		const notes = (await allNotes(this.host, s.id, blockId)).map(({ session: _s, blockId: _b, ...n }) => n);
		// which pictures each model asked for (VIEW, calls.ts), oldest first
		const views = (await this.host.readAll({ type: "ReadStep", fields: { session: s.id, blockId } })).map((e) => e.fields as unknown as ReadStep)
			.filter((x) => x.views?.length).sort((a, b) => a.ts - b.ts || a.slot.localeCompare(b.slot))
			.map((x) => ({ runId: x.runId, itemId: x.itemId, step: x.step, by: x.by ?? "", views: x.views!, ts: x.ts }));
		return { images, notes, views };
	}
	/** A picture of the linked folders as it is now, for the page: its bytes and media type (files.ts PICTURE_TYPES). */
	async preview(id: string, path: string): Promise<{ type: string; bytes: Buffer }> {
		const s = await this.session(id);
		const got = await this.#fetch(s.id, path);
		return { type: PICTURE_TYPES[got.kind]!, bytes: got.bytes };
	}

	/** A PDF of the linked folders as it is now, to download (the browser's own viewer opens it from there). */
	async download(id: string, path: string): Promise<{ bytes: Buffer; name: string }> {
		const s = await this.session(id);
		const got = await this.#fetch(s.id, path, "pdf");
		return { bytes: got.bytes, name: path.split("/").at(-1)!.replace(/[^\w.+-]/g, "_") };
	}

	/** A file of the linked folders as it is now, through the sources process (files.ts `preview`): a picture, or the
	 *  kind `want` names. */
	async #fetch(session: string, path: string, want?: "pdf" | "text"): Promise<{ kind: string; bytes: Buffer; version: number }> {
		if (!(await readLink(this.host, session))) throw new Error("The room is not linked to a workspace");
		const previewId = `pv${rid()}${rid()}`;
		const { preview } = await askFiles(this.host, { requestId: `pv-${previewId}`, session, op: "preview", path, previewId, ...(want ? { want } : {}), ts: Date.now() }, sourceWaitMs());
		const parts = (await this.host.readAll({ type: "PreviewPart", fields: { session, previewId } }, { limit: preview!.parts + 2 })).map((e) => e.fields as { part: number; data: string }).sort((a, b) => a.part - b.part);
		for (let n = 0; n <= parts.length && (await this.host.take({ type: "PreviewPart", fields: { session, previewId } }, NO_WAIT)); n++) { /* read: gone */ }
		const bytes = Buffer.from(parts.map((p) => p.data).join(""), "base64");
		if (parts.length !== preview!.parts || bytes.length !== preview!.bytes) throw new Error("The file arrived incomplete");
		return { kind: preview!.kind, bytes, version: preview!.version };
	}

	/** The way back (docs/forum-seite-plan-2026-11-26.en.md, section 6): a saved document's file read from the project
	 *  folder. A version newer than the last save's becomes a new version of the document, cut into sections at its
	 *  headings (each matched to the section of the same title, new ones placed where they stand, missing ones
	 *  removed), the appendix left out, the person as author; the next save is written against the version loaded. A
	 *  file no newer than the last save loads nothing. */
	async load(id: string, blockId: string, o: { by: string }): Promise<{ unchanged: true; fileVersion: number } | { version: number | null; fileVersion: number; path: string }> {
		const s = await this.session(id);
		const tasks = await this.#tasks(s.id), task = tasks.find((t) => t.blockId === blockId);
		if (!task) throw new Error("No such task in this room");
		const last = (await savesOf(this.host, s.id, blockId))[0];
		if (!last) throw new Error("This document was never saved to the project folder: there is nothing to load");
		const link = await readLink(this.host, s.id);
		if (!link) throw new Error("The room is not linked to a workspace");
		const dir = link.project.path ? `${link.project.path}/` : "";
		if (link.project.workspace !== last.workspace || !last.path.startsWith(dir)) throw new Error(`The room's project folder changed since ${last.path} was saved`);
		if (!this.#allow(s, "load", 20)) throw new Error("Too many loads, slow down");
		const got = await this.#fetch(s.id, `project/${last.path.slice(dir.length)}`, "text");
		if (got.version <= last.fileVersion) return { unchanged: true, fileVersion: got.version };
		if (got.bytes.length > 2 * DOC_LIMITS.docBytes) throw new Error(`${last.path} has ${got.bytes.length} bytes; a document loaded back has at most ${2 * DOC_LIMITS.docBytes} with its appendix`);
		const parsed = parseSaved(got.bytes.toString("utf8"), task.lang === "de" ? "Einleitung" : "Introduction");
		if (!parsed.length) throw new Error(`${last.path} has no sections: a document is cut at its "## " headings`);
		const d = { session: s.id, blockId, table: last.table === "A" || last.table === "B" ? last.table : await this.#tableOf(s.id, blockId) };
		const head = await headOf(this.host, d), have = head ? (await fullDoc(this.host, head)).sections : [];
		// each section of the file to the one of the same title; a run of new ones after the section before them
		const used = new Set<string>(), changes: Revision["changes"] = [];
		let anchor = "", fresh: Array<{ title: string; text: string }> = [];
		const flush = () => { for (const x of fresh.reverse()) changes.push({ title: x.title, text: x.text, after: anchor }); fresh = []; };
		for (const x of parsed) {
			const m = have.find((h) => !used.has(h.sectionId) && h.title.trim().toLowerCase() === x.title.trim().toLowerCase());
			if (!m) { fresh.push(x); continue; }
			flush();
			used.add(m.sectionId);
			if (m.text.trim() !== x.text.trim() || m.title !== x.title) changes.push({ sectionId: m.sectionId, base: m.rev, title: x.title, text: x.text });
			anchor = m.sectionId;
		}
		flush();
		const remove = have.filter((h) => !used.has(h.sectionId)).map((h) => h.sectionId);
		let version: number | null = null;
		const t = await this.host.createTransaction(30_000);
		try {
			if (changes.length || remove.length) version = (await writeVersion(this.host, t.id, this.#ttl, d, { author: o.by, model: "human" }, { changes, remove })).version;
			// the next save of this file is written against the version just loaded
			const saved: PlanSave = { session: s.id, blockId, saveId: `load-${rid()}${rid()}`, table: d.table, docVersion: version ?? head?.version ?? 0, workspace: last.workspace, path: last.path, fileVersion: got.version, bytes: got.bytes.length, by: o.by, ts: Date.now() };
			await this.host.write({ type: "PlanSave", fields: saved as never }, t.id, this.#ttl);
			await this.host.commit(t.id);
		} catch (e) {
			await this.host.abort(t.id).catch(() => {});
			if (e instanceof StaleSection) throw new Error(`"${e.current.title}" was revised meanwhile; load again`);
			if (e instanceof DocRefused) throw new Error(`${last.path} cannot be loaded: ${e.message}`);
			throw e;
		}
		await systemLine(this.host, null, this.#ttl, s.id, version ? `${o.by} loaded ${last.workspace}/${last.path} (file version ${got.version}) as version ${version} of table ${d.table}` : `${o.by} loaded ${last.workspace}/${last.path} (file version ${got.version}): the same text as the document`);
		this.push(s);
		return { version, fileVersion: got.version, path: last.path };
	}

	/** A member's file into `material/` of the room's project folder, through the sources process (files.ts). Sent
	 *  again under the same upload ID (a lost reply), it is answered with the file already written. */
	async upload(id: string, o: { uploadId: string; name: unknown; bytes: Buffer; by: string }): Promise<{ upload: UploadAnswer; again: boolean }> {
		const s = await this.session(id);
		if (!/^[a-zA-Z0-9_-]{8,40}$/.test(o.uploadId)) throw new Error("An upload needs an ID of 8 to 40 letters and digits");
		const had = (await peek(this.host, { type: "UploadDone", fields: { session: s.id, uploadId: o.uploadId } }))?.fields as unknown as UploadDone | undefined;
		if (had) return { upload: { workspace: had.workspace, path: had.path, version: had.version, kind: had.kind, bytes: had.bytes }, again: true };
		if (!(await readLink(this.host, s.id))) throw new Error("The room is not linked to a workspace");
		const name = uploadName(o.name);
		if (!o.bytes.length) throw new Error("The file is empty");
		if (o.bytes.length > UPLOAD.bytes) throw new Error(`A file has at most ${UPLOAD.bytes / 1024 / 1024} MB`);
		if (!this.#allow(s, "upload", 20)) throw new Error("Too many uploads, slow down");
		const key = { session: s.id, uploadId: o.uploadId }, data = o.bytes.toString("base64"), parts = Math.ceil(data.length / UPLOAD.part), ttl = 3600_000;
		while (await this.host.take({ type: "UploadPart", fields: key }, NO_WAIT)) { /* an attempt cut off */ }
		for (let part = 0; part < parts; part++) await this.host.write({ type: "UploadPart", fields: { ...key, part, data: data.slice(part * UPLOAD.part, (part + 1) * UPLOAD.part) } }, null, ttl);
		const { upload } = await askFiles(this.host, { requestId: `up-${o.uploadId}-${rid()}`, session: s.id, op: "upload", uploadId: o.uploadId, name, parts, hash: createHash("sha256").update(o.bytes).digest("hex"), bytes: o.bytes.length, by: o.by, ttl, ts: Date.now() }, filesWaitMs());
		this.push(s);
		return { upload: upload!, again: false };
	}

	/** A block's document as Markdown into the room's project folder (files.ts `save`): exported once and kept with the
	 *  request, so a retry writes the same bytes. `name` is the file's name in the project folder; without one, the
	 *  block's last save names it, else plan.md for the room's first task and document-<n>.md for the others. Sent again
	 *  under the same save ID (a lost reply) it is answered with the save already made. A file changed in the workspace
	 *  since the last save is not overwritten: the answer is the conflict with both texts. */
	async save(id: string, blockId: string, o: { saveId: string; name?: unknown; by: string }): Promise<{ save: PlanSave; again: boolean; scripts?: ScriptSaved[] } | { conflict: ConflictAnswer & { text: string | null; mine: string } }> {
		const key = `${id}\n${o.saveId}`, going = this.#saving.get(key);
		if (going) return going.then((r) => ("save" in r ? { ...r, again: true } : r));
		const p = this.#save(id, blockId, o);
		this.#saving.set(key, p);
		try { return await p; } finally { this.#saving.delete(key); }
	}

	async #save(id: string, blockId: string, o: { saveId: string; name?: unknown; by: string }): Promise<{ save: PlanSave; again: boolean; scripts?: ScriptSaved[] } | { conflict: ConflictAnswer & { text: string | null; mine: string } }> {
		const s = await this.session(id);
		if (!/^[a-zA-Z0-9_-]{8,40}$/.test(o.saveId)) throw new Error("A save needs an ID of 8 to 40 letters and digits");
		const saves = await savesOf(this.host, s.id, blockId), had = saves.find((x) => x.saveId === o.saveId);
		if (had) return { save: had, again: true };
		const link = await readLink(this.host, s.id);
		if (!link) throw new Error("The room is not linked to a workspace");
		const tasks = await this.#tasks(s.id), at = tasks.findIndex((t) => t.blockId === blockId), isRegister = blockId === REGISTER_BLOCK;
		if (at < 0 && !isRegister) throw new Error("No such task in this room");
		const last = saves[0];
		const name = o.name !== undefined && String(o.name).trim() ? saveName(o.name) : last ? last.path.split("/").at(-1)! : isRegister ? "sources.md" : tasks[at]!.name ? `${tasks[at]!.name}.md` : at === 0 ? "plan.md" : `document-${at + 1}.md`;
		const path = [link.project.path, name].filter(Boolean).join("/");
		// the register is written as it stands now, and kept with the request like a document: a retry writes these bytes
		const x = isRegister ? await (async () => { const reg = await this.register(s.id); return { markdown: registerMarkdown(reg.refs, new Map(reg.refs.map((r) => [r.refId, r.cites])), tasks[0]?.lang === "de" ? "de" : "en"), chosen: { table: "-", version: reg.refs.length, accept: undefined } }; })()
			: await exportPlan(this.host, s.id, blockId, { shown: await this.#tableOf(s.id, blockId), unaccepted: await this.#unaccepted(s.id, blockId) });
		if (!x) throw new Error("The task has no document yet");
		if (!this.#allow(s, "save", 30)) throw new Error("Too many saves, slow down");
		const got = await this.#writeFile(s, { saveId: o.saveId, blockId, path, text: x.markdown, table: x.chosen.table, docVersion: x.chosen.version, by: o.by, saves });
		if ("conflict" in got || isRegister || !x.chosen.accept) return got;
		// the scripts an accepted version cites go beside it into scripts/ (scripts.ts), each under a save ID of its own
		// each looked up by its id: a list of the room's runs holds only its oldest (code audit 3.6)
		const cited = (await Promise.all(scriptsIn(x.markdown).slice(0, MAX_CITED_SCRIPTS).map((sid) => scriptRunOf(this.host, s.id, sid)))).filter((r): r is ScriptRun => !!r);
		if (!cited.length) return got;
		const dir = [link.project.path, "scripts"].filter(Boolean).join("/"), done: ScriptSaved[] = [], scriptSaves = await savesOf(this.host, s.id, SCRIPTS_BLOCK);
		for (const r of cited) {
			const file = `${dir}/${scriptFileName(r)}`, saveId = `sc${createHash("sha256").update(`${o.saveId}\n${r.scriptId}`).digest("hex").slice(0, 24)}`;
			try {
				const one = await this.#writeFile(s, { saveId, blockId: SCRIPTS_BLOCK, path: file, text: scriptFile(r, `${name} version ${x.chosen.version}`), table: "-", docVersion: x.chosen.version, by: o.by, saves: scriptSaves, mkdir: dir });
				done.push("conflict" in one ? { scriptId: r.scriptId, path: one.conflict.path, conflict: one.conflict.gone ? "removed" : "changed" } : { scriptId: r.scriptId, path: one.save.path, fileVersion: one.save.fileVersion });
			} catch (e) { done.push({ scriptId: r.scriptId, path: file, error: String((e as Error).message ?? e).slice(0, 200) }); }
		}
		const not = done.filter((d) => !d.fileVersion);
		if (not.length) await systemLine(this.host, null, this.#ttl, s.id, `Not saved beside ${path}: ${not.map((d) => `${d.path} (${d.conflict ? `${d.conflict} in the workspace` : d.error})`).join("; ").slice(0, 400)}`);
		return { ...got, scripts: done };
	}

	/** A task's document onto a branch of the person's GitHub repository (docs/forum-github-plan-2026-12-02.en.md,
	 *  phase 4): the files a save writes (the document, and for an accepted version the scripts it cites, scripts.ts),
	 *  under `folder`, plus the code files the document holds. `preview`: what would be pushed (checked against GitHub
	 *  for existing files and permissions, pinned by `digest`), nothing pushed. Done with the token of `owner`, the
	 *  person asking, never of whoever named a source; a retry with the same `pushId` is the push already made. */
	async githubPush(id: string, blockId: string, o: { owner: string; by: string; repo: unknown; branch?: unknown; folder?: unknown; pushId: unknown; digest?: unknown; publish?: boolean; preview?: boolean }): Promise<{ preview: { repo: string; branch: string; digest: string; publicTarget: boolean; privateSource: boolean; treeTruncated: boolean; files: Array<{ path: string; bytes: number; code?: true; overwrites?: true }>; skipped: string[]; version: number; accepted: boolean } } | { push: GithubPush; again: boolean }> {
		const pushId = String(o.pushId ?? "");
		if (!/^[a-zA-Z0-9_-]{8,40}$/.test(pushId)) throw new Error("A push needs an ID of 8 to 40 letters and digits");
		if (o.preview) return this.#githubPreview(id, blockId, pushId, o);
		const key = JSON.stringify([id, blockId, o.owner, pushId, o.digest, o.repo, o.branch, o.folder, o.publish]), going = this.#pushing.get(key);
		if (going) return going.then((r) => ({ ...r, again: true }));
		const p = this.#githubCommit(id, blockId, pushId, o);
		this.#pushing.set(key, p);
		try { return await p; } finally { this.#pushing.delete(key); }
	}

	async #prepareGithubPush(s: Session, blockId: string, o: { repo: unknown; branch?: unknown; folder?: unknown }, now: number) {
		const tasks = await this.#tasks(s.id), at = tasks.findIndex((t) => t.blockId === blockId);
		if (at < 0) throw new Error("No such task in this room");
		const repo = String(o.repo ?? "").trim();
		if (!GITHUB_REPO.test(repo)) throw new Error("A GitHub repository is named owner/name");
		const base = tasks[at]!.name ?? (at === 0 ? "plan" : `document-${at + 1}`);
		const branch = String(o.branch ?? "").trim() || pushBranchOf(base);
		if (!PUSH_BRANCH.test(branch)) throw new Error("FORUM writes only to a branch forum/<name> (small letters, digits, . _ -)");
		// the folder in the repository: forum/ unless the person names another ("" is the repository's root)
		const folder = (o.folder === undefined ? "forum" : String(o.folder)).trim().replace(/^\/+|\/+$/g, "");
		if (folder && pushPathProblem(folder)) throw new Error(`${folder}: not a folder in the repository`);
		const x = await exportPlan(this.host, s.id, blockId, { shown: await this.#tableOf(s.id, blockId), unaccepted: await this.#unaccepted(s.id, blockId), now });
		if (!x) throw new Error("The task has no document yet");
		const at_ = (name: string) => [folder, name].filter(Boolean).join("/");
		const files = [{ path: at_(`${base}.md`), text: x.markdown }];
		// the scripts an accepted version cites go beside it, as a save writes them into the project folder
		if (x.chosen.accept) {
			const cited = (await Promise.all(scriptsIn(x.markdown).slice(0, MAX_CITED_SCRIPTS).map((sid) => scriptRunOf(this.host, s.id, sid)))).filter((r): r is ScriptRun => !!r);
			for (const r of cited) files.push({ path: at_(`scripts/${scriptFileName(r)}`), text: scriptFile(r, `${base}.md version ${x.chosen.version}`) });
		}
		// the code the document carries as whole files (```c file=src/ruler.c), at their paths from the repository's top
		const code = codeFilesIn(x.plan), taken = new Set(files.map((f) => f.path.toLowerCase()));
		const codeFiles = code.files.filter((f) => !taken.has(f.path.toLowerCase()));
		files.push(...codeFiles);
		const order: PushOrder = { repo, branch, message: `${base}: version ${x.chosen.version}${x.chosen.accept ? ", accepted" : ", not accepted"}\n\nWritten in FORUM.`, files };
		const bad = pushProblem(order);
		if (bad) throw new Error(bad);
		return { base, order, codeFiles, skipped: [...code.skipped, ...code.files.filter((f) => taken.has(f.path.toLowerCase())).map((f) => f.path)], version: x.chosen.version, accepted: !!x.chosen.accept, digest: pushDigest(order) };
	}

	async #githubPreview(id: string, blockId: string, pushId: string, o: { owner: string; repo: unknown; branch?: unknown; folder?: unknown }) {
		const s = await this.session(id);
		const now = Date.now();
		const prep = await this.#prepareGithubPush(s, blockId, o, now);
		const query: TreeQuery = { repo: prep.order.repo, branch: prep.order.branch, paths: prep.order.files.map((f) => f.path) };
		const tr = await askGithub(this.host, o.owner, "tree", { session: s.id, tree: await this.#githubUpload(s.id, query) });
		if (!tr.ok || !tr.target) throw new Error(tr.error ?? "GitHub could not check the repository");
		const over = new Set(tr.existingAt ?? []);
		const prev: GithubPreview = { session: s.id, pushId, blockId, owner: o.owner, digest: prep.digest, target: tr.target, ts: now };
		await this.host.write({ type: "GithubPreview", fields: prev as never }, null, PREVIEW_LEASE_MS, { unique: ["session", "pushId"] });
		const privateSource = await this.#hasPrivateGithubSource(s.id);
		return {
			preview: {
				repo: prep.order.repo, branch: prep.order.branch, digest: prep.digest, publicTarget: !tr.target.private, privateSource, treeTruncated: !!tr.treeTruncated,
				files: prep.order.files.map((f, i) => ({ path: f.path, bytes: Buffer.byteLength(f.text, "utf8"), ...(prep.codeFiles.includes(f) ? { code: true as const } : {}), ...(over.has(i) ? { overwrites: true as const } : {}) })),
				skipped: prep.skipped, version: prep.version, accepted: prep.accepted,
			},
		};
	}

	async #hasPrivateGithubSource(session: string): Promise<boolean> {
		return (await this.host.readAll({ type: "PlanSource", fields: { session } })).some((e) => e.fields.private === true);
	}

	async #githubCommit(id: string, blockId: string, pushId: string, o: { owner: string; by: string; repo: unknown; branch?: unknown; folder?: unknown; digest?: unknown; publish?: boolean }): Promise<{ push: GithubPush; again: boolean }> {
		const s = await this.session(id);
		const done = (await this.host.readAll({ type: "GithubPush", fields: { session: s.id, pushId } }, { limit: 1 }))[0]?.fields as unknown as GithubPush | undefined;
		if (done) {
			if (done.owner !== o.owner || done.blockId !== blockId) throw new Error("This push ID has already been used");
			return { push: done, again: true };
		}
		const key = { session: s.id, pushId };
		const intent = (await peek(this.host, { type: "GithubIntent", fields: key }))?.fields as unknown as GithubIntent | undefined;
		if (intent) {
			if (intent.receipt.owner !== o.owner || intent.receipt.blockId !== blockId || intent.digest !== o.digest) throw new Error("This push ID is bound to another export");
			return this.#finishGithubPush(s, o.owner, { blockId, pushId, digest: intent.digest, keep: this.#ttl, resume: true });
		}
		const prev = (await peek(this.host, { type: "GithubPreview", fields: { session: s.id, pushId } }))?.fields as unknown as GithubPreview | undefined;
		if (!prev || prev.owner !== o.owner || prev.blockId !== blockId || prev.digest !== o.digest) throw new Error("Confirm a current GitHub preview before pushing");
		const prep = await this.#prepareGithubPush(s, blockId, o, prev.ts);
		if (prev.digest !== prep.digest) throw new Error("The document or target changed since the preview; preview again before pushing");
		if (!prev.target.private && !o.publish) throw new Error("Confirm publication to a public GitHub repository");
		if (!this.#allow(s, "push", 10)) throw new Error("Too many pushes, slow down");
		const files = prep.order.files, fileBytes = files.reduce((n, f) => n + Buffer.byteLength(f.text, "utf8"), 0);
		const payload: PushPayload = { ...prep.order, target: prev.target, by: authorOf(o.by) };
		const upload = await this.#githubUpload(s.id, payload);
		return this.#finishGithubPush(s, o.owner, { ...upload, blockId, pushId, digest: prep.digest, bytes: fileBytes, keep: this.#ttl });
	}

	async #githubUpload(session: string, value: PushPayload | TreeQuery): Promise<GithubUpload> {
		const raw = Buffer.from(JSON.stringify(value), "utf8"), data = raw.toString("base64");
		const parts = Math.ceil(data.length / UPLOAD.part), uploadId = `gh-${randomBytes(12).toString("hex")}`;
		for (let part = 0; part < parts; part++) {
			await this.host.write({ type: "UploadPart", fields: { session, uploadId, part, data: data.slice(part * UPLOAD.part, (part + 1) * UPLOAD.part) } }, null, 600_000);
		}
		return { uploadId, parts, hash: createHash("sha256").update(raw).digest("hex") };
	}

	async #finishGithubPush(s: Session, owner: string, push: PushRef) {
		const r = await askGithub(this.host, owner, "push", { session: s.id, push });
		if (!r.ok) throw new Error(r.error ?? "GitHub did not take the push");
		const { pushId } = push;
		await takeAll(this.host, { type: "GithubPreview", fields: { session: s.id, pushId } }).catch(() => 0);
		const saved = (await this.host.readAll({ type: "GithubPush", fields: { session: s.id, pushId } }, { limit: 1 }))[0]?.fields as unknown as GithubPush | undefined;
		if (!saved) throw new Error("GitHub took the push, but its record was not found");
		this.push(s);
		return { push: saved, again: !!r.again };
	}

	/** One file written into the project folder through the room's agent under `saveId` (a retry is the save already
	 *  made), against the file version the last save of that path under `blockId` returned; a changed or removed file
	 *  comes back as the conflict with both texts. `mkdir`: a folder made first when it is not there. */
	async #writeFile(s: Session, o: { saveId: string; blockId: string; path: string; text: string; table: string; docVersion: number; by: string; saves: PlanSave[]; mkdir?: string }): Promise<{ save: PlanSave; again: boolean } | { conflict: ConflictAnswer & { text: string | null; mine: string } }> {
		const had = o.saves.find((x) => x.saveId === o.saveId);
		if (had) return { save: had, again: true };
		const link = (await readLink(this.host, s.id))!;
		// against the version this block's last save of that file returned; a file it never saved is written new
		const expected = o.saves.find((x) => x.path === o.path && x.workspace === link.project.workspace)?.fileVersion ?? 0;
		const key = { session: s.id, uploadId: o.saveId }, bytes = Buffer.from(o.text, "utf8"), data = bytes.toString("base64"), parts = Math.ceil(data.length / UPLOAD.part), ttl = 3600_000;
		while (await this.host.take({ type: "UploadPart", fields: key }, NO_WAIT)) { /* an attempt cut off */ }
		for (let part = 0; part < parts; part++) await this.host.write({ type: "UploadPart", fields: { ...key, part, data: data.slice(part * UPLOAD.part, (part + 1) * UPLOAD.part) } }, null, ttl);
		const res = await askFiles(this.host, { requestId: `save-${o.saveId}-${rid()}`, session: s.id, op: "save", saveId: o.saveId, blockId: o.blockId, table: o.table, docVersion: o.docVersion, path: o.path, expected, parts, hash: createHash("sha256").update(bytes).digest("hex"), bytes: bytes.length, by: o.by, ttl, keep: this.#ttl, ...(o.mkdir ? { mkdir: o.mkdir } : {}), ts: Date.now() }, filesWaitMs(), { refusals: true });
		this.push(s);
		if (res.ok) return { save: (await savesOf(this.host, s.id, o.blockId)).find((y) => y.saveId === o.saveId)!, again: false };
		if (!res.conflict) throw new Error(res.error ?? "spaces-files refused the save");
		let text: string | null = null;
		if (res.conflict.parts) {
			const got = (await this.host.readAll({ type: "PreviewPart", fields: { session: s.id, previewId: o.saveId } }, { limit: res.conflict.parts + 2 })).map((e) => e.fields as { part: number; data: string }).sort((a, b) => a.part - b.part);
			while (await this.host.take({ type: "PreviewPart", fields: { session: s.id, previewId: o.saveId } }, NO_WAIT)) { /* read: gone */ }
			if (got.length === res.conflict.parts) text = Buffer.from(got.map((p) => p.data).join(""), "base64").toString("utf8");
		}
		return { conflict: { ...res.conflict, text, mine: o.text } };
	}

	/** The script runs of a room (of one task with `blockId`), newest first; `python`: whether `client` may run Python now,
	 *  `pythonOff`: what keeps them from it. */
	async scripts(id: string, blockId?: string | null, client?: Client): Promise<{ runs: ScriptRun[]; on: boolean; python: boolean; pythonOff: PythonOff | null; limits: { ms: number; perItem: number; codeChars: number } }> {
		const s = await this.session(id), lim = scriptLimits(), off = await pythonOff(this.host, client);
		return { runs: (await scriptRunsOf(this.host, s.id, blockId || undefined)).slice(0, 100), on: await scriptsOn(this.host), python: !off, pythonOff: off, limits: { ms: lim.ms, perItem: lim.perItem, codeChars: lim.codeChars } };
	}

	/** A member runs a script on the page, on a task's sources (scripts.ts): the run is kept like a model's and is a
	 *  line in the room. `language`: JavaScript unless it names Python. `client` is set by the server, never from the
	 *  request body: whether they may run Python, and whom the run counts for. */
	async runScript(id: string, o: { blockId?: unknown; code?: unknown; language?: unknown; by: string; client?: Client }): Promise<{ run: ScriptRun }> {
		const s = await this.session(id), blockId = String(o.blockId ?? ""), code = typeof o.code === "string" ? o.code : "";
		if (!(await this.#tasks(s.id)).some((t) => t.blockId === blockId)) throw new Error("No such task in this room");
		const language = o.language === undefined || o.language === "js" ? "js" : o.language === "python" ? "python" : null;
		if (!language) throw new Error("A script is in JavaScript (js) or Python (python)");
		const bad = codeProblem(code) ?? (language === "python" ? await pythonProblem(this.host, o.client) : null);
		if (bad) throw new Error(bad);
		if (!this.#allow(s, "script", 20)) throw new Error("Too many scripts, slow down");
		const by = authorOf(o.by), requestId = `page-${rid()}${rid()}`;
		const { requestId: _r, session: _s, ts: _t, ...result } = await askScript(this.host, { session: s.id, blockId, code, by, requestId, language, ...(o.client ? { client: o.client } : {}) });
		const run: ScriptRun = { session: s.id, blockId, scriptId: scriptIdOf(requestId), code, language, result, by, ts: Date.now() };
		await this.host.write({ type: "ScriptRun", fields: run as never }, null, this.#ttl);
		await pruneScriptRuns(this.host, s.id).catch(() => 0);
		await systemLine(this.host, null, this.#ttl, s.id, `${by} ran script:${run.scriptId}: ${result.ok ? `it returned ${String(result.value).slice(0, 120)}` : `it failed: ${String(result.error).slice(0, 160)}`}`);
		this.push(s);
		return { run };
	}

	/** The room's register of sources (register.ts), each with the sections that cite it in the documents as they
	 *  stand (each task's chosen version), and the last save of `sources.md`. */
	async register(id: string): Promise<{ refs: Array<SourceRef & { cites: Cite[] }>; saved: PlanSave | null }> {
		const s = await this.session(id), tasks = await this.#tasks(s.id);
		let refs = await refsOf(this.host, s.id);
		const docs: Array<Parameters<typeof citesOf>[1][number] & { sections: Array<{ title: string; text: string; author: string; model: string }> }> = [];
		for (const [at, t] of tasks.entries()) {
			const chosen = await chosenOf(this.host, s.id, t.blockId, await this.#tableOf(s.id, t.blockId));
			const head = chosen && (await headOf(this.host, { session: s.id, blockId: t.blockId, table: chosen.table }, chosen.version));
			if (!head) continue;
			docs.push({ blockId: t.blockId, doc: `${t.name ?? (at === 0 ? "plan" : `document-${at + 1}`)}.md`, files: await sourceFiles(this.host, s.id, t.blockId), sections: (await fullDoc(this.host, head)).sections });
		}
		// an address a document cites becomes a proposed link: found by a search, or named from memory (register.ts)
		const links = citedLinks(refs, docs, await webResultsOf(this.host, s.id));
		if (links.length) { await proposeRefs(this.host, this.#ttl, s.id, "a model", links); refs = await refsOf(this.host, s.id); }
		const cites = citesOf(refs, docs);
		return { refs: refs.map((r) => ({ ...r, cites: cites.get(r.refId) ?? [] })), saved: (await savesOf(this.host, s.id, REGISTER_BLOCK))[0] ?? null };
	}

	/** The sources a block's document cites that the room has not accepted, for its export and its acceptance. */
	async #unaccepted(id: string, blockId: string): Promise<Unaccepted[]> {
		return (await this.register(id)).refs.filter((r) => r.state !== "accepted" && r.cites.some((c) => c.blockId === blockId)).map((r) => ({ title: r.title, state: r.state, ...(r.reason ? { reason: r.reason } : {}), sections: [...new Set(r.cites.filter((c) => c.blockId === blockId).map((c) => c.section))] }));
	}

	/** A source a person adds to the register by hand, or their word on one (accepted, declined with the reason). */
	async registerAct(id: string, b: Record<string, unknown>, by: string): Promise<{ ref: SourceRef; again?: boolean }> {
		const s = await this.session(id);
		if (!this.#allow(s, "register", 30)) throw new Error("Too many changes to the register, slow down");
		if (b.op === "add") {
			const got = await addRef(this.host, this.#ttl, s.id, { address: b.address, title: b.title, note: b.note, licence: b.licence, by });
			if (!got.again) { await systemLine(this.host, null, this.#ttl, s.id, `${by} added the source "${got.ref.title}" to the register: ${got.ref.address}`); this.push(s); }
			return got;
		}
		if (b.op !== "decide") throw new Error("op: add or decide");
		const got = await decideRef(this.host, this.#ttl, s.id, { refId: b.refId, state: b.state, reason: b.reason, licence: b.licence, by });
		if (got.changed) { await systemLine(this.host, null, this.#ttl, s.id, got.ref.state === "accepted" ? `${by} accepted the source "${got.ref.title}"` : got.ref.state === "declined" ? `${by} declined the source "${got.ref.title}": ${got.ref.reason}` : `${by} set the source "${got.ref.title}" back to proposed`); this.push(s); }
		return { ref: got.ref };
	}

	/** A person's note on a file of the room's workspace that has no text to read; the models get it with the file. */
	async noteFile(id: string, o: { path?: unknown; text?: unknown; by: string }): Promise<{ ok: true }> {
		const s = await this.session(id);
		if (!this.#allow(s, "note", 30)) throw new Error("Too many notes, slow down");
		await saveFileNote(this.host, this.#ttl, { session: s.id, path: String(o.path ?? ""), text: String(o.text ?? ""), by: o.by });
		this.push(s);
		return { ok: true };
	}

	/** The owner's work on the link: `check` (what the agent sees, and the folders named, if any), `link` (checked again,
	 *  then kept) and `unlink`. A line in the room says who linked or unlinked what. */
	async linkRoom(id: string, by: string, b: Record<string, unknown>): Promise<{ check?: CheckAnswer; link: RoomLink | null }> {
		const s = await this.session(id);
		if (b.action === "unlink") {
			const was = await readLink(this.host, s.id);
			await saveLink(this.host, s.id, null);
			if (was) { await systemLine(this.host, null, this.#ttl, s.id, `${by} unlinked the room from the workspace; tasks keep the copies they took`); this.push(s); }
			return { link: null };
		}
		if (b.action !== "check" && b.action !== "link") throw new Error("action: check, link or unlink");
		const info = await filesInfo(this.host);
		if (!info) throw new Error("No sources process is connected to spaces-files (FORUM_FILES_SOCKET)");
		const project = b.project ? checkFolder(b.project, "The project folder") : null;
		const read = b.read ? checkFolder(b.read, "The folder to read") : null;
		if (b.action === "link" && !project) throw new Error("Name the project folder");
		if (!this.#allow(s, "link", 10)) throw new Error("Too many checks, slow down");
		const { check } = await askFiles(this.host, { requestId: `check-${s.id}-${rid()}`, session: s.id, op: "check", read, project, ts: Date.now() }, sourceWaitMs());
		if (b.action === "check") return { check, link: await readLink(this.host, s.id) };
		const link: RoomLink = { session: s.id, tenant: info.tenant, agent: agentOf(s.id), read, project: project!, by, ts: Date.now() };
		await saveLink(this.host, s.id, link, this.#ttl);
		await systemLine(this.host, null, this.#ttl, s.id, `${by} linked the room to the workspace: ${read ? `reading ${folderName(read)}, ` : ""}project folder ${folderName(project!)}`);
		this.push(s);
		return { check, link };
	}

	/** Stops the room's run: whoever takes its ForumRun ends it, with its closing line, exactly once. */
	async stopRun(id: string): Promise<void> {
		const s = await this.session(id);
		const e = await readExisting(this.host, { type: "ForumRun", fields: { session: s.id } });
		const runId = (e?.fields as { runId?: string } | undefined)?.runId;
		if (runId) {
			const t = await this.host.createTransaction(30_000);
			try { await endRun(this.host, t.id, this.#ttl, s.id, runId, "stopped"); await this.host.commit(t.id); }
			catch (err) { await this.host.abort(t.id).catch(() => {}); throw err; }
		}
		this.push(s);
	}
}
