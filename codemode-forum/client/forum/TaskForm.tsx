"use client";
// A new task of a room (docs/forum-bedienung-plan-2026-11-29.en.md, 4.6): the fold "Neue Aufgabe" and step 3 of the
// guide (Guide.tsx) use the same form.
import { useState, type ReactNode } from "react";
import { HelpTip } from "../HelpTip.tsx";
import { api } from "../lib/api.ts";
import { reducePicture, sendPicture } from "../lib/pictures.ts";
import type { Text } from "../lib/texts.ts";
import type { Lang } from "../lib/theme.ts";
import { Act, Area, Choice, Field, Tick } from "./controls.tsx";
import type { PageText } from "./texts.ts";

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
	// called, not rendered as components: a component made in render would mount its fields anew on every key
	const more = (children: ReactNode) => (guided ? <details className="fp-fold fp-more"><summary>{p.more}</summary>{children}</details> : <>{children}</>);
	const wrap = (children: ReactNode) => (guided ? <div className="fp-step">{children}</div> : <details className="fp-fold" id="fp-newtask" open={open}><summary>{p.newTask}</summary>{children}</details>);
	return wrap(
		<>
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
			{linked ? <Tick label={p.fromWorkspace} tip="fromworkspace" lang={lang} checked={fromWs} onChange={(e) => setFromWs(e.target.checked)} /> : null}
			{more(<>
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
			</>)}
			{docs.length || (linked && fromWs) ? <p className="fp-meta">{t.sourceNote}</p> : null}
			{brief.trim() && brief.trim().length < 20 ? <p className="fp-meta">{p.briefShort}</p> : null}
			<Act kind="primary" label={t.create} tip="brief" lang={lang} disabled={brief.trim().length < 20 || (kind === "document" && !docName.trim())} onClick={() => void create()} />
		</>,
	);
}
