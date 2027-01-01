"use client";
// The real sky through the observatory's telescope: one chooses a city (Vienna first) and an hour of its night, turns the view, comes closer and taps what
// one finds. A constellation of the world's list found here is a page in the nature book (`sterne <key> <city>`, engine/commands/stars.ts). The sky itself is worked
// out here (astro.ts) from fixed data (sky-data.json, loaded with this window); it is drawn only when something changes.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { ItemUses, NatureView } from "../../shared/frames.ts";
import { useBack } from "../useBack.ts";
import { PLANETS, Sky, jupiterMoons, moon, planet, spotOf, sun, unitVector, type Body, type V3 } from "./astro.ts";
import { CITIES, nightOf, sunHeight, type City } from "./cities.ts";
import { seenFrom } from "../../shared/sky.ts";
import { Lens, best, clampLook, faintest, heightOf, iauOf, linesOf, middle, wayOf, type Look, type SkyData } from "./view.ts";

type Figure = NonNullable<ItemUses["sky"]>[number];
const NAMES: Record<Body["key"], string> = { sonne: "Sonne", mond: "Mond", merkur: "Merkur", venus: "Venus", mars: "Mars", jupiter: "Jupiter", saturn: "Saturn", uranus: "Uranus", neptun: "Neptun" };
const COLOURS: Record<Body["key"], string> = { sonne: "#fff2b0", mond: "#f4f0e0", merkur: "#d8c8b0", venus: "#fff6d8", mars: "#ff9a6a", jupiter: "#ffe2b0", saturn: "#f2d890", uranus: "#a8e8ea", neptun: "#8ab0ff" };
const ABOUT: Record<Exclude<Body["key"], "sonne">, string> = {
	mond: "Er braucht gut 27 Tage für eine Runde um die Erde und zeigt uns dabei immer dieselbe Seite.",
	merkur: "Der kleinste Planet und der schnellste: In 88 Tagen läuft er einmal um die Sonne.",
	venus: "Nach Sonne und Mond ist sie das Hellste am Himmel. Wer sie abends sieht, nennt sie Abendstern, am Morgen Morgenstern.",
	mars: "Rost im Boden macht ihn rot. Auf ihm steht der höchste Vulkan, den wir kennen.",
	jupiter: "Der größte Planet. Seine vier hellen Monde sah Galileo Galilei 1610 durch ein kleines Fernrohr.",
	saturn: "Seine Ringe bestehen aus unzähligen Brocken aus Eis und Gestein.",
	uranus: "Er liegt auf der Seite und rollt so um die Sonne. Mit bloßem Auge sieht man ihn kaum.",
	neptun: "Der fernste Planet. Man fand ihn 1846 dort, wo man ihn berechnet hatte.",
};
const WINDS: Array<[number, string]> = [[0, "N"], [45, "NO"], [90, "O"], [135, "SO"], [180, "S"], [225, "SW"], [270, "W"], [315, "NW"]];
type Told = { kind: "figure"; id: string; figure?: Figure } | { kind: "body"; body: Body } | { kind: "star"; name: string };
const keep = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private window */ } };

export function SkyWindow({ figures, guest, send, close }: { figures: Figure[]; guest: boolean; send: (line: string, echo?: boolean) => void; close: () => void }) {
	useBack(true, close);
	const [data, setData] = useState<SkyData | null>(null), [failed, setFailed] = useState(false);
	useEffect(() => { let gone = false; import("./sky-data.json").then((m) => { if (!gone) setData((m.default ?? m) as unknown as SkyData); }).catch(() => { if (!gone) setFailed(true); }); return () => { gone = true; }; }, []);
	const [found, setFound] = useState<ReadonlySet<string>>(new Set());
	useEffect(() => {
		if (guest) return;
		let gone = false;
		void fetch("/api/naturbuch").then(async (r) => { if (r.ok && !gone) { const b = (await r.json()) as NatureView; setFound((f) => new Set([...f, ...b.chapters.flatMap((c) => c.pages).filter((p) => p.found).map((p) => p.key)])); } }).catch(() => { /* only what is found now is drawn then */ });
		return () => { gone = true; };
	}, [guest]);

	const [city, setCity] = useState<City>(() => { try { return CITIES.find((c) => c.key === localStorage.getItem("mmo.sky.city")) ?? CITIES[0]!; } catch { return CITIES[0]!; } });
	// the day whose night one looks at: today, or another of one's choice ("2027-07-14")
	const [day, setDay] = useState("");
	const noonOf = (d: string, c: City) => (d ? Date.parse(`${d}T12:00Z`) - (c.lon / 360) * 86_400_000 + 1_800_000 : Date.now());
	const night = useMemo(() => nightOf(noonOf(day, city), city), [city, day]);
	// now, while it is night there; else an hour and a half after dark
	const startOf = (n: typeof night) => { const now = Date.now(); return now >= n.from && now <= n.to ? now : Math.min(n.to, n.from + 5_400_000); };
	const [ms, setMs] = useState(() => startOf(night));
	const lookFrom = (c: City): Look => ({ az: c.lat >= 0 ? 180 : 0, alt: 38, fov: 84 });
	const [look, setLook] = useState<Look>(() => lookFrom(city)), [told, setTold] = useState<Told | null>(null), [lines, setLines] = useState(false);
	const choose = (c: City) => { setCity(c); keep("mmo.sky.city", c.key); setMs(startOf(nightOf(noonOf(day, c), c))); setLook(lookFrom(c)); setTold(null); };
	const chooseDay = (d: string) => { if (d && !Number.isFinite(Date.parse(`${d}T12:00Z`))) return; setDay(d); setMs(startOf(nightOf(noonOf(d, city), city))); setTold(null); };

	const sky = useMemo(() => new Sky(ms, city), [ms, city]), height = useMemo(() => sunHeight(ms, city), [ms, city]);
	const bodies = useMemo(() => [moon(ms), ...PLANETS.map((p) => planet(p, ms))].map((b) => ({ b, v: sky.body(b) })), [sky, ms]);
	const vectors = useMemo(() => data?.stars.map((s) => unitVector(s[0], s[1])) ?? [], [data]);
	// the world's figures found from here in the course of a year, and where each stands highest this night
	const up = useMemo(() => !data ? [] : figures.flatMap((f) => { const id = iauOf(f.key); if (!id) return []; const l = linesOf(data, id, f.key === "grosser-wagen"), top = best(middle(data, l), night, city); return seenFrom(f.dec, city.lat) ? [{ f, id, lines: l, top }] : []; }), [data, figures, night, city]);
	const open = up.filter((x) => !found.has(x.f.key));

	const veil = useRef<HTMLCanvasElement | null>(null), canvas = useRef<HTMLCanvasElement>(null), box = useRef<HTMLDivElement>(null), [size, setSize] = useState({ w: 0, h: 0 });
	useLayoutEffect(() => { const el = box.current!, seen = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight })); seen.observe(el); setSize({ w: el.clientWidth, h: el.clientHeight }); return () => seen.disconnect(); }, []);
	const lens = useMemo(() => new Lens(look, Math.max(1, size.w), Math.max(1, size.h)), [look, size]);
	const limit = faintest(height) + Math.max(0, Math.log2(84 / look.fov)) * 0.4;
	useEffect(() => {
		const c = canvas.current, g = c?.getContext("2d");
		if (!c || !g || !size.w) return;
		const dpr = Math.min(2, window.devicePixelRatio || 1), { w, h } = size;
		if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
		g.setTransform(dpr, 0, 0, dpr, 0, 0);
		const rim = lens.horizon(), light = Math.max(0, Math.min(1, (height + 18) / 15));
		const mix = (a: number[], b: number[]) => `rgb(${a.map((x, i) => Math.round(x + (b[i]! - x) * light)).join(",")})`;
		const low = rim.y + rim.r, grade = g.createLinearGradient(0, Math.min(0, low - h * 1.4), 0, Math.max(40, low));
		grade.addColorStop(0, mix([6, 9, 26], [38, 66, 120])); grade.addColorStop(0.72, mix([14, 21, 54], [84, 116, 164])); grade.addColorStop(1, mix([34, 44, 84], [232, 170, 120]));
		g.fillStyle = grade; g.fillRect(0, 0, w, h);
		if (data) {
			const unitPx = (lens.scale * Math.PI) / 90;
			// the Milky Way: wide spots of its grid, drawn small and strong beside the window and laid over it large and faint, so neither the grid nor the
			// rounding of faint colours shows
			if (limit > 4) {
				const { step, cols, rows, levels } = data.milky, K = 5, haze = (veil.current ??= document.createElement("canvas")), v = haze.getContext("2d")!;
				haze.width = Math.ceil(w / K); haze.height = Math.ceil(h / K); v.fillStyle = "#c4ceff";
				for (let r = 0; r < rows; r++) for (let q = 0; q < cols; q++) {
					const level = levels.charCodeAt(r * cols + q) - 48;
					if (level < 1) continue;
					const p = lens.at(sky.local(unitVector((q + 0.5) * step, 90 - (r + 0.5) * step)));
					if (!p || p.x < -60 || p.y < -60 || p.x > w + 60 || p.y > h + 60) continue;
					v.globalAlpha = 0.03 * level; v.beginPath(); v.arc(p.x / K, p.y / K, (unitPx * 3.4) / K, 0, 7); v.fill();
				}
				g.globalAlpha = 0.3 * Math.min(1, (limit - 4) / 1.5); g.imageSmoothingQuality = "high"; g.drawImage(haze, 0, 0, w, h); g.globalAlpha = 1;
			}
			const at = vectors.map((v) => lens.at(sky.local(v)));
			const draw = (ls: number[][], colour: string, width: number, alpha: number) => { g.strokeStyle = colour; g.lineWidth = width; g.globalAlpha = alpha; g.beginPath(); for (const l of ls) for (let i = 1; i < l.length; i++) { const a = at[l[i - 1]!], b = at[l[i]!]; if (a && b && Math.hypot(a.x - b.x, a.y - b.y) < h * 1.5) { g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); } } g.stroke(); g.globalAlpha = 1; };
			if (lines) for (const f of data.figures) draw(f.lines, "#9fb4e8", 1, 0.3);
			if (told?.kind === "figure" && !told.figure) draw(linesOf(data, told.id), "#cfe0ff", 1.4, 0.8);
			for (const x of up) if (found.has(x.f.key)) { draw(x.lines, "#e8c870", told?.kind === "figure" && told.figure === x.f ? 2.4 : 1.5, 0.9); const m = lens.at(sky.local(middle(data, x.lines))); if (m) { g.fillStyle = "#f4e6b8"; g.font = "600 13px system-ui, sans-serif"; g.textAlign = "center"; g.fillText(x.f.name, m.x, m.y + 4); } }
			for (let i = 0; i < at.length; i++) {
				const mag = data.stars[i]![2], p = at[i];
				if (mag > limit) break;
				if (!p || p.x < -5 || p.y < -5 || p.x > w + 5 || p.y > h + 5) continue;
				const r = Math.max(0.55, 3.5 - mag * 0.56) * Math.min(1.5, 0.8 + 20 / look.fov);
				if (mag < 1.6) { const s = g.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * 4); s.addColorStop(0, "rgba(220,232,255,.5)"); s.addColorStop(1, "rgba(220,232,255,0)"); g.fillStyle = s; g.beginPath(); g.arc(p.x, p.y, r * 4, 0, 7); g.fill(); }
				g.globalAlpha = Math.min(1, 0.35 + (limit - mag) * 0.32); g.fillStyle = "#fbfaf0"; g.beginPath(); g.arc(p.x, p.y, r, 0, 7); g.fill();
				if (data.names[i] && look.fov < 50) { g.globalAlpha = 0.65; g.fillStyle = "#c8d4f4"; g.font = "12px system-ui, sans-serif"; g.textAlign = "left"; g.fillText(data.names[i]!, p.x + r + 4, p.y + 4); }
			}
			g.globalAlpha = 1;
		}
		for (const { b, v } of bodies) {
			const p = v[2] > -0.02 ? lens.at(v) : null;
			if (!p || b.mag > limit + (look.fov < 40 ? 4 : 0)) continue;
			if (b.key === "mond") disc(g, p, Math.max(11, Math.min(60, 560 / look.fov)), b.lit, towardsSun(lens, sky, ms, p));
			else {
				const r = Math.max(2.6, 4.6 - b.mag * 0.35) * Math.min(2.2, 0.8 + 24 / look.fov);
				if (b.key === "saturn") { g.strokeStyle = COLOURS.saturn; g.lineWidth = Math.max(1, r * 0.35); g.beginPath(); g.ellipse(p.x, p.y, r * 2.1, r * 0.7, -0.35, 0, 7); g.stroke(); }
				g.fillStyle = COLOURS[b.key]; g.beginPath(); g.arc(p.x, p.y, r, 0, 7); g.fill();
			}
			g.fillStyle = COLOURS[b.key]; g.font = "600 13px system-ui, sans-serif"; g.textAlign = "center"; g.fillText(NAMES[b.key], p.x, p.y + (b.key === "mond" ? Math.max(11, Math.min(60, 560 / look.fov)) : 8) + 16);
		}
		// the ground: all that lies outside the circle of the horizon
		g.fillStyle = "#0a0f16"; g.beginPath(); g.rect(-10, -10, w + 20, h + 20); g.moveTo(rim.x + rim.r, rim.y); g.arc(rim.x, rim.y, rim.r, 0, Math.PI * 2); g.fill("evenodd");
		g.strokeStyle = "rgba(150,170,210,.45)"; g.lineWidth = 1.5; g.beginPath(); g.arc(rim.x, rim.y, rim.r, 0, 7); g.stroke();
		for (const [az, name] of WINDS) { const p = lens.at([Math.cos((az * Math.PI) / 180), Math.sin((az * Math.PI) / 180), 0]); if (p) { g.fillStyle = name.length === 1 ? "#ffd98a" : "#9aa8c0"; g.font = `${name.length === 1 ? 700 : 500} ${name.length === 1 ? 17 : 13}px system-ui, sans-serif`; g.textAlign = "center"; g.fillText(name, p.x, p.y + 20); } }
	}, [data, vectors, lens, sky, bodies, up, found, told, lines, size, height, limit, look, ms]);

	const discover = useCallback((f: { key: string }) => { if (!found.has(f.key)) { setFound((s) => new Set([...s, f.key])); send(`sterne ${f.key} ${city.key}`, false); } }, [found, send, city]);
	const tap = (x: number, y: number) => {
		if (!data) return;
		const near = (p: { x: number; y: number } | null) => (p ? Math.hypot(p.x - x, p.y - y) : Infinity);
		const body = bodies.filter(({ b, v }) => v[2] > 0 && b.mag <= limit + (look.fov < 40 ? 4 : 0)).map(({ b, v }) => ({ b, d: near(lens.at(v)) })).sort((a, b) => a.d - b.d)[0];
		if (body && body.d < (body.b.key === "mond" ? 40 : 26)) { discover(body.b); setTold({ kind: "body", body: body.b }); return; }
		// the constellation whose star or line lies nearest, one of the world's list before another
		const reach = (ls: number[][]) => { let d = Infinity; for (const l of ls) for (let i = 0; i < l.length; i++) { const v = sky.local(vectors[l[i]!]!), a = v[2] > -0.02 ? lens.at(v) : null; d = Math.min(d, near(a)); if (i && a) { const b = lens.at(sky.local(vectors[l[i - 1]!]!)); if (b) { const t = Math.max(0, Math.min(1, ((x - a.x) * (b.x - a.x) + (y - a.y) * (b.y - a.y)) / Math.max(1, (b.x - a.x) ** 2 + (b.y - a.y) ** 2))); d = Math.min(d, Math.hypot(a.x + t * (b.x - a.x) - x, a.y + t * (b.y - a.y) - y)); } } } return d; };
		const mine = up.map((u) => ({ u, d: reach(u.lines) })).sort((a, b) => a.d - b.d)[0];
		const any = data.figures.map((f) => ({ f, d: reach(f.lines) })).sort((a, b) => a.d - b.d)[0];
		if (mine && mine.d < 30 && mine.d <= (any?.d ?? 99) + 14) { discover(mine.u.f); setTold({ kind: "figure", id: mine.u.id, figure: mine.u.f }); } else if (any && any.d < 24) setTold({ kind: "figure", id: any.f.id }); else setTold(null);
	};
	// dragging turns the view: the sky stays under the finger; two fingers and the wheel come closer
	const fingers = useRef(new Map<number, { x: number; y: number }>()), moved = useRef(0);
	const place = (e: React.PointerEvent) => { const r = e.currentTarget.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
	const onDown = (e: React.PointerEvent) => { e.currentTarget.setPointerCapture(e.pointerId); fingers.current.set(e.pointerId, place(e)); if (fingers.current.size === 1) moved.current = 0; };
	const onMove = (e: React.PointerEvent) => {
		const was = fingers.current.get(e.pointerId), is = place(e);
		if (!was) return;
		if (fingers.current.size === 2) { const other = [...fingers.current].find(([id]) => id !== e.pointerId)![1], k = Math.hypot(was.x - other.x, was.y - other.y) / Math.max(1, Math.hypot(is.x - other.x, is.y - other.y)); moved.current = 99; setLook((l) => clampLook({ ...l, fov: l.fov * k })); }
		else { moved.current += Math.hypot(is.x - was.x, is.y - was.y); if (moved.current > 6) setLook((l) => { const per = l.fov / size.h; return clampLook({ ...l, az: l.az - ((is.x - was.x) * per) / Math.max(0.25, Math.cos((l.alt * Math.PI) / 180)), alt: l.alt + (is.y - was.y) * per }); }); }
		fingers.current.set(e.pointerId, is);
	};
	const onUp = (e: React.PointerEvent) => { const at = place(e); fingers.current.delete(e.pointerId); if (e.type === "pointerup" && moved.current <= 6 && !fingers.current.size) tap(at.x, at.y); };
	const near = (k: number) => setLook((l) => clampLook({ ...l, fov: l.fov * k }));
	useEffect(() => { const el = box.current!, wheel = (e: WheelEvent) => { e.preventDefault(); near(Math.exp(Math.sign(e.deltaY) * 0.13)); }; el.addEventListener("wheel", wheel, { passive: false }); return () => el.removeEventListener("wheel", wheel); }, []);
	const frame = useRef<HTMLDivElement>(null);
	useEffect(() => { frame.current?.focus({ preventScroll: true }); document.body.dataset.covered = "sky"; return () => { delete document.body.dataset.covered; }; }, []);
	const keys = (e: React.KeyboardEvent) => {
		e.stopPropagation();
		if (e.key === "Escape") { close(); return; }
		if ((e.target as HTMLElement).matches("input, select")) return;
		const turn = look.fov * 0.12, to = ({ ArrowLeft: () => setLook((l) => clampLook({ ...l, az: l.az - turn })), ArrowRight: () => setLook((l) => clampLook({ ...l, az: l.az + turn })), ArrowUp: () => setLook((l) => clampLook({ ...l, alt: l.alt + turn })), ArrowDown: () => setLook((l) => clampLook({ ...l, alt: l.alt - turn })), "+": () => near(0.8), "-": () => near(1.25) } as Record<string, () => void>)[e.key];
		if (to) { e.preventDefault(); to(); }
	};

	const clock = new Intl.DateTimeFormat("de-AT", { timeZone: city.zone, hour: "2-digit", minute: "2-digit" }).format(ms);
	const visible = bodies.filter(({ v, b }) => v[2] > 0 && b.mag < 6).map(({ b }) => NAMES[b.key]);
	// a hint: one that stands in the sky now, else one of this night, else of another time of the year
	const clue = useMemo(() => { if (!data || !open.length) return null; const all = open.map((x) => { const spot = sky.spot(middle(data, x.lines)); return { x, spot, now: spot.alt > 8 }; }); return all.find((q) => q.now) ?? all.find((q) => q.x.top.spot.alt > 5) ?? all[0]!; }, [data, open, sky]);
	return createPortal(
		<div className="sky-window" role="dialog" aria-modal="true" aria-label="Sternenhimmel" tabIndex={-1} ref={frame} onKeyDown={keys}>
			<div className="sky-head">
				<label><span>Himmel über</span> <select value={city.key} onChange={(e) => choose(CITIES.find((c) => c.key === e.target.value)!)}>{CITIES.map((c) => <option key={c.key} value={c.key}>{c.name}</option>)}</select></label>
				<input type="date" className="sky-day" value={day || new Intl.DateTimeFormat("sv-SE", { timeZone: city.zone }).format(night.from)} min="1900-01-01" max="2050-12-31" onChange={(e) => chooseDay(e.target.value)} aria-label="Datum" title="Datum: ein anderer Tag im Jahr zeigt andere Sternbilder" />
				{day && <button type="button" onClick={() => chooseDay("")}>Heute</button>}
				<span className="sky-clock" data-no-tr>{clock}</span>
				<button type="button" className="sky-close" onClick={close} aria-label="Fernrohr verlassen" title="Fernrohr verlassen">×</button>
			</div>
			<div className="sky-view" ref={box} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
				<canvas ref={canvas} aria-label="Der Sternenhimmel. Ziehen dreht die Ansicht, tippen sagt, was es ist." />
				{failed ? <p className="sky-wait">Die Sterne konnten nicht geladen werden.</p> : !data && <p className="sky-wait">Das Fernrohr wird ausgerichtet …</p>}
			</div>
			<div className="sky-tools">
				<button type="button" onClick={() => near(0.75)} aria-label="Näher heran" title="Näher heran">+</button><button type="button" onClick={() => near(1.33)} aria-label="Weiter weg" title="Weiter weg">−</button>
				<button type="button" aria-pressed={lines} onClick={() => setLines(!lines)}>Linien zeigen</button>
			</div>
			<div className="sky-foot">
				<label className="sky-time"><span>Uhrzeit</span><input type="range" min={night.from} max={night.to} step={300_000} value={ms} onChange={(e) => setMs(Number(e.target.value))} aria-valuetext={clock} /></label>
				<div className="sky-told" role="status">{told?.kind === "body" ? <Planet b={told.body} ms={ms} spot={spotOf(sky.body(told.body))} /> : told?.kind === "figure" ? <>{told.figure ? <><b>{told.figure.name}</b> <span>{told.figure.look}</span>{!guest && <span>{" Die Geschichte dazu steht in deinem Naturbuch."}</span>}</> : <><b>{data?.figures.find((f) => f.id === told.id)?.de}</b> <i lang="la" data-no-tr>{data?.figures.find((f) => f.id === told.id)?.la}</i></>}</>
					: <><b>{city.name}</b> <span>{city.about}</span>{!night.dark && <span>{" Heute Nacht wird es hier nicht richtig dunkel."}</span>}</>}</div>
				<p className="sky-more">{visible.length > 0 && <><span>Jetzt zu sehen:</span> <span>{visible.join(", ")}</span>. </>}{clue ? <><span>{open.length === 1 ? "Noch 1 Sternbild zu entdecken." : `Noch ${open.length} Sternbilder zu entdecken.`}</span> <span>{clue.now ? `Hinweis: ${clue.x.f.name} steht ${heightOf(clue.spot.alt)} im ${wayOf(clue.spot.az)}.` : clue.x.top.spot.alt > 5 ? `Hinweis: ${clue.x.f.name} siehst du diese Nacht zu einer anderen Uhrzeit.` : `Hinweis: ${clue.x.f.name} siehst du zu einer anderen Jahreszeit. Stell das Datum um.`}</span></> : data && up.length > 0 && <span>Von hier aus hast du alle entdeckt. Schau von einer anderen Stadt.</span>}{guest && <span>{" Als Gast kannst du schauen, aber kein Naturbuch führen."}</span>}</p>
			</div>
		</div>, document.body);
}

/** In which direction the Sun lies from a body in the window: the Moon's lit side looks there. */
function towardsSun(lens: Lens, sky: Sky, ms: number, p: { x: number; y: number }): number {
	const m = sky.body(moon(ms)), s = sky.local(sun(ms).v), d = m[0] * s[0] + m[1] * s[1] + m[2] * s[2], t = s.map((x, i) => x - d * m[i]!) as V3, l = Math.hypot(...t) || 1, step = m.map((x, i) => x + (t[i]! / l) * 0.02) as V3, k = Math.hypot(...step), q = lens.at(step.map((x) => x / k) as V3);
	return q ? Math.atan2(q.y - p.y, q.x - p.x) : 0;
}
/** The Moon with its lit part, the bright side at `angle`. */
function disc(g: CanvasRenderingContext2D, p: { x: number; y: number }, r: number, lit: number, angle: number): void {
	g.save(); g.translate(p.x, p.y); g.rotate(angle);
	g.fillStyle = "#2a3148"; g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill();
	g.fillStyle = COLOURS.mond; g.beginPath(); g.arc(0, 0, r, -Math.PI / 2, Math.PI / 2); g.ellipse(0, 0, Math.abs(1 - 2 * lit) * r, r, 0, Math.PI / 2, -Math.PI / 2, lit < 0.5); g.fill();
	g.restore();
}
function Planet({ b, ms, spot }: { b: Body; ms: number; spot: { alt: number; az: number } }) {
	const far = b.key === "mond" ? `${Math.round(b.km! / 1000)} Tausend km` : `${Math.round(b.far)} Millionen km`;
	return <><b>{NAMES[b.key]}</b> <span>{ABOUT[b.key as keyof typeof ABOUT]}</span><br /><small><span>{`${far} entfernt`}</span> · <span>{`${Math.round(b.lit * 100)} % beleuchtet`}</span> · <span>{spot.alt > 0 ? `steht ${heightOf(spot.alt)} im ${wayOf(spot.az)}` : "steht gerade unter dem Horizont"}</span></small>
		{b.key === "jupiter" && <svg className="sky-moons" viewBox="-30 -5 60 12" role="img" aria-label="Jupiter und seine vier hellen Monde">{<circle r="1.6" fill="#ffe2b0" />}{jupiterMoons(ms).map((m) => (!m.behind || Math.abs(m.x) > 1.1) && <g key={m.name}><circle cx={m.x} r=".55" fill="#fff" /><text x={m.x} y="5" fontSize="2.6" textAnchor="middle" fill="#c8d4f4" data-no-tr>{m.name}</text></g>)}</svg>}</>;
}
