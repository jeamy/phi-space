"use client";
// A room of the FORUM page (docs/forum-seite-plan-2026-11-26.en.md, sections 4 and 10): three panes, Files (the
// material of the task shown), Table (the tasks, the run, the discussion and the questions to the person) and Plan
// (the document with its versions, objections and ballots). Above 1100 px all three side by side; from 760 px Table and
// Plan, Files as a drawer; below, one pane with a bar of the three at the bottom. The pane shown is the address's hash
// (#files, #table, #plan), so a link can name it.
import { useEffect, useState } from "react";
import { HelpTip } from "../HelpTip.tsx";
import { api, firstLine } from "../lib/api.ts";
import type { Forecast, ModelEntry, Models, RoomDefaults, Table, TaskPicture } from "../lib/forum-types.ts";
import { modelSets, providerOf, type SetId } from "../lib/model-sets.ts";
import { DEFAULT_PRESET, PRESET_ROUNDS, presetOf, presetParams, type Preset, type Way } from "../lib/presets.ts";
import { reducePicture, sendPicture } from "../lib/pictures.ts";
import { authHeaders } from "../lib/me.ts";
import type { Text } from "../lib/texts.ts";
import type { Lang } from "../lib/theme.ts";
import { useRoom } from "../lib/use-room.ts";
import { DocPane, OutcomePanel, RunPanel, TalkPane } from "../panes.tsx";
import { Act, Area, Choice, Field, Options, Tick } from "./controls.tsx";
import { Skeleton, type RoomRow } from "./ForumPage.tsx";
import { SaveDocs } from "./SaveDocs.tsx";
import { Adopt } from "./Adopt.tsx";
import { StatusLine } from "./StatusLine.tsx";
import { nextStep, runHeading } from "../lib/next-step.ts";
import { Register } from "./Register.tsx";
import { Scripts } from "./Scripts.tsx";
import { CloseRoom, EncryptRoom, reopen, RoomUnlock } from "./RoomCrypt.tsx";
import type { PageText } from "./texts.ts";

type Pane = "files" | "table" | "plan";
const PANES: Pane[] = ["files", "table", "plan"];
const paneOf = (hash: string): Pane | null => (PANES as string[]).includes(hash.slice(1)) ? (hash.slice(1) as Pane) : null;

/** `row`: the person's entry in the room list (undefined while it loads, null: no role here); without a sign-in every
 *  room is open. */
export function RoomPlace({ lang, p, t, room, login, userId, row }: { lang: Lang; p: PageText; t: Text; room: string; login: boolean; userId: string | null; row: RoomRow | null | undefined }) {
	const locale = lang === "de" ? "de-DE" : "en-US";
	const ready = !login || !!row;
	const canWrite = !login || (!!row && row.role !== "viewer");
	const r = useRoom(room, ready, t);
	const { rid, snap, live, blocks, block, setFocus, setTableSel, docTables, sideBySide, shown, docKey, talkOf, said, result, resultOf, available, limits, run, runHere, answers, table, name, who, threads } = r;
	const [pane, setPane] = useState<Pane>("table");
	const [filesOpen, setFilesOpen] = useState(false);
	const [msg, setMsg] = useState("");
	useEffect(() => {
		const read = () => setPane(paneOf(location.hash) ?? (() => { try { return paneOf("#" + (localStorage.getItem("forum.pane") ?? "")); } catch { return null; } })() ?? "table");
		read();
		window.addEventListener("hashchange", read);
		return () => window.removeEventListener("hashchange", read);
	}, []);
	useEffect(() => { try { localStorage.setItem("forum.pane", pane); } catch { /* a private window: the pane is not kept */ } }, [pane]);

	const act = async (fn: () => Promise<unknown>) => { setMsg(""); try { await fn(); return true; } catch (e) { setMsg((e as Error).message); return false; } };
	const send = (text: string, thread?: string) => act(() => api(`/rooms/${rid}/message`, { blockId: block?.blockId, text, ...(thread ? { thread } : {}) }));

	const typing = useKeyboard();
	useNotifyWhenAsked(block?.talk.forPerson ?? 0, room, p.waitingTitle);
	// an encrypted room the server closed meanwhile: opened again with the key this page holds, if it holds one
	const locked = !!snap?.crypt?.locked;
	useEffect(() => { if (locked) void reopen(room); }, [locked, room]);

	if (row === undefined) return <main className="fp-main"><Skeleton label={p.loading} lines={5} /></main>;
	if (row === null && login) return <main className="fp-main fp-narrow"><p className="fp-empty">{p.notHere}</p><p><a href="/">{p.back}</a></p></main>;

	if (locked && userId) return (
		<main className="fp-main fp-narrow">
			<div className="fp-roombar"><b className="fp-roomname">{room}</b>{row ? <span className="fp-meta">{p.role[row.role]}</span> : null}</div>
			<RoomUnlock lang={lang} p={p} room={room} userId={userId} />
		</main>
	);

	const forPerson = block?.talk.forPerson ?? 0;
	const files = (
		<section className="fp-pane fp-pane--files" aria-label={p.files}>
			<h2>{p.files} <HelpTip id="files" lang={lang} label={p.files} /></h2>
			{!snap ? <Skeleton label={p.loading} /> : !block ? <p className="fp-empty">{p.noTaskFiles}</p> : <>{block.sources.length ? (
				<>
					<ul className="fp-files">
						{block.sources.map((x) => (
							<li key={x.sourceId}>
								<b>{x.kind === "repo" ? `${p.sourceRepo} ${x.name}` : x.kind === "files" ? `${p.sourceFiles}${x.tenant ? ` · ${x.tenant}` : ""}` : x.kind === "room" ? `${p.sourceRoom}: ${x.name}` : p.sourceDocs}</b>
								<span className="fp-meta">{p.filesN(x.files)}{x.texts !== undefined ? ` (${p.textsN(x.texts)})` : ""} · {(x.bytes / 1000).toLocaleString(locale, { maximumFractionDigits: 1 })} kB{x.commit ? ` · ${x.commit.slice(0, 12)}` : ""}</span>
							</li>
						))}
					</ul>
					{block.sources.some((x) => x.kind === "files") ? <WorkspaceFiles key={block.blockId} lang={lang} p={p} locale={locale} rid={rid} blockId={block.blockId} canWrite={canWrite} act={act} /> : null}
				</>
			) : <p className="fp-empty">{p.noSources}</p>}
			{snap.link && canWrite ? <UploadFiles lang={lang} p={p} rid={rid} act={act} /> : null}
			<TaskPictures key={`${block.blockId}-${block.images ?? 0}`} lang={lang} p={p} rid={rid} blockId={block.blockId} count={block.images ?? 0} canWrite={canWrite} act={act} />
			<Scripts key={`scripts-${block.blockId}`} lang={lang} p={p} rid={rid} blockId={block.blockId} canWrite={canWrite} act={act} stamp={`${snap.lines.length}:${snap.lines.at(-1)?.ts ?? 0}`} />
			<Register lang={lang} p={p} rid={rid} canWrite={canWrite} act={act} stamp={`${snap.lines.length}:${snap.lines.at(-1)?.ts ?? 0}`} />
			</>}
		</section>
	);

	return (
		<main className={`fp-room fp-room--${pane}${filesOpen ? " fp-room--drawer" : ""}${typing ? " fp-room--typing" : ""}`}>
			<div className="fp-roombar">
				<b className="fp-roomname">{room}</b>
				<span className={"fp-live" + (live ? " is-live" : "")}>{live ? t.live : t.offline}</span>
				{row ? <span className="fp-meta">{p.role[row.role]}</span> : null}
				{snap?.crypt?.encrypted ? <><span className="fp-meta">🔒 {p.crypt.encrypted}</span>{canWrite ? <CloseRoom lang={lang} p={p} room={room} /> : null}</> : null}
				<span className="fp-spacer" />
				{snap ? <StatusLine lang={lang} p={p} rid={rid} block={block} run={snap.run} step={nextStep({ lang, canWrite, models: available.length, block, run: snap.run, rollcall: snap.rollcall, messages: said?.messages ?? [], objections: said?.objections ?? [], linked: !!snap.link })} /> : null}
				<span className="fp-filesbtn"><Act label={filesOpen ? p.closeFiles : p.openFiles} tip="files" lang={lang} aria-expanded={filesOpen} onClick={() => setFilesOpen((o) => !o)} /></span>
			</div>
			{files}
			<section className="fp-pane fp-pane--table" aria-label={p.table}>
				<h2>{p.table} <HelpTip id="table" lang={lang} label={p.table} /></h2>
				{!snap ? <Skeleton label={p.loading} lines={5} /> : (
					<>
						{blocks.length > 1 ? (
							<Choice label={p.task} tip="task" lang={lang} value={block?.blockId ?? ""} onChange={(e) => { setFocus(e.target.value); setTableSel(null); }}>
								{blocks.map((b) => <option key={b.blockId} value={b.blockId}>{b.name ? `${b.name} · ` : ""}{firstLine(b.brief, 60)}</option>)}
							</Choice>
						) : null}
						{block ? (
							<div className="fp-brief">
								<p>{block.brief}</p>
								{block.criteria.length ? <ul>{block.criteria.map((c) => <li key={c}>{c}</li>)}</ul> : null}
							</div>
						) : <p className="fp-empty">{canWrite ? p.noTask : p.viewer}</p>}
						{!canWrite ? (block ? <p className="fp-meta">{p.viewer}</p> : null) : <NewTask lang={lang} p={p} t={t} rid={rid} open={!block} linked={!!snap.link} others={blocks.filter((b) => b.doc).map((b) => ({ blockId: b.blockId, label: `${b.name ?? firstLine(b.brief, 50)}${b.accepted ? ` · ${p.isAccepted(b.accepted.version)}` : ` · ${p.isDraft}`}` }))} act={act} onMade={(id) => { setFocus(id); setTableSel(null); }} />}
						{runHere ? <RunPanel t={t} locale={locale} runHere={runHere} table={table} answers={answers} forecast={snap.forecast} /> : null}
						{canWrite && block ? <StartRun key={JSON.stringify(snap.defaults ?? {})} lang={lang} p={p} t={t} rid={rid} blockId={block.blockId} available={available} sets={r.models?.sets} pictures={(block.images ?? 0) > 0} roundsSoFar={snap.run && !snap.run.active && snap.run.blockId === block.blockId ? (snap.run.roundsBefore ?? 0) + (snap.run.round ?? 0) : 0} limits={limits} visitorUsd={snap.visitorUsd ?? 0} defaults={snap.defaults ?? {}} active={!!run?.active} heading={runHeading(lang, snap.run, block.blockId)} act={act} /> : null}
						{login && row?.role === "owner" && snap.crypt && !snap.crypt.encrypted && !snap.run?.active ? <EncryptRoom lang={lang} p={p} room={room} onDone={() => setMsg("")} /> : null}
						{(!login || row?.role === "owner") ? <RoomLinkForm lang={lang} p={p} rid={rid} act={act} /> : null}
						{(!login || row?.role === "owner") ? <RoomDefaultsForm lang={lang} p={p} t={t} rid={rid} available={available} defaults={snap.defaults ?? {}} act={act} /> : null}
						{msg ? <p className="fp-error" role="alert">{msg}</p> : null}
						{block ? <TalkPane t={t} lang={lang} block={block} said={said} docTables={docTables} shown={shown} name={name} who={who} threads={threads} send={send} /> : null}
					</>
				)}
			</section>
			<section className="fp-pane fp-pane--plan" aria-label={p.plan}>
				<h2>{p.plan} <HelpTip id="plan" lang={lang} label={p.plan} /></h2>
				{!snap ? <Skeleton label={p.loading} lines={6} /> : block && docTables.length ? (
					<>
						{docTables.length === 2 ? (
							<Choice label={p.tableView} tip="tableview" lang={lang} value={sideBySide ? "side" : shown} onChange={(e) => setTableSel(e.target.value as Table | "side")}>
								{docTables.map((x) => <option key={x} value={x}>{t.tableName(x)}{block.result?.table === x ? ` · ${t.isResult}` : ""}</option>)}
								<option value="side">{t.side}</option>
							</Choice>
						) : null}
						{canWrite ? <Adopt lang={lang} p={p} rid={rid} block={block} run={snap.run} /> : null}
						{result && (result.stat || result.compares.length) ? <OutcomePanel t={t} locale={locale} o={result} name={name} /> : null}
						{snap.link && canWrite ? <SaveDocs lang={lang} p={p} t={t} rid={rid} blocks={blocks} block={block} folder={`${snap.link.project.workspace}/${snap.link.project.path || ""}`.replace(/\/$/, "")} /> : null}
						<div className={sideBySide ? "docs docs--side" : "docs"}>
							{(sideBySide ? docTables : [shown]).map((x) => (
								<DocPane key={`${block.blockId}:${x}`} t={t} lang={lang} locale={locale} rid={rid} block={block} table={x} head={block.heads[x] ?? 0} titled={docTables.length === 2} resultVersion={resultOf(x)} objections={talkOf(x)?.objections ?? []} docKey={docKey} name={name} act={async (fn) => { await act(fn); }} canEdit={canWrite} />
							))}
						</div>
					</>
				) : <p className="fp-empty">{p.noPlan}</p>}
			</section>
			<nav className="fp-tabs" aria-label={p.panes}>
				{PANES.map((x) => (
					<a key={x} href={`#${x}`} aria-current={pane === x ? "page" : undefined} onClick={() => setPane(x)}>
						{p[x]}{x === "table" && forPerson ? <span className="fp-dot" aria-label={p.waitingTitle}>{forPerson}</span> : null}
					</a>
				))}
				<HelpTip id="panes" lang={lang} label={p.panes} />
			</nav>
		</main>
	);
}

/** Whether a phone's keyboard is open (the visual viewport well below the window): the bar at the bottom then gives way,
 *  and the field being written in is kept in sight above the keyboard (docs/forum-seite-plan-2026-11-26.en.md,
 *  section 10). */
function useKeyboard(): boolean {
	const [open, setOpen] = useState(false);
	useEffect(() => {
		const vv = window.visualViewport;
		if (!vv) return;
		const on = () => {
			const now = vv.height < window.innerHeight * 0.8;
			setOpen(now);
			const el = document.activeElement;
			if (now && el instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) {
				const box = el.getBoundingClientRect();
				if (box.bottom > vv.offsetTop + vv.height - 8 || box.top < vv.offsetTop) el.scrollIntoView({ block: "center" });
			}
		};
		vv.addEventListener("resize", on);
		return () => vv.removeEventListener("resize", on);
	}, []);
	return open;
}

/** The browser's permission to notify, asked on a person's click (starting a run), never on its own. */
function askToNotify(): void {
	try { if (typeof Notification !== "undefined" && Notification.permission === "default") void Notification.requestPermission(); } catch { /* a browser without notifications */ }
}

/** While the room's page is open but not looked at, a new question to the person is announced by the browser, if the
 *  person allowed it. Nothing reaches a closed page (no Web Push). */
function useNotifyWhenAsked(forPerson: number, room: string, title: string): void {
	const [seen, setSeen] = useState(forPerson);
	useEffect(() => {
		if (forPerson > seen && document.hidden) {
			try { if (typeof Notification !== "undefined" && Notification.permission === "granted") new Notification(`FORUM · ${room}`, { body: title, tag: `forum-${room}` }); } catch { /* a phone's browser that allows notifications only from a service worker */ }
		}
		if (forPerson !== seen) setSeen(forPerson);
	}, [forPerson, seen, room, title]);
}

/** A new task: a plan or a document with its name, the brief, the document's language, optionally an outline,
 *  criteria, documents to read and the room's other documents. */
function NewTask({ lang, p, t, rid, open, linked, others, act, onMade }: { lang: Lang; p: PageText; t: Text; rid: string; open: boolean; linked: boolean; others: Array<{ blockId: string; label: string }>; act: (fn: () => Promise<unknown>) => Promise<boolean>; onMade: (blockId: string) => void }) {
	const [fromWs, setFromWs] = useState(true);
	const [kind, setKind] = useState<"plan" | "document">(others.length ? "document" : "plan");
	const [docName, setDocName] = useState("");
	const [reads, setReads] = useState<Set<string>>(new Set());
	const [brief, setBrief] = useState("");
	const [docLang, setDocLang] = useState<Lang>(lang);
	const [outline, setOutline] = useState("");
	const [criteria, setCriteria] = useState("");
	const [docs, setDocs] = useState<Array<{ name: string; text: string }>>([]);
	const [pics, setPics] = useState<File[]>([]);
	const addDocs = async (files: FileList | null) => {
		const read = await Promise.all([...(files ?? [])].map(async (f) => ({ name: f.name, text: await f.text() })));
		setDocs((cur) => [...cur.filter((d) => !read.some((x) => x.name === d.name)), ...read]);
	};
	const create = () => act(async () => {
		const r = await api<{ blockId: string }>(`/rooms/${rid}/task`, { brief, lang: docLang, outline, criteria, kind, ...(docName.trim() ? { name: docName.trim() } : {}), ...(reads.size ? { room: [...reads] } : {}), ...(docs.length ? { docs } : {}), ...(linked && fromWs ? { files: true } : {}) });
		setBrief(""); setOutline(""); setCriteria(""); setDocs([]); setDocName(""); setReads(new Set()); onMade(r.blockId);
		// the pictures go after the task is there, each as its reduced copy; one that fails is named, the others go on
		const failed: string[] = [];
		for (const f of pics) { try { await sendPicture(rid, r.blockId, f.name, await reducePicture(f)); } catch (e) { failed.push(`${f.name}: ${(e as Error).message}`); } }
		setPics([]);
		if (failed.length) throw new Error(`${p.pictureFailed} ${failed.join("; ")}`);
	});
	return (
		<details className="fp-fold" id="fp-newtask" open={open}>
			<summary>{p.newTask}</summary>
			<div className="fp-row">
				<Choice label={p.taskKind} tip="taskkind" lang={lang} value={kind} onChange={(e) => setKind(e.target.value as "plan" | "document")}><option value="plan">{p.kindPlan}</option><option value="document">{p.kindDocument}</option></Choice>
				<Field label={p.docName} tip="taskkind" lang={lang} value={docName} maxLength={60} placeholder={kind === "document" ? p.docNameHint : "plan"} onChange={(e) => setDocName(e.target.value)} />
			</div>
			{others.length ? (
				<fieldset className="fp-folder">
					<legend>{p.readRoom} <HelpTip id="roomdocs" lang={lang} label={p.readRoom} /></legend>
					{others.map((o) => <Tick key={o.blockId} label={o.label} tip="roomdocs" lang={lang} checked={reads.has(o.blockId)} onChange={(e) => setReads((cur) => { const n = new Set(cur); if (e.target.checked) n.add(o.blockId); else n.delete(o.blockId); return n; })} />)}
				</fieldset>
			) : null}
			<Area label={t.brief} tip="brief" lang={lang} rows={5} maxLength={8000} value={brief} onChange={(e) => setBrief(e.target.value)} />
			<Choice label={t.docLang} tip="doclang" lang={lang} value={docLang} onChange={(e) => setDocLang(e.target.value as Lang)}><option value="de">Deutsch</option><option value="en">English</option></Choice>
			<Area label={t.outline} tip="outline" lang={lang} rows={3} value={outline} onChange={(e) => setOutline(e.target.value)} />
			<Area label={t.criteria} tip="criteria" lang={lang} rows={3} value={criteria} onChange={(e) => setCriteria(e.target.value)} />
			<Field label={p.docs} tip="docs" lang={lang} type="file" multiple accept=".md,.markdown,.txt,.csv,.json,.yaml,.yml" onChange={(e) => { void addDocs(e.target.files); e.target.value = ""; }} />
			{docs.length ? (
				<ul className="fp-files">
					{docs.map((d) => <li key={d.name}><b>{d.name}</b> <span className="fp-meta">{(new Blob([d.text]).size / 1000).toFixed(1)} kB</span> <Act kind="danger" label={`${p.drop}: ${d.name}`} tip="docs" lang={lang} onClick={() => setDocs((cur) => cur.filter((x) => x.name !== d.name))}>{p.drop}</Act></li>)}
				</ul>
			) : null}
			<Field label={p.addPictures} tip="pictures" lang={lang} type="file" multiple accept="image/*" onChange={(e) => { const got = [...(e.target.files ?? [])]; setPics((cur) => [...cur, ...got].slice(0, 12)); e.target.value = ""; }} />
			{pics.length ? (
				<ul className="fp-files">
					{pics.map((f, i) => <li key={`${f.name}-${i}`}><b>{f.name}</b> <Act kind="danger" label={`${p.drop}: ${f.name}`} tip="pictures" lang={lang} onClick={() => setPics((cur) => cur.filter((_x, j) => j !== i))}>{p.drop}</Act></li>)}
				</ul>
			) : null}
			{pics.length ? <p className="fp-meta">{p.picturesGo}</p> : null}
			{linked ? <Tick label={p.fromWorkspace} tip="fromworkspace" lang={lang} checked={fromWs} onChange={(e) => setFromWs(e.target.checked)} /> : null}
			{docs.length || (linked && fromWs) ? <p className="fp-meta">{t.sourceNote}</p> : null}
			{brief.trim() && brief.trim().length < 20 ? <p className="fp-meta">{p.briefShort}</p> : null}
			<Act kind="primary" label={t.create} tip="brief" lang={lang} disabled={brief.trim().length < 20 || (kind === "document" && !docName.trim())} onClick={() => void create()} />
		</details>
	);
}

/** One model's check (server/hub.ts ModelCheck) and its light beside the model. */
type Check = { model: string; ok: boolean; light: "green" | "yellow" | "red" | "grey"; ms?: number; reason?: string; error?: string; ts: number };
const LIGHT = { green: "🟢", yellow: "🟡", red: "🔴", grey: "⚪" } as const;
const lightText = (t: Text, c: Check | undefined) => !c ? t.notChecked : c.ok ? t.modelOk((c.ms ?? 0) / 1000) : `${t.checkWhy[c.reason ?? "other"] ?? t.checkWhy.other}${c.error && (c.reason === "other" || !t.checkWhy[c.reason ?? ""]) ? `: ${c.error}` : ""}`;

/** Starting a run on the task shown: the models at the table, the way of working, the rounds and the budget. */
/** What the run would cost (server/forecast.ts), under the budget: dollars first where the models have a price, each
 *  model's share (a subscription marked, a model without a price in tokens), and the limit that ends the run first. */
export function CostPreview({ lang, t, cost, models, tooSmall }: { lang: Lang; t: Text; cost: Forecast; models: number; tooSmall: boolean }) {
	const n = (x: number) => Math.round(x).toLocaleString(lang === "de" ? "de-AT" : "en-GB");
	const $ = (x: number) => `$${x.toFixed(2)}`;
	const range = (u: { low: number; high: number }) => `${$(u.low)}–${$(u.high)}`;
	return (
		<div className={"fp-cost" + (tooSmall ? " fp-error" : "")}>
			{cost.usd ? <p>{t.usdIs($(cost.usd.low), $(cost.usd.high), models, cost.sections ?? 0)}{cost.usdPartial ? ` ${t.usdPartial}` : ""}</p> : null}
			<p className="fp-meta">{t.costIs(n(cost.tokens.low), n(cost.tokens.high), "", cost.measured)}{tooSmall ? ` ${t.costTooSmall}` : ""}</p>
			{cost.binding ? <p className="fp-meta">{cost.binding.by === "tokens" ? t.bindTokens(n(cost.binding.tokens), cost.binding.usd ? $(cost.binding.usd) : "") : t.bindUsd($(cost.binding.usd ?? 0), n(cost.binding.tokens))}</p> : null}
			{cost.perModel?.length ? (
				<details className="fp-shares">
					<summary>{t.share}</summary>
					<ul>{cost.perModel.map((m) => <li key={m.label}>{m.label}: {m.usd ? range(m.usd) : `${n(m.tokens.low)}–${n(m.tokens.high)} Tokens`}{m.unknown ? ` · ${t.priceUnknown}` : ""}{m.subscription ? ` · ${t.subscription}` : ""}</li>)}</ul>
				</details>
			) : null}
		</div>
	);
}

function StartRun({ lang, p, t, rid, blockId, available, sets: named, pictures, roundsSoFar, limits, visitorUsd, defaults, active, heading, act }: { lang: Lang; p: PageText; t: Text; rid: string; blockId: string; available: ModelEntry[]; sets?: Models["sets"]; pictures: boolean; roundsSoFar: number; limits: { minModels: number; maxModels: number; maxPerModel: number; visitorTokens: number }; visitorUsd: number; defaults: RoomDefaults; active: boolean; heading: string | null; act: (fn: () => Promise<unknown>) => Promise<boolean> }) {
	// the room's defaults come first, the page's own otherwise; a member's budget is held to the room's and the largest one
	const [chosen, setChosen] = useState<Set<string>>(new Set(defaults.models ?? []));
	const [way, setWay] = useState<Way>(defaults.way ?? presetParams(DEFAULT_PRESET, defaults.rounds).way);
	const [rounds, setRounds] = useState(defaults.rounds ?? PRESET_ROUNDS);
	const [vote, setVote] = useState(false);
	const [perModel, setPerModel] = useState(defaults.perModel ?? 1);
	const most = Math.min(...[limits.visitorTokens, defaults.budgetTokens ?? 0].filter((x) => x > 0), Infinity);
	const [budget, setBudget] = useState(String(defaults.budgetTokens ?? Math.min(100_000, most)));
	// the budget in dollars (at list prices), held to the room's and the largest one like the tokens
	const mostUsd = Math.min(...[visitorUsd, defaults.budgetUsd ?? 0].filter((x) => x > 0), Infinity);
	const [usd, setUsd] = useState(defaults.budgetUsd ? String(defaults.budgetUsd) : "");
	// the check of the models (hub.checkModels): its lights also make the sets, which leave out red models
	const [checks, setChecks] = useState<Record<string, Check> | null>(null);
	const lights = Object.fromEntries(Object.values(checks ?? {}).map((c) => [c.model, c.light]));
	const made = modelSets({ models: available, lights, pictures, min: limits.minModels, max: limits.maxModels, named });
	// the set: the room's models are its own choice; else the room's set; else Stark when it can be made, else Günstig
	const [setId, setSetId] = useState<SetId | "own">(() => defaults.models?.length ? "own" : defaults.set ?? (!made.strong.why ? "strong" : !made.cheap.why ? "cheap" : "own"));
	const own = available.filter((m) => chosen.has(m.label)).map((m) => m.label);
	const picked = setId === "own" ? own : made[setId].models;
	const preset = presetOf(way, rounds, vote);
	const [advanced, setAdvanced] = useState(preset === "own" || setId === "own");
	const [warned, setWarned] = useState(false);
	const [checking, setChecking] = useState(false);
	const [cost, setCost] = useState<Forecast | null>(null);
	const sendWay = vote && way === "both" ? "parallel" : way;
	const key = `${picked.join(",")}|${way}|${rounds}|${vote}|${blockId}|${budget}|${usd}`;
	useEffect(() => {
		if (picked.length < 1) { setCost(null); return; }
		const timer = setTimeout(() => { api<Forecast>(`/rooms/${rid}/forecast`, { blockId, way: sendWay, rounds, vote, models: picked, budgetTokens: budget || undefined, budgetUsd: usd || undefined }).then(setCost, () => setCost(null)); }, 300);
		return () => clearTimeout(timer);
	}, [key]); // eslint-disable-line react-hooks/exhaustive-deps
	// what was checked within the last minutes shows at once (no model is asked); "Prüfen" asks those not checked
	const loadChecks = (models: string[], cached: boolean) => api<{ results: Check[] }>(`/rooms/${rid}/check`, { models, ...(cached ? { cached: true } : {}) }).then((r) => setChecks((cur) => ({ ...(cur ?? {}), ...Object.fromEntries(r.results.map((x) => [x.model, x])) })));
	const check = async () => {
		setChecking(true); setWarned(false);
		try { await loadChecks(picked, false); }
		catch { /* the line below stays as it was */ }
		finally { setChecking(false); }
	};
	const red = picked.filter((m) => checks?.[m]?.light === "red");
	// after the warning: without the red models when enough remain, else with all of them
	const without = picked.filter((m) => !red.includes(m)), dropRed = warned && red.length > 0 && without.length >= limits.minModels;
	const tooSmall = !!cost && ((Number(budget) > 0 && Number(budget) < cost.tokens.low) || (!!cost.usd && !cost.usdPartial && Number(usd) > 0 && Number(usd) < cost.usd.low));
	const start = () => { if (red.length && !warned) { setWarned(true); return; } setWarned(false); askToNotify(); return act(() => api(`/rooms/${rid}/run`, { blockId, way: sendWay, rounds, ...(vote ? { vote: true } : {}), models: dropRed ? without : picked, perModel, budgetTokens: budget || undefined, budgetUsd: usd || undefined })); };
	const choosePreset = (x: Preset | "own") => { if (x === "own") { setAdvanced(true); return; } const q = presetParams(x, defaults.rounds); setVote(false); setWay(q.way); setRounds(q.rounds); };
	const chooseSet = (x: SetId | "own") => { if (x === "own") { if (setId !== "own") setChosen(new Set(picked)); setAdvanced(true); } setSetId(x); };
	// a set's models with their lights, or why it cannot be made
	const setDetail = (id: SetId, what: string) => { const r = made[id]; return r.why ? (p.setWhy[r.why.code] ?? p.setWhy.models!)(r.why.n) : <>{r.named ? `${p.namedSet} · ` : `${what} · `}{r.models.map((m) => `${LIGHT[checks?.[m]?.light ?? "grey"]} ${m}`).join(", ")}</>; };
	const providers = new Set(made.strong.models.map(providerOf)).size || 3;
	return (
		<details className="fp-fold" id="fp-startrun" onToggle={(e) => { if ((e.target as HTMLDetailsElement).open && available.length) void loadChecks(available.slice(0, 16).map((m) => m.label), true).catch(() => {}); }}>
			<summary>{heading ?? p.startRun}</summary>
			{available.length ? (
				<>
					<Options label={p.preset} tip="preset" lang={lang} value={preset} onChange={choosePreset} options={[
						{ value: "quick", label: p.quick, detail: p.quickIs },
						{ value: "thorough", label: p.thorough, detail: p.thoroughIs(preset === "thorough" ? rounds : defaults.rounds ?? PRESET_ROUNDS) },
						...(preset === "own" ? [{ value: "own" as const, label: p.ownSetting, detail: p.ownSettingIs }] : []),
					]} />
					{roundsSoFar > 0 && !vote ? <p className="fp-meta">{p.goesOn(roundsSoFar + 1, rounds)}</p> : null}
					<Options label={p.modelSet} tip="modelset" lang={lang} value={setId} onChange={chooseSet} options={[
						{ value: "strong", label: p.strong, detail: setDetail("strong", p.strongIs(providers)), disabled: !!made.strong.why },
						{ value: "cheap", label: p.cheap, detail: setDetail("cheap", p.cheapIs), disabled: !!made.cheap.why },
						{ value: "own", label: p.own, detail: setId === "own" && own.length ? own.join(", ") : p.ownIs },
					]} />
					<div className="fp-row">
						<Field label={t.usd} tip="budgetusd" lang={lang} type="number" min={0.01} step={0.01} max={Number.isFinite(mostUsd) ? mostUsd : undefined} value={usd} onChange={(e) => setUsd(e.target.value)} />
					</div>
					<details className="fp-fold fp-advanced" open={advanced} onToggle={(e) => setAdvanced((e.target as HTMLDetailsElement).open)}>
						<summary>{p.advanced}</summary>
						<fieldset className="fp-models">
							<legend>{t.pick(limits.minModels, limits.maxModels)}</legend>
							{available.map((m) => <Tick key={m.label} label={`${LIGHT[checks?.[m.label]?.light ?? "grey"]} ${m.label}`} title={lightText(t, checks?.[m.label])} tip="models" lang={lang} checked={setId === "own" ? chosen.has(m.label) : picked.includes(m.label)} disabled={setId === "own" && !chosen.has(m.label) && own.length >= limits.maxModels} onChange={(e) => { const n = new Set(setId === "own" ? chosen : picked); if (e.target.checked) n.add(m.label); else n.delete(m.label); setChosen(n); setSetId("own"); }} />)}
						</fieldset>
						<Tick label={t.voteOnly} tip="vote" lang={lang} checked={vote} onChange={(e) => { setVote(e.target.checked); if (e.target.checked && way === "both") setWay("parallel"); }} />
						<Choice label={t.way} tip="way" lang={lang} value={way} onChange={(e) => setWay(e.target.value as Way)}>{vote ? null : <option value="both">{t.wayBoth}</option>}<option value="parallel">{t.wayB}</option><option value="turns">{t.wayA}</option></Choice>
						<div className="fp-row">
							<Field label={t.rounds} tip="rounds" lang={lang} type="number" min={0} max={8} disabled={vote} value={vote ? 1 : rounds} onChange={(e) => setRounds(Math.min(8, Math.max(0, Number(e.target.value) || 0)))} />
							<Field label={p.perModel} tip="advanced" lang={lang} type="number" min={1} max={limits.maxPerModel} value={perModel} onChange={(e) => setPerModel(Math.min(limits.maxPerModel, Math.max(1, Number(e.target.value) || 1)))} />
							<Field label={t.tokens} tip="budget" lang={lang} type="number" min={1000} step={1000} max={Number.isFinite(most) ? most : undefined} value={budget} onChange={(e) => setBudget(e.target.value)} />
						</div>
					</details>
					{picked.length < limits.minModels ? <p className="fp-meta">{t.need(limits.minModels)}</p> : null}
					<div className="fp-row">
						<Act label={checking ? t.checkingModels : t.checkModels} tip="modelcheck" lang={lang} disabled={checking || !picked.length} onClick={() => void check()} />
					</div>
					{checks ? <ul className="fp-checks">{picked.filter((m) => checks[m]).map((m) => { const c = checks[m]!; return <li key={m} className={c.light === "red" ? "fp-error" : "fp-meta"}>{LIGHT[c.light]} {m}: {lightText(t, c)} <span className="fp-meta">· {t.checkedAgo(Math.max(0, Math.round((Date.now() - c.ts) / 60_000)))}</span></li>; })}</ul> : null}
					{cost ? <CostPreview lang={lang} t={t} cost={cost} models={picked.length} tooSmall={tooSmall} /> : null}
				</>
			) : <p className="fp-empty">{p.noModels}</p>}
			{warned && red.length ? <p className="fp-error" role="alert">{t.redWarn(red.map((m) => `${m}: ${lightText(t, checks?.[m])}`).join("; "))}</p> : null}
			<div className="fp-row">
				<Act kind="primary" label={warned ? (dropRed ? t.startWithout : t.startAnyway) : t.start} tip="start" lang={lang} disabled={active || picked.length < limits.minModels} onClick={() => void start()} />
				<Act kind="danger" label={t.stop} tip="stop" lang={lang} disabled={!active} onClick={() => void act(() => api(`/rooms/${rid}/stop`, {}))} />
			</div>
		</details>
	);
}

/** The room's defaults for a run, set by its owner within the operator's ceilings (server/settings.ts): the models, the
 *  way, the rounds, agents per model, the budget (also the most a member's run may ask for) and how long the table waits
 *  for the person. */
function RoomDefaultsForm({ lang, p, t, rid, available, defaults, act }: { lang: Lang; p: PageText; t: Text; rid: string; available: ModelEntry[]; defaults: RoomDefaults; act: (fn: () => Promise<unknown>) => Promise<boolean> }) {
	const [models, setModels] = useState<Set<string>>(new Set(defaults.models ?? []));
	const [way, setWay] = useState<string>(defaults.way ?? "");
	const [set, setSet] = useState<string>(defaults.set ?? "");
	const [rounds, setRounds] = useState(defaults.rounds === undefined ? "" : String(defaults.rounds));
	const [perModel, setPerModel] = useState(defaults.perModel === undefined ? "" : String(defaults.perModel));
	const [budget, setBudget] = useState(defaults.budgetTokens === undefined ? "" : String(defaults.budgetTokens));
	const [usd, setUsd] = useState(defaults.budgetUsd === undefined ? "" : String(defaults.budgetUsd));
	const [wait, setWait] = useState(defaults.personWaitS === undefined ? "" : String(defaults.personWaitS));
	const [onAccept, setOnAccept] = useState(!!defaults.saveOnAccept);
	const [research, setResearch] = useState(!!defaults.research);
	const [ceil, setCeil] = useState<{ runBudgetTokens: number; runBudgetUsd?: number; personWaitS: number } | null>(null);
	const [saved, setSaved] = useState(false);
	const load = () => api<{ ceilings: { runBudgetTokens: number; runBudgetUsd?: number; personWaitS: number } }>(`/rooms/${rid}/settings`).then((x) => setCeil(x.ceilings)).catch(() => {});
	const num = (v: string) => (v === "" ? undefined : Number(v));
	const save = () => act(async () => {
		setSaved(false);
		await api(`/rooms/${rid}/settings`, { models: [...models], set: set || undefined, way: way || undefined, rounds: num(rounds), perModel: num(perModel), budgetTokens: num(budget), budgetUsd: num(usd), personWaitS: num(wait), saveOnAccept: onAccept, research });
		setSaved(true);
	});
	return (
		<details className="fp-fold" onToggle={(e) => { if ((e.target as HTMLDetailsElement).open && !ceil) void load(); }}>
			<summary>{p.roomDefaults}</summary>
			<p className="fp-meta">{p.roomDefaultsText}</p>
			{available.length ? (
				<fieldset className="fp-models">
					<legend>{p.models}</legend>
					{available.map((m) => <Tick key={m.label} label={m.label} tip="roomdefaults" lang={lang} checked={models.has(m.label)} onChange={(e) => setModels((cur) => { const n = new Set(cur); if (e.target.checked) n.add(m.label); else n.delete(m.label); return n; })} />)}
				</fieldset>
			) : null}
			<Choice label={p.roomSet} tip="modelset" lang={lang} value={set} onChange={(e) => setSet(e.target.value)}><option value="">{p.setNone}</option><option value="strong">{p.strong}</option><option value="cheap">{p.cheap}</option></Choice>
			<Choice label={t.way} tip="roomdefaults" lang={lang} value={way} onChange={(e) => setWay(e.target.value)}><option value="">{p.noDefault}</option><option value="both">{t.wayBoth}</option><option value="parallel">{t.wayB}</option><option value="turns">{t.wayA}</option></Choice>
			<div className="fp-row">
				<Field label={t.rounds} tip="roomdefaults" lang={lang} type="number" min={0} max={8} value={rounds} onChange={(e) => setRounds(e.target.value)} />
				<Field label={p.perModel} tip="roomdefaults" lang={lang} type="number" min={1} max={3} value={perModel} onChange={(e) => setPerModel(e.target.value)} />
			</div>
			<div className="fp-row">
				<Field label={t.usd} tip="roomdefaults" lang={lang} type="number" min={0.01} step={0.01} max={ceil?.runBudgetUsd || undefined} value={usd} onChange={(e) => setUsd(e.target.value)} />
				<Field label={t.tokens} tip="roomdefaults" lang={lang} type="number" min={1000} step={1000} max={ceil?.runBudgetTokens || undefined} value={budget} onChange={(e) => setBudget(e.target.value)} />
			</div>
			<div className="fp-row">
				<Field label={p.personWait} tip="roomdefaults" lang={lang} type="number" min={0} max={ceil?.personWaitS} value={wait} onChange={(e) => setWait(e.target.value)} />
			</div>
			<Tick label={p.saveOnAccept} tip="saveonaccept" lang={lang} checked={onAccept} onChange={(e) => setOnAccept(e.target.checked)} />
			<Tick label={p.researchRoom} tip="researchroom" lang={lang} checked={research} onChange={(e) => setResearch(e.target.checked)} />
			{ceil ? <p className="fp-meta">{p.ceilings(ceil.runBudgetTokens, ceil.personWaitS, ceil.runBudgetUsd ?? 0)}</p> : null}
			<Act kind="primary" label={p.saveDefaults} tip="roomdefaults" lang={lang} onClick={() => void save()} />
			{saved ? <p className="fp-meta" role="status">{p.saved}</p> : null}
		</details>
	);
}

/** The files of a task's copy of the workspace (server/files.ts): every file with its size, the ones not copied as
 *  text with their kind; a picture shown as it is in the workspace now, a file without text with the note a member
 *  writes for the models. */
function WorkspaceFiles({ lang, p, locale, rid, blockId, canWrite, act }: { lang: Lang; p: PageText; locale: string; rid: string; blockId: string; canWrite: boolean; act: (fn: () => Promise<unknown>) => Promise<boolean> }) {
	type F = { path: string; size: number; kind: string; readable: boolean; note?: string };
	const [files, setFiles] = useState<F[] | null>(null);
	const load = () => api<{ files: F[] }>(`/rooms/${rid}/files/${blockId}`).then((x) => setFiles(x.files)).catch(() => setFiles([]));
	useEffect(() => { void load(); }, [rid, blockId]);
	const picture = (f: F) => ["png", "jpeg", "gif", "webp"].includes(f.kind) || (f.kind === "text" && /\.svg$/i.test(f.path));
	return (
		<details className="fp-fold" open>
			<summary>{p.filesOf} <HelpTip id="workspacefiles" lang={lang} label={p.filesOf} /></summary>
			{files === null ? <Skeleton label={p.loading} /> : (
				<ul className="fp-files fp-wsfiles">
					{files.map((f, i) => (
						<li key={f.path}>
							<span className="fp-path">{f.path}</span>
							<span className="fp-meta">{f.size < 1000 ? `${f.size} B` : `${(f.size / 1000).toLocaleString(locale, { maximumFractionDigits: 1 })} kB`}{f.kind === "text" ? "" : ` · ${f.kind}${f.readable ? "" : ` · ${p.notText}`}`}</span>
							{f.kind.startsWith("pdf") ? <a className="fp-meta" href={`/api/rooms/${rid}/download?path=${encodeURIComponent(f.path)}`} download>{p.downloadPdf}</a> : null}
							{picture(f) && i < 400 ? <WorkspacePicture lang={lang} p={p} rid={rid} blockId={blockId} path={f.path} canWrite={canWrite} act={act} /> : null}
							{!f.readable ? <FileNoteForm key={f.note ?? ""} lang={lang} p={p} rid={rid} f={f} canWrite={canWrite} act={act} reload={load} /> : null}
						</li>
					))}
				</ul>
			)}
		</details>
	);
}

/** A picture of the copy as it is in the workspace now, read through the room's agent: when the room no longer sees
 *  it (unlinked, revoked, moved) a sentence instead of a broken image; a member hands it to the models as a picture of
 *  the task (the reduced copy without camera data, as an upload), since a copy's picture alone reaches them by name. */
function WorkspacePicture({ lang, p, rid, blockId, path, canWrite, act }: { lang: Lang; p: PageText; rid: string; blockId: string; path: string; canWrite: boolean; act: (fn: () => Promise<unknown>) => Promise<boolean> }) {
	const src = `/api/rooms/${rid}/preview?path=${encodeURIComponent(path)}`;
	const [gone, setGone] = useState(false);
	const [given, setGiven] = useState(false);
	const name = path.split("/").at(-1)!;
	const give = () => act(async () => {
		const r = await fetch(src, { headers: authHeaders() });
		if (!r.ok) { setGone(true); throw new Error(p.previewGone); }
		await sendPicture(rid, blockId, name, await reducePicture(await r.blob()));
		setGiven(true);
	});
	if (gone) return <p className="fp-meta fp-wsgone" role="note">{p.previewGone}</p>;
	return (
		<>
			<a className="fp-wspic-link" href={src} target="_blank" rel="noopener noreferrer" title={p.openPicture(name)} aria-label={p.openPicture(name)}>
				<img className="fp-wspic" src={src} alt={path} loading="lazy" onError={() => setGone(true)} />
			</a>
			{canWrite ? (given ? <p className="fp-meta" role="status">{p.givenToModels}</p> : (
				<div className="fp-row"><Act label={`${p.giveToModels}: ${name}`} tip="pictures" lang={lang} onClick={() => void give()}>{p.giveToModels}</Act></div>
			)) : null}
		</>
	);
}

/** The note on a file the models cannot read, by a member: they get it with the file's name, kind and size. */
function FileNoteForm({ lang, p, rid, f, canWrite, act, reload }: { lang: Lang; p: PageText; rid: string; f: { path: string; note?: string }; canWrite: boolean; act: (fn: () => Promise<unknown>) => Promise<boolean>; reload: () => Promise<unknown> }) {
	const [text, setText] = useState(f.note ?? "");
	if (!canWrite) return f.note ? <p className="fp-meta">{p.fileNote}: {f.note}</p> : null;
	return (
		<div className="fp-filenote">
			<Field label={`${p.fileNote}: ${f.path}`} tip="filenote" lang={lang} maxLength={1000} value={text} placeholder={p.fileNoteHint} onChange={(e) => setText(e.target.value)} />
			<Act label={p.saveNote} tip="filenote" lang={lang} disabled={text === (f.note ?? "")} onClick={() => void act(async () => { await api(`/rooms/${rid}/filenote`, { path: f.path, text }); await reload(); })} />
		</div>
	);
}

/** Files of a member into `material/` of the room's project folder (server/files.ts): chosen, or dropped onto the
 *  part on a desk. A later task's copy has them. */
function UploadFiles({ lang, p, rid, act }: { lang: Lang; p: PageText; rid: string; act: (fn: () => Promise<unknown>) => Promise<boolean> }) {
	const [busy, setBusy] = useState(false);
	const [done, setDone] = useState<string[]>([]);
	const send = (files: File[]) => act(async () => {
		setBusy(true);
		try { for (const f of files.slice(0, 20)) { const r = await sendFile(rid, f); setDone((cur) => [...cur, r]); } }
		finally { setBusy(false); }
	});
	return (
		<details className="fp-fold">
			<summary>{p.upload} <HelpTip id="upload" lang={lang} label={p.upload} /></summary>
			<div className="fp-drop" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); void send([...e.dataTransfer.files]); }}>
				<Field label={p.uploadPick} tip="upload" lang={lang} type="file" multiple disabled={busy} onChange={(e) => { const got = [...(e.target.files ?? [])]; e.target.value = ""; void send(got); }} />
				<p className="fp-meta">{busy ? p.uploading : p.uploadNote}</p>
			</div>
			{done.length ? <ul className="fp-files">{done.map((x) => <li key={x}><span className="fp-path">{x}</span></li>)}</ul> : null}
		</details>
	);
}

/** Sends one file to the project folder; the ID is drawn once, so a second try after a lost reply is one file. */
async function sendFile(rid: string, f: File): Promise<string> {
	const id = `u${crypto.getRandomValues(new Uint32Array(3)).reduce((s, n) => s + n.toString(36), "")}`.slice(0, 24).padEnd(12, "0");
	for (let attempt = 0; ; attempt++) {
		try {
			const r = await fetch(`/api/rooms/${rid}/upload?id=${id}&name=${encodeURIComponent(f.name)}`, { method: "POST", headers: { "content-type": "application/octet-stream", "x-forum-admin": "1", ...authHeaders() }, body: f });
			const data = (await r.json().catch(() => ({}))) as { error?: string; upload?: { workspace: string; path: string; kind: string } };
			if (!r.ok) throw Object.assign(new Error(`${f.name}: ${data.error || r.statusText}`), { final: true });
			return `${data.upload!.workspace}/${data.upload!.path} (${data.upload!.kind})`;
		} catch (e) {
			if ((e as { final?: boolean }).final || attempt >= 2) throw e;
			await new Promise((ok) => setTimeout(ok, 1000 * (attempt + 1)));
		}
	}
}

/** The task's pictures for the models (server/images.ts): each shown with its description, which a member corrects;
 *  a member adds more (reduced in the browser first) or removes one. */
function TaskPictures({ lang, p, rid, blockId, count, canWrite, act }: { lang: Lang; p: PageText; rid: string; blockId: string; count: number; canWrite: boolean; act: (fn: () => Promise<unknown>) => Promise<boolean> }) {
	const [pics, setPics] = useState<TaskPicture[] | null>(count ? null : []);
	const [busy, setBusy] = useState(false);
	const load = () => api<{ images: TaskPicture[] }>(`/rooms/${rid}/images/${blockId}`).then((x) => setPics(x.images)).catch(() => setPics([]));
	useEffect(() => { if (count) void load(); }, [rid, blockId, count]);
	const add = (files: File[]) => act(async () => {
		setBusy(true);
		try { for (const f of files.slice(0, 12)) await sendPicture(rid, blockId, f.name, await reducePicture(f)); }
		finally { setBusy(false); await load(); }
	});
	return (
		<details className="fp-fold" open={count > 0}>
			<summary>{p.pictures}{count ? ` (${count})` : ""} <HelpTip id="pictures" lang={lang} label={p.pictures} /></summary>
			{pics === null ? <Skeleton label={p.loading} /> : pics.length ? (
				<ul className="fp-pics">
					{pics.map((x) => <Picture key={x.imageId + (x.note?.ts ?? 0)} lang={lang} p={p} rid={rid} x={x} canWrite={canWrite} act={act} reload={load} />)}
				</ul>
			) : <p className="fp-empty">{p.noPictures}</p>}
			{canWrite ? (
				<>
					<Field label={p.addPictures} tip="pictures" lang={lang} type="file" multiple accept="image/*" disabled={busy} onChange={(e) => { const got = [...(e.target.files ?? [])]; e.target.value = ""; void add(got); }} />
					<p className="fp-meta">{busy ? p.reducing : p.picturesGo}</p>
				</>
			) : null}
		</details>
	);
}

/** One picture: the reduced copy, its size, the description that counts (by which model or person) and its correction. */
function Picture({ lang, p, rid, x, canWrite, act, reload }: { lang: Lang; p: PageText; rid: string; x: TaskPicture; canWrite: boolean; act: (fn: () => Promise<unknown>) => Promise<boolean>; reload: () => Promise<unknown> }) {
	const [text, setText] = useState(x.note?.text ?? "");
	const base = `/rooms/${rid}/images/${x.blockId}/${x.imageId}`;
	return (
		<li className="fp-pic">
			<a className="fp-pic-img" href={`/api${base}`} target="_blank" rel="noopener noreferrer" title={p.openPicture(x.name)} aria-label={p.openPicture(x.name)}>
				<img src={`/api${base}`} alt={x.note?.text ?? x.name} width={x.width} height={x.height} loading="lazy" />
			</a>
			<div className="fp-pic-head">
				<b title={x.name}>{x.name}</b>
				<span className="fp-meta">{x.width} × {x.height} · {Math.ceil(x.bytes / 1000)} kB</span>
			</div>
			<p className="fp-meta">{x.note ? p.describedBy(x.note.by) : p.notDescribed}</p>
			{canWrite ? (
				<>
					<Area label={p.pictureNote} tip="picturenote" lang={lang} rows={text.length > 160 ? 6 : 3} maxLength={2000} value={text} onChange={(e) => setText(e.target.value)} />
					<div className="fp-row fp-pic-acts">
						<Act label={`${p.saveNote}: ${p.pictureNote}`} tip="picturenote" lang={lang} disabled={!text.trim() || text === (x.note?.text ?? "")} onClick={() => void act(async () => { await api(`${base}/note`, { text }); await reload(); })}>{p.saveNote}</Act>
						<Act kind="danger" label={`${p.removePicture}: ${x.name}`} tip="pictures" lang={lang} onClick={() => void act(async () => { await api(`${base}/remove`, {}); await reload(); })}>{p.removePicture}</Act>
					</div>
				</>
			) : x.note ? <p className="fp-pic-note">{x.note.text}</p> : null}
		</li>
	);
}

type FolderIn = { workspace: string; path: string };
type LinkState = { agent: string; files: { tenant: string; host: string; page?: string } | null; link: { read: FolderIn | null; project: FolderIn } | null };

/** The room's link to folders in spaces-files, for its owner (server/files.ts): the agent's name and the steps, the two
 *  folders, check, link and unlink. */
function RoomLinkForm({ lang, p, rid, act }: { lang: Lang; p: PageText; rid: string; act: (fn: () => Promise<unknown>) => Promise<boolean> }) {
	const [st, setSt] = useState<LinkState | null>(null);
	const [read, setRead] = useState<FolderIn>({ workspace: "", path: "" });
	const [project, setProject] = useState<FolderIn>({ workspace: "", path: "" });
	const [seen, setSeen] = useState<string[] | null>(null);
	const load = () => api<LinkState>(`/rooms/${rid}/link`).then((x) => {
		setSt(x);
		if (x.link) { setRead(x.link.read ?? { workspace: "", path: "" }); setProject(x.link.project); }
	}).catch(() => {});
	const body = () => ({ ...(read.workspace.trim() ? { read } : {}), ...(project.workspace.trim() ? { project } : {}) });
	const run = (action: "check" | "link" | "unlink") => act(async () => {
		const r = await api<{ check?: { workspaces: string[] }; link: LinkState["link"] }>(`/rooms/${rid}/link`, { action, ...(action === "unlink" ? {} : body()) });
		if (r.check) setSeen(r.check.workspaces);
		setSt((cur) => (cur ? { ...cur, link: r.link } : cur));
	});
	const name = (f: FolderIn) => (f.path ? `${f.workspace}/${f.path}` : f.workspace);
	/** spaces-files' consent page (its /link) asking for the two folders: the owner answers there, signed in as
	 *  themselves; the address only proposes, what is granted is what they tick on folders they own. */
	const consentUrl = (files: NonNullable<LinkState["files"]> & { page: string }) => {
		const q = new URLSearchParams({ tenant: files.tenant, host: files.host, agent: st!.agent });
		const clean = (f: FolderIn) => name({ workspace: f.workspace.trim(), path: f.path.trim().replace(/^\/+|\/+$/g, "") });
		if (read.workspace.trim()) q.append("viewer", clean(read));
		if (project.workspace.trim()) q.append("editor", clean(project));
		return `${files.page.replace(/\/+$/, "")}/link?${q}`;
	};
	const folder = (label: string, v: FolderIn, set: (f: FolderIn) => void) => (
		<fieldset className="fp-folder">
			<legend>{label}</legend>
			<div className="fp-row">
				<Field label={p.wsName} tip="folders" lang={lang} value={v.workspace} maxLength={120} list={`fp-ws-${rid}`} onChange={(e) => set({ ...v, workspace: e.target.value })} />
				<Field label={p.folderPath} tip="folders" lang={lang} value={v.path} maxLength={400} onChange={(e) => set({ ...v, path: e.target.value })} />
			</div>
		</fieldset>
	);
	return (
		<details className="fp-fold" onToggle={(e) => { if ((e.target as HTMLDetailsElement).open && !st) void load(); }}>
			<summary>{p.workspace} <HelpTip id="roomlink" lang={lang} label={p.workspace} /></summary>
			{!st ? <Skeleton label={p.loading} /> : !st.files ? <p className="fp-empty">{p.noFiles}</p> : (
				<>
					<p className="fp-meta">{p.linkIntro}</p>
					<ol className="fp-meta fp-steps">{p.linkSteps(st.agent, st.files.host, st.files.tenant).map((x) => <li key={x}>{x}</li>)}</ol>
					{st.link ? <p role="status">{p.linked(st.link.read ? name(st.link.read) : null, name(st.link.project))}</p> : null}
					{folder(p.readFolder, read, setRead)}
					{folder(p.projectFolder, project, setProject)}
					<datalist id={`fp-ws-${rid}`}>{(seen ?? []).map((w) => <option key={w} value={w} />)}</datalist>
					{seen ? <p className="fp-meta" role="status">{p.sees(seen)}</p> : null}
					{st.files.page ? (
						<p className="fp-meta">
							<a className="btn" href={consentUrl(st.files as NonNullable<LinkState["files"]> & { page: string })} target="_blank" rel="noopener noreferrer">{p.askConsent}</a>{" "}
							<HelpTip id="consent" lang={lang} label={p.askConsent} /> {p.consentNote}
						</p>
					) : null}
					<p className="fp-meta">{p.excerpts}</p>
					<div className="fp-row">
						<Act label={p.check} tip="linkcheck" lang={lang} onClick={() => void run("check")} />
						<Act kind="primary" label={p.link} tip="roomlink" lang={lang} disabled={!project.workspace.trim()} onClick={() => void run("link")} />
						<Act kind="danger" label={p.unlink} tip="roomlink" lang={lang} disabled={!st.link} onClick={() => void run("unlink")} />
					</div>
				</>
			)}
		</details>
	);
}
