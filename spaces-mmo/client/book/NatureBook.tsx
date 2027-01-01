"use client";
// The nature book lying open over the game: two pages side by side where there is room, one on a phone. Turned by swiping or dragging a page,
// with the arrows, the buttons, the tabs at its edge (the parts and their chapters), the contents, the index and the search. Notes
// are saved while one writes (POST /api/naturbuch/notiz).
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { NatureView } from "../../shared/frames.ts";
import { tr } from "../i18n/index.ts";
import { useBack } from "../useBack.ts";
import { PageView, Plate, type PageProps } from "./PageView.tsx";
import { eased, shade, strips } from "./curl.ts";
import { PARTS, bookOf, drawingOf, noteKey, searchBook, spreadAt, turned } from "./pages.ts";

const LAST = "mmo.naturebook";
/** The page is higher than wide by this, two pages lie open from this width on. */
const RATIO = 1.38, DOUBLE_FROM = 760;
/** In a window lower than this one page lies open, and it is wide: two would be too small to hold anything. */
const LOW = 440, WIDE = 600;
type Turning = { lo: number; hi: number; /** where it comes to rest when let go */ to: number; from: number };
const stillness = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The player's notes: what was written is kept at once and sent a moment later, and again until the server has it. */
function useNotes(first: Record<string, string> | undefined) {
	const [notes, setNotes] = useState<Record<string, string> | null>(first ?? null), [state, setState] = useState<"" | "saving" | "saved" | "failed">("");
	const open = useRef(new Map<string, string>()), timer = useRef<ReturnType<typeof setTimeout> | null>(null), busy = useRef(false);
	const send = useCallback(async (last = false) => {
		if (timer.current) { clearTimeout(timer.current); timer.current = null; }
		if (busy.current && !last) return;
		busy.current = true;
		let failed = false;
		for (const [page, text] of [...open.current]) {
			try {
				const r = await fetch("/api/naturbuch/notiz", { method: "POST", keepalive: true, headers: { "content-type": "application/json", "x-mmo": "1" }, body: JSON.stringify({ page, text }) });
				if (!r.ok) throw new Error(String(r.status));
				if (open.current.get(page) === text) open.current.delete(page);
			} catch { failed = true; }
		}
		busy.current = false;
		setState(failed ? "failed" : open.current.size ? "saving" : "saved");
		if (open.current.size && !last) timer.current = setTimeout(() => void send(), failed ? 5_000 : 300);
	}, []);
	const write = useCallback((key: string, text: string) => {
		setNotes((n) => ({ ...n, [key]: text }));
		open.current.set(key, text); setState("saving");
		if (timer.current) clearTimeout(timer.current);
		timer.current = setTimeout(() => void send(), 800);
	}, [send]);
	useEffect(() => {
		const leave = () => { if (open.current.size) void send(true); };
		window.addEventListener("pagehide", leave);
		return () => { window.removeEventListener("pagehide", leave); leave(); if (timer.current) clearTimeout(timer.current); };
	}, [send]);
	return { notes, write, state };
}

export function NatureBook({ view, owner, close, start }: { view: NatureView; owner: string; close: (notes: Record<string, string> | null) => void; /** the page to open on */ start?: number }) {
	const book = useMemo(() => bookOf(view, tr), [view]), count = book.pages.length;
	const { notes, write, state } = useNotes(view.notes);
	const shut = () => close(notes);
	useBack(true, shut);
	// where one left off, by what stands there: the book grows
	const [page, setPage] = useState(() => {
		if (start !== undefined) return start;
		try { const k = localStorage.getItem(LAST); const i = k ? book.pages.findIndex((p, n) => (noteKey(p) ?? `#${n}`) === k) : 0; return Math.max(0, i); } catch { return 0; }
	});
	useEffect(() => { try { localStorage.setItem(LAST, noteKey(book.pages[page]!) ?? `#${page}`); } catch { /* private window */ } }, [book, page]);

	// the drawings of the next leaves are there before one turns to them
	useEffect(() => { for (let i = page - 3; i <= page + 5; i++) { const p = book.pages[i]; if (p?.kind === "entry") new Image().src = drawingOf(p.entry); } }, [book, page]);
	const stage = useRef<HTMLDivElement>(null), [size, setSize] = useState({ w: 0, h: 0, double: false });
	useLayoutEffect(() => {
		const el = stage.current!, measure = () => {
			const W = el.clientWidth, H = el.clientHeight, low = H < LOW, double = W >= DOUBLE_FROM && W > H && !low;
			// on a phone a page takes the whole place, longer than a book's when the screen is
			const h = double ? Math.min(H, (W / 2) * RATIO) : H;
			setSize({ w: Math.floor(double ? h / RATIO : Math.min(W, low ? Math.max(WIDE, H / 1.15) : H / 1.15)), h: Math.floor(h), double });
		};
		measure();
		const seen = new ResizeObserver(measure);
		seen.observe(el);
		return () => seen.disconnect();
	}, []);
	const { w, h, double } = size;

	// the leaf that turns: from `lo` (it lies on the right) to `hi` (on the left), its progress kept beside React
	const [turn, setTurn] = useState<Turning | null>(null), now = useRef<Turning | null>(null), progress = useRef(0), frame = useRef(0), leaf = useRef<HTMLDivElement>(null), cast = useRef<HTMLDivElement>(null);
	const N = double ? 9 : 7;
	const draw = useCallback(() => {
		const els = leaf.current?.children;
		if (!els || !w) return;
		strips(progress.current, w, N).forEach((s, i) => {
			const el = els[i] as HTMLElement | undefined;
			if (!el) return;
			el.style.transform = s.css;
			for (const dark of el.querySelectorAll<HTMLElement>(":scope > * > .nb-dark")) dark.style.opacity = String(shade(s.angle));
		});
		if (cast.current) cast.current.style.opacity = String(Math.sin(progress.current * Math.PI) * .5);
	}, [w, N]);
	useLayoutEffect(draw, [turn, draw]);
	const rest = useCallback((at: number) => { cancelAnimationFrame(frame.current); now.current = null; setTurn(null); setPage(at); }, []);
	const run = useCallback((t: Turning, target: 0 | 1, at: number) => {
		const from = progress.current, far = Math.abs(target - from), ms = Math.max(140, 620 * far), t0 = performance.now();
		cancelAnimationFrame(frame.current);
		const step = (time: number) => {
			const k = Math.min(1, Math.max(0, (time - t0) / ms));
			progress.current = from + (target - from) * eased(k); draw();
			if (k < 1) frame.current = requestAnimationFrame(step); else if (now.current === t) rest(at);
		};
		frame.current = requestAnimationFrame(step);
	}, [draw, rest]);
	useEffect(() => () => cancelAnimationFrame(frame.current), []);
	const begin = (to: number, from: number): Turning => {
		const t = to > from ? { lo: from, hi: to, to, from } : { lo: to, hi: from, to, from };
		progress.current = to > from ? 0 : 1; now.current = t; setTurn(t);
		return t;
	};
	const go = useCallback((to: number) => {
		const from = now.current ? now.current.to : page;
		if (now.current) rest(from);
		const a = spreadAt(from, count, double), b = spreadAt(to, count, double);
		if (a.left === b.left && a.right === b.right) { setPage(to); return; }
		if (stillness()) { setPage(to); return; }
		const t = begin(to, from);
		run(t, to > from ? 1 : 0, to);
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [page, count, double, rest, run]);
	const leafOver = useCallback((step: 1 | -1) => { const from = now.current ? now.current.to : page, to = turned(from, step, count, double); if (to !== from) go(to); }, [page, count, double, go]);

	// dragging a page: it follows the finger and falls to the side it was let go on
	const drag = useRef<{ id: number; x: number; y: number; t: number; turn: Turning | null } | null>(null), dragged = useRef(0);
	const onDown = (e: React.PointerEvent) => {
		if (e.button || (e.target as HTMLElement).closest("textarea") || now.current) return;
		drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp, turn: null };
	};
	const onMove = (e: React.PointerEvent) => {
		const d = drag.current;
		if (!d || d.id !== e.pointerId) return;
		const dx = e.clientX - d.x;
		if (!d.turn) {
			if (Math.abs(dx) < 10 || Math.abs(dx) < Math.abs(e.clientY - d.y) * 1.2) return;
			const to = turned(page, dx < 0 ? 1 : -1, count, double);
			if (to === page) { drag.current = null; return; }
			e.currentTarget.setPointerCapture(e.pointerId);
			if (stillness()) { setPage(to); drag.current = null; return; }
			d.turn = begin(to, page);
		}
		const way = Math.min(1, Math.max(0, (d.turn.to > d.turn.from ? -dx : dx) / (w * (double ? 1.7 : .95))));
		progress.current = d.turn.to > d.turn.from ? way : 1 - way;
		draw();
	};
	const onUp = (e: React.PointerEvent) => {
		const d = drag.current;
		if (!d || d.id !== e.pointerId) return;
		drag.current = null;
		if (!d.turn) return;
		dragged.current = e.timeStamp;
		const t = d.turn, on = t.to > t.from, way = on ? progress.current : 1 - progress.current, quick = Math.abs(e.clientX - d.x) / Math.max(1, e.timeStamp - d.t) > .45;
		const over = e.type !== "pointercancel" && (way > .4 || quick);
		if (!over) t.to = t.from;
		run(t, over === on ? 1 : 0, over ? t.to : t.from);
	};

	const [query, setQuery] = useState(""), hits = useMemo(() => searchBook(book, query, notes ?? {}, tr), [book, query, notes]), search = useRef<HTMLInputElement>(null);
	const jump = (to: number) => { setQuery(""); search.current?.blur(); go(to); };
	const keys = (e: React.KeyboardEvent) => {
		e.stopPropagation(); // the game's keys must not act under the book
		const typing = (e.target as HTMLElement).matches("input, textarea");
		if (e.key === "Escape") { if (query) setQuery(""); else if (typing) (e.target as HTMLElement).blur(); else shut(); return; }
		if (typing) { if (e.key === "Enter" && e.target === search.current && hits[0]) jump(hits[0].page); return; }
		const to = { ArrowRight: () => leafOver(1), ArrowLeft: () => leafOver(-1), PageDown: () => leafOver(1), PageUp: () => leafOver(-1), Home: () => go(0), End: () => go(count - 1) }[e.key];
		if (to) { e.preventDefault(); to(); }
	};
	const frameRef = useRef<HTMLDivElement>(null);
	useEffect(() => { frameRef.current?.focus({ preventScroll: true }); }, []);
	// the map under the book rests (MapView3D.tsx): it would cost a phone most of what turning a page needs
	useEffect(() => { document.body.dataset.covered = "book"; return () => { delete document.body.dataset.covered; }; }, []);

	const shownPage = turn ? turn.to : page, at = spreadAt(shownPage, count, double), lastOpen = at.right ?? at.left ?? 0;
	const here = [...book.chapters].reverse().find((c) => c.page <= lastOpen && lastOpen < book.own), part = here?.part ?? book.chapters[0]?.part;
	const tabs = useRef<HTMLDivElement>(null), partTabs = useRef<HTMLDivElement>(null);
	useEffect(() => { for (const box of [tabs.current, partTabs.current]) { const el = box?.querySelector<HTMLElement>("[aria-current=true]"); if (el && box && box.scrollWidth > box.clientWidth) box.scrollTo({ left: el.offsetLeft - box.clientWidth / 2 + el.clientWidth / 2, behavior: "smooth" }); } }, [here, lastOpen >= book.own, lastOpen >= book.index]);

	const common: Omit<PageProps, "page" | "side"> = { book, owner, notes, go: (p) => { if (performance.now() - dragged.current > 60) go(p); }, write };
	const low = spreadAt(turn ? turn.lo : page, count, double), high = spreadAt(turn ? turn.hi : page, count, double);
	// under the turning leaf lie the left page of where it comes from and the right page of where it goes
	const left = double ? low.left : null, right = high.right;
	const sw = w / N, paper = (p: number | null, side: "left" | "right", still = false) => p === null ? null : <PageView key={still ? undefined : p} {...common} page={p} side={side} still={still} />;
	const label = lastOpen === 0 ? "Einband" : at.left !== null && at.right !== null ? `Seite ${at.left} und ${at.right} von ${count - 1}` : `Seite ${at.left ?? at.right} von ${count - 1}`;
	return createPortal(
		<div className="nb" role="dialog" aria-modal="true" aria-label="Naturbuch" tabIndex={-1} ref={frameRef} onKeyDown={keys}>
			<div className="nb-head">
				<div className="nb-search"><input ref={search} type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Im Buch suchen …" aria-label="Im Buch suchen" />
					{query.trim() && <div className="nb-hits" role="listbox" aria-label="Gefundene Seiten">{hits.length ? hits.map((x) => <button key={x.page} type="button" role="option" aria-selected={false} onClick={() => jump(x.page)}>{x.entry ? <span className={x.found ? "" : "nb-grey"}><Plate entry={x.entry} size={36} /></span> : <i />}<span><b>{x.title}</b><small>{x.sub}</small></span><em>{x.page}</em></button>) : <p>Dazu steht nichts im Buch.</p>}</div>}
				</div>
				<span className="nb-state" role="status">{state === "saving" ? "Notiz wird gespeichert …" : state === "saved" ? "Notiz gespeichert" : state === "failed" ? "Notiz noch nicht gespeichert, neuer Versuch folgt" : ""}</span>
				<button type="button" className="nb-close" onClick={shut} aria-label="Buch schließen" title="Buch schließen">×</button>
			</div>
			<div className="nb-parts" ref={partTabs} role="group" aria-label="Teile des Buchs">
				<button type="button" aria-current={lastOpen >= book.contents && !here && lastOpen < book.own} onClick={() => go(book.contents)}>Inhalt</button>
				{PARTS.filter((p) => book.chapters.some((c) => c.part === p.key)).map((p) => <button key={p.key} type="button" data-part={p.key} aria-current={here?.part === p.key} onClick={() => go(book.chapters.find((c) => c.part === p.key)!.page)}>{p.name}</button>)}
				<button type="button" aria-current={lastOpen >= book.own && lastOpen < book.index} onClick={() => go(book.own)}>Notizen</button>
				<button type="button" aria-current={lastOpen >= book.index} onClick={() => go(book.index)}>A–Z</button>
			</div>
			<div className={`nb-desk${double ? " nb-double" : ""}`}>
				<div className="nb-stage" ref={stage} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
					{w > 0 && <div className="nb-book" style={{ width: double ? 2 * w : w, height: h }}>
						{double && <div className="nb-leaf nb-at-left" style={{ width: w }}>{paper(left, "left")}</div>}
						<div className="nb-leaf nb-at-right" style={{ width: w, left: double ? w : 0 }}>{paper(right, "right")}</div>
						{turn && <div className="nb-cast" ref={cast} />}
						{turn && <div className="nb-turning" ref={leaf} style={{ left: double ? w : 0 }}>
							{Array.from({ length: N }, (_, i) => <div key={i} className="nb-strip" style={{ width: sw }}>
								<div className="nb-face"><div className="nb-cut" style={{ width: w, left: -i * sw }}>{paper(low.right, "right", true)}</div><div className="nb-dark" /></div>
								<div className="nb-face nb-reverse"><div className="nb-cut" style={{ width: w, left: -(w - (i + 1) * sw) }}>{double ? paper(high.left, "left", true) : <div className="nb-page nb-left" />}</div><div className="nb-dark" /></div>
							</div>)}
						</div>}
					</div>}
				</div>
				<div className="nb-tabs" ref={tabs} role="group" aria-label="Kapitel">
					{book.chapters.filter((c) => c.part === part).map((c) => <button key={c.chapter.name} type="button" data-part={c.part} aria-current={here === c} onClick={() => go(c.page)}>{c.chapter.name}</button>)}
				</div>
			</div>
			<div className="nb-foot">
				<button type="button" onClick={() => leafOver(-1)} disabled={turned(shownPage, -1, count, double) === shownPage} aria-label="Zurückblättern" title="Zurückblättern">‹</button>
				<input type="range" min={0} max={count - 1} value={shownPage} onChange={(e) => { if (now.current) rest(now.current.to); setPage(Number(e.target.value)); }} aria-label="Durch das Buch blättern" />
				<span>{label}</span>
				<button type="button" onClick={() => leafOver(1)} disabled={turned(shownPage, 1, count, double) === shownPage} aria-label="Weiterblättern" title="Weiterblättern">›</button>
			</div>
		</div>, document.body);
}
