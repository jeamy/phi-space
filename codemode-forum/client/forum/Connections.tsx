"use client";
// "Connections" on the settings (docs/mcp-plan-2026-12-03.en.md, phase 4): the AI clients a signed-in person connected
// over MCP, each with what it may do and its cap in dollars per day for runs, and the way to end one. The connection
// itself is made from the client (server/mcp.ts, the consent page); without MCP on this installation the part is not
// shown.
import { useEffect, useState } from "react";
import { api } from "../lib/api.ts";
import type { Lang } from "../lib/theme.ts";
import { Act } from "./controls.tsx";
import { Skeleton } from "./ForumPage.tsx";
import type { PageText } from "./texts.ts";
import { HelpTip } from "../HelpTip.tsx";

type Connection = { grantId: string; host: string; scopes: string[]; lastUsed: number; created: number; capUsd: number };

const O = {
	de: {
		title: "Verbindungen", what: "KI-Clients wie Claude oder Claude Code, die deine Räume über MCP erreichen. Sie handeln als du, mit deiner Rolle in jedem Raum; Läufe zahlt dein eigener Modellzugang.",
		none: "Keine. Du verbindest einen Client aus dem Client heraus, mit der Adresse dieser Seite und /api/mcp dahinter.",
		reads: "liest", writes: "liest und schreibt", runs: (usd: number) => (usd > 0 ? `startet Läufe bis ${usd.toFixed(2)} $ pro Tag` : "startet keine Läufe"),
		used: (t: string) => `zuletzt benutzt ${t}`, disconnect: "Trennen", gone: "Getrennt.",
		note: "Eine andere Grenze pro Tag: trennen und im Client neu verbinden.",
	},
	en: {
		title: "Connections", what: "AI clients such as Claude or Claude Code that reach your rooms over MCP. They act as you, with your role in each room; runs are paid by your own model access.",
		none: "None. You connect a client from the client, with this page's address and /api/mcp after it.",
		reads: "reads", writes: "reads and writes", runs: (usd: number) => (usd > 0 ? `starts runs up to $${usd.toFixed(2)} a day` : "starts no runs"),
		used: (t: string) => `last used ${t}`, disconnect: "Disconnect", gone: "Disconnected.",
		note: "A different cap per day: disconnect and connect again from the client.",
	},
} as const;

export function Connections({ lang, p }: { lang: Lang; p: PageText }) {
	const o = O[lang];
	const [list, setList] = useState<Connection[] | null>(null);
	const [off, setOff] = useState(false);
	const [busy, setBusy] = useState(false);
	const [msg, setMsg] = useState("");
	const [err, setErr] = useState("");
	useEffect(() => { api<{ connections: Connection[] }>("/me/mcp").then((r) => setList(r.connections)).catch(() => setOff(true)); }, []);
	const disconnect = async (grant: string) => {
		setBusy(true); setErr(""); setMsg("");
		try { setList((await api<{ connections: Connection[] }>("/me/mcp/disconnect", { grant })).connections); setMsg(o.gone); }
		catch (e) { setErr((e as Error).message); }
		finally { setBusy(false); }
	};
	if (off) return null;
	const when = (t: number) => new Date(t).toLocaleString(lang === "de" ? "de-DE" : "en-GB", { dateStyle: "medium", timeStyle: "short" });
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
		</section>
	);
}
