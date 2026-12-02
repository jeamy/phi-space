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
		title: "GitHub", what: "Verbinde dein GitHub-Konto, damit FORUM die Repositories lesen kann, die du auf GitHub auswählst. Geschrieben wird nur, wenn du im Raum ein Ergebnis auf einen Branch forum/… schreibst.",
		off: "Diese Installation bietet keine Verbindung zu GitHub an.", connect: "Mit GitHub verbinden",
		connectHow: "Du meldest dich auf github.com an, nicht hier. GitHub lässt dich dort das Konto wählen oder ein weiteres hinzufügen.",
		as: (l: string) => `Verbunden als ${l}.`, other: "Ein anderes Konto? Trennen und neu verbinden, dann in GitHubs Kontoauswahl das andere wählen.",
		step2: "Noch ein Schritt: Gib FORUM auf GitHub Repositories frei. Wähle dort dein Konto oder eine Organisation, dann „Only select repositories“ mit den gewünschten oder „All repositories“, und klick „Install“. Danach kommst du hierher zurück. Bei einer Organisation darf das nur ein Owner.",
		grant: "Repositories freigeben", change: "Auswahl auf GitHub ändern", reload: "Neu laden", reach: (n: number) => `FORUM erreicht ${n} ${n === 1 ? "Repository" : "Repositories"}:`,
		unlink: "Trennen", unlinked: "Getrennt.", priv: "privat", more: "Es gibt noch mehr; gezeigt sind die ersten 300.",
		unlinkNote: "Trennen widerruft den Zugriff von FORUM. Aufgaben mit einem privaten Repository, das du als Quelle geteilt hast, können es danach nicht mehr lesen, für niemanden im Raum, bis du dich mit demselben GitHub-Konto wieder verbindest; bereits erzeugte Texte und Ergebnisse bleiben. Die App bleibt auf GitHub installiert; entfernen kannst du sie auf github.com unter Settings → Applications.",
		where: "Die Zugangsdaten liegen in einer Datei nur für dich, beim Quellen-Prozess auf diesem Server, nicht im gemeinsamen Space. Wer den Server betreibt, könnte sie lesen.",
	},
	en: {
		title: "GitHub", what: "Connect your GitHub account so that FORUM can read the repositories you choose on GitHub. FORUM writes only when you put a result onto a branch forum/… in a room.",
		off: "This installation offers no connection to GitHub.", connect: "Connect GitHub",
		connectHow: "You sign in on github.com, not here. GitHub lets you choose the account there, or add another one.",
		as: (l: string) => `Connected as ${l}.`, other: "Another account? Disconnect and connect again, then choose the other one in GitHub's account picker.",
		step2: "One more step: give FORUM repositories on GitHub. Choose your account or an organization there, then \u201cOnly select repositories\u201d with the ones you want, or \u201cAll repositories\u201d, and click \u201cInstall\u201d. You then come back here. For an organization, only an owner may do this.",
		grant: "Give repositories", change: "Change the choice on GitHub", reload: "Reload", reach: (n: number) => `FORUM reaches ${n} ${n === 1 ? "repository" : "repositories"}:`,
		unlink: "Disconnect", unlinked: "Disconnected.", priv: "private", more: "There are more; the first 300 are shown.",
		unlinkNote: "Disconnecting revokes FORUM's access. Tasks with a private repository you shared as a source can no longer read it, for nobody in the room, until you connect the same GitHub account again; text and results already produced stay. The App stays installed on GitHub; you remove it on github.com under Settings → Applications.",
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
	// connected: what FORUM reaches is shown at once, also when GitHub sends the person back after installing
	useEffect(() => { if (st?.login && !repos) void show(); }, [st?.login]); // eslint-disable-line react-hooks/exhaustive-deps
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
				<>
					<div className="fp-row"><a className="b b--primary" href="/github/connect">{o.connect}</a></div>
					<p className="fp-meta">{o.connectHow}</p>
				</>
			) : (
				<>
					<p>{o.as(st.login)} <span className="fp-meta">{o.other}</span></p>
					{!repos ? (busy ? <Skeleton label={p.loading} lines={2} /> : null) : !repos.repos.length ? (
						<>
							<p className="fp-empty">{o.step2}</p>
							<div className="fp-row">
								{st.install ? <a className="b b--primary" href={st.install}>{o.grant}</a> : null}
								<Act label={o.reload} tip="github" lang={lang} disabled={busy} onClick={() => void show()} />
							</div>
						</>
					) : (
						<>
							<p>{o.reach(repos.repos.length)}</p>
							<ul className="fp-repos">{repos.repos.map((r) => <li key={r.name}>{r.name}{r.private ? <span className="fp-meta"> · {o.priv}</span> : null}</li>)}</ul>
							{repos.more ? <p className="fp-meta">{o.more}</p> : null}
							<div className="fp-row">
								{st.install ? <a className="b" href={st.install}>{o.change}</a> : null}
								<Act label={o.reload} tip="github" lang={lang} disabled={busy} onClick={() => void show()} />
							</div>
						</>
					)}
					<div className="fp-row"><Act kind="danger" label={o.unlink} tip="github" lang={lang} disabled={busy} onClick={() => void unlink()} /></div>
					<p className="fp-meta">{o.unlinkNote}</p>
				</>
			)}
			{st?.available ? <p className="fp-meta">{o.where}</p> : null}
			{msg ? <p className="fp-meta" role="status">{msg}</p> : null}
			{err ? <p className="fp-error" role="alert">{err}</p> : null}
		</section>
	);
}
