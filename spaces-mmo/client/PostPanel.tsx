"use client";
// Presents by post (GET /api/post, engine/commands/post.ts): the parcels that wait for one, a present to send (the thing tapped in the pack),
// and what is not unpacked yet. What it does goes as a command line like everything else (`schicke`, `auspacken`).
import { useCallback, useEffect, useState } from "react";
import type { PostView } from "../shared/frames.ts";
import { useView } from "./BookPanel.tsx";
import { sendLine, type Unpacked } from "./cellActions.ts";

export function PostPanel({ thing, carried, icon, guest, send, near, onChange, opened, iconOf }: { /** the parcels opened while the page is open, with what was in them */ opened: readonly Unpacked[]; /** the picture of a thing one carries */ iconOf: (name: string) => string | undefined; /** the thing to send, tapped in the pack */ thing: string | null; /** how many of it one carries */ carried: number; icon?: string; guest: boolean;
	send: (line: string, echo?: boolean) => void; /** the players in the same place: offered first */ near: string[]; onChange: () => void }) {
	const [again, setAgain] = useState(0), { view: p, error } = useView<PostView | null>("/api/post", again);
	const [to, setTo] = useState(""), [n, setN] = useState("1"), [words, setWords] = useState(""), [sent, setSent] = useState("");
	const go = useCallback((line: string) => { send(line, false); for (const ms of [900, 2_500]) setTimeout(() => { setAgain((k) => k + 1); onChange(); }, ms); }, [send, onChange]);
	useEffect(() => { if (opened.length) setAgain((k) => k + 1); }, [opened.length]); // what was opened waits no longer
	if (error) return <div className="panel nature"><h2>Geschenkpost</h2><p className="error">{error}</p></div>;
	if (!p) return <div className="panel nature"><h2>Geschenkpost</h2><p className="muted">Einen Moment …</p></div>;
	const most = Math.min(carried, p.perParcel), count = Math.min(most, Math.max(1, Math.floor(Number(n) || 1)));
	const people = [...p.people].sort((a, b) => Number(near.includes(b)) - Number(near.includes(a)));
	return (
		<div className="panel nature post">
			<h2>Geschenkpost</h2>
			{opened.length > 0 && <section aria-live="polite">
				<h3><span>Ausgepackt</span></h3>
				{opened.map((x, i) => { const img = iconOf(x.what); return <div key={i} className="post-open">
					{img ? <img src={img} alt="" width={64} height={64} /> : <span className="post-gift" aria-hidden="true">🎁</span>}
					<div><b>{`${x.count}× ${x.what}`}</b><span>{x.back ? `Dein Päckchen an ${x.from} kam zurück` : `Ein Geschenk von ${x.from}`}</span>
						{x.words && <blockquote data-no-tr>{x.words}</blockquote>}
						<small className="muted">Liegt jetzt in deiner Tasche.</small></div>
				</div>; }).reverse()}
			</section>}
			{p.mine.length > 0 && <section>
				<h3><span>Für dich</span></h3>
				{p.mine.map((x) => <div key={x.id} className="post-row">
					{x.icon ? <img src={x.icon} alt="" width={32} height={32} /> : <span className="post-gift" aria-hidden="true">🎁</span>}
					<span>{x.back ? `Zurück von ${x.from}: ${x.what}` : `Ein Päckchen von ${x.from}`}</span>
					<button className="primary" onClick={() => go(`auspacken ${x.from}`)}>Auspacken</button>
				</div>)}
			</section>}
			<section>
				<h3><span>Verschicken</span></h3>
				{guest ? <p className="muted">Als Gast kannst du noch nichts verschicken. Registriere dich, dann geht es.</p>
					: sent ? <p role="status">{sent}</p>
					: !thing ? <p className="muted">Tippe in deiner Tasche etwas an und wähle „Als Geschenk verschicken“.</p>
					: most < 1 ? <p className="muted">Davon trägst du nichts mehr.</p>
					: !p.left ? <p className="muted">Für heute sind alle deine Päckchen verschickt. Morgen geht es weiter.</p>
					: <form className="post-form" onSubmit={(e) => { e.preventDefault(); if (!to) return; go(sendLine(count, thing, to, words)); setSent("Dein Päckchen wird zur Post gebracht. Was daraus wurde, steht bei den Ereignissen."); }}>
						<div className="post-row">{icon ? <img src={icon} alt="" width={32} height={32} /> : <span />}<b>{thing}</b>
							{most > 1 && <input type="number" min={1} max={most} value={n} onChange={(e) => setN(e.target.value)} aria-label="Wie viele verschicken" />}</div>
						<label><span>An wen?</span><select value={to} required onChange={(e) => setTo(e.target.value)}><option value="">Bitte wählen</option>{people.map((x) => <option key={x} value={x} data-no-tr>{x}</option>)}</select></label>
						<label><span>Ein paar Worte dazu</span><textarea rows={2} maxLength={p.words} value={words} onChange={(e) => setWords(e.target.value)} /></label>
						<button className="primary" type="submit" disabled={!to}>Verschicken</button>
					</form>}
				{!guest && <p className="muted">{`Heute kannst du noch ${p.left} Päckchen verschicken. Was nach ${p.days} Tagen niemand ausgepackt hat, kommt zu dir zurück.`}</p>}
			</section>
			{p.sent.length > 0 && <section>
				<h3><span>Noch nicht ausgepackt</span></h3>
				{p.sent.map((x) => <div key={x.id} className="post-row"><img src={x.icon} alt="" width={32} height={32} /><span>{`${x.what} an ${x.to}`}</span></div>)}
			</section>}
		</div>
	);
}
