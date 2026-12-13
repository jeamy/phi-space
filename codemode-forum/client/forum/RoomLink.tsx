"use client";
// The room's link to folders in spaces-files (server/files.ts): the fold "Workspace" and step 2 of the guide
// (Guide.tsx) use it.
import { useEffect, useState } from "react";
import { HelpTip } from "../HelpTip.tsx";
import { api } from "../lib/api.ts";
import type { Lang } from "../lib/theme.ts";
import { Act, Field } from "./controls.tsx";
import { Skeleton } from "./ForumPage.tsx";
import type { PageText } from "./texts.ts";

type FolderIn = { workspace: string; path: string };
type LinkState = { agent: string; files: { tenant: string; host: string; page?: string } | null; link: { read: FolderIn | null; project: FolderIn } | null };

/** The room's link to folders in spaces-files, for its owner (server/files.ts): the agent's name and the steps, the two
 *  folders, check, link and unlink. */
export function RoomLinkForm({ lang, p, rid, act, guided, onLinked }: { lang: Lang; p: PageText; rid: string; act: (fn: () => Promise<unknown>) => Promise<boolean>;
	/** In the guide (step 2): not a fold, loaded at once; `onLinked` when the room is linked. */
	guided?: boolean; onLinked?: (linked: boolean) => void }) {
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
		onLinked?.(!!r.link);
	});
	useEffect(() => { if (guided) void load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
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
	const inner = (
		<>
			{!st ? <Skeleton label={p.loading} /> : !st.files ? <p className="fp-empty">{p.noFiles}</p> : (
				<>
					<p className="fp-meta">{p.linkIntro}</p>
					<ol className="fp-meta fp-steps">{p.linkSteps(st.agent, st.files.host, st.files.tenant).map((x) => <li key={x}>{x}</li>)}</ol>
					{st.link ? <p role="status">{p.linked(st.link.read ? name(st.link.read) : null, name(st.link.project))}</p> : null}
					<p>
						{st.files.page ? <><span className="act"><a className="b" href={st.files.page} target="_blank" rel="noopener noreferrer">{p.toFiles}</a>
							<HelpTip id="openfiles" lang={lang} label={p.toFiles} /></span>{" "}</> : null}
						<span className="fp-meta">{p.toFilesNote}</span>
					</p>
					{folder(p.readFolder, read, setRead)}
					{folder(p.projectFolder, project, setProject)}
					<datalist id={`fp-ws-${rid}`}>{(seen ?? []).map((w) => <option key={w} value={w} />)}</datalist>
					{seen ? <p className="fp-meta" role="status">{p.sees(seen)}</p> : null}
					{st.files.page ? (
						<p>
							<span className="act"><a className="b" href={consentUrl(st.files as NonNullable<LinkState["files"]> & { page: string })} target="_blank" rel="noopener noreferrer">{p.askConsent}</a>
							<HelpTip id="consent" lang={lang} label={p.askConsent} /></span>{" "}
							<span className="fp-meta">{p.consentNote}</span>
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
		</>
	);
	if (guided) return <div className="fp-step">{inner}</div>;
	return (
		<details className="fp-fold" onToggle={(e) => { if ((e.target as HTMLDetailsElement).open && !st) void load(); }}>
			<summary>{p.workspace} <HelpTip id="roomlink" lang={lang} label={p.workspace} /></summary>
			{inner}
		</details>
	);
}
