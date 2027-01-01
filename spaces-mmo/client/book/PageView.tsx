"use client";
// One page of the nature book (pages.ts says which there are). The same component draws the page that lies open and, cut into strips,
// the leaf that turns (Turn.tsx); `still` is a page nobody can type on or tap, as on that leaf.
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { NOTE_CHARS } from "../../shared/notes.ts";
import { PARTS, drawingOf, noteKey, type Book, type BookPage, type Entry } from "./pages.ts";

export type PageProps = { book: Book; page: number; side: "left" | "right"; still?: boolean; owner: string; notes: Readonly<Record<string, string>> | null; go: (page: number) => void; write: (key: string, text: string) => void };
const partName = (key: string) => PARTS.find((p) => p.key === key)!.name;

export function PageView(o: PageProps) {
	const p = o.book.pages[o.page];
	if (!p) return <div className="nb-page nb-none" />;
	const bare = p.kind === "cover" || p.kind === "back";
	return (
		<div className={`nb-page nb-${o.side} nb-${p.kind}`} aria-hidden={o.still || undefined}>
			<div className="nb-body">{body(p, o)}</div>
			{!bare && <div className="nb-folio">{"part" in p && <span>{p.kind === "entry" ? p.chapter.name : partName(p.part)}</span>}<b>{o.page}</b></div>}
		</div>
	);
}

/** A line of a list that leads to a page. */
const Lead = ({ o, to, children, className }: { o: PageProps; to: number; children: ReactNode; className?: string }) =>
	<button type="button" tabIndex={o.still ? -1 : undefined} className={`nb-lead ${className ?? ""}`} onClick={() => o.go(to)}>{children}<i aria-hidden="true" /><b>{to}</b></button>;

/** Pages asked for in vain: a plant that came after the last drawings. */
const undrawn = new Set<string>();
export function Plate({ entry, size }: { entry: Entry; size: number }) {
	const [small, setSmall] = useState(() => undrawn.has(entry.icon));
	return <img src={small ? entry.icon : drawingOf(entry)} className={small ? "nb-small" : undefined} alt="" width={size} height={size} draggable={false} decoding="sync" onError={() => { undrawn.add(entry.icon); setSmall(true); }} />;
}

function Notes({ o, k, lines }: { o: PageProps; k: string | null; lines?: boolean }) {
	if (!k || !o.notes) return null;
	const text = o.notes[k] ?? "";
	return <label className={`nb-notes${lines ? " nb-notes-all" : ""}`}><span>Meine Notizen</span>
		{o.still ? <div className="nb-lines" data-no-tr>{text}</div> : <textarea className="nb-lines" data-no-tr value={text} maxLength={NOTE_CHARS} placeholder="Hier kannst du etwas aufschreiben …" onChange={(e) => o.write(k, e.target.value)} />}
	</label>;
}

/** A chapter's things, as close together as it takes for all of them to stand on the page: 0 has room, 3 is the closest (book.css; 2 where even that does not do, easier to tap). The page
 *  numbers must not hang on the size of the window, so nothing moves on to another page; what still does not fit is scrolled to. */
const CLOSEST = 3, fits = new Map<string, string>();
function Things({ children }: { children: ReactNode }) {
	const grid = useRef<HTMLDivElement>(null);
	// at every drawing of the page, and again when the translation has put its words in
	useLayoutEffect(() => {
		const fit = () => {
			const el = grid.current, page = el?.closest<HTMLElement>(".nb-body");
			if (!el || !page) return;
			const key = `${page.clientWidth}x${page.clientHeight} ${getComputedStyle(el).fontSize} ${page.textContent}`; // the strips of a turning leaf ask the same
			let n = fits.get(key);
			if (n === undefined) {
				for (let i = 0; i <= CLOSEST; i++) { el.dataset.fit = n = String(i); if (page.scrollHeight <= page.clientHeight + 1) break; if (i === CLOSEST) n = "2"; }
				if (fits.size > 200) fits.clear();
				fits.set(key, n!);
			}
			if (el.dataset.fit !== n) el.dataset.fit = n!;
		};
		fit();
		const later = requestAnimationFrame(fit);
		return () => cancelAnimationFrame(later);
	});
	return <div className="nb-grid" ref={grid}>{children}</div>;
}

function body(p: BookPage, o: PageProps): ReactNode {
	const { book } = o, all = book.chapters.reduce((n, c) => n + c.chapter.pages.length, 0), found = book.chapters.reduce((n, c) => n + c.found, 0);
	switch (p.kind) {
		case "cover": return <button type="button" tabIndex={o.still ? -1 : undefined} className="nb-cover-face" onClick={() => o.go(2)} aria-label="Naturbuch aufschlagen">
			<span className="nb-cover-title">Naturbuch</span><Sprig /><span className="nb-cover-owner" data-no-tr>{o.owner}</span>
		</button>;
		case "back": return <div className="nb-cover-face"><Sprig /></div>;
		case "blank": return null;
		case "title": return <div className="nb-title-page">
			<h2>Naturbuch</h2><p className="nb-of"><span>Dieses Buch gehört</span> <b data-no-tr>{o.owner}</b></p><Sprig />
			<p className="nb-count">{`${found} von ${all} Seiten gefunden`}</p><Bar have={found} of={all} />
			<p>Graue Seiten hast du noch nicht gefunden. Auf jeder steht, wie du sie findest. Hast du eine gefunden, wird sie farbig und bleibt es für immer.</p>
		</div>;
		case "contents": return <div className="nb-contents">
			{book.pages[book.contents] === p && <h2>Inhalt</h2>}
			{p.parts.map((part) => <section key={part}><h3>{partName(part)}</h3>
				{book.chapters.filter((c) => c.part === part).map((c) => <Lead key={c.chapter.name} o={o} to={c.page}><span>{c.chapter.name}</span><small>{`${c.found}/${c.chapter.pages.length}`}</small></Lead>)}
			</section>)}
			{p !== book.pages[book.contents] || book.pages[book.contents + 1]?.kind !== "contents" ? <section><h3>Zum Nachschlagen</h3>
				<Lead o={o} to={book.own}><span>Meine Notizen</span></Lead><Lead o={o} to={book.index}><span>Register von A bis Z</span></Lead></section> : null}
		</div>;
		case "chapter": {
			const { chapter: c } = p, n = c.pages.filter((e) => e.found).length, full = n === c.pages.length, first = o.page + 1;
			return <div className="nb-chapter-page"><p className="nb-part">{partName(p.part)}</p><h2>{c.name}</h2><Bar have={n} of={c.pages.length} /><p className="nb-count">{`${n} von ${c.pages.length} Seiten gefunden`}</p>
				<p>{full ? "Vollständig!" : c.hint}</p>
				{!full && <p className="nb-gift"><span>Belohnung für das ganze Kapitel:</span> <b>{c.gift}</b>, <b>{`${c.points} Punkte Ruf`}</b></p>}
				<Things>{c.pages.map((e, i) => <button type="button" key={e.name} tabIndex={o.still ? -1 : undefined} className={e.found ? "found" : ""} onClick={() => o.go(first + i)}><Plate entry={e} size={48} /><span>{e.name}</span></button>)}</Things>
			</div>;
		}
		case "entry": return <div className={`nb-entry-page${p.entry.found ? " found" : ""}`}>
			<h2>{p.entry.name}</h2><p className="nb-latin">{p.entry.latin ? <i lang="la" data-no-tr>{p.entry.latin}</i> : "\u00a0"}</p>
			<div className="nb-plate"><Plate entry={p.entry} size={200} /></div>
			{p.entry.fact ? <><p>{p.entry.fact}</p>{p.entry.story && <div className="nb-story"><h3>Die Geschichte dazu</h3><p>{p.entry.story}</p></div>}</> : <p className="nb-how"><b>Noch nicht gefunden.</b> <span>{p.entry.how ?? p.chapter.hint}</span></p>}
			<Notes o={o} k={noteKey(p)} />
		</div>;
		case "own": return <Notes o={o} k={noteKey(p)} lines />;
		case "index": return <div className="nb-index">{p.n === 1 && <h2>Register von A bis Z</h2>}<div>
			{p.rows.map((r) => "letter" in r ? <h3 key={`#${r.letter}`} data-no-tr>{r.letter}</h3> : <Lead key={r.page} o={o} to={r.page} className={r.found ? "" : "nb-missing"}><span data-no-tr>{r.name}</span></Lead>)}</div></div>;
	}
}

const Bar = ({ have, of }: { have: number; of: number }) => <span className="nb-bar" aria-hidden="true"><i style={{ width: `${of ? (100 * have) / of : 0}%` }} /></span>;
/** The sprig stamped on the cover. */
const Sprig = () => <svg className="nb-sprig" viewBox="0 0 120 150" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
	<path d="M60 146C60 110 58 70 62 26" />
	{[[118, 1], [96, -1], [78, 1], [60, -1]].map(([y, s]) => <path key={y} d={`M60 ${y}c${s! * 10}-16 ${s! * 30}-20 ${s! * 44}-18c-${s! > 0 ? 4 : -4} 16-${s! > 0 ? 22 : -22} 24-${s! > 0 ? 44 : -44} 18Zm0 0l${s! * 30}-10`} />)}
	<circle cx="62" cy="18" r="5" />{[0, 60, 120, 180, 240, 300].map((a) => <ellipse key={a} cx="62" cy="7" rx="4.5" ry="7" transform={`rotate(${a} 62 18)`} />)}
</svg>;
