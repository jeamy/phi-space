"use client";
// The administration of the FORUM page (docs/forum-seite-plan-2026-11-26.en.md, section 8): the providers of each model
// process with their credentials (add a key, sign in, test, remove), a login's questions answered on the page (the
// answer is sealed in the web process to the model process that asked, server/seal.ts), the models that may take part,
// and the limits within the operator's ceilings. Administrators only; the server checks every request again.
import { useEffect, useMemo, useState } from "react";
import { api } from "../lib/api.ts";
import { localRedirect } from "../lib/login.ts";
import type { Lang } from "../lib/theme.ts";
import { Act, Area, Choice, Field, Tick } from "./controls.tsx";
import { Skeleton } from "./ForumPage.tsx";
import type { PageText } from "./texts.ts";
import { HelpTip } from "../HelpTip.tsx";

type View = { id: string; name: string; models: number; apiKey: string | null; oauth: string | null; state: { type: "api_key" | "oauth"; source?: string } | null; stored: boolean; subscription?: boolean };
type Proc = { procId: string; host: string; llm: boolean; providers: View[] };
type Prompt = { promptId: string; seq: number; prompt?: { type: "text" | "secret" | "manual_code" | "select"; message: string; placeholder?: string; options?: Array<{ id: string; label: string; description?: string }> }; event?: { type: string; message?: string; url?: string; instructions?: string; userCode?: string; verificationUri?: string; links?: Array<{ url: string; label?: string }> } };
type Login = { loginId: string; procId: string; provider: string; auth: "api_key" | "oauth"; state: "running" | "done" | "failed"; error?: string; ts: number; prompts: Prompt[] };
type Result = { jobId: string; procId: string; provider: string; kind: "logout" | "test" | "reach"; ok: boolean; model?: string; ms?: number; error?: string; failed?: string[]; reached?: number; refused?: number; ts: number };
export type ProviderState = { procs: Proc[]; logins: Login[]; results: Result[]; pending: Array<{ jobId: string; procId: string; kind: string; provider: string }> };
type Limits = { limits: Record<string, number>; ceilings: Record<string, number>; effective: Record<string, number> };

const A = {
	de: {
		providers: "Modelle und Anbieter", noProcs: "Kein Modell-Prozess meldet sich. Läuft er?", filter: "Anbieter suchen", more: (n: number) => `${n} weitere Anbieter ohne Zugang`,
		key: "Schlüssel eintragen", signIn: "Anmelden", test: "Testen", remove: "Entfernen", none: "kein Zugang", fromEnv: (s: string) => `aus ${s}`, stored: "gespeichert", oauth: "angemeldet", apiKey: "Schlüssel",
		llmOff: "Modellaufrufe sind in diesem Prozess aus (FORUM_LLM): Anmelden geht, Testen nicht.", running: "Anmeldung läuft", cancel: "Abbrechen", send: "Senden", answer: "Antwort",
		openLink: "Link öffnen", deviceCode: "Gib diesen Code dort ein:",
		localBack: (host: string) => `Nach der Anmeldung schickt der Anbieter deinen Browser an ${host}. Diese Adresse gibt es nur bei dem Programm, das sich anmeldet, nicht bei dir: dein Browser zeigt dann eine Fehlerseite wie „Verbindung abgelehnt“. Das ist so gewollt. Kopiere die ganze Adresse aus der Adresszeile dieser Fehlerseite und füge sie unten ein.`,
		pasteHere: "Adresse der Fehlerseite (beginnt mit http://localhost…)", done: "Angemeldet.", failed: "Nicht angemeldet:", waiting: "Wartet auf den Modell-Prozess …", testing: (sec: number) => `Testet den Zugang mit einem kurzen Aufruf … (${sec} s)`, reaching: (sec: number) => `Prüft, welche Modelle diese Anmeldung erreicht: jedes mit einem kurzen Aufruf … (${sec} s)`,
		testOk: (m: string, ms: number) => `Antwortet (${m}, ${(ms / 1000).toFixed(1)} s)`, testBad: "Test fehlgeschlagen:", notReached: "Nicht erreicht:", removed: "Zugang entfernt.",
		reach: "Erreichbarkeit neu prüfen", reachOk: (n: number, m: number) => `Geprüft: ${n} Modelle erreichbar, ${m} nicht.`, unreachable: (n: number) => `mit dieser Anmeldung nicht erreichbar (${n})`,
		research: "Recherche", researchOn: "Die Modelle dürfen im Web suchen (wo der Raum es erlaubt)", researchDay: (n: number) => `Höchstens ${n} Suchen am Tag für alle Räume zusammen (FORUM_SEARCH_PER_DAY).`,
		allowed: "Erlaubte Modelle", allowedNone: "Noch keine Modelle mit Zugang. Trage oben einen Schlüssel ein oder melde dich an.", modelsOn: "Modell-Agenten an", save: "Speichern", saved: "Gespeichert.", std: "Auswahl aus FORUM_MODELS", reset: "Zurück zur Auswahl aus FORUM_MODELS",
		limits: "Grenzen", ceiling: (n: number) => n ? `höchstens ${n.toLocaleString("de-DE")}` : "keine Grenze vom Betrieb", inForce: (n: number) => n ? `gilt: ${n.toLocaleString("de-DE")}` : "gilt: keine",
		perMin: "Modellaufrufe pro Minute", perDay: "Modellaufrufe pro Tag", personTokens: "Tokens pro Person und Tag", runBudget: "Größtes Budget eines Laufs (Tokens)", personUsd: "Dollar pro Person und Tag (zu Listenpreisen)", runBudgetUsd: "Größtes Budget eines Laufs ($)",
		subNote: "Angemeldet mit einem Abo: Läufe und einzelne Modellaufrufe (auch die eines verbundenen Programms über MCP, etwa transitsieves Arm B) werden darüber nicht nach Tokens abgerechnet. Die gezeigten Kosten sind Listenpreise, keine Rechnung des Anbieters zeigt sie, und es gelten die Grenzen und Bedingungen des Abos. Für Kosten, die der Anbieter abrechnet, trage einen Schlüssel ein.",
		sets: "Modellsätze", setsText: "Welche Modelle „Stark“ und „Günstig“ beim Start nehmen. Leer: die Seite stellt sie aus den erlaubten Modellen zusammen (Stark: von drei Anbietern je das teuerste; Günstig: die billigsten). Ein Modell je Zeile, drei bis fünf.", strongSet: "Stark", cheapSet: "Günstig",
	},
	en: {
		providers: "Models and providers", noProcs: "No model process reports. Is it running?", filter: "Find a provider", more: (n: number) => `${n} more providers without access`,
		key: "Enter a key", signIn: "Sign in", test: "Test", remove: "Remove", none: "no access", fromEnv: (s: string) => `from ${s}`, stored: "stored", oauth: "signed in", apiKey: "key",
		llmOff: "Model calls are off in this process (FORUM_LLM): signing in works, testing does not.", running: "Login in progress", cancel: "Cancel", send: "Send", answer: "Answer",
		openLink: "Open the link", deviceCode: "Enter this code there:",
		localBack: (host: string) => `After signing in, the provider sends your browser to ${host}. That address exists only for the program signing in, not on your computer, so your browser shows an error page such as "connection refused". That is expected: copy the whole address from that page's address bar and paste it below.`,
		pasteHere: "Address of the error page (starts with http://localhost…)", done: "Signed in.", failed: "Not signed in:", waiting: "Waiting for the model process …", testing: (sec: number) => `Testing the access with a short call … (${sec} s)`, reaching: (sec: number) => `Checking which models this sign-in reaches, each with a short call … (${sec} s)`,
		testOk: (m: string, ms: number) => `Answers (${m}, ${(ms / 1000).toFixed(1)} s)`, testBad: "Test failed:", notReached: "Not reached:", removed: "Access removed.",
		reach: "Check the reach again", reachOk: (n: number, m: number) => `Checked: ${n} models reachable, ${m} not.`, unreachable: (n: number) => `not reachable with this sign-in (${n})`,
		research: "Research", researchOn: "The models may search the web (where the room allows it)", researchDay: (n: number) => `At most ${n} searches a day for all rooms together (FORUM_SEARCH_PER_DAY).`,
		allowed: "Allowed models", allowedNone: "No models with access yet. Enter a key above or sign in.", modelsOn: "Model agents on", save: "Save", saved: "Saved.", std: "the choice of FORUM_MODELS", reset: "Back to the choice of FORUM_MODELS",
		limits: "Limits", ceiling: (n: number) => n ? `at most ${n.toLocaleString("en-US")}` : "no limit from the operator", inForce: (n: number) => n ? `in force: ${n.toLocaleString("en-US")}` : "in force: none",
		perMin: "Model calls per minute", perDay: "Model calls per day", personTokens: "Tokens per person and day", runBudget: "Largest budget of a run (tokens)", personUsd: "Dollars per person and day (at list prices)", runBudgetUsd: "Largest budget of a run ($)",
		subNote: "Signed in with a subscription: runs and single model calls on it (also those of a program connected over MCP, such as transitsieve's arm B) are not billed per token. The costs shown are list prices, no bill of the provider shows them, and the subscription's limits and terms apply. For costs the provider bills, enter a key.",
		sets: "Sets of models", setsText: "Which models \"Strong\" and \"Cheap\" take at the start. Empty: the page makes them from the allowed models (Strong: from three providers each the dearest; Cheap: the cheapest). One model a line, three to five.", strongSet: "Strong", cheapSet: "Cheap",
	},
} as const;

/** The providers behind `base` (the administrator's, or a person's own: OwnAccess.tsx), read again while something
 *  works, with the jobs the page started. */
export function useProviderWork<S extends ProviderState>(base: string) {
	const [st, setSt] = useState<S | null>(null);
	const [err, setErr] = useState("");
	// the tests and reach checks started here: the model process takes a job at once, so the page keeps it until its
	// result is there (at most five minutes) and says meanwhile what is being done
	const [started, setStarted] = useState<Started[]>([]);
	const load = () => api<S>(base).then(setSt).catch((e) => setErr((e as Error).message));
	const open = st ? started.filter((x) => !st.results.some((r) => r.jobId === x.jobId) && Date.now() - x.since < 300_000) : started;
	// read again every two seconds while a login runs or a job waits or runs, every ten otherwise
	const busy = !!st && (st.logins.some((l) => l.state === "running") || st.pending.length > 0 || open.length > 0);
	useEffect(() => {
		void load();
		const timer = setInterval(() => { if (document.visibilityState === "visible") void load(); }, busy ? 2000 : 10_000);
		return () => clearInterval(timer);
	}, [busy]); // eslint-disable-line react-hooks/exhaustive-deps
	const act = async (fn: () => Promise<unknown>) => { setErr(""); try { await fn(); await load(); } catch (e) { setErr((e as Error).message); } };
	const job = (procId: string, provider: string, kind: "login" | "logout" | "test" | "reach", auth?: "api_key" | "oauth") => act(async () => {
		const since = Date.now();
		const { jobId } = await api<{ jobId: string }>(`${base}/job`, { procId, provider, kind, ...(auth ? { auth } : {}) });
		if (kind === "test" || kind === "reach") setStarted((s) => [...s.filter((x) => Date.now() - x.since < 300_000), { jobId, procId, provider, kind, since }]);
	});
	return { st, err, open, act, job, reload: load, noProcs: (lang: Lang) => A[lang].noProcs };
}

/** The administration, shown on the settings page to administrators. */
export function AdminPlace({ lang, p }: { lang: Lang; p: PageText }) {
	const a = A[lang];
	const { st, err, open, act, job } = useProviderWork<ProviderState>("/admin/providers");
	// the newest finished reach check: the list of allowed models reads its models again
	const reachAt = st ? Math.max(0, ...st.results.filter((r) => r.kind === "reach").map((r) => r.ts)) : 0;
	return (
		<>
			<section className="fp-card">
				<h2>{a.providers}</h2>
				{!st ? <Skeleton label={p.loading} lines={4} /> : !st.procs.length ? <p className="fp-empty">{a.noProcs}</p> : st.procs.map((proc) => (
					<Providers key={proc.procId} lang={lang} proc={proc} st={st} open={open} job={job} act={act} base="/admin/providers" many={st.procs.length > 1} />
				))}
				{err ? <p className="fp-error" role="alert">{err}</p> : null}
			</section>
			<Allowed lang={lang} p={p} reachAt={reachAt} />
			<ResearchCard lang={lang} p={p} />
			<SetsCard lang={lang} p={p} />
			<LimitsCard lang={lang} p={p} />
			<PeopleCard lang={lang} p={p} />
		</>
	);
}

type Person = { userId: string; name: string; first: number; last: number | null; admin: boolean; owns: number; joined: number; ownAccess: boolean; github: string | null };

const PEOPLE = {
	de: {
		title: "Personen", count: (n: number) => `${n} ${n === 1 ? "Person hat" : "Personen haben"} sich hier angemeldet.`, more: "Es gibt mehr; gezeigt sind die ersten 5000.",
		note: "Konten beim Anmeldedienst, die sich hier nie angemeldet haben, kennt FORUM nicht.", filter: "Suchen (Name oder ID)",
		name: "Name", first: "Erste Anmeldung", last: "Letzte Sitzung", rooms: "Räume", own: "Eigener Zugang", github: "GitHub", admin: "Admin",
		roomsOf: (o: number, j: number) => `${o} eigene, ${j} beigetreten`, yes: "ja", no: "–", never: "–",
	},
	en: {
		title: "Persons", count: (n: number) => `${n} ${n === 1 ? "person has" : "persons have"} signed in here.`, more: "There are more; the first 5000 are shown.",
		note: "Accounts at the identity provider that never signed in here are not known to FORUM.", filter: "Search (name or ID)",
		name: "Name", first: "First sign-in", last: "Newest session", rooms: "Rooms", own: "Own access", github: "GitHub", admin: "Admin",
		roomsOf: (o: number, j: number) => `${o} own, ${j} joined`, yes: "yes", no: "–", never: "–",
	},
} as const;

/** Everyone who signed in here, newest first (server/people.ts): names, times and counts, never an address or a key. */
function PeopleCard({ lang, p }: { lang: Lang; p: PageText }) {
	const w = PEOPLE[lang];
	const [got, setGot] = useState<{ people: Person[]; total: number; more: boolean } | null>(null);
	const [err, setErr] = useState("");
	const [q, setQ] = useState("");
	useEffect(() => { api<{ people: Person[]; total: number; more: boolean }>("/admin/people").then(setGot).catch((e) => setErr((e as Error).message)); }, []);
	const when = (t: number | null) => (t ? new Date(t).toLocaleString(lang === "de" ? "de-DE" : "en-GB", { dateStyle: "medium", timeStyle: "short" }) : w.never);
	const shown = (got?.people ?? []).filter((x) => !q.trim() || `${x.name} ${x.userId}`.toLowerCase().includes(q.trim().toLowerCase()));
	return (
		<section className="fp-card" id="people">
			<h2>{w.title} <HelpTip id="people" lang={lang} label={w.title} /></h2>
			{!got ? (err ? null : <Skeleton label={p.loading} />) : (
				<>
					<p>{w.count(got.total)} <span className="fp-meta">{w.note}</span></p>
					{got.more ? <p className="fp-meta">{w.more}</p> : null}
					<Field label={w.filter} tip="people" lang={lang} value={q} onChange={(e) => setQ(e.target.value)} />
					<div className="fp-tablewrap">
						<table className="fp-people">
							<thead><tr><th>{w.name}</th><th>{w.first}</th><th>{w.last}</th><th>{w.rooms}</th><th>{w.own}</th><th>{w.github}</th></tr></thead>
							<tbody>
								{shown.map((x) => (
									<tr key={x.userId}>
										<td><b>{x.name}</b>{x.admin ? <span className="chip">{w.admin}</span> : null}<br /><span className="fp-meta">{x.userId}</span></td>
										<td>{when(x.first)}</td><td>{when(x.last)}</td><td>{w.roomsOf(x.owns, x.joined)}</td><td>{x.ownAccess ? w.yes : w.no}</td><td>{x.github ?? w.no}</td>
									</tr>
								))}
							</tbody>
						</table>
					</div>
				</>
			)}
			{err ? <p className="fp-error" role="alert">{err}</p> : null}
		</section>
	);
}

type Started = { jobId: string; procId: string; provider: string; kind: "test" | "reach"; since: number };

/** `unfold`: the providers without access show at once (a short list). */
export function Providers({ lang, proc, st, open, job, act, base, many, unfold }: { lang: Lang; proc: Proc; st: ProviderState; base: string; unfold?: boolean; open: Started[]; job: (procId: string, provider: string, kind: "login" | "logout" | "test" | "reach", auth?: "api_key" | "oauth") => Promise<void>; act: (fn: () => Promise<unknown>) => Promise<void>; many: boolean }) {
	const a = A[lang];
	const [filter, setFilter] = useState("");
	const f = filter.trim().toLowerCase();
	const shown = proc.providers.filter((x) => !f || x.name.toLowerCase().includes(f) || x.id.includes(f));
	const withAccess = shown.filter((x) => x.state), without = shown.filter((x) => !x.state);
	const row = (x: View) => {
		const login = st.logins.find((l) => l.procId === proc.procId && l.provider === x.id);
		const result = st.results.find((r) => r.procId === proc.procId && r.provider === x.id);
		const mine = open.find((j) => j.procId === proc.procId && j.provider === x.id);
		const waiting = st.pending.some((j) => j.procId === proc.procId && j.provider === x.id) || !!mine;
		const running = login?.state === "running";
		return (
			<li key={x.id} className="fp-provider">
				<div className="fp-row">
					<b>{x.name}</b>
					<span className="fp-meta">{x.state ? `${x.state.type === "oauth" ? a.oauth : a.apiKey}${x.stored ? ` · ${a.stored}` : x.state.source ? ` · ${a.fromEnv(x.state.source)}` : ""}` : a.none}</span>
				</div>
				<div className="fp-row">
					{x.apiKey ? <Act label={`${a.key}: ${x.name}`} tip="providerkey" lang={lang} disabled={running || waiting} onClick={() => void job(proc.procId, x.id, "login", "api_key")}>{a.key}</Act> : null}
					{x.oauth ? <Act label={`${a.signIn}: ${x.name}`} tip="providersignin" lang={lang} disabled={running || waiting} onClick={() => void job(proc.procId, x.id, "login", "oauth")}>{x.oauth}</Act> : null}
					{x.state ? <Act label={`${a.test}: ${x.name}`} tip="providertest" lang={lang} disabled={!proc.llm || running || waiting} onClick={() => void job(proc.procId, x.id, "test")}>{a.test}</Act> : null}
					{x.subscription ? <Act label={`${a.reach}: ${x.name}`} tip="reach" lang={lang} disabled={!proc.llm || running || waiting} onClick={() => void job(proc.procId, x.id, "reach")}>{a.reach}</Act> : null}
					{x.stored ? <Act kind="danger" label={`${a.remove}: ${x.name}`} tip="providerremove" lang={lang} disabled={running || waiting} onClick={() => void job(proc.procId, x.id, "logout")}>{a.remove}</Act> : null}
				</div>
				{x.subscription ? <p className="fp-meta" role="note">{a.subNote}</p> : null}
				{mine && !st.pending.some((j) => j.jobId === mine.jobId) ? <p className="fp-meta fp-working" role="status">{(mine.kind === "reach" ? a.reaching : a.testing)(Math.round((Date.now() - mine.since) / 1000))}</p> : waiting ? <p className="fp-meta fp-working" role="status">{a.waiting}</p> : null}
				{login ? <LoginBox lang={lang} login={login} act={act} base={base} /> : null}
				{result && !mine && (!login || result.ts > login.ts) ? <p className={result.ok ? "fp-meta" : "fp-error"} role="status">{result.kind === "logout" ? (result.ok ? a.removed : `${a.testBad} ${result.error ?? ""}`) : result.kind === "reach" ? (result.ok ? a.reachOk(result.reached ?? 0, result.refused ?? 0) : `${a.testBad} ${result.error ?? ""}`) : result.ok ? `${a.testOk(result.model ?? "", result.ms ?? 0)}${result.failed?.length ? ` · ${a.notReached} ${result.failed.join("; ")}` : ""}` : `${a.testBad} ${result.error ?? ""}`}</p> : null}
			</li>
		);
	};
	return (
		<div className="fp-proc">
			{many ? <h3>{proc.host} <span className="fp-meta">{proc.procId}</span></h3> : null}
			{!proc.llm ? <p className="fp-meta">{a.llmOff}</p> : null}
			<Field label={a.filter} tip="providers" lang={lang} value={filter} onChange={(e) => setFilter(e.target.value)} />
			<ul className="fp-providers">{withAccess.map(row)}</ul>
			{without.length ? (
				<details className="fp-fold" open={!!f || unfold}>
					<summary>{a.more(without.length)}</summary>
					<ul className="fp-providers">{without.map(row)}</ul>
				</details>
			) : null}
		</div>
	);
}

/** One login: what the flow said, the open question with its field, the end. */
function LoginBox({ lang, login, act, base }: { lang: Lang; login: Login; base: string; act: (fn: () => Promise<unknown>) => Promise<void> }) {
	const a = A[lang];
	const [value, setValue] = useState("");
	if (login.state !== "running") return <p className={login.state === "done" ? "fp-meta" : "fp-error"} role="status">{login.state === "done" ? a.done : `${a.failed} ${login.error ?? ""}`}</p>;
	const open = [...login.prompts].reverse().find((x) => x.prompt);
	const pastesBack = login.prompts.some((x) => x.event?.type === "auth_url" && !!localRedirect(x.event.url));
	const send = () => act(async () => { await api(`${base}/answer`, { loginId: login.loginId, promptId: open!.promptId, value }); setValue(""); });
	return (
		<div className="fp-login" role="group" aria-label={a.running}>
			{login.prompts.filter((x) => x.event).map((x) => {
				const e = x.event!;
				if (e.type === "auth_url") {
					const back = localRedirect(e.url);
					return back
						? <div key={x.promptId}><p><a href={e.url} target="_blank" rel="noopener noreferrer">{a.openLink}</a></p><p className="fp-note" role="note">{a.localBack(back)}</p></div>
						: <p key={x.promptId}>{e.instructions ?? ""} <a href={e.url} target="_blank" rel="noopener noreferrer">{a.openLink}</a></p>;
				}
				if (e.type === "device_code") return <p key={x.promptId}>{a.deviceCode} <code className="fp-code">{e.userCode}</code> <a href={e.verificationUri} target="_blank" rel="noopener noreferrer">{e.verificationUri}</a></p>;
				return <p key={x.promptId} className="fp-meta">{e.message}{(e.links ?? []).map((l) => <span key={l.url}> <a href={l.url} target="_blank" rel="noopener noreferrer">{l.label ?? l.url}</a></span>)}</p>;
			})}
			{open?.prompt ? (
				<form className="fp-row" onSubmit={(e) => { e.preventDefault(); if (value) void send(); }}>
					{open.prompt.type === "select" ? (
						<Choice label={open.prompt.message} tip="loginanswer" lang={lang} value={value} onChange={(e) => setValue(e.target.value)}>
							<option value="" disabled>…</option>
							{(open.prompt.options ?? []).map((o) => <option key={o.id} value={o.id}>{o.label}{o.description ? ` (${o.description})` : ""}</option>)}
						</Choice>
					) : (
						<Field label={open.prompt.type === "manual_code" && pastesBack ? a.pasteHere : open.prompt.message} tip="loginanswer" lang={lang} type={open.prompt.type === "secret" ? "password" : "text"} autoComplete="off" spellCheck={false} placeholder={open.prompt.placeholder} value={value} onChange={(e) => setValue(e.target.value)} />
					)}
					<Act type="submit" kind="primary" label={a.send} tip="loginanswer" lang={lang} disabled={!value} />
				</form>
			) : <p className="fp-meta" role="status">{a.waiting}</p>}
			<Act label={a.cancel} tip="providersignin" lang={lang} onClick={() => void act(() => api(`${base}/cancel`, { loginId: login.loginId }))} />
		</div>
	);
}

type AdminModels = { enabled: boolean; on: boolean; models: Array<{ label: string; provider: string; id: string; name: string }>; allowed: string[]; custom: boolean; unreachable?: Array<{ label: string; cause: string; error: string }> };

function Allowed({ lang, p, reachAt }: { lang: Lang; p: PageText; reachAt: number }) {
	const a = A[lang];
	const [m, setM] = useState<AdminModels | null>(null);
	const [chosen, setChosen] = useState<Set<string>>(new Set());
	const [on, setOn] = useState(true);
	const [msg, setMsg] = useState("");
	const take = (x: AdminModels) => { setM(x); setChosen(new Set(x.allowed)); setOn(x.on); };
	useEffect(() => { api<AdminModels>("/admin/models").then(take).catch((e) => setMsg((e as Error).message)); }, []);
	// after a reach check the models and which are not reached change; the ticks not yet saved stay
	useEffect(() => { if (reachAt) api<AdminModels>("/admin/models").then(setM).catch((e) => setMsg((e as Error).message)); }, [reachAt]);
	const off = useMemo(() => new Map((m?.unreachable ?? []).map((x) => [x.label, x])), [m]);
	const groups = useMemo(() => { const g = new Map<string, AdminModels["models"]>(); for (const x of m?.models ?? []) g.set(x.provider, [...(g.get(x.provider) ?? []), x]); return [...g.entries()]; }, [m]);
	const save = (allowed: string[] | null) => api<AdminModels>("/admin/models", { allowed, on }).then((x) => { take(x); setMsg(a.saved); }).catch((e) => setMsg((e as Error).message));
	return (
		<section className="fp-card">
			<h2>{a.allowed}</h2>
			{!m ? <Skeleton label={p.loading} /> : !m.models.length ? <p className="fp-empty">{a.allowedNone}</p> : (
				<>
					<Tick label={a.modelsOn} tip="allowed" lang={lang} checked={on} onChange={(e) => setOn(e.target.checked)} />
					{groups.map(([provider, ms]) => (
						<details key={provider} className="fp-fold" open={ms.some((x) => chosen.has(x.label))}>
							<summary><b>{provider}</b> <span className="fp-meta">{ms.filter((x) => chosen.has(x.label)).length} / {ms.length}</span></summary>
							{ms.filter((x) => !off.has(x.label)).map((x) => <Tick key={x.label} label={x.name && x.name !== x.id ? `${x.id} · ${x.name}` : x.id} tip="allowed" lang={lang} checked={chosen.has(x.label)} onChange={(e) => setChosen((cur) => { const n = new Set(cur); if (e.target.checked) n.add(x.label); else n.delete(x.label); return n; })} />)}
							{ms.some((x) => off.has(x.label)) ? (
								<details className="fp-fold">
									<summary>{a.unreachable(ms.filter((x) => off.has(x.label)).length)} <HelpTip id="reach" lang={lang} label={a.reach} /></summary>
									<ul className="fp-checks">{ms.filter((x) => off.has(x.label)).map((x) => <li key={x.label} className="fp-meta">{x.id}: {off.get(x.label)!.error}</li>)}</ul>
								</details>
							) : null}
						</details>
					))}
					<p className="fp-meta">{m.custom ? `${chosen.size} / ${m.models.length}` : a.std}</p>
					<div className="fp-row">
						<Act kind="primary" label={a.save} tip="allowed" lang={lang} onClick={() => void save([...chosen])} />
						<Act label={a.reset} tip="allowed" lang={lang} onClick={() => void save(null)} />
					</div>
				</>
			)}
			{msg ? <p className="fp-meta" role="status">{msg}</p> : null}
		</section>
	);
}

/** The administrator's switch for web searches by the models (server/research.ts). */
function ResearchCard({ lang, p }: { lang: Lang; p: PageText }) {
	const a = A[lang];
	const [r, setR] = useState<{ on: boolean; perDay: number } | null>(null);
	const [msg, setMsg] = useState("");
	useEffect(() => { api<{ on: boolean; perDay: number }>("/admin/research").then(setR).catch((e) => setMsg((e as Error).message)); }, []);
	const save = (on: boolean) => api<{ on: boolean; perDay: number }>("/admin/research", { on }).then((x) => { setR(x); setMsg(a.saved); }).catch((e) => setMsg((e as Error).message));
	return (
		<section className="fp-card">
			<h2>{a.research} <HelpTip id="research" lang={lang} label={a.research} /></h2>
			{!r ? <Skeleton label={p.loading} /> : (
				<>
					<Tick label={a.researchOn} tip="research" lang={lang} checked={r.on} onChange={(e) => void save(e.target.checked)} />
					<p className="fp-meta">{a.researchDay(r.perDay)}</p>
				</>
			)}
			{msg ? <p className="fp-meta" role="status">{msg}</p> : null}
		</section>
	);
}

/** The administrator's sets of models (server/settings.ts `sets`): each one model a line, empty for the one the page
 *  makes (client/lib/model-sets.ts). */
function SetsCard({ lang, p }: { lang: Lang; p: PageText }) {
	const a = A[lang];
	const [draft, setDraft] = useState<Record<"strong" | "cheap", string> | null>(null);
	const [msg, setMsg] = useState("");
	const take = (x: { sets: Partial<Record<"strong" | "cheap", string[]>> }) => setDraft({ strong: (x.sets.strong ?? []).join("\n"), cheap: (x.sets.cheap ?? []).join("\n") });
	useEffect(() => { api<{ sets: Partial<Record<"strong" | "cheap", string[]>> }>("/admin/sets").then(take).catch((e) => setMsg((e as Error).message)); }, []);
	const lines = (s: string) => s.split(/\s+/).map((x) => x.trim()).filter(Boolean);
	const save = () => draft && api<{ sets: Partial<Record<"strong" | "cheap", string[]>> }>("/admin/sets", { strong: lines(draft.strong), cheap: lines(draft.cheap) }).then((x) => { take(x); setMsg(a.saved); }).catch((e) => setMsg((e as Error).message));
	return (
		<section className="fp-card">
			<h2>{a.sets}</h2>
			<p className="fp-meta">{a.setsText}</p>
			{!draft ? <Skeleton label={p.loading} /> : (
				<form onSubmit={(e) => { e.preventDefault(); void save(); }}>
					<Area label={a.strongSet} tip="sets" lang={lang} rows={4} value={draft.strong} onChange={(e) => setDraft({ ...draft, strong: e.target.value })} />
					<Area label={a.cheapSet} tip="sets" lang={lang} rows={4} value={draft.cheap} onChange={(e) => setDraft({ ...draft, cheap: e.target.value })} />
					<Act type="submit" kind="primary" label={a.save} tip="sets" lang={lang} />
				</form>
			)}
			{msg ? <p className="fp-meta" role="status">{msg}</p> : null}
		</section>
	);
}

const FIELDS = [["perMin", "perMin"], ["perDay", "perDay"], ["personTokensPerDay", "personTokens"], ["personUsdPerDay", "personUsd"], ["runBudgetTokens", "runBudget"], ["runBudgetUsd", "runBudgetUsd"]] as const;
const MONEY = new Set<string>(["personUsdPerDay", "runBudgetUsd"]);

function LimitsCard({ lang, p }: { lang: Lang; p: PageText }) {
	const a = A[lang];
	const [l, setL] = useState<Limits | null>(null);
	const [draft, setDraft] = useState<Record<string, string>>({});
	const [msg, setMsg] = useState("");
	const take = (x: Limits) => { setL(x); setDraft(Object.fromEntries(FIELDS.map(([k]) => [k, x.limits[k] === undefined ? "" : String(x.limits[k])]))); };
	useEffect(() => { api<Limits>("/admin/limits").then(take).catch((e) => setMsg((e as Error).message)); }, []);
	const save = () => api<Limits>("/admin/limits", Object.fromEntries(FIELDS.map(([k]) => [k, draft[k] ? Number(draft[k]) : undefined]))).then((x) => { take(x); setMsg(a.saved); }).catch((e) => setMsg((e as Error).message));
	return (
		<section className="fp-card">
			<h2>{a.limits}</h2>
			{!l ? <Skeleton label={p.loading} /> : (
				<form onSubmit={(e) => { e.preventDefault(); void save(); }}>
					{FIELDS.map(([k, label]) => (
						<div key={k} className="fp-limit">
							<Field label={a[label]} tip="limits" lang={lang} type="number" min={MONEY.has(k) ? 0.01 : 1} step={MONEY.has(k) ? 0.01 : 1} max={l.ceilings[k] || undefined} placeholder={String(l.ceilings[k] || "")} value={draft[k] ?? ""} onChange={(e) => setDraft((d) => ({ ...d, [k]: e.target.value }))} />
							<span className="fp-meta">{a.ceiling(l.ceilings[k] ?? 0)} · {a.inForce(l.effective[k] ?? 0)}</span>
						</div>
					))}
					<Act type="submit" kind="primary" label={a.save} tip="limits" lang={lang} />
				</form>
			)}
			{msg ? <p className="fp-meta" role="status">{msg}</p> : null}
		</section>
	);
}
