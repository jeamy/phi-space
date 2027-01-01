"use client";
// The overview of the world, top left over the map (docs/architektur.en.md, "Übersichtskarte"): every room of the islands
// at its place, one pixel per cell, drawn once on a plain 2D canvas; on top what changes: fog, burning fires, people
// (light dots) and NPCs (dark dots), the markets (red dots), the ferries as dashed lines, the own room outlined. A tap enlarges it; the
// button folds it away (remembered per browser; on a phone it starts folded). It shows the world, it never changes it.
import { useEffect, useMemo, useRef, useState } from "react";
import type { AtlasState, AtlasView } from "../shared/frames.ts";
import type { Timetable } from "../shared/liner.ts";
import { chartOf, ROOM_H as H, ROOM_W as W, shipOn } from "./voyage.ts";
import { marksOf, type MineKind } from "./atlasMarks.ts";
import { tr } from "./i18n/index.ts";

const COLORS: Record<string, string> = { "~": "#1b3a52", ".": "#cdb57e", ",": "#4d7a3c", ":": "#8b8f95" };
const SEA = "#12283a";
/** Sea round the whole map, in its cells. */
const EDGE = 12;

/** The marks of what the player owns: a small picture each (a path in a 16×16 box, for the map and the legend alike, so
 *  they are told apart without their colours) and their words below the map. */
const MINE: Record<MineKind, { color: string; label: string; path: string }> = {
	building: { color: "#7fd4ff", label: "Bau", path: "M8 1L15 7.5H13V15H9.7V10H6.3V15H3V7.5H1Z" },
	site: { color: "#ffb02e", label: "Baustelle", path: "M2 2H11L14 5V7H9.5V15H6.5V7H2Z" },
	bed: { color: "#ff7fb5", label: "Beet", path: "M8 1A2.4 2.4 0 0 1 10.3 3A2.4 2.4 0 0 1 11 7.4A2.4 2.4 0 0 1 8.8 9V15H7.2V9A2.4 2.4 0 0 1 5 7.4A2.4 2.4 0 0 1 5.7 3A2.4 2.4 0 0 1 8 1Z" },
	field: { color: "#ffe066", label: "Acker", path: "M8 0L10 3L8.8 5L12 3.5V6.5L8.8 8.5L12 7.5V10.5L8.8 12.5V16H7.2V12.5L4 10.5V7.5L7.2 8.5L4 6.5V3.5L7.2 5L6 3Z" },
	ruin: { color: "#b8bec6", label: "Ruine", path: "M2 15V4L4.5 6.5L6 3L8 8L10.5 6V10L14 9V15Z" },
};
const KINDS = Object.keys(MINE) as MineKind[];
/** The island the player is on: its rim and its name. */
const HERE = "#ffd76a";

/** One mark's picture around a point, light rimmed on dark so it holds on any ground. */
function drawMark(g: CanvasRenderingContext2D, kind: MineKind, x: number, y: number, size: number) {
	const path = new Path2D(MINE[kind].path);
	g.save(); g.translate(x - size / 2, y - size / 2); g.scale(size / 16, size / 16); g.lineJoin = "round";
	g.lineWidth = 4.5; g.strokeStyle = "#10151c"; g.stroke(path); g.lineWidth = 2; g.strokeStyle = "#ffffff"; g.stroke(path);
	g.fillStyle = MINE[kind].color; g.fill(path); g.restore();
}

/** The round marks of the map, with the colours they are drawn in (below). */
const DOTS = [["#AED83C", "Du"], ["#ffb02e", "Feuer brennt"], ["#5a3b2a", "Feuer aus"], ["#fff7e0", "Personen"], ["#2c2f36", "NPCs"], ["#e0281e", "Markt"]] as const;

/** What the marks on the map mean: the round ones (the player, the fires, who is in a room) and the pictures of the
 *  player's own things, each kind with how many it has (dimmed the kinds it has none of yet); a tap on one makes them stand out. */
function Legend({ mine, focus, onFocus }: { mine: AtlasState["mine"]; focus: MineKind | null; onFocus: (k: MineKind | null) => void }) {
	return (
		<div className="atlas-legend" aria-label="Legende">
			{DOTS.map(([color, label]) => <span key={label}><i className="dot" style={{ background: color }} />{label}</span>)}
			{KINDS.map((k) => {
				const n = mine.filter((m) => m.kind === k).length, icon = <svg viewBox="-1 -1 18 18" aria-hidden="true"><path d={MINE[k].path} fill={MINE[k].color} /></svg>;
				return n ? <button key={k} type="button" aria-pressed={focus === k} title="Auf der Karte zeigen" onClick={() => onFocus(focus === k ? null : k)}>{icon}{MINE[k].label} ({n})</button> : <span key={k} className="none">{icon}{MINE[k].label}</span>;
			})}
		</div>
	);
}

const stored = (key: string, fallback: boolean) => { try { const v = localStorage.getItem(key); return v === null ? fallback : v === "1"; } catch { return fallback; } };
const store = (key: string, v: boolean) => { try { localStorage.setItem(key, v ? "1" : "0"); } catch { /* private window */ } };

export function Atlas({ atlas, state, ship = null, page = false, me = null, onBeam }: { atlas: AtlasView; state: AtlasState | null; /** The large ship's timetable and the world time now: its route and where it is on it. */ ship?: { t: Timetable; now: () => number } | null; /** Where the player stands in their room: the mark on the map. */ me?: { x: number; y: number } | null; /** A page of its own on a phone: it scrolls, and a tap names a room (there is no pointer to hover with). */ page?: boolean; /** Beam to the fire of a room (the page sends `beam`; the server says what it costs and whether it may). */ onBeam?: (room: string) => void }) {
	const canvas = useRef<HTMLCanvasElement>(null);
	const pin = useRef<{ x: number; y: number } | null>(null);
	const scroller = useRef<HTMLDivElement>(null);
	// on a phone it starts folded (it would cover much of the small map), until the player opens it
	const [open, setOpen] = useState(() => page || stored("mmo.atlas", typeof window === "undefined" || !window.matchMedia("(max-width: 760px)").matches));
	const [picked, setPicked] = useState<string | null>(null);
	const [big, setBig] = useState(false);
	const [hover, setHover] = useState<string | null>(null);
	// the kind of the player's own things that is to stand out, and its beat (steady for whoever wants no movement)
	const [focus, setFocus] = useState<MineKind | null>(null);
	const [beat, setBeat] = useState(true);
	useEffect(() => { setBeat(true); if (!focus || !open || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return; const id = setInterval(() => setBeat((b) => !b), 550); return () => clearInterval(id); }, [focus, open]);
	// the ship moves on the map: redrawn every few seconds
	const [shipTick, setShipTick] = useState(0);
	useEffect(() => { if (!ship || !open) return; const id = setInterval(() => setShipTick((n) => n + 1), 3000); return () => clearInterval(id); }, [!!ship, open]);
	// the chart and the ship's way over its water, leg by leg (voyage.ts: the view from the rail uses the same)
	const box = useMemo(() => chartOf(atlas, ship?.t ?? null), [atlas, ship?.t]);
	const at = (r: { x: number; y: number }) => ({ px: (r.x - box.x0) * W + EDGE, py: (r.y - box.y0) * H + EDGE });
	// a place that has grown reaches past its field, so the picture goes as far as what is drawn, with some sea round it for the rims and names
	const view = useMemo(() => ({ w: Math.max(box.w, ...atlas.rooms.map((r) => (r.x - box.x0) * W + (r.ground[0]?.length ?? W))) + 2 * EDGE, h: Math.max(box.h, ...atlas.rooms.map((r) => (r.y - box.y0) * H + r.ground.length)) + 2 * EDGE }), [atlas, box]);
	/** A room's game cells in preview cells, the one conversion (a preview cell is `sample` × `sample` game cells; an older
	 *  frame has none: 1). */
	const img = (r: { sample?: number }, v: number) => v / (r.sample ?? 1);
	// the ground, drawn once into an offscreen canvas
	const ground = useMemo(() => {
		if (typeof document === "undefined") return null;
		const c = document.createElement("canvas");
		c.width = view.w; c.height = view.h;
		const g = c.getContext("2d")!;
		g.fillStyle = SEA; g.fillRect(0, 0, c.width, c.height);
		for (const r of atlas.rooms) {
			const { px, py } = at(r);
			r.ground.forEach((row, y) => [...row].forEach((t, x) => { g.fillStyle = COLORS[t] ?? "#555"; g.fillRect(px + x, py + y, 1, 1); }));
		}
		return c;
	}, [atlas, box, view]);
	const ways = ship ? box.ways : null;

	useEffect(() => {
		const c = canvas.current, src = ground;
		if (!c || !src || !open) return;
		const s = 3; // drawing scale: one cell is 3×3 pixels, sharp at any CSS size
		c.width = src.width * s; c.height = src.height * s;
		const g = c.getContext("2d")!;
		g.imageSmoothingEnabled = false;
		g.drawImage(src, 0, 0, c.width, c.height);
		const byId = new Map(atlas.rooms.map((r) => [r.roomId, r]));
		let here: { x: number; y: number } | null = null;
		// the island the player is on: the others a little darker, and a golden rim round its places
		const home = byId.get(state?.here ?? "")?.island;
		if (home) {
			// a place that has grown is drawn wider than its field of the map: the rim goes round what is drawn
			const area = (of: typeof atlas.rooms, by: number) => { g.beginPath(); for (const r of of) { const { px, py } = at(r); g.rect(px * s - by, py * s - by, (r.ground[0]?.length ?? W) * s + 2 * by, r.ground.length * s + 2 * by); } g.fill(); };
			const own = atlas.rooms.filter((r) => r.island === home);
			g.fillStyle = "rgba(10,18,28,0.38)"; area(atlas.rooms.filter((r) => r.island !== home), 0);
			g.fillStyle = "rgba(255,215,106,0.35)"; area(own, 12);
			g.fillStyle = HERE; area(own, 6);
			for (const r of own) { const { px, py } = at(r), rw = r.ground[0]?.length ?? W, rh = r.ground.length; g.drawImage(src, px, py, rw, rh, px * s, py * s, rw * s, rh * s); }
		}
		// ferries: links between rooms that are not side by side
		g.save(); g.setLineDash([6, 5]); g.strokeStyle = "rgba(230,230,240,0.55)"; g.lineWidth = 2;
		for (const [a, b] of atlas.links) {
			const ra = byId.get(a), rb = byId.get(b);
			if (!ra || !rb || Math.abs(ra.x - rb.x) + Math.abs(ra.y - rb.y) === 1) continue;
			const pa = at(ra), pb = at(rb);
			g.beginPath(); g.moveTo((pa.px + W / 2) * s, (pa.py + H / 2) * s); g.lineTo((pb.px + W / 2) * s, (pb.py + H / 2) * s); g.stroke();
		}
		g.restore();
		// the large ship's route, a loop over the bays, and the ship on it (engine/liner.ts: a function of the world time)
		if (ship) {
			// a point of a way (fine cells) on the canvas
			const c = (p: { x: number; y: number }) => ({ x: (p.x + EDGE + 0.5) * s, y: (p.y + EDGE + 0.5) * s });
			g.save(); g.setLineDash([3, 7]); g.strokeStyle = "rgba(255,224,150,0.5)"; g.lineWidth = 2; g.beginPath();
			for (const way of ways ?? []) way.forEach((p, i) => { const q = c(p); if (i) g.lineTo(q.x, q.y); else g.moveTo(q.x, q.y); });
			g.stroke(); g.restore();
			// lying in a bay it waits at the start of its next leg, sailing it is that far along its way
			const on = shipOn(box, ship.t, ship.now());
			if (on) {
			const q = c(on);
			g.save(); g.translate(q.x, q.y); g.rotate(on.lies !== null ? 0 : on.heading);
			g.fillStyle = "#2a2f38"; g.strokeStyle = "#ece6d6"; g.lineWidth = 3;
			g.beginPath(); g.moveTo(16, 0); g.lineTo(6, -8); g.lineTo(-14, -8); g.lineTo(-14, 8); g.lineTo(6, 8); g.closePath(); g.fill(); g.stroke();
			g.fillStyle = "#ece6d6"; g.fillRect(-6, -4, 8, 8);
			g.restore();
			}
		}
		for (const r of atlas.rooms) {
			const { px, py } = at(r);
			const fog = state?.fog[r.roomId] ?? 0;
			// a place of the common goal still in the fog: a shadow, and that there is something
			if (r.veiled) { g.fillStyle = "rgba(120,132,148,0.86)"; g.fillRect(px * s, py * s, W * s, H * s); g.fillStyle = "rgba(255,255,255,0.9)"; g.font = `bold ${Math.round(H * s * 0.7)}px sans-serif`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("?", (px + W / 2) * s, (py + H / 2) * s); continue; }
			if (fog) { g.fillStyle = `rgba(205,210,220,${0.16 * fog})`; g.fillRect(px * s, py * s, W * s, H * s); }
			const lit = state?.lit.includes(r.roomId);
			for (const f of r.fires) {
				// at the middle of its area (two by two cells at scale 2)
				const fx = (px + img(r, f.x + (f.w ?? 1) / 2)) * s, fy = (py + img(r, f.y + (f.h ?? 1) / 2)) * s;
				g.beginPath(); g.arc(fx, fy, lit ? 7 : 4, 0, Math.PI * 2);
				g.fillStyle = lit ? DOTS[1][0] : DOTS[2][0]; g.fill();
				if (lit) { g.beginPath(); g.arc(fx, fy, 14, 0, Math.PI * 2); g.fillStyle = "rgba(255,176,46,0.25)"; g.fill(); }
			}
			// a market: a red dot in the room's lower right corner (the people's dots are lower left, the island's name over the top), ringed so it holds on any ground
			if (r.market) { g.beginPath(); g.arc((px + W - 3) * s, (py + H - 3) * s, 5.5, 0, Math.PI * 2); g.fillStyle = DOTS[5][0]; g.fill(); g.lineWidth = 1.5; g.strokeStyle = "#fff7e0"; g.stroke(); }
			const [humans = 0, npcs = 0] = state?.people[r.roomId] ?? [];
			const dots = [...Array(Math.min(humans, 6)).fill(DOTS[3][0]), ...Array(Math.min(npcs, 6)).fill(DOTS[4][0])];
			dots.forEach((color, i) => { g.beginPath(); g.arc((px + 3 + i * 2.6) * s, (py + H - 3) * s, 3.2, 0, Math.PI * 2); g.fillStyle = color; g.fill(); });
			if (r.roomId === state?.here) {
				g.strokeStyle = "#ffffff"; g.lineWidth = page ? 6 : 3; g.strokeRect(px * s + 1.5, py * s + 1.5, (r.ground[0]?.length ?? W) * s - 3, r.ground.length * s - 3);
				here = { x: (px + (me ? img(r, me.x) : W / 2)) * s, y: (py + (me ? img(r, me.y) : H / 2)) * s };
			}
		}
		// what the player owns: a picture each, those side by side as one with their number; the kind picked in the legend stands out
		const size = page || big ? 24 : 34, placed = (state?.mine ?? []).flatMap((m) => { const r = byId.get(m.room); if (!r) return []; const { px, py } = at(r); return [{ kind: m.kind, x: (px + img(r, m.x)) * s, y: (py + img(r, m.y)) * s }]; });
		for (const m of marksOf(placed, size)) {
			const on = focus === m.kind;
			g.globalAlpha = focus && !on ? 0.3 : 1;
			if (on && beat) { g.beginPath(); g.arc(m.x, m.y, size, 0, Math.PI * 2); g.fillStyle = "rgba(255,255,255,0.45)"; g.fill(); g.lineWidth = 4; g.strokeStyle = "#ffffff"; g.stroke(); }
			drawMark(g, m.kind, m.x, m.y, size);
			if (m.n > 1) { g.font = `bold ${Math.round(size * 0.62)}px system-ui, sans-serif`; g.textAlign = "left"; g.textBaseline = "middle"; g.lineWidth = 4; g.strokeStyle = "#10151c"; g.strokeText(String(m.n), m.x + size * 0.38, m.y + size * 0.4); g.fillStyle = "#ffffff"; g.fillText(String(m.n), m.x + size * 0.38, m.y + size * 0.4); }
			g.globalAlpha = 1;
		}
		// the picked target: outlined, and a dashed line to it from where the player stands (beaming goes this way)
		const target = picked ? byId.get(picked) : null;
		if (target && target.roomId !== state?.here) {
			const { px, py } = at(target), lit = !!state?.lit.includes(target.roomId);
			g.strokeStyle = lit ? "#AED83C" : "#ff8a6a"; g.lineWidth = page ? 6 : 3; g.strokeRect(px * s + 1.5, py * s + 1.5, (target.ground[0]?.length ?? W) * s - 3, target.ground.length * s - 3);
			if (here) {
				g.save(); g.setLineDash([14, 10]); g.lineWidth = page ? 6 : 4; g.beginPath(); g.moveTo(here.x, here.y); g.lineTo((px + W / 2) * s, (py + H / 2) * s); g.stroke(); g.restore();
			}
		}
		// the player: a mark big enough for a small screen, on top of everything but the names
		if (here) {
			g.beginPath(); g.arc(here.x, here.y, 16, 0, Math.PI * 2); g.fillStyle = "rgba(174,216,60,0.3)"; g.fill();
			g.beginPath(); g.arc(here.x, here.y, 8, 0, Math.PI * 2); g.fillStyle = DOTS[0][0]; g.fill();
			pin.current = here;
		}
		// the islands' names, above each island
		g.font = "bold 16px system-ui, sans-serif"; g.textAlign = "center"; g.textBaseline = "alphabetic";
		const islands = new Map<string, { x0: number; x1: number; y0: number }>();
		for (const r of atlas.rooms) { const i = islands.get(r.island); const { px, py } = at(r); islands.set(r.island, i ? { x0: Math.min(i.x0, px), x1: Math.max(i.x1, px + W), y0: Math.min(i.y0, py) } : { x0: px, x1: px + W, y0: py }); }
		for (const [name, b] of islands) {
			if (!name) continue;
			const x = ((b.x0 + b.x1) / 2) * s, y = b.y0 * s + 14;
			g.lineWidth = 3; g.strokeStyle = "rgba(0,0,0,0.75)"; const shown = tr(name); g.font = `bold ${name === home ? 22 : 16}px system-ui, sans-serif`; g.strokeText(shown, x, y); g.fillStyle = name === home ? HERE : "#f2efe6"; g.fillText(shown, x, y);
			// what one has on it, counted over the name
			const count = page || big ? KINDS.map((k) => [k, (state?.mine ?? []).filter((m) => m.kind === k && byId.get(m.room)?.island === name).length] as const).filter(([, n]) => n) : [];
			if (count.length) {
				const step = 42, wide = count.length * step + 6, top = Math.max(0, b.y0 * s - 30), left = Math.max(0, Math.min(c.width - wide, x - wide / 2));
				g.fillStyle = "rgba(16,21,28,0.88)"; g.fillRect(left, top, wide, 26);
				g.font = "bold 16px system-ui, sans-serif"; g.textAlign = "left"; g.fillStyle = "#ffffff";
				count.forEach(([k, n], i) => { drawMark(g, k, left + 15 + i * step, top + 13, 16); g.fillStyle = "#ffffff"; g.fillText(String(n), left + 27 + i * step, top + 19); });
				g.textAlign = "center";
			}
		}
	}, [ground, state, open, atlas, me?.x, me?.y, picked, ship?.t, shipTick, ways, focus, beat, big, page]);
	// the page opens on the player
	useEffect(() => {
		const b = scroller.current, c = canvas.current, p = pin.current;
		if (!page || !b || !c || !p) return;
		const k = c.getBoundingClientRect().width / c.width;
		b.scrollTo({ left: p.x * k - b.clientWidth / 2, top: p.y * k - b.clientHeight / 2 });
	}, [page, big, !!state]);

	/** The room under the pointer, for the label below the map. */
	const roomAt = (e: React.PointerEvent<HTMLCanvasElement>) => {
		const rect = e.currentTarget.getBoundingClientRect();
		const cx = ((e.clientX - rect.left) / rect.width) * view.w, cy = ((e.clientY - rect.top) / rect.height) * view.h;
		// what is drawn last lies on top
		return atlas.rooms.findLast((r) => { const { px, py } = at(r); return cx >= px && cy >= py && cx < px + Math.max(W, r.ground[0]?.length ?? W) && cy < py + Math.max(H, r.ground.length); }) ?? null;
	};
	const toggle = () => { setOpen((o) => { store("mmo.atlas", !o); return !o; }); };
	const here = atlas.rooms.find((r) => r.roomId === state?.here);
	const label = hover ? atlas.rooms.find((r) => r.roomId === hover) : here;
	/** What beaming to `room` costs from where the player stands: the fields between the two rooms on the map, at least one, at the admin's price. */
	const beamCoins = (room: { x: number; y: number }) => (here ? Math.max(1, Math.abs(room.x - here.x) + Math.abs(room.y - here.y)) : 1) * (state?.beamCost ?? 1);
	const beamButton = (room: { roomId: string; x: number; y: number }) => {
		if (!onBeam || room.roomId === state?.here || !state?.lit.includes(room.roomId)) return null;
		const n = beamCoins(room);
		return <button className="primary" onClick={() => { onBeam(room.roomId); setPicked(null); if (!page) setBig(false); }}>Hierher beamen · {n} {n === 1 ? "Münze" : "Münzen"}</button>;
	};

	if (page) {
		const shown = atlas.rooms.find((r) => r.roomId === picked) ?? here;
		const [humans = 0, npcs = 0] = (shown && state?.people[shown.roomId]) || [];
		const mine = state?.mine ?? [], inRoom = mine.filter((m) => m.room === shown?.roomId);
		return (
			<div className="atlas-page">
				<div className="atlas-scroll" ref={scroller}>
					<canvas ref={canvas} className={big ? "big" : ""} role="img" aria-label={`Übersichtskarte${here ? `, du bist in ${here.name} (${here.island})` : ""}`} onClick={(e) => setPicked(roomAt(e as unknown as React.PointerEvent<HTMLCanvasElement>)?.roomId ?? null)} />
				</div>
				<div className="atlas-info">
					<div><b>{shown ? `${shown.name} · ${shown.island}` : ""}</b>
						<small>{shown?.roomId === state?.here ? "Du bist hier · " : ""}{shown && state?.lit.includes(shown.roomId) ? "Feuer brennt · " : ""}{humans} Personen, {npcs} NPCs</small>
						{inRoom.length > 0 && <small>Deins hier: {inRoom.map((m) => m.name).join(", ")}</small>}</div>
					<button onClick={() => setBig((b) => !b)}>{big ? "Kleiner" : "Größer"}</button>
					{shown && beamButton(shown)}
				</div>
				<Legend mine={mine} focus={focus} onFocus={setFocus} />
			</div>
		);
	}

	return (
		<div className={`atlas${big ? " big" : ""}${open ? "" : " folded"}`}>
			<button className="atlas-toggle" onClick={toggle} aria-expanded={open} title={open ? "Übersichtskarte einklappen" : "Übersichtskarte zeigen"}>{open ? "▾" : "▸"} Karte</button>
			{open && <>
				<canvas ref={canvas} aria-label={`Übersichtskarte${here ? `, du bist in ${here.name} (${here.island})` : ""}`} role="img"
					onClick={(e) => { if (!big) setBig(true); else setPicked(roomAt(e as unknown as React.PointerEvent<HTMLCanvasElement>)?.roomId ?? null); }}
					onPointerMove={(e) => setHover(roomAt(e)?.roomId ?? null)} onPointerLeave={() => setHover(null)} />
				{label && !(big && picked) && <div className="atlas-label">{label.name} · {label.island}</div>}
				{(big || (state?.mine.length ?? 0) > 0) && <Legend mine={state?.mine ?? []} focus={focus} onFocus={setFocus} />}
				{big && picked && (() => { const r = atlas.rooms.find((x) => x.roomId === picked); return r ? <div className="atlas-info"><div><b>{r.name} · {r.island}</b><small>{state?.lit.includes(r.roomId) ? "Feuer brennt" : "Das Feuer ist aus"}</small></div>{beamButton(r)}<button onClick={() => setBig(false)}>Kleiner</button></div> : null; })()}
			</>}
		</div>
	);
}
