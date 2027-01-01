"use client";
// The nature book (GET /api/naturbuch, engine/commands/nature.ts): a chapter each for flowers, crops, trees, the animals of the yard
// and the wild ones. A page found shows its picture and a short true fact; one not found yet its grey shape and name.
import { useEffect, useState } from "react";
import type { NatureView } from "../shared/frames.ts";

export function NaturePanel({ guest, send }: { guest: boolean; send: (line: string, echo?: boolean) => void }) {
	const [book, setBook] = useState<NatureView | null>(null), [error, setError] = useState(""), [open, setOpen] = useState<string | null>(null);
	useEffect(() => {
		if (guest) return;
		let gone = false;
		const load = () => void fetch("/api/naturbuch").then(async (r) => {
			const d = await r.json();
			if (!r.ok) throw new Error((d as { error?: string }).error ?? `HTTP ${r.status}`);
			if (!gone) { setBook(d as NatureView); setError(""); }
		}).catch((e) => { if (!gone) setError((e as Error).message); });
		// opening it looks at what one carries and keeps first: what is new shows a moment later
		send("naturbuch aufschlagen", false);
		load();
		const again = [900, 3_000].map((ms) => setTimeout(load, ms));
		return () => { gone = true; again.forEach(clearTimeout); };
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [guest]);
	if (guest) return <div className="panel nature"><h2>Naturbuch</h2><p className="muted">Ein Naturbuch führen registrierte Spieler; registriere dich dafür.</p></div>;
	if (error) return <div className="panel nature"><h2>Naturbuch</h2><p className="error">{error}</p></div>;
	if (!book) return <div className="panel nature"><h2>Naturbuch</h2><p className="muted">Wird aufgeschlagen …</p></div>;
	const pages = book.chapters.flatMap((c) => c.pages), found = pages.filter((p) => p.found).length;
	return (
		<div className="panel nature">
			<h2>Naturbuch</h2>
			<p className="muted">{`${found} von ${pages.length} Seiten gefunden`}</p>
			<p className="muted">Eine graue Seite fehlt dir noch. Tippe sie an, dann steht dort, wie du sie findest. Sobald du die Pflanze erntest, das Tier beobachtest oder den Schatz findest, wird sie farbig und bleibt es für immer.</p>
			{book.chapters.map((c) => {
				const n = c.pages.filter((p) => p.found).length, full = n === c.pages.length;
				return <section key={c.name}>
					<h3><span>{c.name}</span> <small>{`${n}/${c.pages.length}`}</small></h3>
					<p className="muted">{full ? "Vollständig!" : c.hint}</p>
					{!full && <p className="muted"><span>Belohnung für das ganze Kapitel:</span> <span>{c.gift}</span>, <span>{`${c.points} Punkte Ruf`}</span></p>}
					<div className="nature-grid">
						{c.pages.map((p) => <button key={p.name} className={p.found ? "found" : ""} aria-expanded={open === p.name} onClick={() => setOpen(open === p.name ? null : p.name)}>
							<img src={p.icon} alt="" width={48} height={48} /><span>{p.name}</span>
						</button>)}
						{c.pages.filter((p) => p.name === open && (p.fact || p.how)).map((p) => <p key={`${p.name}:fact`} className="nature-fact" role="status"><b>{p.name}</b>{p.latin && <> <i lang="la" data-no-tr>{p.latin}</i></>}<br />{p.fact ? <span>{p.fact}</span> : <span>{p.how}</span>}</p>)}
					</div>
				</section>;
			})}
		</div>
	);
}
