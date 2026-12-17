"use client";
// A room of the FORUM page (docs/forum-seite-plan-2026-11-26.en.md, sections 4 and 10): three panes, Files (the
// material of the task shown), Table (the tasks, the run, the discussion and the questions to the person) and Plan
// (the document with its versions, objections and ballots). Above 1100 px all three side by side; from 760 px Table and
// Plan, Files as a drawer; below, one pane with a bar of the three at the bottom. The pane shown is the address's hash
// (#files, #table, #plan), so a link can name it.
import { useEffect, useState } from "react";
import { HelpTip } from "../HelpTip.tsx";
import { api, firstLine } from "../lib/api.ts";
import type { DirectList, Table, TaskPicture } from "../lib/forum-types.ts";
import { PICTURE, reducePicture, sendPicture } from "../lib/pictures.ts";
import { authHeaders } from "../lib/me.ts";
import type { Text } from "../lib/texts.ts";
import type { Lang } from "../lib/theme.ts";
import { useRoom } from "../lib/use-room.ts";
import { DocPane, OutcomePanel, RunPanel, TalkPane } from "../panes.tsx";
import { Act, Area, Choice, Field } from "./controls.tsx";
import { Skeleton, type RoomRow } from "./ForumPage.tsx";
import { SaveDocs } from "./SaveDocs.tsx";
import { GithubPush } from "./GithubPush.tsx";
import { Adopt } from "./Adopt.tsx";
import { StatusLine } from "./StatusLine.tsx";
import { OpenQuestions } from "./OpenQuestions.tsx";
import { nextStep, runHeading } from "../lib/next-step.ts";
import { Register } from "./Register.tsx";
import { Scripts } from "./Scripts.tsx";
import { CloseRoom, EncryptRoom, reopen, RoomUnlock } from "./RoomCrypt.tsx";
import type { PageText } from "./texts.ts";
import { NewTask } from "./TaskForm.tsx";
import { StartRun } from "./RunForm.tsx";
import { RoomDefaultsForm } from "./RoomDefaults.tsx";
import { RoomLinkForm } from "./RoomLink.tsx";
import { Guide } from "./Guide.tsx";
import { guideKey, hadRun, showGuide, startStep } from "../lib/guide.ts";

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
	const { rid, snap, live, blocks, block, setFocus, setTableSel, docTables, sideBySide, shown, talkTable, allMessages, asked, showTalk, docKey, talkOf, said, result, resultOf, available, limits, run, runHere, answers, table, name, who, threads } = r;
	const [pane, setPane] = useState<Pane>("table");
	const [filesOpen, setFilesOpen] = useState(false);
	const [msg, setMsg] = useState("");
	// the guided path (Guide.tsx): whether the person left it or went on without a workspace, kept per room in the
	// browser; without the browser's storage the guide shows again, which is harmless
	const stored = (what: "left" | "skipped") => { try { return localStorage.getItem(guideKey(room, what)) === "1"; } catch { return false; } };
	const keep = (what: "left" | "skipped") => { try { localStorage.setItem(guideKey(room, what), "1"); } catch { /* not kept */ } };
	const [left, setLeft] = useState(() => stored("left"));
	const [skipped, setSkipped] = useState(() => stored("skipped"));
	const [forTask, setForTask] = useState(false);
	const [guideDone, setGuideDone] = useState(false);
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
	// in the guide the status line says where the room stands, without its button (the folds it opens are not there)
	const stepNow = snap ? nextStep({ lang, canWrite, models: available.length, own: r.models?.own, block, run: snap.run, rollcall: snap.rollcall, messages: allMessages, objections: said?.objections ?? [], linked: !!snap.link }) : null;
	const roomBar = (guided: boolean) => (
		<div className="fp-roombar">
			<b className="fp-roomname">{room}</b>
			<span className={"fp-live" + (live ? " is-live" : "")}>{live ? t.live : t.offline}</span>
			{row ? <span className="fp-meta">{p.role[row.role]}</span> : null}
			{snap?.crypt?.encrypted ? <><span className="fp-meta">🔒 {p.crypt.encrypted}</span>{canWrite ? <CloseRoom lang={lang} p={p} room={room} /> : null}</> : null}
			<span className="fp-spacer" />
			{snap && stepNow ? <StatusLine lang={lang} p={p} rid={rid} block={block} run={snap.run} step={guided ? { tone: stepNow.tone, line: stepNow.line } : stepNow} /> : null}
			{guided || !canWrite ? null : <OpenQuestions lang={lang} open={asked} who={who} both={!!runHere?.both || docTables.length === 2 || asked.some((x) => x.table !== asked[0]!.table)} show={showTalk} />}
			{guided ? null : <span className="fp-filesbtn"><Act label={filesOpen ? p.closeFiles : p.openFiles} tip="files" lang={lang} aria-expanded={filesOpen} onClick={() => setFilesOpen((o) => !o)} /></span>}
		</div>
	);
	// a new room (or one with a task and no run yet) opens on the guide; "Neue Aufgabe, geführt" opens it for a task
	const guideState = { canWrite, tasks: blocks.length, ran: hadRun(snap?.run, blocks), linked: !!snap?.link, skipped, left, forTask };
	if (snap && !guideDone && showGuide(guideState)) return (
		<main className="fp-main fp-guidemain">
			{roomBar(true)}
			<Guide key={forTask ? "task" : "room"} lang={lang} p={p} t={t} room={room} rid={rid} login={login} row={row} snap={snap} blocks={blocks} block={block} available={available} ownAccess={r.models?.own} sets={r.models?.sets} limits={limits} start={startStep(guideState)} forTask={forTask} skipped={skipped}
				onSkip={() => { keep("skipped"); setSkipped(true); }} onLeave={() => { keep("left"); setLeft(true); setForTask(false); }} onMade={(id) => { setFocus(id); setTableSel(null); }} onDone={() => { setGuideDone(true); setForTask(false); }} act={act} />
			{msg ? <p className="fp-error" role="alert">{msg}</p> : null}
		</main>
	);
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
			{block.direct ? <DirectCalls key={`direct-${block.blockId}-${block.direct}`} lang={lang} p={p} locale={locale} rid={rid} blockId={block.blockId} /> : null}
			<Scripts key={`scripts-${block.blockId}`} lang={lang} p={p} rid={rid} blockId={block.blockId} canWrite={canWrite} act={act} stamp={`${snap.lines.length}:${snap.lines.at(-1)?.ts ?? 0}`} />
			<Register lang={lang} p={p} rid={rid} canWrite={canWrite} act={act} stamp={`${snap.lines.length}:${snap.lines.at(-1)?.ts ?? 0}`} />
			</>}
		</section>
	);

	return (
		<main className={`fp-room fp-room--${pane}${filesOpen ? " fp-room--drawer" : ""}${typing ? " fp-room--typing" : ""}`}>
			{roomBar(false)}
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
						{(!login || row?.role === "owner") ? <RoomLinkForm lang={lang} p={p} rid={rid} act={act} /> : null}
						{canWrite && blocks.length ? <div className="fp-row"><Act label={p.guideTask} tip="guide" lang={lang} onClick={() => { setForTask(true); setGuideDone(false); }} /></div> : null}
						{!canWrite ? (block ? <p className="fp-meta">{p.viewer}</p> : null) : <NewTask lang={lang} p={p} t={t} rid={rid} open={!block} linked={!!snap.link} others={blocks.filter((b) => b.doc).map((b) => ({ blockId: b.blockId, label: `${b.name ?? firstLine(b.brief, 50)}${b.accepted ? ` · ${p.isAccepted(b.accepted.version)}` : ` · ${p.isDraft}`}` }))} act={act} onMade={(id) => { setFocus(id); setTableSel(null); }} />}
						{runHere ? <RunPanel t={t} locale={locale} runHere={runHere} table={table} answers={answers} forecast={snap.forecast} /> : null}
						{canWrite && block ? <StartRun key={JSON.stringify(snap.defaults ?? {})} lang={lang} p={p} t={t} rid={rid} blockId={block.blockId} available={available} ownAccess={r.models?.own} sets={r.models?.sets} pictures={(block.images ?? 0) > 0} roundsSoFar={snap.run && !snap.run.active && snap.run.blockId === block.blockId ? (snap.run.roundsBefore ?? 0) + (snap.run.round ?? 0) : 0} limits={limits} visitorUsd={snap.visitorUsd ?? 0} defaults={snap.defaults ?? {}} active={!!run?.active} heading={runHeading(lang, snap.run, block.blockId)} act={act} /> : null}
						{login && row?.role === "owner" && snap.crypt && !snap.crypt.encrypted && !snap.run?.active ? <EncryptRoom lang={lang} p={p} room={room} onDone={() => setMsg("")} /> : null}
						{(!login || row?.role === "owner") ? <RoomDefaultsForm lang={lang} p={p} t={t} rid={rid} available={available} defaults={snap.defaults ?? {}} act={act} /> : null}
						{msg ? <p className="fp-error" role="alert">{msg}</p> : null}
						{block ? <TalkPane t={t} lang={lang} block={block} said={said} docTables={talkTable !== shown ? ["A", "B"] : docTables} shown={talkTable} name={name} who={who} threads={threads} send={send} /> : null}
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
						{login && canWrite ? <GithubPush key={block.blockId} lang={lang} rid={rid} block={block} act={act} /> : null}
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
		try { for (const f of files.slice(0, PICTURE.perTaskView)) await sendPicture(rid, blockId, f.name, await reducePicture(f)); }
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

/** The task's single calls over MCP (server/direct.ts): what a program asked a model one at a time, with model, state,
 *  tokens and cost, newest first; never the prompts or answers. */
function DirectCalls({ lang, p, locale, rid, blockId }: { lang: Lang; p: PageText; locale: string; rid: string; blockId: string }) {
	const [list, setList] = useState<DirectList | null>(null);
	useEffect(() => { api<DirectList>(`/rooms/${rid}/direct/${blockId}`).then(setList).catch(() => setList({ calls: [], total: { calls: 0, answered: 0, failed: 0, waiting: 0, costUsd: 0, worstUsd: 0, tokensIn: 0, tokensOut: 0 }, more: false })); }, [rid, blockId]);
	const n = (x: number) => x.toLocaleString(locale);
	const usd = (x: number) => x.toLocaleString(locale, { minimumFractionDigits: 4, maximumFractionDigits: 4 });
	return (
		<details className="fp-fold">
			<summary>{p.directCalls}{list ? ` (${list.total.calls})` : ""} <HelpTip id="directcalls" lang={lang} label={p.directCalls} /></summary>
			{list === null ? <Skeleton label={p.loading} /> : (
				<>
					<p className="fp-meta" role="status">{p.directTotal(list.total.calls, list.total.answered, usd(list.total.costUsd), n(list.total.tokensIn), n(list.total.tokensOut))}</p>
					{list.more ? <p className="fp-meta">{p.directMore}</p> : null}
					<ul className="fp-files">
						{list.calls.map((c) => (
							<li key={c.callId}>
								<b>{c.model}</b>
								<span className="fp-meta">{new Date(c.ts).toLocaleString(locale)} · {p.directState[c.state] ?? c.state} · {p.directPictures(c.pictures)}{c.tokensIn !== undefined ? ` · ${n(c.tokensIn)} / ${n(c.tokensOut ?? 0)} ${p.directTokens}` : ""}{c.costUsd !== undefined ? ` · ${usd(c.costUsd)} USD` : ""}{c.subscription ? ` · ${p.directSub}` : ""}</span>
							</li>
						))}
					</ul>
				</>
			)}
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
