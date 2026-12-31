"use client";
// Fireworks in the sky over the map (newyear.ts says when), the same over the 3D view, the 2D map and the ship: rockets rise and burst on a
// canvas that takes no taps. No bright flashes; who wants little movement sees a few quiet ones, and anyone can put them away.
import { useEffect, useRef, useState } from "react";
import type { Show } from "./newyear.ts";

type Spark = { x: number; y: number; vx: number; vy: number; life: number; age: number; color: string; size: number; fall: number };
type Rocket = { x: number; y: number; vy: number; top: number; color: string; kind: number };
const COLORS = ["#ffd76a", "#ff7a6a", "#7fd4ff", "#c79bff", "#8ff0a4", "#ffb0dc", "#fff2cc"];
const MOST = 1400;
const any = <T,>(xs: readonly T[]) => xs[Math.floor(Math.random() * xs.length)]!;

export function Fireworks({ show }: { show: Show }) {
	const ref = useRef<HTMLCanvasElement>(null), [away, setAway] = useState(false), grand = useRef(show.grand);
	grand.current = show.grand;
	useEffect(() => {
		const c = ref.current, g = c?.getContext("2d");
		if (!c || !g || away) return;
		const quiet = window.matchMedia("(prefers-reduced-motion: reduce)").matches, k = Math.min(1.5, window.devicePixelRatio || 1);
		let w = 0, h = 0, frame = 0, before = performance.now(), next = 0;
		const size = () => { w = c.clientWidth; h = c.clientHeight; c.width = Math.round(w * k); c.height = Math.round(h * k); };
		size(); window.addEventListener("resize", size);
		const rockets: Rocket[] = [], sparks: Spark[] = [];
		const burst = (r: Rocket) => {
			const n = quiet ? 28 : r.kind === 3 ? 60 : 80, second = any(COLORS), reach = Math.min(w, h) * (0.16 + Math.random() * 0.12);
			for (let i = 0; i < n && sparks.length < MOST; i++) {
				const a = (i / n) * Math.PI * 2 + Math.random() * 0.06;
				// a ball, a ring, a ball in a ring, a golden willow, a heart
				const far = r.kind === 1 ? 1 : r.kind === 2 ? (i % 2 ? 1 : 0.5) : Math.sqrt(Math.random());
				const heart = r.kind === 4, hx = 16 * Math.sin(a) ** 3 / 16, hy = -(13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)) / 16;
				sparks.push({ x: r.x, y: r.y, vx: (heart ? hx : Math.cos(a) * far) * reach, vy: (heart ? hy : Math.sin(a) * far) * reach, life: r.kind === 3 ? 2.6 : 1.7 + Math.random() * 0.5, age: 0, color: r.kind === 3 ? "#ffd76a" : heart ? "#ff7a9a" : r.kind === 2 && i % 2 ? second : r.color, size: r.kind === 3 ? 1.6 : 2.1, fall: r.kind === 3 ? 60 : 26 });
			}
		};
		const step = (now: number) => {
			frame = requestAnimationFrame(step);
			const dt = Math.min(0.05, (now - before) / 1000); before = now;
			next -= dt;
			if (next <= 0 && !document.hidden) {
				next = quiet ? 3 : grand.current ? 0.25 + Math.random() * 0.55 : 0.9 + Math.random() * 1.3;
				rockets.push({ x: w * (0.1 + Math.random() * 0.8), y: h, vy: -h * (0.75 + Math.random() * 0.2), top: h * (0.12 + Math.random() * 0.4), color: any(COLORS), kind: Math.random() < 0.08 ? 4 : Math.floor(Math.random() * 4) });
			}
			// what was drawn fades instead of vanishing: the trails
			g.setTransform(k, 0, 0, k, 0, 0);
			g.globalCompositeOperation = "destination-out"; g.globalAlpha = 1; g.fillStyle = `rgba(0,0,0,${Math.min(0.5, dt * 7)})`; g.fillRect(0, 0, w, h);
			g.globalCompositeOperation = "lighter";
			for (let i = rockets.length - 1; i >= 0; i--) {
				const r = rockets[i]!;
				if (quiet) r.y = r.top; else r.y += r.vy * dt;
				if (r.y <= r.top) { rockets.splice(i, 1); burst(r); continue; }
				g.globalAlpha = 0.8; g.fillStyle = "#ffe9b0"; g.beginPath(); g.arc(r.x + Math.sin(r.y / 18) * 1.5, r.y, 1.7, 0, Math.PI * 2); g.fill();
			}
			for (let i = sparks.length - 1; i >= 0; i--) {
				const s = sparks[i]!;
				s.age += dt;
				if (s.age >= s.life) { sparks[i] = sparks.at(-1)!; sparks.pop(); continue; }
				const slow = Math.exp(-2.1 * dt);
				s.vx *= slow; s.vy = s.vy * slow + s.fall * dt; s.x += s.vx * dt * 2.1; s.y += s.vy * dt * 2.1;
				g.globalAlpha = (1 - s.age / s.life) ** 0.8; g.fillStyle = s.color; g.beginPath(); g.arc(s.x, s.y, s.size, 0, Math.PI * 2); g.fill();
			}
		};
		frame = requestAnimationFrame(step);
		return () => { cancelAnimationFrame(frame); window.removeEventListener("resize", size); };
	}, [away]);
	if (away) return null;
	return (
		<div className="fireworks">
			<canvas ref={ref} aria-hidden="true" />
			{show.countdown ? <p className="fireworks-count" role="timer">{show.countdown}</p> : show.year ? <p className="fireworks-wish" role="status">{`Ein frohes neues Jahr ${show.year}!`}</p> : null}
			<button type="button" onClick={() => setAway(true)}>Feuerwerk ausblenden</button>
		</div>
	);
}
