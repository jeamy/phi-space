"use client";
// A new task of a room (docs/forum-bedienung-plan-2026-11-29.en.md, 4.6): the fold "Neue Aufgabe" and step 3 of the
// guide (Guide.tsx) use the same form.
import { useEffect, useState, type ReactNode } from "react";
import { HelpTip } from "../HelpTip.tsx";
import { api } from "../lib/api.ts";
import { PICTURE, reducePicture, sendPicture } from "../lib/pictures.ts";
import type { Text } from "../lib/texts.ts";
import type { Lang } from "../lib/theme.ts";
import { Act, Area, Choice, Field, Tick } from "./controls.tsx";
import type { PageText } from "./texts.ts";

/** The words of the GitHub choice (docs/forum-github-plan-2026-12-02.en.md, phase 2). */
const G = {
	de: {
		load: "Meine GitHub-Repositories laden", repo: "Repository von GitHub", none: "keins", ref: "Branch, Tag oder Commit", empty: "Deine GitHub-Verbindung erreicht noch kein Repository. Gib unter Einstellungen → GitHub mit „Repositories freigeben“ welche frei.",
		note: "Was die Modelle aus dem Repository lesen, sehen alle in diesem Raum, und Auszüge gehen an die Modellanbieter. FORUM fixiert den aktuellen Commit.", priv: "privat",
		share: "Ich teile dieses private Repository mit allen jetzigen und späteren Mitgliedern dieses Raums",
		gone: "Gelesen wird über deine GitHub-Verbindung. Trennst du sie, können die Modelle diese Quelle nicht mehr lesen, für niemanden im Raum, bis du dich mit demselben GitHub-Konto wieder verbindest. Bereits erzeugte Texte und Ergebnisse bleiben im Raum.",
	},
	en: {
		load: "Load my GitHub repositories", repo: "Repository from GitHub", none: "none", ref: "Branch, tag or commit", empty: "Your GitHub connection reaches no repository yet. Give some under Settings → GitHub with \u201cGive repositories\u201d.",
		note: "What the models read from the repository, everyone in this room sees, and excerpts go to the model providers. FORUM pins the current commit.", priv: "private",
		share: "I share this private repository with all current and future members of this room",
		gone: "It is read through your GitHub connection. If you disconnect it, the models can no longer read this source, for nobody in the room, until you connect the same GitHub account again. Text and results already produced stay in the room.",
	},
} as const;

/** A person's GitHub repositories for a task's source: offered when they are connected, loaded when asked for. */
function GithubPick({ lang, value, onChange, ghRef, onRef, share, onShare }: { lang: Lang; value: string; onChange: (v: string, priv: boolean) => void; ghRef: string; onRef: (v: string) => void; share: boolean; onShare: (v: boolean) => void }) {
	const g = G[lang];
	const [login, setLogin] = useState<string | null>(null);
	const [repos, setRepos] = useState<Array<{ name: string; private: boolean }> | null>(null);
	const [err, setErr] = useState("");
	useEffect(() => { api<{ login?: string }>("/me/github").then((x) => setLogin(x.login ?? null)).catch(() => setLogin(null)); }, []);
	if (!login) return null;
	return (
		<>
			{!repos ? <Act label={g.load} tip="github" lang={lang} onClick={() => { setErr(""); api<{ repos: Array<{ name: string; private: boolean }> }>("/me/github/repos", {}).then((x) => setRepos(x.repos)).catch((e) => setErr((e as Error).message)); }} />
				: !repos.length ? <p className="fp-meta">{g.empty}</p> : (
				<div className="fp-row">
					<Choice label={g.repo} tip="github" lang={lang} value={value} onChange={(e) => onChange(e.target.value, !!repos.find((r) => r.name === e.target.value)?.private)}><option value="">{g.none}</option>{repos.map((r) => <option key={r.name} value={r.name}>{r.name}{r.private ? ` (${g.priv})` : ""}</option>)}</Choice>
					{value ? <Field label={g.ref} tip="github" lang={lang} value={ghRef} maxLength={100} placeholder="main" onChange={(e) => onRef(e.target.value)} /> : null}
				</div>
			)}
			{value ? <p className="fp-meta">{g.note} {g.gone}</p> : null}
			{value && repos?.find((r) => r.name === value)?.private ? <Tick label={g.share} tip="github" lang={lang} checked={share} onChange={(e) => onShare(e.target.checked)} /> : null}
			{err ? <p className="fp-error" role="alert">{err}</p> : null}
		</>
	);
}

/** A new task: a plan or a document with its name, the brief, the document's language, optionally an outline,
 *  criteria, documents to read and the room's other documents. */
export function NewTask({ lang, p, t, rid, open, linked, others, act, onMade, guided }: { lang: Lang; p: PageText; t: Text; rid: string; open: boolean; linked: boolean; others: Array<{ blockId: string; label: string }>; act: (fn: () => Promise<unknown>) => Promise<boolean>; onMade: (blockId: string) => void;
	/** In the guide (step 3): not a fold, the outline, criteria, documents and pictures under "Mehr". */
	guided?: boolean }) {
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
	// how the models get the pictures (server/images.ts pictureMode): "" decides by their number when a run starts
	const [picMode, setPicMode] = useState<"" | "inline" | "view">("");
	const [describe, setDescribe] = useState<"" | "all" | "none">("");
	const picCap = picMode === "inline" ? PICTURE.perTask : PICTURE.perTaskView;
	const [ghRepo, setGhRepo] = useState("");
	const [ghRef, setGhRef] = useState("");
	// a private repository is shared with the room only on the person's explicit tick (hub.ts checks shareWithRoom)
	const [ghPrivate, setGhPrivate] = useState(false);
	const [ghShare, setGhShare] = useState(false);
	const addDocs = async (files: FileList | null) => {
		const read = await Promise.all([...(files ?? [])].map(async (f) => ({ name: f.name, text: await f.text() })));
		setDocs((cur) => [...cur.filter((d) => !read.some((x) => x.name === d.name)), ...read]);
	};
	const create = () => act(async () => {
		const r = await api<{ blockId: string }>(`/rooms/${rid}/task`, { brief, lang: docLang, outline, criteria, kind, ...(picMode ? { pictures: picMode } : {}), ...(describe ? { describe } : {}), ...(docName.trim() ? { name: docName.trim() } : {}), ...(reads.size ? { room: [...reads] } : {}), ...(docs.length ? { docs } : {}), ...(linked && fromWs ? { files: true } : {}), ...(ghRepo ? { repo: { github: ghRepo, ...(ghPrivate && ghShare ? { shareWithRoom: true } : {}), ref: ghRef.trim() || "HEAD" } } : {}) });
		setBrief(""); setOutline(""); setCriteria(""); setDocs([]); setDocName(""); setPicMode(""); setDescribe(""); setReads(new Set()); setGhRepo(""); setGhRef(""); setGhPrivate(false); setGhShare(false); onMade(r.blockId);
		// the pictures go after the task is there, each as its reduced copy; one that fails is named, the others go on
		const failed: string[] = [];
		for (const f of pics) { try { await sendPicture(rid, r.blockId, f.name, await reducePicture(f)); } catch (e) { failed.push(`${f.name}: ${(e as Error).message}`); } }
		setPics([]);
		if (failed.length) throw new Error(`${p.pictureFailed} ${failed.join("; ")}`);
	});
	// called, not rendered as components: a component made in render would mount its fields anew on every key
	const more = (children: ReactNode) => (guided ? <details className="fp-fold fp-more"><summary>{p.more}</summary>{children}</details> : <>{children}</>);
	const wrap = (children: ReactNode) => (guided ? <div className="fp-step">{children}</div> : <details className="fp-fold" id="fp-newtask" open={open}><summary>{p.newTask}</summary>{children}</details>);
	return wrap(
		<>
			<div className="fp-row">
				<Choice label={p.taskKind} tip="taskkind" lang={lang} value={kind} onChange={(e) => setKind(e.target.value as "plan" | "document")}><option value="plan">{p.kindPlan}</option><option value="document">{p.kindDocument}</option></Choice>
				<Field label={p.docName} tip="docname" lang={lang} value={docName} maxLength={60} placeholder={kind === "document" ? p.docNameHint : "plan"} onChange={(e) => setDocName(e.target.value)} />
			</div>
			{others.length ? (
				<fieldset className="fp-folder">
					<legend>{p.readRoom} <HelpTip id="roomdocs" lang={lang} label={p.readRoom} /></legend>
					{others.map((o) => <Tick key={o.blockId} label={o.label} tip="roomdocs" lang={lang} checked={reads.has(o.blockId)} onChange={(e) => setReads((cur) => { const n = new Set(cur); if (e.target.checked) n.add(o.blockId); else n.delete(o.blockId); return n; })} />)}
				</fieldset>
			) : null}
			<Area label={t.brief} tip="brief" lang={lang} rows={5} maxLength={8000} value={brief} onChange={(e) => setBrief(e.target.value)} />
			<Choice label={t.docLang} tip="doclang" lang={lang} value={docLang} onChange={(e) => setDocLang(e.target.value as Lang)}><option value="de">Deutsch</option><option value="en">English</option></Choice>
			{linked ? <Tick label={p.fromWorkspace} tip="fromworkspace" lang={lang} checked={fromWs} onChange={(e) => setFromWs(e.target.checked)} /> : null}
			{more(<>
			<GithubPick lang={lang} value={ghRepo} onChange={(v, priv) => { setGhRepo(v); setGhPrivate(priv); setGhShare(false); }} ghRef={ghRef} onRef={setGhRef} share={ghShare} onShare={setGhShare} />
			<Area label={t.outline} tip="outline" lang={lang} rows={3} value={outline} onChange={(e) => setOutline(e.target.value)} />
			<Area label={t.criteria} tip="criteria" lang={lang} rows={3} value={criteria} onChange={(e) => setCriteria(e.target.value)} />
			<Field label={p.docs} tip="docs" lang={lang} type="file" multiple accept=".md,.markdown,.txt,.csv,.json,.yaml,.yml" onChange={(e) => { void addDocs(e.target.files); e.target.value = ""; }} />
			{docs.length ? (
				<ul className="fp-files">
					{docs.map((d) => <li key={d.name}><b>{d.name}</b> <span className="fp-meta">{(new Blob([d.text]).size / 1000).toFixed(1)} kB</span> <Act kind="danger" label={`${p.drop}: ${d.name}`} tip="docs" lang={lang} onClick={() => setDocs((cur) => cur.filter((x) => x.name !== d.name))}>{p.drop}</Act></li>)}
				</ul>
			) : null}
			<Field label={p.addPictures} tip="pictures" lang={lang} type="file" multiple accept="image/*" onChange={(e) => { const got = [...(e.target.files ?? [])]; setPics((cur) => [...cur, ...got].slice(0, picCap)); e.target.value = ""; }} />
			<Choice label={p.pictureMode} tip="picturemode" lang={lang} value={picMode} onChange={(e) => { const m = e.target.value as "" | "inline" | "view"; setPicMode(m); if (m === "inline") setPics((cur) => cur.slice(0, PICTURE.perTask)); }}><option value="">{p.modeAuto}</option><option value="inline">{p.modeInline}</option><option value="view">{p.modeView}</option></Choice>
			<Choice label={p.describeMode} tip="picturemode" lang={lang} value={describe} onChange={(e) => setDescribe(e.target.value as "" | "all" | "none")}><option value="">{p.describeAuto}</option><option value="all">{p.describeAll}</option><option value="none">{p.describeNone}</option></Choice>
			{pics.length ? (
				<ul className="fp-files">
					{pics.map((f, i) => <li key={`${f.name}-${i}`}><b>{f.name}</b> <Act kind="danger" label={`${p.drop}: ${f.name}`} tip="pictures" lang={lang} onClick={() => setPics((cur) => cur.filter((_x, j) => j !== i))}>{p.drop}</Act></li>)}
				</ul>
			) : null}
			{pics.length ? <p className="fp-meta">{p.picturesGo}</p> : null}
			</>)}
			{docs.length || (linked && fromWs) ? <p className="fp-meta">{t.sourceNote}</p> : null}
			{brief.trim() && brief.trim().length < 20 ? <p className="fp-meta">{p.briefShort}</p> : null}
			<Act kind="primary" label={t.create} tip="brief" lang={lang} disabled={brief.trim().length < 20 || (kind === "document" && !docName.trim()) || (!!ghRepo && ghPrivate && !ghShare)} onClick={() => void create()} />
		</>,
	);
}
