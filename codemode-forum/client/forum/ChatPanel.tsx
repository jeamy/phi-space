"use client";
// The chat with a model (server/chat.ts; docs/forum-chat-plan-2026-12-04.en.md, phase 1): a panel that folds in from
// the left on every place of the page, open or closed as this browser left it. The models are the person's own chosen
// ones (an administrator also has the installation's); with more than one, a choice at the bottom picks it. A tool the
// model used is folded under its answer; a run it proposes waits for the person's Start or Discard.
import { useEffect, useRef, useState } from "react";
import { HelpTip } from "../HelpTip.tsx";
import { api } from "../lib/api.ts";
import { renderSection } from "../lib/safe-markdown.ts";
import type { Lang } from "../lib/theme.ts";
import { Act, Area, Choice, Grip } from "./controls.tsx";

type Access = "own" | "forum";
type ChatModel = { label: string; name: string; access: Access };
type ChatView = { chatId: string; title: string; model: string; access: Access; ts: number };
type Turn = { seq: number; role: "person" | "model" | "call" | "result" | "proposal" | "error"; text: string; tool?: string; args?: Record<string, any>; ok?: boolean; state?: "open" | "started" | "discarded"; model?: string; ts: number };

const W = {
	de: {
		chat: "Chat", open: "Chat öffnen", close: "Chat schließen", width: "Breite des Chats", which: "Gespräch", fresh: "Neues Gespräch", model: "Modell", message: "Nachricht",
		send: "Senden", stop: "Anhalten", remove: "Gespräch löschen", working: "Das Modell arbeitet …", placeholder: "Frag nach dem Stand eines Raums, lass Fragen beantworten oder Abschnitte schreiben …",
		none: "Für den Chat brauchst du einen eigenen Modell-Zugang und gewählte Modelle.", noneLink: "Einstellungen → Mein Modell-Zugang",
		empty: "Noch keine Nachricht. Der Chat handelt mit deiner Rolle in jedem Raum; verschlüsselte Räume liest er nicht.",
		tool: (t: string) => `Werkzeug: ${t}`, refused: "abgelehnt", result: "Ergebnis",
		proposal: "Vorgeschlagener Lauf", start: "Lauf starten", discard: "Verwerfen", started: "gestartet", discarded: "verworfen",
		own: "eigener Zugang", forum: "Zugang von FORUM",
		filesOn: "FILES verbinden", filesLinked: "FILES ist verbunden.", filesOff: "FILES trennen", filesWaiting: "Warte auf die Zustimmung in FILES …",
		removeFile: "Entfernen", removed: "entfernt",
	},
	en: {
		chat: "Chat", open: "Open the chat", close: "Close the chat", width: "Width of the chat", which: "Conversation", fresh: "New conversation", model: "Model", message: "Message",
		send: "Send", stop: "Stop", remove: "Delete conversation", working: "The model is working …", placeholder: "Ask about a room's state, have questions answered or sections written …",
		none: "The chat needs a model access of your own and chosen models.", noneLink: "Settings → My model access",
		empty: "No message yet. The chat acts with your role in each room; it does not read encrypted rooms.",
		tool: (t: string) => `Tool: ${t}`, refused: "refused", result: "Result",
		proposal: "Proposed run", start: "Start run", discard: "Discard", started: "started", discarded: "discarded",
		own: "own access", forum: "FORUM's access",
		filesOn: "Connect FILES", filesLinked: "FILES is connected.", filesOff: "Disconnect FILES", filesWaiting: "Waiting for the consent in FILES …",
		removeFile: "Remove", removed: "removed",
	},
} as const;

const KEY = "forum.chat.open";
const WIDTH = "forum.chat.width";
/** the panel's width: 280 px at least, at most the window less a margin (1200 px at most) */
const MIN_W = 280, DEFAULT_W = 360;
const maxWidth = () => (typeof window === "undefined" ? 1200 : Math.max(MIN_W, Math.min(1200, window.innerWidth - 24)));
const keyOf = (m: { label: string; access: Access }) => `${m.access}|${m.label}`;

export function ChatPanel({ lang, embedded = false }: { lang: Lang; /** in FILES' frame: always open, no tab */ embedded?: boolean }) {
	const w = W[lang];
	const [open, setOpen] = useState(false);
	const [models, setModels] = useState<ChatModel[] | null>(null);
	const [chats, setChats] = useState<ChatView[]>([]);
	const [chatId, setChatId] = useState("");
	const [turns, setTurns] = useState<Turn[]>([]);
	const [busy, setBusy] = useState(false);
	const [model, setModel] = useState("");
	const [text, setText] = useState("");
	const [err, setErr] = useState("");
	const list = useRef<HTMLDivElement>(null);

	useEffect(() => { if (embedded) { setOpen(true); return; } try { setOpen(localStorage.getItem(KEY) === "1"); } catch { /* no storage: closed */ } }, [embedded]);
	// the link to FILES (files-link.ts): connected in a window of its own; while that is open, looked at again
	const [files, setFiles] = useState<{ configured: boolean; linked?: boolean } | null>(null);
	const [linking, setLinking] = useState(false);
	const loadFiles = () => api<{ configured: boolean; linked?: boolean }>("/chat/files").then((f) => { setFiles(f); if (f.linked) setLinking(false); }).catch(() => setFiles({ configured: false }));
	useEffect(() => { if (open) void loadFiles(); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
	useEffect(() => {
		if (!linking) return;
		const t = setInterval(() => void loadFiles(), 3000);
		const stop = setTimeout(() => setLinking(false), 10 * 60_000);
		return () => { clearInterval(t); clearTimeout(stop); };
	}, [linking]); // eslint-disable-line react-hooks/exhaustive-deps
	const [width, setWidth] = useState(DEFAULT_W);
	useEffect(() => { try { const v = Number(localStorage.getItem(WIDTH)); if (v >= MIN_W) setWidth(Math.min(v, maxWidth())); } catch { /* the default */ } }, []);
	const resize = (v: number) => { setWidth(v); try { localStorage.setItem(WIDTH, String(v)); } catch { /* not kept */ } };
	const fold = (v: boolean) => { setOpen(v); try { localStorage.setItem(KEY, v ? "1" : "0"); } catch { /* not kept */ } };

	const loadList = () => api<{ chats: ChatView[]; models: ChatModel[]; busy: string | null }>("/chat").then((r) => {
		setChats(r.chats); setModels(r.models);
		setModel((m) => (m && r.models.some((x) => keyOf(x) === m) ? m : r.models[0] ? keyOf(r.models[0]) : ""));
		return r;
	}).catch((e) => { setErr((e as Error).message); setModels([]); return null; });
	const loadChat = (id: string) => api<{ chat: ChatView; turns: Turn[]; busy: boolean }>(`/chat/${id}`).then((r) => { setTurns(r.turns); setBusy(r.busy); return r; }).catch((e) => { setErr((e as Error).message); return null; });

	useEffect(() => { if (open && models === null) void loadList().then((r) => { if (r?.chats[0]) setChatId(r.chats[0].chatId); }); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
	useEffect(() => { if (chatId) void loadChat(chatId); else { setTurns([]); setBusy(false); } }, [chatId]); // eslint-disable-line react-hooks/exhaustive-deps
	// while the model works, the chat is read again
	useEffect(() => {
		if (!busy || !chatId) return;
		const t = setInterval(() => { void loadChat(chatId).then((r) => { if (r && !r.busy) void loadList(); }); }, 1500);
		return () => clearInterval(t);
	}, [busy, chatId]); // eslint-disable-line react-hooks/exhaustive-deps
	useEffect(() => { list.current?.scrollTo({ top: list.current.scrollHeight }); }, [turns.length, busy]);

	const chosen = (models ?? []).find((m) => keyOf(m) === model);
	const send = async () => {
		if (!chosen || !text.trim()) return;
		setErr("");
		try {
			const r = await api<{ chatId: string }>("/chat/send", { ...(chatId ? { chatId } : {}), model: chosen.label, access: chosen.access, text: text.trim(), lang });
			setText(""); setBusy(true);
			if (r.chatId !== chatId) setChatId(r.chatId); else void loadChat(r.chatId);
			void loadList();
		} catch (e) { setErr((e as Error).message); }
	};
	const decide = async (t: Turn, state: "started" | "discarded") => {
		setErr("");
		try {
			if (state === "started" && t.tool === "forum_run_start") {
				const a = t.args ?? {};
				await api(`/rooms/${encodeURIComponent(String(a.room))}/run`, { blockId: a.task, budgetUsd: a.budgetUsd, ...(a.way ? { way: a.way } : {}), ...(a.rounds !== undefined ? { rounds: a.rounds } : {}), ...(a.models?.length ? { models: a.models } : {}) });
			}
			await api(`/chat/${chatId}/decide`, { seq: t.seq, state });
			await loadChat(chatId);
		} catch (e) { setErr((e as Error).message); }
	};
	const remove = async () => {
		if (!chatId) return;
		try { await api(`/chat/${chatId}/delete`, {}); setChatId(""); await loadList(); } catch (e) { setErr((e as Error).message); }
	};

	if (!open) return (
		<div className="fp-chat-tab">
			<Act label={w.open} tip="chat" lang={lang} onClick={() => fold(true)}>{w.chat}</Act>
		</div>
	);
	return (
		<aside className={embedded ? "fp-chat fp-chat--embed" : "fp-chat"} aria-label={w.chat} style={embedded ? undefined : { width: `min(${width}px, 100vw)` }}>
			{embedded ? null : <Grip label={w.width} tip="chat" lang={lang} value={width} min={MIN_W} max={maxWidth()} onChange={resize} className="fp-chat__grip" />}
			<div className="fp-chat__head">
				<b>{w.chat}</b> <HelpTip id="chat" lang={lang} label={w.chat} />
				<span className="fp-spacer" />
				{embedded ? null : <Act label={w.close} tip="chat" lang={lang} onClick={() => fold(false)}>«</Act>}
			</div>
			{files?.configured ? (
				<div className="fp-chat__files fp-meta">
					{files.linked ? (
						<>{w.filesLinked} <Act label={w.filesOff} tip="chatfiles" lang={lang} onClick={() => void api("/chat/files/disconnect", {}).then(loadFiles, (e) => setErr((e as Error).message))} /></>
					) : (
						<><a href="/chat/files/connect" target="_blank" rel="noopener" onClick={() => setLinking(true)}>{w.filesOn}</a> <HelpTip id="chatfiles" lang={lang} label={w.filesOn} />{linking ? <span role="status"> {w.filesWaiting}</span> : null}</>
					)}
				</div>
			) : null}
			{models !== null && models.length === 0 ? (
				<p className="fp-meta">{w.none} <a href="/settings">{w.noneLink}</a></p>
			) : (
				<>
					<div className="fp-row">
						<Choice label={w.which} tip="chat" lang={lang} quiet value={chatId} onChange={(e) => setChatId(e.target.value)}>
							<option value="">{w.fresh}</option>
							{chats.map((c) => <option key={c.chatId} value={c.chatId}>{c.title}</option>)}
						</Choice>
						{chatId ? <Act label={w.remove} tip="chat" lang={lang} disabled={busy} onClick={() => void remove()}>✕</Act> : null}
					</div>
					<div className="fp-chat__turns" ref={list} aria-live="polite">
						{!turns.length ? <p className="fp-meta">{w.empty}</p> : null}
						{turns.map((t) => <TurnView key={t.seq} t={t} w={w} lang={lang} busy={busy} decide={decide} />)}
						{busy ? <p className="fp-meta" role="status">{w.working}</p> : null}
					</div>
					<form className="fp-chat__send" onSubmit={(e) => { e.preventDefault(); void send(); }}>
						<Area label={w.message} tip="chatsend" lang={lang} quiet rows={3} maxLength={4000} placeholder={w.placeholder} value={text} onChange={(e) => setText(e.target.value)}
							onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(); } }} />
						<div className="fp-row">
							{(models?.length ?? 0) > 1 ? (
								<Choice label={w.model} tip="chatsend" lang={lang} quiet value={model} onChange={(e) => setModel(e.target.value)}>
									{models!.map((m) => <option key={keyOf(m)} value={keyOf(m)}>{m.name}{models!.some((x) => x.access !== m.access) ? ` (${w[m.access]})` : ""}</option>)}
								</Choice>
							) : chosen ? <span className="fp-meta">{chosen.name}</span> : null}
							<span className="fp-spacer" />
							{busy ? <Act label={w.stop} tip="chatsend" lang={lang} type="button" onClick={() => void api(`/chat/${chatId}/stop`, {}).catch(() => {})} /> : null}
							<Act type="submit" kind="primary" label={w.send} tip="chatsend" lang={lang} disabled={busy || !chosen || !text.trim()} />
						</div>
					</form>
				</>
			)}
			{err ? <p className="fp-error" role="alert">{err}</p> : null}
		</aside>
	);
}

function TurnView({ t, w, lang, busy, decide }: { t: Turn; w: (typeof W)[Lang]; lang: Lang; busy: boolean; decide: (t: Turn, s: "started" | "discarded") => void }) {
	if (t.role === "person") return <div className="fp-chat__me">{t.text}</div>;
	// a model's text is untrusted: rendered as a section is (links only to web addresses, pictures only from here)
	if (t.role === "model") return <div className="fp-chat__model fp-md" dangerouslySetInnerHTML={{ __html: renderSection(t.text) }} />;
	if (t.role === "call") return <details className="fp-chat__tool"><summary>{w.tool(t.tool ?? "")}</summary><pre>{JSON.stringify(t.args ?? {}, null, 1)}</pre></details>;
	if (t.role === "result") return <details className="fp-chat__tool"><summary>{w.result}{t.ok === false ? ` (${w.refused})` : ""}: {t.tool}</summary><pre>{t.text}</pre></details>;
	if (t.role === "proposal") return (
		<div className="fp-chat__proposal">
			<b>{w.proposal}</b> <HelpTip id="chatrun" lang={lang} label={w.proposal} />
			<p>{t.text}</p>
			{t.state === "open" ? (
				<div className="fp-row">
					<Act kind={t.tool === "files_remove" ? "danger" : "primary"} label={t.tool === "files_remove" ? w.removeFile : w.start} tip="chatrun" lang={lang} disabled={busy} onClick={() => decide(t, "started")} />
					<Act label={w.discard} tip="chatrun" lang={lang} onClick={() => decide(t, "discarded")} />
				</div>
			) : <p className="fp-meta">{t.state === "started" ? (t.tool === "files_remove" ? w.removed : w.started) : w.discarded}</p>}
		</div>
	);
	return <p className="fp-chat__note">{t.text}</p>;
}
