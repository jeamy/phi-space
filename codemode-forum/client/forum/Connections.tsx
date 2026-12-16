"use client";
// "Connections" on the settings (docs/mcp-plan-2026-12-03.en.md, phase 4): the AI clients a signed-in person connected
// over MCP, each with what it may do and its cap in dollars per day for runs, the way to end one, and how to connect
// one, with this installation's address. The connection itself is made from the client (server/mcp.ts, the consent
// page); without MCP on this installation the part is not shown.
import { useEffect, useState } from "react";
import { api } from "../lib/api.ts";
import type { Lang } from "../lib/theme.ts";
import { Act } from "./controls.tsx";
import { Skeleton } from "./ForumPage.tsx";
import type { PageText } from "./texts.ts";
import { HelpTip } from "../HelpTip.tsx";

type Connection = { grantId: string; host: string; scopes: string[]; lastUsed: number; created: number; capUsd: number };
type Reply = { connections: Connection[]; readOnly?: boolean; maxCapUsd?: number };

const O = {
	de: {
		title: "Verbindungen", what: "KI-Clients, die deine Räume über MCP erreichen, etwa Claude, Claude Code oder ChatGPT. Sie handeln als du, mit deiner Rolle in jedem Raum; Läufe zahlt dein eigener Modellzugang.",
		none: "Noch keine. Wie du einen Client verbindest, steht unten.",
		reads: "liest", writes: "liest und schreibt", runs: (usd: number) => (usd > 0 ? `startet Läufe bis ${usd.toFixed(2)} $ pro Tag` : "startet keine Läufe"),
		used: (t: string) => `zuletzt benutzt ${t}`, disconnect: "Trennen", gone: "Getrennt.",
		note: "Eine andere Grenze pro Tag: trennen und im Client neu verbinden.",
		how: "So verbindest du einen Client",
		address: "Die Adresse von FORUM für KI-Clients:",
		copyAddress: "Adresse kopieren", copyCommand: "Befehl kopieren", copied: "Kopiert.", copyFailed: "Kopieren ging nicht; bitte markieren und kopieren.",
		web: "Claude im Browser und die Claude-Apps",
		webSteps: [
			<>Auf claude.ai <b>Einstellungen → Konnektoren</b> öffnen und <b>Benutzerdefinierten Konnektor hinzufügen</b> wählen.</>,
			<>Name: etwa <code>FORUM</code>; URL: die Adresse oben. Die erweiterten Einstellungen (OAuth-Client-ID und -Secret) leer lassen. <b>Hinzufügen</b>.</>,
			<>Beim neuen Konnektor <b>Verbinden</b> wählen. Ein Fenster von FORUM öffnet sich: Melde dich an wie sonst.</>,
			<>Die Zustimmung folgt (siehe unten). Nach <b>Allow</b> schließt sich das Fenster, der Konnektor gilt als verbunden.</>,
			<>Im Chat den Konnektor im Werkzeug-Menü einschalten (<b>+</b> oder der Werkzeug-Knopf unter der Eingabe) und etwa fragen: „Welche Räume habe ich in FORUM?“</>,
		],
		webNote: "Der auf claude.ai hinzugefügte Konnektor steht auch in der Desktop- und der Handy-App bereit. In einer Team- oder Enterprise-Organisation fügt zuerst ein Owner den Konnektor in den Einstellungen der Organisation hinzu; jedes Mitglied verbindet ihn dann für sich.",
		code: "Claude Code",
		codeSteps: [
			<>Den Befehl oben im Terminal ausführen (mit <code>--scope user</code> steht FORUM in jedem Projekt bereit).</>,
			<>Claude Code starten, <code>/mcp</code> eingeben, <code>forum</code> wählen und <b>Authenticate</b>. Der Browser öffnet die Anmeldung von FORUM und die Zustimmung.</>,
			<>Nach <b>Allow</b> meldet der Browser den Erfolg; im Terminal zeigt <code>/mcp</code> die Verbindung als verbunden.</>,
		],
		other: "Andere MCP-Clients",
		otherText: "Andere KI-Clients, die MCP über HTTP mit OAuth sprechen, etwa ChatGPT, Cursor oder VS Code, verbinden sich genauso: einen entfernten MCP-Server (oft Konnektor oder eigener Server genannt) mit der Adresse oben hinzufügen, ohne Client-ID und Secret. Der Client findet die Anmeldung selbst und registriert sich, wo er das braucht, selbst; Anmeldung und Zustimmung sind dieselben. Wie man einen Server hinzufügt, steht in der Hilfe des Clients. Ob andere Clients als Claude verbinden dürfen, entscheidet der Betrieb.",
		consent: "Die Zustimmung",
		consentText: (readOnly: boolean, max: number | undefined) => <>
			Die Seite nennt den Client. {readOnly
				? <>Hier dürfen Clients nur lesen.</>
				: <>Du wählst den <b>Zugriff</b> („Read, take part (tasks, messages, objections, sections, accepting versions), answer questions, start runs“ oder „Read only“) und die <b>Dollar pro Tag</b> für Läufe (0: keine Läufe{max !== undefined ? <>, höchstens {max} $</> : null}). Die Budgets aller Läufe dieses Clients zählen je Tag (UTC) gegen die Grenze, sobald ein Lauf beginnt. Läufe zahlt dein eigener Modellzugang (Einstellungen → Mein Modell-Zugang); ohne ihn startet der Client keinen Lauf.</>}{" "}
			Dann <b>Allow</b>. Verbindest du denselben Client noch einmal, fragt FORUM nicht erneut, und der Tag beginnt nicht von vorn.
		</>,
		noMax: "Achtung: Diese Installation setzt keine Höchstgrenze. Die Dollar pro Tag, die du bei der Zustimmung einträgst, sind die einzige Grenze dafür, was ein Client täglich für Läufe auf deinem eigenen Modellzugang ausgeben darf. Wähle sie mit Bedacht; 0 erlaubt keine Läufe.",
		signin: "Die Anmeldung fragt nach dauerhaftem Zugang (Offline-Zugang), damit FORUM jede Viertelstunde prüfen kann, ob deine Anmeldung noch gilt. Meldet sie „not_allowed“, fehlt deinem Konto beim Anmeldedienst die Rolle dafür: Frag, wer FORUM betreibt.",
		more: "Mehr in der Hilfe",
	},
	en: {
		title: "Connections", what: "AI clients that reach your rooms over MCP, such as Claude, Claude Code or ChatGPT. They act as you, with your role in each room; runs are paid by your own model access.",
		none: "None yet. How to connect a client is below.",
		reads: "reads", writes: "reads and writes", runs: (usd: number) => (usd > 0 ? `starts runs up to $${usd.toFixed(2)} a day` : "starts no runs"),
		used: (t: string) => `last used ${t}`, disconnect: "Disconnect", gone: "Disconnected.",
		note: "A different cap per day: disconnect and connect again from the client.",
		how: "How to connect a client",
		address: "FORUM's address for AI clients:",
		copyAddress: "Copy address", copyCommand: "Copy command", copied: "Copied.", copyFailed: "Copying did not work; please select and copy.",
		web: "Claude in the browser and the Claude apps",
		webSteps: [
			<>On claude.ai open <b>Settings → Connectors</b> and choose <b>Add custom connector</b>.</>,
			<>Name: for example <code>FORUM</code>; URL: the address above. Leave the advanced settings (OAuth client ID and secret) empty. <b>Add</b>.</>,
			<>Choose <b>Connect</b> beside the new connector. A window of FORUM opens: sign in as always.</>,
			<>The consent follows (see below). After <b>Allow</b> the window closes and the connector shows as connected.</>,
			<>In a chat, switch the connector on in the tools menu (<b>+</b> or the tools button below the input) and ask, for example: “Which rooms do I have in FORUM?”</>,
		],
		webNote: "The connector added on claude.ai is there in the desktop and phone apps too. In a Team or Enterprise organisation an owner adds the connector in the organisation's settings first; each member then connects it for themselves.",
		code: "Claude Code",
		codeSteps: [
			<>Run the command above in a terminal (with <code>--scope user</code> FORUM is there in every project).</>,
			<>Start Claude Code, enter <code>/mcp</code>, choose <code>forum</code> and <b>Authenticate</b>. The browser opens FORUM's sign-in and the consent.</>,
			<>After <b>Allow</b> the browser says so; back in the terminal <code>/mcp</code> shows the connection as connected.</>,
		],
		other: "Other MCP clients",
		otherText: "Other AI clients that speak MCP over HTTP with OAuth, for example ChatGPT, Cursor or VS Code, connect the same way: add a remote MCP server (often called a connector or custom server) with the address above, without a client ID or secret. The client finds the sign-in by itself and registers itself where it needs to; the sign-in and the consent are the same. How to add a server is in the client's own help. Whether clients other than Claude may connect is the operator's choice.",
		consent: "The consent",
		consentText: (readOnly: boolean, max: number | undefined) => <>
			The page names the client. {readOnly
				? <>Here clients may only read.</>
				: <>You choose the <b>access</b> ("Read, take part (tasks, messages, objections, sections, accepting versions), answer questions, start runs" or "Read only") and the <b>dollars per day</b> for runs (0: no runs{max !== undefined ? <>, at most ${max}</> : null}). The budgets of all runs of this client count per day (UTC) against the cap as soon as a run begins. Runs are paid by your own model access (Settings → My model access); without it the client starts no run. An administrator's runs take the installation's models, as on the page.</>}{" "}
			Then <b>Allow</b>. When you connect the same client again, FORUM does not ask again and the day does not start anew.
		</>,
		noMax: "Note: this installation sets no highest cap. The dollars per day you enter at the consent are the only limit on what a client may spend on runs per day on your own model access. Choose them with care; 0 allows no runs.",
		signin: "The sign-in asks for lasting access (offline access), so that FORUM can check every quarter of an hour that your sign-in still holds. If it answers \"not_allowed\", your account at the sign-in service lacks the role for it: ask whoever runs FORUM.",
		more: "More in the help",
	},
} as const;

export function Connections({ lang, p }: { lang: Lang; p: PageText }) {
	const o = O[lang];
	const [list, setList] = useState<Connection[] | null>(null);
	const [info, setInfo] = useState<{ readOnly: boolean; maxCapUsd?: number }>({ readOnly: false });
	const [off, setOff] = useState(false);
	const [busy, setBusy] = useState(false);
	const [msg, setMsg] = useState("");
	const [err, setErr] = useState("");
	const [origin, setOrigin] = useState("");
	useEffect(() => {
		setOrigin(window.location.origin);
		api<Reply>("/me/mcp").then((r) => { setList(r.connections); setInfo({ readOnly: !!r.readOnly, ...(typeof r.maxCapUsd === "number" ? { maxCapUsd: r.maxCapUsd } : {}) }); }).catch(() => setOff(true));
	}, []);
	const disconnect = async (grant: string) => {
		setBusy(true); setErr(""); setMsg("");
		try { setList((await api<Reply>("/me/mcp/disconnect", { grant })).connections); setMsg(o.gone); }
		catch (e) { setErr((e as Error).message); }
		finally { setBusy(false); }
	};
	const copy = async (text: string) => {
		setErr(""); setMsg("");
		try { await navigator.clipboard.writeText(text); setMsg(o.copied); } catch { setErr(o.copyFailed); }
	};
	if (off) return null;
	const when = (t: number) => new Date(t).toLocaleString(lang === "de" ? "de-DE" : "en-GB", { dateStyle: "medium", timeStyle: "short" });
	const address = `${origin}/api/mcp`;
	const command = `claude mcp add --transport http forum ${address}`;
	return (
		<section className="fp-card" id="connections">
			<h2>{o.title} <HelpTip id="connections" lang={lang} label={o.title} /></h2>
			<p>{o.what}</p>
			{!list ? <Skeleton label={p.loading} lines={2} /> : !list.length ? <p className="fp-empty">{o.none}</p> : (
				<ul className="fp-repos">
					{list.map((c) => (
						<li key={c.grantId}>
							<b>{c.host}</b> · {c.scopes.some((s) => s !== "forum:read") ? o.writes : o.reads}, {o.runs(c.scopes.includes("forum:run") ? c.capUsd : 0)} <span className="fp-meta">· {o.used(when(c.lastUsed))}</span>{" "}
							<Act kind="danger" label={o.disconnect} tip="connections" lang={lang} disabled={busy} onClick={() => void disconnect(c.grantId)} />
						</li>
					))}
				</ul>
			)}
			{list?.length ? <p className="fp-meta">{o.note}</p> : null}
			{msg ? <p className="fp-meta" role="status">{msg}</p> : null}
			{err ? <p className="fp-error" role="alert">{err}</p> : null}
			{list ? (
				<details className="fp-fold" open={!list.length}>
					<summary>{o.how}</summary>
					<p>{o.address} <code className="fp-copyable">{address}</code>{" "}
						<Act label={o.copyAddress} tip="mcpcopy" lang={lang} onClick={() => void copy(address)} /></p>
					<h3>{o.web}</h3>
					<ol>{o.webSteps.map((s, i) => <li key={i}>{s}</li>)}</ol>
					<p className="fp-meta">{o.webNote}</p>
					<h3>{o.code}</h3>
					<p><code className="fp-copyable">{command}</code>{" "}
						<Act label={o.copyCommand} tip="mcpcopy" lang={lang} onClick={() => void copy(command)} /></p>
					<ol>{o.codeSteps.map((s, i) => <li key={i}>{s}</li>)}</ol>
					<h3>{o.other}</h3>
					<p>{o.otherText}</p>
					<h3>{o.consent}</h3>
					<p>{o.consentText(info.readOnly, info.maxCapUsd)}</p>
					{!info.readOnly && info.maxCapUsd === undefined ? <p className="fp-warn" role="note"><b>{o.noMax}</b></p> : null}
					<p className="fp-meta">{o.signin}</p>
					<p><a href={`/help?lang=${lang}&article=help.topic.ai_clients#connect`}>{o.more}</a></p>
				</details>
			) : null}
		</section>
	);
}
