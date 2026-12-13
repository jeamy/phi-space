"use client";
// A task's document onto a branch of the person's GitHub repository (docs/forum-github-plan-2026-12-02.en.md, phase 4;
// server/hub.ts `githubPush`): the files a save writes (the document, and for an accepted version the scripts it
// cites) and the code files the document carries ("```c file=src/ruler.c", github.ts codeFilesIn), first shown, then pushed on a second click. Always with the person's own GitHub connection, never to the
// default branch, never forced; the sources process does it.
import { useEffect, useState } from "react";
import { api } from "../lib/api.ts";
import type { Block } from "../lib/forum-types.ts";
import type { Lang } from "../lib/theme.ts";
import { Act, Choice, Field } from "./controls.tsx";
import { HelpTip } from "../HelpTip.tsx";

type Repo = { name: string; private: boolean };
type Preview = { repo: string; branch: string; digest: string; publicTarget: boolean; privateSource: boolean; treeTruncated: boolean; files: Array<{ path: string; bytes: number; code?: true; overwrites?: true }>; skipped: string[]; version: number; accepted: boolean };
type Pushed = { repo: string; branch: string; commit: string; created: boolean; unchanged?: boolean; url: string; base: string };

const W = {
	de: {
		title: "Nach GitHub", what: "Schreibt das Dokument, die Code-Dateien, die es enthält (C, TypeScript, …), und, bei einer angenommenen Fassung, die Skripte, die es zitiert, als einen Commit auf einen eigenen Branch deines Repositories. Nie auf den Hauptbranch, nie mit Force.",
		more: "Die Liste ist begrenzt. Gib den vollständigen Namen eines weiteren freigegebenen Repositories ein.", load: "Meine GitHub-Repositories laden", repo: "Repository", branch: "Branch", folder: "Ordner im Repository", folderPh: "forum", branchPh: "forum/<name>",
		preview: "Vorschau", push: "Auf den Branch committen", cancel: "Abbrechen",
		files: (n: number) => `${n} ${n === 1 ? "Datei" : "Dateien"}:`, version: (v: number, a: boolean) => `Fassung ${v}${a ? ", angenommen" : ", nicht angenommen: die Skripte kommen erst mit einer angenommenen Fassung mit"}`,
		code: "Code-Datei aus dem Dokument, Pfad ab der Wurzel des Repositories", skipped: (p: string[]) => `Nicht geschrieben (Pfad nicht erlaubt): ${p.join(", ")}`,
		ci: "Ein Push auf einen Branch kann die Automatisierung des Repositories starten (GitHub Actions mit „on: push“), mit Code, den Modelle geschrieben haben.",
		overwrite: "Ersetzt eine vorhandene Datei", truncated: "GitHub hat nur einen Teil des Dateibaums geliefert. Weitere Zieldateien können überschrieben werden.", public: "Öffentliches Repository", privateSource: "Dieser Raum verwendet private GitHub-Quellen.", publish: "Öffentlich veröffentlichen und committen",
		done: (x: Pushed) => `${x.unchanged ? "Unverändert auf" : x.created ? "Neuer Branch" : "Commit auf"} ${x.branch} in ${x.repo}: ${x.commit.slice(0, 7)}`, open: "Auf GitHub ansehen",
		none: "Deine GitHub-Verbindung erreicht noch kein Repository (Einstellungen → GitHub).",
	},
	en: {
		title: "To GitHub", what: "Writes the document, the code files it holds (C, TypeScript, …) and, for an accepted version, the scripts it cites as one commit onto a branch of your repository of its own. Never the main branch, never forced.",
		more: "The list is limited. Enter the full name of another repository you granted access to.", load: "Load my GitHub repositories", repo: "Repository", branch: "Branch", folder: "Folder in the repository", folderPh: "forum", branchPh: "forum/<name>",
		preview: "Preview", push: "Commit to the branch", cancel: "Cancel",
		files: (n: number) => `${n} file${n === 1 ? "" : "s"}:`, version: (v: number, a: boolean) => `version ${v}${a ? ", accepted" : ", not accepted: the scripts come along only with an accepted version"}`,
		code: "code file from the document, path from the repository's root", skipped: (p: string[]) => `Not written (path not allowed): ${p.join(", ")}`,
		ci: "A push to a branch can start the repository's automation (GitHub Actions with “on: push”), with code models wrote.",
		overwrite: "Replaces an existing file", truncated: "GitHub returned only part of the tree. Other destination files may be overwritten.", public: "Public repository", privateSource: "This room uses private GitHub sources.", publish: "Publish publicly and commit",
		done: (x: Pushed) => `${x.unchanged ? "Unchanged on" : x.created ? "New branch" : "Commit on"} ${x.branch} in ${x.repo}: ${x.commit.slice(0, 7)}`, open: "See it on GitHub",
		none: "Your GitHub connection reaches no repository yet (Settings → GitHub).",
	},
} as const;

const newId = () => `p${crypto.getRandomValues(new Uint32Array(3)).reduce((s, n) => s + n.toString(36), "")}`.slice(0, 24).padEnd(12, "0");

/** The repository a task's source came from, when it is on GitHub: offered first. */
const sourceRepo = (block: Block) => block.sources.map((x) => /^https:\/\/github\.com\/([^/]+\/[^/]+?)(?:\.git)?$/.exec(x.url ?? "")?.[1]).find(Boolean) ?? "";

export function GithubPush({ lang, rid, block, act }: { lang: Lang; rid: string; block: Block; act: (fn: () => Promise<unknown>) => Promise<boolean> }) {
	const w = W[lang];
	const [repos, setRepos] = useState<Repo[] | null>(null);
	const [repo, setRepo] = useState("");
	const [more, setMore] = useState(false);
	const [branch, setBranch] = useState("");
	const [folder, setFolder] = useState("forum");
	const [shown, setShown] = useState<(Preview & { id: string }) | null>(null);
	const [pushed, setPushed] = useState<Pushed | null>(null);
	const [busy, setBusy] = useState(false);
	// offered to a person connected to GitHub only
	const [linked, setLinked] = useState(false);
	useEffect(() => { api<{ login?: string }>("/me/github").then((x) => setLinked(!!x.login)).catch(() => setLinked(false)); }, []);
	const load = () => act(async () => {
		const r = await api<{ repos: Repo[]; more?: boolean }>("/me/github/repos", {});
		setRepos(r.repos);
		setMore(!!r.more);
		const from = sourceRepo(block);
		setRepo(r.repos.find((x) => x.name.toLowerCase() === from.toLowerCase())?.name ?? r.repos[0]?.name ?? "");
	});
	const body = (id: string, preview: boolean) => ({ repo, ...(branch.trim() ? { branch: branch.trim() } : {}), folder: folder.trim(), id, preview });
	const preview = () => act(async () => {
		setPushed(null);
		const id = newId();
		const r = await api<{ preview: Preview }>(`/rooms/${rid}/github/${block.blockId}`, body(id, true));
		setShown({ ...r.preview, id });
	});
	const push = async () => {
		if (!shown) return;
		setBusy(true);
		try {
			await act(async () => {
				const r = await api<{ push: Pushed }>(`/rooms/${rid}/github/${block.blockId}`, { ...body(shown.id, false), digest: shown.digest, publish: shown.publicTarget });
				setPushed(r.push); setShown(null);
			});
		} finally { setBusy(false); }
	};
	if (!linked) return null;
	return (
		<details className="fp-fold" id="fp-github">
			<summary>{w.title} <HelpTip id="githubpush" lang={lang} label={w.title} /></summary>
			<p className="fp-meta">{w.what}</p>
			{!repos ? <div className="fp-row"><Act label={w.load} tip="githubpush" lang={lang} onClick={() => void load()} /></div>
				: !repos.length ? <p className="fp-meta">{w.none}</p> : (
				<>
					<div className="fp-row">
						<Choice label={w.repo} tip="githubpush" lang={lang} value={repo} onChange={(e) => { setRepo(e.target.value); setShown(null); }}>{repos.map((r) => <option key={r.name} value={r.name}>{r.name}</option>)}</Choice>
						<Field label={w.branch} tip="githubpush" lang={lang} value={branch} maxLength={67} placeholder={w.branchPh} onChange={(e) => { setBranch(e.target.value); setShown(null); }} />
						<Field label={w.folder} tip="githubpush" lang={lang} value={folder} maxLength={200} placeholder={w.folderPh} onChange={(e) => { setFolder(e.target.value); setShown(null); }} />
					</div>
					{more && <p className="fp-meta">{w.more}</p>}
						{!shown ? <div className="fp-row"><Act label={w.preview} tip="githubpush" lang={lang} disabled={!repo} onClick={() => void preview()} /></div> : (
						<div className="fp-step">
							<p><b>{shown.repo}</b> · {shown.branch} · {w.version(shown.version, shown.accepted)}</p>
							<p className="fp-meta">{w.files(shown.files.length)}</p>
							<ul className="fp-files">{shown.files.map((f) => <li key={f.path}><b>{f.path}</b> <span className="fp-meta">{(f.bytes / 1000).toFixed(1)} kB{f.code ? ` · ${w.code}` : ""}{f.overwrites ? ` · ${w.overwrite}` : ""}</span></li>)}</ul>
							{shown.skipped?.length ? <p className="fp-meta">{w.skipped(shown.skipped)}</p> : null}
							{shown.treeTruncated && <p className="fp-meta">{w.truncated}</p>}
							{(shown.publicTarget || shown.privateSource) && <p className="fp-meta">{shown.publicTarget ? w.public : ""}{shown.publicTarget && shown.privateSource ? " · " : ""}{shown.privateSource ? w.privateSource : ""}</p>}
							<p className="fp-meta">{w.ci}</p>
							<div className="fp-row">
								<Act kind="primary" label={shown.publicTarget ? w.publish : w.push} tip="githubpush" lang={lang} disabled={busy} onClick={() => void push()} />
								<Act label={w.cancel} tip="githubpush" lang={lang} disabled={busy} onClick={() => setShown(null)} />
							</div>
						</div>
					)}
				</>
			)}
			{pushed ? <p role="status">{w.done(pushed)} · <a href={pushed.url} target="_blank" rel="noreferrer noopener">{w.open}</a></p> : null}
		</details>
	);
}
