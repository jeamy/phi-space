// Read-only live dashboard over a phi-spaces host (docs/dashboard.en.md; design: docs/_attic/ui-mockups/).
// Phase 1 by decision: no mutation endpoint exists on the dashboard itself; the UI observes spaces, gauges, entries,
// transactions, waiters and the process meter. The optional space socket (`serve`) lets real clients produce the
// traffic the dashboard then shows; their identity comes from the trusted local boundary (file permissions of the
// unix socket), never from bytes a client sends — the same rule as socket.ts. Agents/mobiles have no data source
// in core, so the UI marks those panels as empty instead of inventing data.
//
// App sources: the spaces of the projects built on phi-spaces (codemode-chat, spaces-mmo, the help system's swarm shard)
// each run in their own process, which holds its store's owner lock. The dashboard reaches them only as a remote client of
// their socket and only with calls that leave nothing behind (`stats`, `readAll` pages): no read/take, so no request
// claims and no holds. Each poll is one call per app; a missing socket is an "offline" app, not an error.
//
// Live updates use Server-Sent Events, not a websocket: the stream is one-directional (server to browser), and
// `EventSource` reconnects by itself. On reconnect the browser re-baselines from the snapshot endpoints, so no
// event replay is needed and no update can be lost silently.
import http, { type IncomingMessage, type ServerResponse } from "node:http";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
import { dirname, extname, join, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { BACKGROUND_CONTEXT } from "./context.ts";
import { openSqliteHost } from "./store/sqlite.ts";
import { HISTORY_KEEP_MS, StatsHistory, thin, type HistoryPoint } from "./dashboard-history.ts";
import type { Context } from "./context.ts";
import type { SpaceHost } from "./client.ts";
import { meter as processMeter, type Meter, type MeterSnapshot } from "./meter.ts";
import { NamedSpace, Registry, UnknownSpaceError, listSpaces, snapshotSpace, spaceDoc, type RegistryState, type SpaceInfo } from "./spaces.ts";
import { Space } from "./doc.ts";
import { GateIdentity } from "./gate.ts";
import { DEFAULT_POLICY, SpaceService, type Connection } from "./service.ts";
import { serveSpace, type SpaceServer } from "./socket.ts";
import { connectSpace } from "./space-client.ts";
import { RemoteSpace, type ServiceProcess } from "./remote.ts";
import * as core from "./core.ts";

const MIME: Record<string, string> = { ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png" };

/** A space served by another process. `addresses` (`unix:/path` or `tcp:host:port`, parseTarget) are tried in order
 *  until one answers; the one that answered is tried first next time. `space` names a space of that service by id or
 *  alias (omitted: its default space); `*` takes every space the service lists (`spaces`), each with its stats.
 *  `figures` shows a single space's figures only and never reads its entries (a space whose entries are private, the
 *  forum's rooms: the page is public); an app of every space is figures only anyway. */

/** The fields of an entry as the dashboard shows them: an entry that marks itself `hidden: true` (a secret of its app,
 *  e.g. the hidden part of an uploaded dataset in the codemode chat) shows only that mark. */
export const shownFields = (f: unknown): unknown => (f && typeof f === "object" && (f as Record<string, unknown>).hidden === true ? { hidden: true } : f);

export type AppSource = { id: string; label: string; addresses: string[]; space?: string; figures?: true };

/** The space of an app that takes every space its service lists (`spaces`), each with its stats. */
const ALL_SPACES = "*";

/** `id[@space]=address[|address…]` entries, comma separated (DASHBOARD_APPS, `--app`); an id of `known` (the configured
 *  apps, `loadApps`) keeps its label and `figures`, and its space unless one is given. */
export function parseApps(spec: string, known: readonly AppSource[] = []): AppSource[] {
	return spec.split(",").map((part) => part.trim()).filter(Boolean).map((part) => {
		const m = /^([^=@\s]+)(?:@([^=\s]+))?=(.+)$/.exec(part);
		if (!m) throw new Error(`an app is id[@space]=address[|address…], not ${part}`);
		const addresses = m[3]!.split("|").map((a) => a.trim()).filter(Boolean);
		if (!addresses.length) throw new Error(`app ${m[1]} has no address`);
		const k = known.find((d) => d.id === m[1]);
		const space = m[2] ?? k?.space;
		return { id: m[1]!, label: k?.label ?? m[1]!, addresses, ...(space ? { space } : {}), ...(k?.figures ? { figures: true as const } : {}) };
	});
}

/** The configured apps of a file (`{ "apps": [{ id, label, addresses, space?, figures? }] }`; `space` "*" takes every
 *  space its service lists, `figures: true` keeps the entries closed). The dashboard knows no app of its own: the repository keeps its list in `dashboard.apps.json`
 *  (DASHBOARD_APPS_FILE names another). A missing file is no apps. */
export function loadApps(file: string): AppSource[] {
	if (!existsSync(file)) return [];
	let doc: unknown;
	try { doc = JSON.parse(readFileSync(file, "utf8")); } catch (e) { throw new Error(`${file}: ${(e as Error).message}`); }
	const apps = (doc as { apps?: unknown })?.apps;
	if (!Array.isArray(apps)) throw new Error(`${file}: no "apps" list`);
	const seen = new Set<string>();
	return apps.map((a, i) => {
		const { id, label, addresses, space, figures } = (a ?? {}) as Record<string, unknown>;
		const where = `${file}: apps[${i}]`;
		if (typeof id !== "string" || !/^[^=@\s,]+$/.test(id)) throw new Error(`${where}: id is a name without = @ , or space`);
		if (seen.has(id)) throw new Error(`${where}: id ${id} twice`);
		seen.add(id);
		if (typeof label !== "string" || !label) throw new Error(`${where}: label is a text`);
		if (!Array.isArray(addresses) || !addresses.length || !addresses.every((x) => typeof x === "string" && x.trim())) throw new Error(`${where}: addresses is a list of addresses`);
		if (space !== undefined && (typeof space !== "string" || !space)) throw new Error(`${where}: space is a space id or alias, or *`);
		if (figures !== undefined && typeof figures !== "boolean") throw new Error(`${where}: figures is true or false`);
		return { id, label, addresses: addresses.map((x: string) => x.trim()), ...(space ? { space } : {}), ...(figures ? { figures: true as const } : {}) };
	});
}

const APP_HISTORY = 90;
/** An app source of every space its service lists; polled every APP_ALL_EVERY-th round (one stats call per space). */
const APP_ALL_EVERY = 5;
/** A poll may cost an app's space at most 1/APP_COST_SHARE of a core: `stats` measures the whole document, which on a
 *  big space takes a few hundred ms, so such an app is read again only APP_COST_SHARE times its last poll's time later. */
const APP_COST_SHARE = 50;
/** At most this many spaces of one app are read per poll, the newest first. */
const APP_MAX_SPACES = 100;
/** Aliases `prefix-<id>` with at least this many of one prefix fold into one row (a chat's sessions). */
const APP_GROUP_MIN = 3;
/** How far the dashboard pages into an app's entries (by position, oldest first). */
const APP_PAGE_CEILING = 2000;

type AppState = AppSource & {
	/** The address in use (or tried last). */
	address: string;
	online: boolean;
	error: string | null;
	alias: string | null;
	spaceId: string | null;
	/** Summed over its spaces for an app of every space. */
	stats: core.SpaceStats | null;
	/** An app of every space: each space (or folded group) with its stats, most entries first. */
	spaces?: AppSpace[];
	/** Visible entries per poll, oldest first (sparkline). */
	history: number[];
	/** Commits per minute between two polls, oldest first: the space's revision read with its stats. */
	activity: number[];
	/** Change of the visible entries per minute between the last two polls. */
	entriesPerMin: number;
	/** The live curves, oldest first (APP_SERIES points): sent whole with the app list, one point with each poll. */
	series?: AppPoint[];
	checkedAt: number;
};

export type AppSpace = { alias: string; spaces: number; stats: core.SpaceStats };
/** One poll of an app: when, how long its stats call took, the serving process's CPU share (from the CPU time it
 *  reports, null without two reports) and memory, the space's entries (and messages), bytes and commits per minute. */
export type AppPoint = { at: number; ms: number; cpu: number | null; rssMb: number | null; heapMb: number | null; entries: number; msg: number; claimsMb: number; totalMb: number; commitsMin: number | null };
/** How many polls the live curves keep (15 minutes at the default 2 s). */
const APP_SERIES = 450;
/** At most this many points per curve of the history endpoint. */
const HISTORY_POINTS = 720;
const mb = (b: number | undefined) => Math.round(((b ?? 0) / 1e6) * 10) / 10;

/** The sum of several spaces' stats (counts, types, bytes). */
function sumStats(all: readonly core.SpaceStats[]): core.SpaceStats {
	const r: core.SpaceStats = { entries: 0, byType: {}, locked: 0, uncommitted: 0, expired: 0, txns: 0, waiters: 0, registrations: 0, outbox: 0, returned: 0, bytes: { entries: 0, outbox: 0, claims: 0, waiters: 0, registrations: 0, txns: 0, total: 0 } };
	for (const st of all) {
		for (const k of ["entries", "locked", "uncommitted", "expired", "txns", "waiters", "registrations", "outbox", "returned"] as const) r[k] += st[k] ?? 0;
		for (const [t, n] of Object.entries(st.byType)) r.byType[t] = (r.byType[t] ?? 0) + n;
		for (const k of Object.keys(r.bytes!) as (keyof NonNullable<core.SpaceStats["bytes"]>)[]) r.bytes![k] += st.bytes?.[k] ?? 0;
	}
	return r;
}

/** Spaces `prefix-<id>` fold into `prefix-*` when APP_GROUP_MIN or more share the prefix; most entries first. */
export function groupSpaces(list: readonly { alias: string; stats: core.SpaceStats }[]): AppSpace[] {
	const prefix = (alias: string) => { const i = alias.lastIndexOf("-"); return i > 0 ? alias.slice(0, i + 1) : null; };
	const counts = new Map<string, number>();
	for (const x of list) { const p = prefix(x.alias); if (p) counts.set(p, (counts.get(p) ?? 0) + 1); }
	const rows = new Map<string, { alias: string; members: core.SpaceStats[] }>();
	for (const x of list) {
		const p = prefix(x.alias);
		const key = p && (counts.get(p) ?? 0) >= APP_GROUP_MIN ? `${p}*` : x.alias;
		const row = rows.get(key) ?? rows.set(key, { alias: key, members: [] }).get(key)!;
		row.members.push(x.stats);
	}
	return [...rows.values()].map((r) => ({ alias: r.alias, spaces: r.members.length, stats: r.members.length === 1 ? r.members[0]! : sumStats(r.members) }))
		.sort((a, b) => b.stats.entries - a.stats.entries || a.alias.localeCompare(b.alias));
}

export type DashboardOptions = {
	host: SpaceHost;
	ctx: Context;
	meter?: Meter;
	/** Bind address; the default only listens on loopback. */
	bind?: string;
	port?: number;
	/** Directory with index.html/app.js; defaults to the `src/dashboard/` shipped next to this file. */
	publicDir?: string;
	/** Serve the space service on this unix socket so local clients can produce live traffic. */
	serve?: { socket: string } | null;
	now?: () => number;
	/** SSE batching: how long wakeups are collected before one push (default 200 ms). */
	flushMs?: number;
	/** Cadence of the metrics push (default 2000 ms). */
	metricsMs?: number;
	/** Spaces of other processes to show (default: none; the standalone start uses the configured apps, `loadApps`). */
	apps?: AppSource[];
	/** Cadence of the app polls (default 2000 ms). */
	appPollMs?: number;
	/** The week of per-minute statistics goes to this file too (one JSON line per minute and app); without it, memory only. */
	historyFile?: string | null;
	/** Page views to an Umami instance: its address (script.js below it) and the website id; without it, no tracking. */
	umami?: { url: string; websiteId: string } | null;
};

export type Dashboard = {
	url: string;
	socketPath: string | null;
	connections(): number;
	close(): Promise<void>;
};

/** Every registered space with its current gauges. */
async function spaceDigest(host: SpaceHost, ctx: Context, now: () => number): Promise<Array<SpaceInfo & { stats: core.SpaceStats | null }>> {
	const infos = await listSpaces(host, ctx);
	return await Promise.all(infos.map(async (i) => {
		const s = await snapshotSpace(host, i.spaceId, ctx);
		return { ...i, stats: s ? core.stats(s, now()) : null };
	}));
}

const STRICT_CSP = "default-src 'self'; style-src 'self' 'unsafe-inline'";

const send = (res: ServerResponse, status: number, body: unknown, type = "application/json; charset=utf-8", csp = STRICT_CSP): void => {
	const text = typeof body === "string" ? body : JSON.stringify(body);
	// no-cache: a proxy in front (Cloudflare on spaces-stats) would otherwise keep the page's scripts for hours after a deploy
	res.writeHead(status, { "content-type": type, "cache-control": "no-cache", "content-security-policy": csp });
	res.end(text);
};

/** Read-only HTTP+SSE view of one host. Everything here is a projection of listSpaces/snapshotSpace/core.stats/Meter. */
export async function startDashboard(o: DashboardOptions): Promise<Dashboard> {
	const ctx = o.ctx;
	// Umami: the pages load its script and send to the same origin, so only that origin is added to the page's CSP
	const umami = o.umami ? (() => {
		const origin = new URL(o.umami.url).origin;
		const esc = (v: string) => v.replace(/[^\w.:/-]/g, "");
		return {
			tag: `<script defer src="${esc(origin)}/script.js" data-website-id="${esc(o.umami.websiteId)}"></script>`,
			csp: `${STRICT_CSP}; script-src 'self' ${origin}; connect-src 'self' ${origin}`,
		};
	})() : null;
	const now = o.now ?? Date.now;
	const meter = o.meter ?? processMeter;
	const bind = o.bind ?? "127.0.0.1";
	const port = o.port ?? 0;
	const flushMs = o.flushMs ?? 200;
	const metricsMs = o.metricsMs ?? 2000;
	const publicDir = resolve(o.publicDir ?? join(fileURLToPath(import.meta.url), "..", "dashboard"));
	const startedAt = now();

	// Register the default space so a fresh store is not an empty screen; `spaceDoc` (not a bare Registry touch)
	// creates the registry entry and the default space document in one commit.
	await o.host.commit(async (tx) => { await spaceDoc(tx, undefined, now()); }, ctx);

	// ---- live feed: one broadcaster for all SSE clients; watches wake it, one flush collects the woken spaces.
	const sse = new Set<ServerResponse>();
	let registry: RegistryState | undefined = await o.host.snapshot(Registry, ctx);
	const dirty = new Set<string>();
	let registryDirty = true;
	let flushTimer: NodeJS.Timeout | undefined;
	const push = (res: ServerResponse, event: unknown): void => { res.write(`data: ${JSON.stringify(event)}\n\n`); };
	const flush = async (): Promise<void> => {
		flushTimer = undefined;
		const woken = [...dirty];
		dirty.clear();
		if (sse.size === 0) return;
		const events: unknown[] = [];
		if (registryDirty) { registryDirty = false; events.push({ type: "spaces", spaces: await spaceDigest(o.host, ctx, now) }); }
		for (const id of woken) {
			const s = await snapshotSpace(o.host, id, ctx);
			events.push({ type: "space", spaceId: id, stats: s ? core.stats(s, now()) : null });
		}
		for (const res of sse) for (const e of events) push(res, e);
	};
	const schedule = (): void => { flushTimer ??= setTimeout(() => { void flush(); }, flushMs); };

	type Watch = { start(listener: (...args: never[]) => void | Promise<void>): unknown; stop(): unknown };
	const watches = new Map<string, Watch | undefined>();
	const registryWatch = await o.host.watchDoc(Registry, ctx) as Watch | undefined;
	registryWatch?.start(() => { registryDirty = true; void syncWatches(); schedule(); });
	const syncWatches = async (): Promise<void> => {
		registry = await o.host.snapshot(Registry, ctx);
		for (const i of await listSpaces(o.host, ctx)) {
			if (watches.has(i.spaceId)) continue;
			const w = (i.spaceId === registry?.defaultSpaceId
				? await o.host.watchDoc(Space, ctx)
				: await o.host.watchDoc(NamedSpace, i.spaceId, ctx)) as Watch | undefined;
			w?.start(() => { dirty.add(i.spaceId); schedule(); });
			watches.set(i.spaceId, w);
			dirty.add(i.spaceId); // a space that appeared while running gets its state pushed once, even if its wake was missed
		}
	};
	await syncWatches();
	const heartbeat = setInterval(() => { for (const res of sse) res.write(": hb\n\n"); }, 15_000);
	const metricsPush = setInterval(() => { if (sse.size === 0) return; const m: MeterSnapshot = meter.snapshot(10); for (const res of sse) push(res, { type: "metrics", ...m, uptimeMs: now() - startedAt, connections: spaceServer?.connections() ?? 0 }); }, metricsMs);

	// ---- optional space socket: the only way traffic appears; whoever may open the socket file is a local admin.
	let spaceServer: SpaceServer | undefined;
	if (o.serve) {
		const service = new SpaceService({ host: o.host, ctx, identity: new GateIdentity(), policy: DEFAULT_POLICY, now });
		const local: Connection = { peerId: "local", credentials: { roles: ["admin"] } };
		spaceServer = await serveSpace(service, { listen: { path: o.serve.socket }, connection: () => ({ ...local }) });
	}

	// ---- app sources: one connection per app, one `stats` call per poll; a failed call drops the connection
	type AppEntry = AppState & { conn: ReturnType<typeof connectSpace> | null; last: { rev: number; streamId: string; entries: number; at: number } | null;
		/** An app of every space: one RemoteSpace per space on the same connection, and the revision each was read at. */
		views: Map<string, RemoteSpace>; revs: Map<string, { rev: number; streamId: string }>; round: number;
		points: AppPoint[]; proc: ServiceProcess | null;
		/** What its last poll took (all its calls), ms: the next waits APP_COST_SHARE times as long. */
		spentMs: number };
	const apps = new Map<string, AppEntry>();
	const history = new StatsHistory({ file: o.historyFile ?? null, now });
	for (const a of o.apps ?? []) apps.set(a.id, { ...a, addresses: [...a.addresses], address: a.addresses[0]!, online: false, error: null, alias: null, spaceId: null, stats: null, history: [], activity: [], entriesPerMin: 0, checkedAt: 0, conn: null, last: null, views: new Map(), revs: new Map(), round: 0, points: [], proc: null, spentMs: 0 });
	const appView = (a: AppEntry, full = true): AppState => ({ ...(full ? { series: a.points } : {}), id: a.id, label: a.label, addresses: a.addresses, ...(a.space ? { space: a.space } : {}), ...(a.figures ? { figures: true as const } : {}), address: a.address, online: a.online, error: a.error, alias: a.alias, spaceId: a.spaceId, stats: a.stats, ...(a.spaces ? { spaces: a.spaces } : {}), history: a.history, activity: a.activity, entriesPerMin: a.entriesPerMin, checkedAt: a.checkedAt });
	const appList = (): AppState[] => [...apps.values()].map((a) => appView(a));
	const connectApp = async (a: AppEntry) => {
		if (!a.conn) {
			// the address that answered last first, then the others in their order
			const order = [a.address, ...a.addresses.filter((x) => x !== a.address)];
			const errors: string[] = [];
			for (const address of order) {
				const conn = connectSpace(address, { callTimeoutMs: 5_000, connectTimeoutMs: 1_000, attempts: 1, ...(a.space && a.space !== ALL_SPACES ? { space: a.space } : {}) });
				try {
					const hello = await conn.space.info();
					a.conn = conn;
					a.address = address;
					a.alias = hello.alias;
					a.spaceId = hello.spaceId;
					break;
				} catch (e) {
					conn.close();
					errors.push(`${address}: ${e instanceof Error ? e.message : String(e)}`);
				}
			}
			if (!a.conn) { a.address = a.addresses[0]!; throw new Error(errors.join("; ")); }
		}
		return a.conn.space;
	};
	const dropApp = (a: AppEntry, e: unknown) => {
		a.conn?.close();
		a.conn = null;
		a.views.clear();
		a.online = false;
		a.error = e instanceof Error ? e.message : String(e);
	};
	/** Every space of the app's service: stats per space, summed; commits are counted per space (its own stream). */
	const statsOfAll = async (a: AppEntry): Promise<{ stats: core.SpaceStats; commits: number | null; process?: ServiceProcess }> => {
		const service = await connectApp(a);
		const listed = (await service.spaces()).sort((x, y) => y.createdAt - x.createdAt).slice(0, APP_MAX_SPACES);
		const read = await Promise.all(listed.map(async (s) => {
			let view = a.views.get(s.spaceId);
			if (!view) a.views.set(s.spaceId, view = new RemoteSpace(a.conn!.transport, { space: s.spaceId, callTimeoutMs: 5_000, attempts: 1 }));
			try { return { ...s, ...(await view.statsWithRevision()) }; }
			catch (e) { if (e instanceof UnknownSpaceError || /unknown space/i.test(String(e))) return null; throw e; } // deleted meanwhile
		}));
		const live = read.filter((x) => x !== null);
		let commits: number | null = a.revs.size > 0 ? 0 : null;
		const revs = new Map<string, { rev: number; streamId: string }>();
		for (const x of live) {
			const before = a.revs.get(x.spaceId);
			if (commits !== null && before && before.streamId === x.streamId && x.rev >= before.rev) commits += x.rev - before.rev;
			revs.set(x.spaceId, { rev: x.rev, streamId: x.streamId });
		}
		a.revs = revs;
		for (const id of a.views.keys()) if (!revs.has(id)) a.views.delete(id);
		a.spaces = groupSpaces(live.map((x) => ({ alias: x.alias, stats: x.stats })));
		const proc = live.find((x) => x.process)?.process;
		return { stats: sumStats(live.map((x) => x.stats)), commits, ...(proc ? { process: proc } : {}) };
	};
	let polling = false;
	const pollApps = async (): Promise<void> => {
		if (polling || apps.size === 0) return;
		polling = true;
		try {
			const changed: AppState[] = [];
			await Promise.all([...apps.values()].map(async (a) => {
				const all = a.space === ALL_SPACES;
				// an app of every space costs its service a stats call per space: it is read every few rounds only
				if (all && a.round++ % APP_ALL_EVERY !== 0 && a.online) return;
				if (a.online && now() - a.checkedAt < a.spentMs * APP_COST_SHARE) return;
				let point: AppPoint | undefined;
				try {
					let st: core.SpaceStats, rev: number, streamId: string, proc: ServiceProcess | undefined, calls = 1;
					const t0 = performance.now();
					if (all) {
						const r = await statsOfAll(a);
						st = r.stats; proc = r.process; calls = Math.max(1, a.revs.size);
						// the commits since the poll before, counted per space, carried on as one running revision
						rev = (a.last?.rev ?? 0) + (r.commits ?? 0);
						streamId = r.commits === null ? `restart:${now()}` : a.last?.streamId ?? "all";
					} else ({ stats: st, rev, streamId, process: proc } = await (await connectApp(a)).statsWithRevision());
					a.spentMs = performance.now() - t0;
					const ms = Math.round((a.spentMs / calls) * 10) / 10;
					const t = now();
					// commits and entry change per minute since the poll before; a new stream (the space restarted) starts over
					const prev = a.last && a.last.streamId === streamId && rev >= a.last.rev ? a.last : null;
					const minutes = prev ? Math.max(t - prev.at, 1) / 60_000 : 0;
					if (prev) {
						a.activity.push(Math.round(((rev - prev.rev) / minutes) * 10) / 10);
						if (a.activity.length > APP_HISTORY) a.activity.shift();
						a.entriesPerMin = Math.round(((st.entries - prev.entries) / minutes) * 10) / 10;
					}
					a.last = { rev, streamId, entries: st.entries, at: t };
					a.stats = st;
					a.online = true;
					a.error = null;
					a.history.push(st.entries);
					if (a.history.length > APP_HISTORY) a.history.shift();
					// the CPU share between two reports of the serving process (its own clock); a restart starts over
					const before = a.proc;
					const cpu = proc && before && proc.at > before.at && proc.cpuMs >= before.cpuMs ? Math.round(((proc.cpuMs - before.cpuMs) / (proc.at - before.at)) * 1000) / 10 : null;
					a.proc = proc ?? null;
					point = { at: t, ms, cpu, rssMb: proc ? mb(proc.rssBytes) : null, heapMb: proc ? mb(proc.heapBytes) : null, entries: st.entries, msg: st.byType.Msg ?? 0, claimsMb: mb(st.bytes?.claims), totalMb: mb(st.bytes?.total), commitsMin: prev ? a.activity.at(-1) ?? null : null };
					a.points.push(point);
					if (a.points.length > APP_SERIES) a.points.shift();
					history.add(a.id, point);
				} catch (e) { dropApp(a, e); a.last = null; a.revs.clear(); a.spaces = undefined; a.proc = null; }
				a.checkedAt = now();
				// every poll goes out (the activity curve moves on while a space is quiet); the page refetches entries
				// only when the stats changed
				changed.push({ ...appView(a, false), ...(point ? { point } : {}) } as AppState);
			}));
			if (changed.length > 0) for (const res of sse) push(res, { type: "apps", apps: changed });
		} finally { polling = false; }
	};
	await pollApps();
	const appTimer = apps.size > 0 ? setInterval(() => { void pollApps(); }, o.appPollMs ?? 2000) : undefined;

	// the shared palettes (a copy of the projects' client/lib/palettes.ts), served as plain JavaScript
	const palettesJs = stripTypeScriptTypes(await readFile(join(publicDir, "palettes.ts"), "utf-8"));
	// The page's files are named with the hash of their contents at start (`?v=`): Cloudflare in front of spaces-stats
	// sets four hours on every .js whatever the origin says, so a deploy reaches the browser only under a new URL.
	const version = createHash("sha256").update(readdirSync(publicDir).sort().map((f) => f + "\0" + readFileSync(join(publicDir, f), "utf-8")).join("\0")).digest("hex").slice(0, 12);
	const versioned = (text: string, ext: string): string =>
		ext === ".html" ? text.replace(/\b(src|href)="(\/[\w-]+\.(?:js|css))"/g, `$1="$2?v=${version}"`)
		: ext === ".js" ? text.replace(/\b(from|import)(\s+)(["'])(\.\/[\w-]+\.js)\3/g, `$1$2$3$4?v=${version}$3`)
		: text;

	const resolveSpace = async (name: string): Promise<SpaceInfo | undefined> =>
		(await listSpaces(o.host, ctx)).find((i) => i.spaceId === name || i.alias === name);

	const handle = async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
		const url = new URL(req.url ?? "/", "http://dashboard.local");
		const path = url.pathname;
		if (req.method !== "GET") return send(res, 405, { error: "read-only: GET only" });
		if (path === "/palettes.js") return send(res, 200, versioned(palettesJs, ".js"), MIME[".js"]);
		// static UI
		if (!path.startsWith("/api/")) {
			const name = path === "/" ? "index.html" : path.slice(1);
			const file = resolve(publicDir, name);
			if (!file.startsWith(publicDir + sep) || !MIME[extname(file)]) return send(res, 403, { error: "refused" });
			try {
				const text = versioned(await readFile(file, "utf-8"), extname(file));
				if (umami && extname(file) === ".html") return send(res, 200, text.replace("</head>", `${umami.tag}</head>`), MIME[".html"], umami.csp);
				return send(res, 200, text, MIME[extname(file)]);
			}
			catch { return send(res, 404, { error: "not found" }); }
		}
		if (path === "/api/spaces") return send(res, 200, { now: now(), spaces: await spaceDigest(o.host, ctx, now) });
		if (path === "/api/metrics") return send(res, 200, { ...meter.snapshot(10), uptimeMs: now() - startedAt, connections: spaceServer?.connections() ?? 0 });
		if (path === "/api/live") {
			res.writeHead(200, { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-cache", connection: "keep-alive", "x-accel-buffering": "no" });
			res.write("retry: 3000\n\n");
			sse.add(res);
			push(res, { type: "hello", spaces: await spaceDigest(o.host, ctx, now), apps: appList(), uptimeMs: now() - startedAt, connections: spaceServer?.connections() ?? 0 });
			req.on("close", () => { sse.delete(res); });
			return;
		}
		if (path === "/api/apps") return send(res, 200, { now: now(), apps: appList() });
		const appHistory = /^\/api\/apps\/([^/]+)\/history$/.exec(path);
		if (appHistory) {
			const a = apps.get(decodeURIComponent(appHistory[1]!));
			if (!a) return send(res, 404, { error: "unknown app" });
			const range = Math.min(HISTORY_KEEP_MS, Math.max(60_000, Number(url.searchParams.get("range")) || 15 * 60_000));
			// the polls themselves where they reach back (APP_SERIES), the minutes before them
			const since = now() - range;
			const fine = (a.points as unknown as HistoryPoint[]).filter((p) => p.at >= since);
			const first = fine[0]?.at ?? Infinity;
			const points = thin([...history.minutes(a.id, range).filter((p) => p.at < first), ...fine], HISTORY_POINTS);
			return send(res, 200, { now: now(), range, points });
		}
		const appEntries = /^\/api\/apps\/([^/]+)\/entries$/.exec(path);
		if (appEntries) {
			const a = apps.get(decodeURIComponent(appEntries[1]!));
			if (!a) return send(res, 404, { error: "unknown app" });
			// an app of every space shows its figures only (the help hub's service allows no reads), so does one marked figures
			if (a.space === ALL_SPACES || a.figures) return send(res, 403, { error: "Einträge nicht freigegeben", app: appView(a, false) });
			const type = url.searchParams.get("type");
			const limit = Math.min(200, Math.max(1, Number.parseInt(url.searchParams.get("limit") ?? "50", 10) || 50));
			const after = Math.min(APP_PAGE_CEILING, Math.max(0, Number.parseInt(url.searchParams.get("after") ?? "0", 10) || 0));
			try {
				// Oldest first, as the space lists them. One read of the first `after + limit + 1` entries, cut here: the
				// space's own snapshot pages would keep a snapshot in the app's cache (and count against its maxSnapshots)
				// for every page turned in the dashboard. The ceiling keeps that one read small.
				const p = await (await connectApp(a)).readPage(type ? { type } : null, { limit: after + limit + 1 });
				const items = p.items.slice(after, after + limit);
				const more = p.next !== null || p.items.length > after + limit;
				return send(res, 200, { app: appView(a, false), after, next: more && after + limit <= APP_PAGE_CEILING ? after + limit : null, entries: items.map((e) => ({ id: e.id, type: e.type, types: e.types, fields: shownFields(e.fields), owner: e.owner })) });
			} catch (e) {
				// a service that allows no reads is still online
				if (/not allowed|PermissionDenied/.test(String(e))) return send(res, 403, { error: "Einträge nicht freigegeben", app: appView(a, false) });
				dropApp(a, e);
				return send(res, 502, { error: a.error, app: appView(a, false) });
			}
		}
		const detail = /^\/api\/spaces\/([^/]+)$/.exec(path);
		if (detail) {
			const info = await resolveSpace(decodeURIComponent(detail[1]!));
			if (!info) return send(res, 404, { error: "unknown space" });
			const s = await snapshotSpace(o.host, info.spaceId, ctx);
			if (!s) return send(res, 404, { error: "space has no state" });
			const t = now();
			return send(res, 200, {
				info,
				stats: core.stats(s, t),
				txns: Object.values(s.txns).filter((x) => x.expires > t).map((x) => ({ id: x.id, expires: x.expires, owner: x.owner, reserved: x.reserved ?? null })),
				waiters: s.waiters.filter((w) => w.deadline > t || w.deadline === core.FOREVER).map((w) => ({ id: w.id, template: w.template, take: w.take, target: w.target, deadline: w.deadline })),
			});
		}
		const entries = /^\/api\/spaces\/([^/]+)\/entries$/.exec(path);
		if (entries) {
			const info = await resolveSpace(decodeURIComponent(entries[1]!));
			if (!info) return send(res, 404, { error: "unknown space" });
			const s = await snapshotSpace(o.host, info.spaceId, ctx);
			if (!s) return send(res, 404, { error: "space has no state" });
			const after = Math.max(0, Number.parseInt(url.searchParams.get("after") ?? "0", 10) || 0);
			const limit = Math.min(500, Math.max(1, Number.parseInt(url.searchParams.get("limit") ?? "100", 10) || 100));
			const newest = [...s.entries].reverse(); // the table shows newest first; `after` is a cursor into that order
			return send(res, 200, {
				total: s.entries.length,
				after,
				next: after + limit < newest.length ? after + limit : null,
				entries: newest.slice(after, after + limit).map((e) => ({ id: e.id, type: e.type, types: e.types, fields: shownFields(e.fields), expires: e.expires, takenBy: e.takenBy, writtenUnder: e.writtenUnder, owner: e.owner })),
			});
		}
		return send(res, 404, { error: "not found" });
	};

	const server = http.createServer((req, res) => { void handle(req, res).catch((e) => send(res, 500, { error: e instanceof Error ? e.message : String(e) })); });
	await new Promise<void>((r, j) => { server.once("error", j); server.listen(port, bind, () => r()); });
	const address = server.address();
	const actualPort = typeof address === "object" && address ? address.port : port;

	return {
		url: `http://${bind}:${actualPort}`,
		socketPath: o.serve?.socket ?? null,
		connections: () => spaceServer?.connections() ?? 0,
		close: async () => {
			clearInterval(heartbeat);
			clearInterval(metricsPush);
			if (appTimer) clearInterval(appTimer);
			for (const a of apps.values()) a.conn?.close();
			if (flushTimer) clearTimeout(flushTimer);
			for (const w of watches.values()) await w?.stop();
			await registryWatch?.stop();
			for (const res of sse) res.destroy();
			sse.clear();
			await new Promise<void>((r) => server.close(() => r()));
			await spaceServer?.close();
		},
	};
}

// ---- standalone start: `npm run dashboard -- --dir <dir>` or `--sqlite <file>` (docs/dashboard.en.md).

const usage = `phi-spaces dashboard (read-only Phase 1)
  --dir <path>      open the store in a directory (<path>/store.sqlite, created if absent)
  --sqlite <file>   open a store file (exactly one of --dir/--sqlite is required)
  --port <n>        HTTP port (default 8787)
  --bind <addr>     bind address (default 127.0.0.1; loopback only by design)
  --socket <path>   unix socket for the space service (default: <store>/space.sock)
  --no-socket       do not serve the space service; the dashboard then shows a quiet store
  --app id[@space]=address[|address…]
                    show the space of another process (repeatable; replaces the configured apps and DASHBOARD_APPS);
                    the addresses are tried in turn; @space picks a named space of that service (default: its default
                    space, or the configured one of that id), @* every space it lists (stats only)
  --no-apps         show no app spaces

Environment (also read from the repository's .env; set values win): DASHBOARD_APPS (as --app, comma separated),
DASHBOARD_APPS_FILE (the configured apps with their labels; default: the repository's dashboard.apps.json, none when
it is missing), DASHBOARD_PORT, DASHBOARD_BIND, DASHBOARD_DIR, DASHBOARD_SQLITE (defaults of the flags above);
DASHBOARD_UMAMI_URL and DASHBOARD_UMAMI_WEBSITE_ID: page views to that Umami instance (both needed, default: none).`;

/** Reads the repository's .env like the projects' server/env.ts: values already in the environment win. */
function loadDotEnv(file: string): void {
	if (!existsSync(file)) return;
	for (const raw of readFileSync(file, "utf8").split(/\r?\n/)) {
		const line = raw.trim();
		if (!line || line.startsWith("#")) continue;
		const eq = line.indexOf("=");
		if (eq <= 0) continue;
		const key = line.slice(0, eq).trim();
		const val = line.slice(eq + 1).replace(/\s+#.*$/, "").trim().replace(/^["']|["']$/g, "");
		if (process.env[key] === undefined) process.env[key] = val;
	}
}

async function main(argv: string[]): Promise<void> {
	// the repository root: this file is spaces/src/dashboard.ts (docs/umstellung-verzeichnisse.en.md, D4)
	const repo = join(fileURLToPath(import.meta.url), "..", "..", "..");
	loadDotEnv(join(repo, ".env"));
	const env = process.env;
	const configured = loadApps(env.DASHBOARD_APPS_FILE ? resolve(env.DASHBOARD_APPS_FILE) : join(repo, "dashboard.apps.json"));
	const a = new Map<string, string>();
	const appArgs: AppSource[] = [];
	for (let i = 0; i < argv.length; i++) {
		const k = argv[i]!;
		if (k === "--help" || k === "-h") return void console.log(usage);
		if (k === "--no-socket" || k === "--no-apps") { a.set(k.slice(2), ""); continue; }
		const v = argv[i + 1];
		if (!v || v.startsWith("--")) throw new Error(`${k} needs a value\n\n${usage}`);
		if (k === "--app") {
			appArgs.push(...parseApps(v, configured));
			i++;
			continue;
		}
		a.set(k, v);
		i++;
	}
	const sqlite = a.get("--sqlite") ?? (a.has("--dir") ? undefined : env.DASHBOARD_SQLITE || undefined);
	const dir = a.get("--dir") ?? (sqlite ? undefined : env.DASHBOARD_DIR || undefined);
	if ((dir ? 1 : 0) + (sqlite ? 1 : 0) !== 1) throw new Error(`exactly one of --dir/--sqlite is required\n\n${usage}`);
	const ctx = BACKGROUND_CONTEXT;
	// the dashboard process owns the store (its owner lock): it also serves the space socket below
	const harness = await openSqliteHost(dir ? join(dir, "store.sqlite") : sqlite!);
	const store = dir ?? dirname(resolve(sqlite!));
	const dashboard = await startDashboard({
		host: harness, ctx,
		bind: a.get("--bind") ?? (env.DASHBOARD_BIND || "127.0.0.1"),
		port: Number.parseInt(a.get("--port") ?? env.DASHBOARD_PORT ?? "8787", 10) || 8787,
		umami: env.DASHBOARD_UMAMI_URL && env.DASHBOARD_UMAMI_WEBSITE_ID ? { url: env.DASHBOARD_UMAMI_URL, websiteId: env.DASHBOARD_UMAMI_WEBSITE_ID } : null,
		serve: a.has("no-socket") ? null : { socket: a.get("--socket") ?? `${store.replace(/\/+$/, "")}/space.sock` },
		historyFile: join(store, "history.jsonl"),
		apps: a.has("no-apps") ? [] : appArgs.length > 0 ? appArgs : env.DASHBOARD_APPS ? parseApps(env.DASHBOARD_APPS, configured) : configured,
	});
	console.log(`dashboard: ${dashboard.url} (read-only)`);
	if (dashboard.socketPath) console.log(`space service: unix socket ${dashboard.socketPath} (local admin; point clients at it)`);
	const shutdown = async () => { await dashboard.close(); await harness.close(ctx); process.exit(0); };
	process.on("SIGINT", () => void shutdown());
	process.on("SIGTERM", () => void shutdown());
}

const invoked = pathToFileURL(process.argv[1] ?? "").href === import.meta.url;
if (invoked) await main(process.argv.slice(2));
