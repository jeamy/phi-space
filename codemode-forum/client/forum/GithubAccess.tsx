"use client";
// "GitHub" on the settings (docs/forum-github-plan-2026-12-02.en.md, phase 1): a signed-in person connects their GitHub
// account through the installation's GitHub App, chooses on GitHub which repositories FORUM may read, sees the ones it
// reaches and disconnects. The way to GitHub and back is a navigation (/github/connect, /github/callback in
// server/index.ts); the tokens stay in the sources process (server/github-host.ts).
import { useEffect, useState } from "react";
import { api } from "../lib/api.ts";
import type { Lang } from "../lib/theme.ts";
import { Act } from "./controls.tsx";
import { Skeleton } from "./ForumPage.tsx";
import type { PageText } from "./texts.ts";
import { HelpTip } from "../HelpTip.tsx";

type State = { available: boolean; install?: string; manage?: string; login?: string; since?: number };
type Repo = { name: string; private: boolean };

const O = {
	de: {
		title: "GitHub", what: "Verbinde dein GitHub-Konto, damit FORUM die Repositories lesen kann, die du auf GitHub auswählst. FORUM liest nur, es schreibt nie.",
		off: "Diese Installation bietet keine Verbindung zu GitHub an.", connect: "Mit GitHub verbinden", as: (l: string) => `Verbunden als ${l}.`,
		choose: "Repositories auf GitHub wählen", manage: "Auf GitHub verwalten", show: "Repositories zeigen", unlink: "Trennen", unlinked: "Getrennt.",
		none: "FORUM erreicht noch kein Repository. Wähle auf GitHub welche aus und lass sie dann hier zeigen.", priv: "privat", more: "Es gibt noch mehr; gezeigt sind die ersten 300.",
		where: "Die Zugangsdaten liegen in einer Datei nur für dich, beim Quellen-Prozess auf diesem Server, nicht im gemeinsamen Space. Wer den Server betreibt, könnte sie lesen.",
	},
	en: {
		title: "GitHub", what: "Connect your GitHub account so that FORUM can read the repositories you choose on GitHub. FORUM only reads, it never writes.",
		off: "This installation offers no connection to GitHub.", connect: "Connect GitHub", as: (l: string) => `Connected as ${l}.`,
		choose: "Choose repositories on GitHub", manage: "Manage on GitHub", show: "Show repositories", unlink: "Disconnect", unlinked: "Disconnected.",
		none: "FORUM reaches no repository yet. Choose some on GitHub, then show them here.", priv: "private", more: "There are more; the first 300 are shown.",
		where: "The credentials lie in a file just for you, with the sources process on this server, not in the shared Space. Whoever runs the server could read them.",
	},
} as const;

export function GithubAccess({ lang, p }: { lang: Lang; p: PageText }) {
	const o = O[lang];
	const [st, setSt] = useState<State | null>(null);
	const [repos, setRepos] = useState<{ repos: Repo[]; more?: boolean } | null>(null);
	const [busy, setBusy] = useState(false);
	const [msg, setMsg] = useState("");
	const [err, setErr] = useState("");
	const reload = () => api<State>("/me/github").then(setSt).catch((e) => setErr((e as Error).message));
	useEffect(() => { void reload(); }, []);
	useEffect(() => { if (st && location.hash === "#github") document.getElementById("github")?.scrollIntoView(); }, [!!st]); // eslint-disable-line react-hooks/exhaustive-deps
	const run = async (fn: () => Promise<void>) => {
		setBusy(true); setErr(""); setMsg("");
		try { await fn(); } catch (e) { setErr((e as Error).message); await reload(); } finally { setBusy(false); }
	};
	const show = () => run(async () => setRepos(await api<{ repos: Repo[]; more?: boolean }>("/me/github/repos", {})));
	const unlink = () => run(async () => { await api("/me/github/unlink", {}); setRepos(null); setMsg(o.unlinked); await reload(); });
	if (st && !st.available && !st.login) return null;
	return (
		<section className="fp-card" id="github">
			<h2>{o.title} <HelpTip id="github" lang={lang} label={o.title} /></h2>
			<p>{o.what}</p>
			{!st ? <Skeleton label={p.loading} lines={2} /> : !st.available ? <p className="fp-empty">{o.off}</p> : !st.login ? (
				<div className="fp-row"><a className="b b--primary" href="/github/connect">{o.connect}</a></div>
			) : (
				<>
					<p>{o.as(st.login)}</p>
					<div className="fp-row">
						{st.install ? <a className="b" href={st.install} target="_blank" rel="noopener noreferrer">{o.choose}</a> : null}
						<Act label={o.show} tip="github" lang={lang} disabled={busy} onClick={() => void show()} />
						<Act kind="danger" label={o.unlink} tip="github" lang={lang} disabled={busy} onClick={() => void unlink()} />
					</div>
					{repos ? (repos.repos.length ? (
						<ul className="fp-repos">{repos.repos.map((r) => <li key={r.name}>{r.name}{r.private ? <span className="fp-meta"> · {o.priv}</span> : null}</li>)}</ul>
					) : <p className="fp-empty">{o.none}</p>) : null}
					{repos?.more ? <p className="fp-meta">{o.more}</p> : null}
				</>
			)}
			{st?.available ? <p className="fp-meta">{o.where}</p> : null}
			{msg ? <p className="fp-meta" role="status">{msg}</p> : null}
			{err ? <p className="fp-error" role="alert">{err}</p> : null}
		</section>
	);
}
