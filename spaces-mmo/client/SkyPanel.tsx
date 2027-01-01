"use client";
// The night sky through the observatory's telescope (server: stars.ts `sterne`): the constellations of the season among other stars, unnamed until
// one finds them. A tap on a figure draws its lines, tells what it is and is a page in the nature book.
import { useEffect, useMemo, useState } from "react";
import type { ItemUses, NatureView } from "../shared/frames.ts";

type Figure = NonNullable<ItemUses["sky"]>[number];
const WIDE = 360, CELL = 168;
/** A number from 0 to 1 that is always the same for `n`: the other stars stand still. */
const still = (n: number) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

export function SkyPanel({ figures, guest, send }: { figures: Figure[]; guest: boolean; send: (line: string, echo?: boolean) => void }) {
	const [found, setFound] = useState<ReadonlySet<string>>(new Set()), [now, setNow] = useState<Figure | null>(null);
	// what the book has already is drawn from the start
	useEffect(() => {
		if (guest) return;
		let gone = false;
		void fetch("/api/naturbuch").then(async (r) => { if (r.ok && !gone) { const b = (await r.json()) as NatureView; setFound((f) => new Set([...f, ...b.chapters.flatMap((c) => c.pages).filter((p) => p.found).map((p) => p.key)])); } }).catch(() => { /* only what is found now is drawn */ });
		return () => { gone = true; };
	}, [guest]);
	const high = Math.ceil(figures.length / 2) * CELL + 24;
	const dust = useMemo(() => Array.from({ length: Math.round(high / 2.4) }, (_, i) => ({ x: still(i) * WIDE, y: still(i + 500) * high, r: 0.4 + still(i + 900) * 0.9, o: 0.25 + still(i + 1300) * 0.5 })), [high]);
	const tap = (f: Figure) => { setNow(f); if (!found.has(f.key)) { setFound(new Set([...found, f.key])); send(`sterne ${f.key}`, false); } };
	const open = figures.filter((f) => !found.has(f.key));
	return (
		<div className="panel sky">
			<h2>Der Himmel heute Nacht</h2>
			<p className="muted">{open.length ? `Zwischen den Sternen verstecken sich noch ${open.length} Sternbilder. Tippe eins an, wenn du es entdeckst.` : "Du hast heute Nacht alle Sternbilder gefunden. In einer anderen Jahreszeit stehen andere am Himmel."}</p>
			<svg viewBox={`0 0 ${WIDE} ${high}`} role="group" aria-label="Sternenhimmel">
				<defs><linearGradient id="sky-night" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#0d1433" /><stop offset="1" stopColor="#1d2a5e" /></linearGradient>
					<radialGradient id="sky-glow"><stop offset="0" stopColor="#fff6cf" stopOpacity="0.9" /><stop offset="1" stopColor="#cfe0ff" stopOpacity="0" /></radialGradient></defs>
				<rect width={WIDE} height={high} rx="14" fill="url(#sky-night)" />
				{dust.map((s, i) => <circle key={i} cx={s.x} cy={s.y} r={s.r} fill="#e4ecff" opacity={s.o} />)}
				{figures.map((f, i) => {
					const x0 = (i % 2) * (WIDE / 2) + 10 + still(i + 40) * 8, y0 = Math.floor(i / 2) * CELL + 10 + still(i + 70) * 12, k = 1.5, is = found.has(f.key), at = (n: number) => [x0 + f.stars[n]![0] * k, y0 + f.stars[n]![1] * k] as const;
					return <g key={f.key} className={`sky-figure${is ? " found" : ""}`} role="button" tabIndex={0} aria-label={is ? f.name : "Ein Sternbild"} onClick={() => tap(f)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); tap(f); } }}>
						<rect x={x0} y={y0} width={150} height={150} fill="transparent" />
						{is && f.lines.map(([a, b], n) => <line key={n} x1={at(a)[0]} y1={at(a)[1]} x2={at(b)[0]} y2={at(b)[1]} stroke="#e8c870" strokeWidth="1.3" opacity="0.85" />)}
						{f.stars.map((s, n) => { const r = Math.max(1.3, 3.7 - s[2] * 0.55), [x, y] = at(n); return <g key={n}><circle cx={x} cy={y} r={r * 2.6} fill="url(#sky-glow)" /><circle cx={x} cy={y} r={r} fill="#fffbe8" /></g>; })}
						{is && <text x={x0 + 75} y={y0 + 156} textAnchor="middle" fill="#f4e6b8" fontSize="11">{f.name}</text>}
					</g>;
				})}
			</svg>
			{now && <p className="sky-told" role="status"><b>{now.name}</b><br /><span>{now.look}</span></p>}
			{open.length > 0 && <p className="muted"><span>Noch zu entdecken:</span> <span>{open.map((f) => f.name).join(", ")}</span></p>}
			{guest && <p className="muted">Als Gast kannst du schauen, aber kein Naturbuch führen. Registriere dich, dann bleiben deine Funde.</p>}
		</div>
	);
}
