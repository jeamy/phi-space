"use client";
// "My model access" (docs/forum-byo-keys-plan-2026-11-29.en.md, section 2): a signed-in person enters keys of their own
// for the listed providers, tests and removes them, and chooses which of the models they reach the run form offers.
// The providers and their logins look as the administrator's do (AdminPlace.tsx); the server shows and changes only
// what is the person's own (server/providers.ts ownState, askOwn).
import { useEffect, useMemo, useState } from "react";
import { api } from "../lib/api.ts";
import type { Lang } from "../lib/theme.ts";
import { Providers, useProviderWork, type ProviderState } from "./AdminPlace.tsx";
import { Act, Field, Tick } from "./controls.tsx";
import { Skeleton } from "./ForumPage.tsx";
import type { PageText } from "./texts.ts";
import { HelpTip } from "../HelpTip.tsx";

type Model = { label: string; provider: string; id: string; name: string; images?: boolean; usdPerM?: number };
type State = ProviderState & { models: Model[]; chosen: string[]; /** what one's own rooms hold (server/storage.ts); an administrator has no limit */ storage?: { used: number; limit: number } };
/** As server/payer.ts MAX_CHOSEN; a person with this many models or fewer sees them all at once. */
const MAX_CHOSEN = 40;

const mb = (bytes: number, lang: Lang) => (bytes / 1024 / 1024).toLocaleString(lang, { maximumFractionDigits: 1 });

const O = {
	de: {
		title: "Mein Modellzugang", what: "Deine Läufe nutzen nur deine eigenen Schlüssel, und der Anbieter rechnet sie mit dir ab. Hier gehen nur API-Schlüssel, keine Anmeldung mit einem Abo.",
		where: "Deine Schlüssel liegen auf diesem Server, in einer Datei nur für dich. Wer den Server betreibt, könnte sie lesen. Setz beim Anbieter eine Kostengrenze für den Schlüssel.",
		storage: (used: string, limit: string) => `Speicher deiner Räume: etwa ${used} von ${limit} MB belegt.`,
		models: "Meine Modelle", pick: (n: number) => `Wähle die Modelle, die dein Startformular anbietet (höchstens ${MAX_CHOSEN}; ${n} gewählt). Ein Lauf braucht mindestens drei. Der Preis ist ein Listenpreis je Million Tokens.`,
		none: "Noch kein Schlüssel. Trage oben einen ein, dann erscheinen hier seine Modelle.", filter: "Modell suchen", save: "Auswahl speichern", saved: "Gespeichert.",
	},
	en: {
		title: "My model access", what: "Your runs use only your own keys, and the provider bills you for them. Only API keys work here, not signing in with a subscription.",
		where: "Your keys lie on this server, in a file just for you. Whoever runs the server could read them. Set a spending limit for the key at the provider.",
		storage: (used: string, limit: string) => `Storage of your rooms: about ${used} of ${limit} MB used.`,
		models: "My models", pick: (n: number) => `Choose the models your start form offers (at most ${MAX_CHOSEN}; ${n} chosen). A run needs at least three. The price is a list price per million tokens.`,
		none: "No key yet. Enter one above, and its models appear here.", filter: "Find a model", save: "Save the choice", saved: "Saved.",
	},
} as const;

export function OwnAccess({ lang, p }: { lang: Lang; p: PageText }) {
	const o = O[lang];
	const w = useProviderWork<State>("/me/access");
	// a link to #access arrives before this section is there, and what it shows comes later still
	const ready = !!w.st;
	useEffect(() => { if (location.hash === "#access") document.getElementById("access")?.scrollIntoView(); }, [ready]);
	return (
		<section className="fp-card" id="access">
			<h2>{o.title} <HelpTip id="ownaccess" lang={lang} label={o.title} /></h2>
			<p>{o.what}</p>
			<p className="fp-meta">{o.where}</p>
			{!w.st ? <Skeleton label={p.loading} lines={4} /> : !w.st.procs.length ? <p className="fp-empty">{w.noProcs(lang)}</p> : (
				// every model process offers the same; the first one takes the key
				<Providers lang={lang} proc={w.st.procs[0]!} st={w.st} open={w.open} job={w.job} act={w.act} base="/me/access" many={false} unfold />
			)}
			{w.st?.storage ? <p className="fp-meta">{o.storage(mb(w.st.storage.used, lang), mb(w.st.storage.limit, lang))}</p> : null}
			{w.st ? <Mine lang={lang} st={w.st} reload={w.reload} /> : null}
			{w.err ? <p className="fp-error" role="alert">{w.err}</p> : null}
		</section>
	);
}

function Mine({ lang, st, reload }: { lang: Lang; st: State; reload: () => Promise<void> }) {
	const o = O[lang];
	// null: nothing changed here yet, the saved choice shows
	const [draft, setDraft] = useState<Set<string> | null>(null);
	const [filter, setFilter] = useState("");
	const [msg, setMsg] = useState("");
	const known = useMemo(() => new Set(st.models.map((m) => m.label)), [st.models]);
	const chosen = new Set([...(draft ?? st.chosen)].filter((l) => known.has(l)));
	const f = filter.trim().toLowerCase();
	const groups = new Map<string, Model[]>();
	for (const m of st.models) if (!f || m.label.toLowerCase().includes(f) || m.name.toLowerCase().includes(f)) groups.set(m.provider, [...(groups.get(m.provider) ?? []), m]);
	const save = () => api("/me/access/models", { models: [...chosen] }).then(reload).then(() => { setDraft(null); setMsg(o.saved); }).catch((e) => setMsg((e as Error).message));
	const tick = (label: string, on: boolean) => { setMsg(""); const n = new Set(chosen); if (on) n.add(label); else n.delete(label); setDraft(n); };
	return (
		<>
			<h3>{o.models}</h3>
			{!st.models.length ? <p className="fp-empty">{o.none}</p> : (
				<>
					<p className="fp-meta">{o.pick(chosen.size)}</p>
					{st.models.length > MAX_CHOSEN ? <Field label={o.filter} tip="ownmodels" lang={lang} value={filter} onChange={(e) => setFilter(e.target.value)} /> : null}
					{[...groups.entries()].map(([provider, ms]) => (
						<details key={provider} className="fp-fold" open={!!f || st.models.length <= MAX_CHOSEN || undefined}>
							<summary><b>{provider}</b> <span className="fp-meta">{ms.filter((m) => chosen.has(m.label)).length} / {ms.length}</span></summary>
							{ms.map((m) => <Tick key={m.label} label={`${m.name !== m.id ? `${m.id} · ${m.name}` : m.id}${m.usdPerM ? ` · $${m.usdPerM}` : ""}`} tip="ownmodels" lang={lang} checked={chosen.has(m.label)} disabled={!chosen.has(m.label) && chosen.size >= MAX_CHOSEN} onChange={(e) => tick(m.label, e.target.checked)} />)}
						</details>
					))}
					<div className="fp-row"><Act kind="primary" label={o.save} tip="ownmodels" lang={lang} disabled={!draft} onClick={() => void save()} /></div>
				</>
			)}
			{msg ? <p className="fp-meta" role="status">{msg}</p> : null}
		</>
	);
}
