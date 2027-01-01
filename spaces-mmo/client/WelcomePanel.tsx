"use client";
// The welcome (GET /api/willkommen, server: welcome.ts): who is new says whether it wants company, everyone may ask for help, and who likes to
// help accompanies newcomers. What it does goes as a command line (`willkommen …`).
import { useCallback, useState } from "react";
import type { WelcomeView } from "../shared/frames.ts";
import { useView } from "./BookPanel.tsx";

export function WelcomePanel({ guest, name, send, onClose }: { guest: boolean; name: string; send: (line: string, echo?: boolean) => void; onClose: () => void }) {
	const [again, setAgain] = useState(0), { view: w, error } = useView<WelcomeView>("/api/willkommen", again), [ask, setAsk] = useState(""), [asked, setAsked] = useState(false), [wish, setWish] = useState<boolean | null>(null);
	const go = useCallback((line: string) => { send(line, false); for (const ms of [900, 2_500]) setTimeout(() => setAgain((k) => k + 1), ms); }, [send]);
	if (error) return <div className="panel nature"><h2>Willkommen</h2><p className="error">{error}</p></div>;
	if (!w) return <div className="panel nature"><h2>Willkommen</h2><p className="muted">Einen Moment …</p></div>;
	if (guest) return <div className="panel nature"><h2>Willkommen</h2><p>Schau dich in Ruhe um! Mit einem Konto bekommst du auf Wunsch jemanden an die Seite, der dir alles zeigt.</p></div>;
	return (
		<div className="panel nature welcome">
			<h2>{w.fresh ? `Willkommen auf den Inseln, ${name}!` : "Willkommen und Hilfe"}</h2>
			{w.fresh && <section>
				<p>Schön, dass du da bist. Möchtest du, dass dich jemand in den ersten Tagen begleitet? Ihr schreibt euch im Chat, und du kannst alles fragen.</p>
				<div className="welcome-row"><button className="primary" onClick={() => go("willkommen ja")}>Ja, gern</button><button onClick={() => { go("willkommen nein"); onClose(); }}>Nein, ich schaue mich selbst um</button></div>
			</section>}
			{!w.fresh && <section>
				<h3><span>Deine Begleitung</span></h3>
				<label className="welcome-switch"><input type="checkbox" role="switch" checked={wish ?? !!w.wants} onChange={(e) => { setWish(e.target.checked); go(e.target.checked ? "willkommen ja" : "willkommen nein"); }} /><span>Ich möchte begleitet werden</span></label>
				{(wish ?? !!w.wants) ? <p>{w.helper ? `${w.helper} begleitet dich. Schreibt euch im Chat! Schaltest du es aus, endet die Begleitung.` : w.companions ? "Dein Wunsch ist angekommen. Du bekommst eine Nachricht, sobald jemand Zeit hat." : "Gerade ist niemand da, der Neue begleitet. Dein Wunsch bleibt stehen, und deine Frage unten sehen alle, die helfen."}</p>
					: <p className="muted">Du schaust dich allein um. Du kannst es jederzeit wieder einschalten.</p>}
			</section>}
			<section>
				<h3><span>Ich brauche Hilfe</span></h3>
				{asked ? <p role="status">Deine Frage ist unterwegs. Wer antwortet, schreibt dir im Chat.</p>
					: <form className="post-form" onSubmit={(e) => { e.preventDefault(); const t = ask.replace(/\s+/g, " ").trim(); if (!t) return; go(`willkommen hilf ${t}`); setAsked(true); }}>
						<label><span>Was möchtest du wissen?</span><textarea rows={2} maxLength={160} value={ask} onChange={(e) => setAsk(e.target.value)} /></label>
						<button type="submit" disabled={!ask.trim()}>Andere fragen</button>
					</form>}
			</section>
			{!w.fresh && <section>
				<h3><span>Ich helfe gern</span></h3>
				{w.offers ? <>
					<p>{w.charges.length ? `Du begleitest: ${w.charges.join(", ")}.` : "Du erfährst, wenn jemand Neues Begleitung möchte oder um Hilfe bittet."}</p>
					{w.waiting.map((n) => <div key={n} className="welcome-row"><span>{`${n} freut sich über Begleitung`}</span><button className="primary" onClick={() => go(`willkommen nimm ${n}`)}>Ich begleite</button></div>)}
					<button onClick={() => go("willkommen ruhe")}>Nicht mehr begleiten</button>
				</> : <><p className="muted">Zeig Neuen in ihren ersten Tagen die Inseln. Für jede Person, die du begleitest, bekommst du einmal 5 Punkte Ruf.</p><button onClick={() => go("willkommen begleite")}>Ich begleite Neue</button></>}
			</section>}
			{!w.fresh && <p className="muted">Hat jemand gerade sein erstes Haus gebaut? Stell dich daneben und bring Brot und Salz.</p>}
		</div>
	);
}
