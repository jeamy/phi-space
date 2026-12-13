"use client";
// The chat alone, shown by FILES' page in a frame (docs/forum-chat-plan-2026-12-04.en.md, phase 2): the panel always
// open. The sign-in cannot happen in the frame (the provider refuses to be framed): without a FORUM session it is
// offered in a window of its own, and the frame is loaded again afterwards. The language comes from the address
// (?lang=de|en), as FILES' page has it.
import { useEffect, useState } from "react";
import { loadMe, type Me } from "../lib/me.ts";
import { useTheme, type Lang } from "../lib/theme.ts";
import { ChatPanel } from "./ChatPanel.tsx";
import { Act } from "./controls.tsx";

const W = {
	de: { signIn: "Bei FORUM anmelden", text: "Der Chat gehört zu FORUM. Melde dich dort an (es öffnet sich ein eigenes Fenster) und lade den Chat danach neu.", reload: "Neu laden", loading: "Lädt …" },
	en: { signIn: "Sign in to FORUM", text: "The chat belongs to FORUM. Sign in there (a window of its own opens), then load the chat again.", reload: "Load again", loading: "Loading …" },
} as const;

export function EmbedChat() {
	const theme = useTheme();
	const [lang, setLang] = useState<Lang>(theme.lang);
	const [me, setMe] = useState<Me | null>(null);
	useEffect(() => { const l = new URLSearchParams(location.search).get("lang"); if (l === "de" || l === "en") setLang(l); }, []);
	useEffect(() => { loadMe().then(setMe).catch(() => setMe({ login: false })); }, []);
	const w = W[lang];
	if (me === null) return <p className="fp-meta" role="status">{w.loading}</p>;
	if (!(me.login && me.user)) return (
		<main className="fp-main">
			<p>{w.text}</p>
			<p><a className="b b--primary" href="/auth/login" target="_blank" rel="noopener">{w.signIn}</a></p>
			<Act label={w.reload} tip="chat" lang={lang} onClick={() => location.reload()} />
		</main>
	);
	return <ChatPanel lang={lang} embedded />;
}
