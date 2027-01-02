// The nature book as a bound book (NatureBook.tsx): which pages it has, in which order, and what its contents, its index and its
// search name. Pure, so that it is tested without a page (tests/nature-book.test.ts). What stands in the book comes from the
// world (GET /api/naturbuch, engine/commands/nature.ts); nothing here knows a chapter or a plant by name.
import type { NatureView } from "../../shared/frames.ts";

export type Chapter = NatureView["chapters"][number];
export type Entry = Chapter["pages"][number];
export type PartKey = "strand" | "pflanzen" | "tiere" | "pilze" | "schaetze" | "sterne";
/** The parts of the book in their order; a part without a chapter is left out. */
export const PARTS: ReadonlyArray<{ key: PartKey; name: string }> = [{ key: "strand", name: "Strand" }, { key: "pflanzen", name: "Pflanzen" }, { key: "tiere", name: "Tiere" }, { key: "pilze", name: "Pilze" }, { key: "schaetze", name: "Schätze" }, { key: "sterne", name: "Sterne" }];
/** The part a chapter stands in: the world says it, an older server's book is told by the chapter's name. */
export function partOf(c: Pick<Chapter, "name" | "part">): PartKey {
	if (c.part && PARTS.some((p) => p.key === c.part)) return c.part as PartKey;
	return /tier|vögel|vogel|fisch|insekt/i.test(c.name) ? "tiere" : /pilz/i.test(c.name) ? "pilze" : /^stern/i.test(c.name) ? "sterne" : /schätze|schatz|stein/i.test(c.name) ? "schaetze" : "pflanzen";
}

export type BookPage =
	| { kind: "cover" } | { kind: "title" } | { kind: "back" }
	/** nothing stands on it: it makes the count even (never a page for notes, which would go with the next plant) */
	| { kind: "blank" }
	| { kind: "contents"; parts: PartKey[] }
	| { kind: "chapter"; chapter: Chapter; part: PartKey }
	| { kind: "entry"; chapter: Chapter; part: PartKey; entry: Entry }
	/** a free page for one's own notes, `n` from 1 on */
	| { kind: "own"; n: number }
	| { kind: "index"; rows: IndexRow[]; n: number };
export type IndexRow = { letter: string } | { name: string; page: number; found: boolean };
export type Book = { pages: BookPage[]; chapters: Array<{ chapter: Chapter; part: PartKey; page: number; found: number }>; contents: number; own: number; index: number };

/** Free pages for notes (the server takes as many: shared/notes.ts). */
export { OWN_PAGES } from "../../shared/notes.ts";
import { OWN_PAGES } from "../../shared/notes.ts";
/** The drawing of a page's plant or animal (worlds/<id>/assets/nature/<key>.svg); a page without one yet shows its thing's small picture
 *  (Plate in PageView.tsx). */
export const drawingOf = (e: Pick<Entry, "key" | "icon">): string => e.icon.replace(/\/items\/[^/]*$/, `/nature/${e.key}.svg`);
/** Lines of the index on one page. */
const INDEX_ROWS = 44;
/** What a page is called by in the notes and where one left off; null: nothing is written on it. */
export const noteKey = (p: BookPage): string | null => (p.kind === "entry" ? p.entry.key ?? null : p.kind === "own" ? `eigene-${p.n}` : null);

/** The book in its order: cover, title, contents, the chapters part by part, the free pages, the index, the back. `name`: how a name is
 *  sorted and shown in the index (the page's language). The count of pages is even, so that the back lies alone as the cover does, and the free pages and the index begin on the left. */
export function bookOf(view: NatureView, name: (n: string) => string = (n) => n): Book {
	const parts = PARTS.map((p) => ({ key: p.key, chapters: view.chapters.filter((c) => partOf(c) === p.key) })).filter((p) => p.chapters.length);
	const pages: BookPage[] = [{ kind: "cover" }, { kind: "blank" }, { kind: "title" }];
	const contents = pages.length;
	// the first part is the longest by far: a page of the contents for itself
	pages.push({ kind: "contents", parts: parts.slice(0, 1).map((p) => p.key) });
	if (parts.length > 1) pages.push({ kind: "contents", parts: parts.slice(1).map((p) => p.key) });
	const chapters: Book["chapters"] = [], where: Array<{ name: string; page: number; found: boolean }> = [];
	for (const p of parts) for (const chapter of p.chapters) {
		chapters.push({ chapter, part: p.key, page: pages.length, found: chapter.pages.filter((e) => e.found).length });
		pages.push({ kind: "chapter", chapter, part: p.key });
		for (const entry of chapter.pages) { where.push({ name: name(entry.name), page: pages.length, found: entry.found }); pages.push({ kind: "entry", chapter, part: p.key, entry }); }
	}
	if (pages.length % 2 === 0) pages.push({ kind: "blank" });
	const own = pages.length;
	for (let n = 1; n <= OWN_PAGES; n++) pages.push({ kind: "own", n });
	const index = pages.length, rows: IndexRow[] = []; // on the left, as the free pages before it
	where.sort((a, b) => a.name.localeCompare(b.name, "de"));
	for (const w of where) {
		const letter = w.name.normalize("NFD").charAt(0).toUpperCase();
		if (!rows.some((r) => "letter" in r && r.letter === letter)) rows.push({ letter });
		rows.push(w);
	}
	for (let i = 0, n = 1; i < rows.length; n++) {
		let to = Math.min(rows.length, i + INDEX_ROWS);
		// no letter at the foot of a page without a name under it
		if (to < rows.length && "letter" in rows[to - 1]!) to--;
		pages.push({ kind: "index", rows: rows.slice(i, to), n });
		i = to;
	}
	if (pages.length % 2 === 0) pages.push({ kind: "blank" });
	pages.push({ kind: "back" });
	return { pages, chapters, contents, own, index };
}

/** What lies open at `page`: the two pages side by side (the cover alone on the right, the back alone on the left), or the one. */
export type Spread = { left: number | null; right: number | null };
export function spreadAt(page: number, count: number, double: boolean): Spread {
	const p = Math.max(0, Math.min(count - 1, page));
	if (!double) return { left: null, right: p };
	const left = p % 2 ? p : p - 1;
	return { left: left < 0 ? null : left, right: left + 1 < count ? left + 1 : null };
}
/** The page one comes to from `page` turning `step` leaves; the same page at either end. */
export function turned(page: number, step: 1 | -1, count: number, double: boolean): number {
	if (!double) return Math.max(0, Math.min(count - 1, page + step));
	const s = spreadAt(page, count, true), first = s.left ?? s.right!;
	if (step > 0) return s.right !== null && s.right + 1 < count ? s.right + 1 : page;
	return first > 0 ? Math.max(0, first - 2) : page;
}

export type Hit = { page: number; title: string; sub: string; entry?: Entry; found?: boolean };
const plain = (s: string) => s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/ß/g, "ss");
/** The pages that name every word of `query`: names first (from their start, then within), then chapters, scientific names, facts and one's own
 *  notes. Accents, umlauts' dots and case do not matter. */
export function searchBook(book: Book, query: string, notes: Readonly<Record<string, string>> = {}, tr: (s: string) => string = (s) => s, most = 30): Hit[] {
	const words = plain(query).split(/\s+/).filter(Boolean);
	if (!words.length) return [];
	const hits: Array<Hit & { rank: number }> = [];
	const every = (s: string) => words.every((w) => s.includes(w));
	book.pages.forEach((p, page) => {
		const key = noteKey(p), note = (key && notes[key]) || "";
		if (p.kind === "chapter") {
			if (every(plain(`${p.chapter.name} ${tr(p.chapter.name)}`))) hits.push({ page, title: p.chapter.name, sub: "Kapitel", rank: 2 });
		} else if (p.kind === "entry") {
			const names = plain(`${p.entry.name} ${tr(p.entry.name)}`), latin = plain(p.entry.latin ?? "");
			const rank = every(names) ? (names.split(" ").some((n) => n.startsWith(words[0]!)) ? 0 : 1) : every(`${names} ${latin}`) ? 3 : every(plain(`${p.entry.name} ${p.chapter.name} ${p.entry.fact ?? ""} ${p.entry.story ?? ""} ${p.entry.how ?? ""}`)) ? 4 : note && every(plain(`${p.entry.name} ${note}`)) ? 5 : -1;
			if (rank >= 0) hits.push({ page, title: p.entry.name, sub: rank === 5 ? "Deine Notiz" : p.chapter.name, entry: p.entry, found: p.entry.found, rank });
		} else if (p.kind === "own" && note && every(plain(note))) hits.push({ page, title: note.split("\n")[0]!.slice(0, 60), sub: "Deine Notiz", rank: 5 });
	});
	return hits.sort((a, b) => a.rank - b.rank || a.page - b.page).slice(0, most).map(({ rank: _, ...h }) => h);
}
