"use client";
// The nature book in the player's book ("Natur"): it lies there shut, with how full it is; opened it is a book to turn the pages of
// (book/NatureBook.tsx). What stands in it: GET /api/naturbuch (engine/commands/nature.ts, server/notes.ts).
import { useEffect, useState } from "react";
import type { NatureView } from "../shared/frames.ts";
import { NatureBook } from "./book/NatureBook.tsx";
import { PARTS, partOf } from "./book/pages.ts";

export function NaturePanel({ guest, owner, send }: { guest: boolean; /** whose book it is, on its cover */ owner: string; send: (line: string, echo?: boolean) => void }) {
	const [book, setBook] = useState<NatureView | null>(null), [error, setError] = useState(""), [open, setOpen] = useState(false);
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
	if (error && !book) return <div className="panel nature"><h2>Naturbuch</h2><p className="error">{error}</p></div>;
	if (!book) return <div className="panel nature"><h2>Naturbuch</h2><p className="muted">Wird aufgeschlagen …</p></div>;
	const pages = book.chapters.flatMap((c) => c.pages), found = pages.filter((p) => p.found).length;
	return (
		<div className="panel nature">
			<h2>Naturbuch</h2>
			<button type="button" className="nb-shut" onClick={() => setOpen(true)}>
				<span className="nb-shut-cover" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"><path d="M12 22V8M12 18c5 0 7-3 7-6-4 0-7 2-7 6Zm0-4c-5 0-7-3-7-6 4 0 7 2 7 6Z" /><circle cx="12" cy="5" r="2.5" /></svg></span>
				<span><b>Buch aufschlagen</b><br /><span>{`${found} von ${pages.length} Seiten gefunden`}</span></span>
			</button>
			{PARTS.map((part) => {
				const of = book.chapters.filter((c) => partOf(c) === part.key).flatMap((c) => c.pages), n = of.filter((p) => p.found).length;
				return of.length > 0 && <section key={part.key}><h3><span>{part.name}</span> <small>{`${n}/${of.length}`}</small></h3><span className="book-bar" aria-hidden="true"><i style={{ width: `${(100 * n) / of.length}%` }} /></span></section>;
			})}
			<p className="muted">Neue Seiten findest du beim Ernten, Sammeln, Beobachten und Tierehalten. In das Buch kannst du auch eigene Notizen schreiben.</p>
			{open && <NatureBook view={book} owner={owner} close={(notes) => { setOpen(false); if (notes) setBook((b) => b && { ...b, notes }); }} />}
		</div>
	);
}
