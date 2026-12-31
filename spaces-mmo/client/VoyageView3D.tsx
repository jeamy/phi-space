"use client";
// The view from the rail of the large ship (docs/schiff-plan-2026-12-07.en.md step 1): while the player is aboard, the map is
// the open sea in 3D, the coastal steamer in the middle, and the islands of the world map rising from the water at their
// places (a cell of the atlas preview a world unit, as the chart of voyage.ts). The ship sails its way by the world time, so
// the islands pass as it goes; it rolls a little on the swell. Dragging turns the view round the ship, a pinch or the wheel
// comes closer or goes farther. Visual only: what the passenger does still goes through its commands.
import { outfitKey } from "./clothes2d.ts";
import { useEffect, useRef } from "react";
import { steadyLight } from "./shadow3d.ts";
import { installThrift } from "./thrift3d.ts";
import type { AtlasState, AtlasView, CharView } from "../shared/frames.ts";
import { makeFigure } from "./figure3d.ts";
import type { Timetable } from "../shared/liner.ts";
import { calendar, shownWorldMs, WORLD_HOUR_MS, type WorldTimeView } from "../shared/worldtime.ts";
import { daylightAt, shadowLightAt } from "./camera3d.ts";
import { linerGeometry } from "./buildings3d.ts";
import { propMesh } from "./props3d.ts";
import { nameCard } from "./block3d.ts";
import { tile3d } from "./terrain3d.ts";
import { setWaterTime, waterMaterial } from "./water3d.ts";
import { tr } from "./i18n/index.ts";
import { installAo } from "./ao3d.ts";
import { chartOf, roomAt, shipOn, type Chart } from "./voyage.ts";

type T = typeof import("three");

export type VoyageProps = {
	atlas: AtlasView;
	atlasState: AtlasState | null;
	tiles: Record<string, { walk: boolean }>;
	liner: Timetable;
	worldTime: { v: WorldTimeView; at: number } | null;
	/** Who is on deck (the passengers the server shows a passenger's page, docs/schiff-plan-2026-12-07.en.md step 2), and who
	 *  the player is. */
	deck: CharView[];
	me: string;
	/** The cook or the board on deck was tapped (docs/schiff-plan-2026-12-07.en.md step 3b): the page opens the galley or the board. */
	onDeck?: (what: "cook" | "board") => void;
	/** Drawn over the view, e.g. the bar of what one can do aboard. */
	controls?: React.ReactNode;
	onFail: (why: string) => void;
};

/** How high the land of the islands stands over the sea, against the terraces' heights of a room (terrain3d.ts): from
 *  the deck they would be lines on the water. */
const LAND_LIFT = 3;
/** The ship's length in world units: SHIP_LENGTH cells of scale 1, as it lies in a bay. */
const SHIP_LEN = 4;
const ZOOM = { min: 2.5, max: 80, start: 7 };
/** A figure on deck against one on the ground of a room: the ship is SHIP_LENGTH cells long but half a cell wide. */
const ON_DECK = 0.32;
/** The places on deck (the ship's own units, bow to +x, deck about 0.45 high): aft of the deckhouse and forward of it by
 *  turns, starboard and port by turns, so that the names over them stand apart; the player's own figure takes the first.
 *  More passengers than places stand on the places again. */
const PLACES: Array<[number, number]> = [[-1.15, 0.13], [0.95, -0.12], [-1.45, -0.1], [1.25, 0.1], [-0.85, -0.14], [0.7, 0.13], [-1.45, 0.1], [1.25, -0.1], [-1.15, -0.13], [0.95, 0.12], [-0.85, 0.14], [1.45, 0]];
const DECK_Y = 0.46;

/** A name over a figure on deck, its size kept in screen pixels (userData.px, as the island's names). */
function nameTag(t: T, text: string, color: string): import("three").Sprite {
	const canvas = document.createElement("canvas"), g = canvas.getContext("2d")!;
	canvas.width = 256; canvas.height = 48; g.font = "600 22px sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
	g.lineWidth = 5; g.strokeStyle = "rgba(0,0,0,.8)"; g.strokeText(text.slice(0, 24), 128, 24); g.fillStyle = color; g.fillText(text.slice(0, 24), 128, 24);
	const texture = new t.CanvasTexture(canvas); texture.colorSpace = t.SRGBColorSpace;
	const sprite = new t.Sprite(new t.SpriteMaterial({ map: texture, transparent: true, depthTest: false, sizeAttenuation: false, fog: false }));
	sprite.userData.px = [150, 28]; sprite.renderOrder = 10;
	return sprite;
}

/** The passengers on deck as figures at their places, the player's own first; made anew when who is there changes. */
function sync(t: T, ship: import("three").Group, deck: CharView[], me: string, fit: (o: import("three").Object3D) => void): void {
	const old = ship.children.find((o) => o.userData.passengers);
	const order = [...deck].sort((a, b) => Number(b.charId === me) - Number(a.charId === me) || a.charId.localeCompare(b.charId));
	const sig = order.map((c) => `${c.charId}:${c.name}:${c.look ? JSON.stringify(c.look) : c.skin}:${outfitKey(c.worn)}`).join("|");
	if (old?.userData.sig === sig) return;
	if (old) { ship.remove(old); old.traverse((o) => { const s = o as import("three").Sprite; if (s.isSprite) { s.material.map?.dispose(); s.material.dispose(); } }); }
	const group = new t.Group(); group.userData.passengers = true; group.userData.sig = sig;
	order.forEach((c, i) => {
		const [x, z] = PLACES[i % PLACES.length]!;
		const fig = makeFigure(t, { id: c.charId, skin: c.skin, own: c.charId === me, ai: !!c.ai, ...(c.look ? { style: c.look } : {}), ...(c.worn ? { worn: c.worn } : {}) });
		fig.group.scale.setScalar(ON_DECK);
		fig.group.position.set(x, DECK_Y, z);
		// looking out over the rail of its side
		fig.group.rotation.y = z > 0 ? 0 : Math.PI;
		const tag = nameTag(t, c.settler ? `${c.name} (Siedler)` : c.name, c.charId === me ? "#dfff73" : c.ai ? "#9fd3ff" : "#ffffff");
		tag.position.set(x, DECK_Y + 1.5 * ON_DECK + 0.12, z);
		group.add(fig.group, tag);
	});
	ship.add(group);
	fit(group);
}

/** The ship's own people and things on deck (step 3b): the cook at the galley before the deckhouse, the board of the
 *  harbour masters' orders on its forward wall. Each is marked (userData.pick) for a tap. */
function crew(t: T): import("three").Group {
	const group = new t.Group();
	const cook = makeFigure(t, { id: "smutje", skin: 0, own: false, ai: false, style: { body: 2, coat: 7, hair: 5, skin: 1, hat: 2, glasses: false, gloves: false } });
	cook.group.scale.setScalar(ON_DECK); cook.group.position.set(0.52, DECK_Y, -0.1); cook.group.rotation.y = Math.PI / 2;
	cook.group.userData.pick = "cook";
	const cookTag = nameTag(t, tr("Smutje"), "#ffd39f"); cookTag.position.set(0.52, DECK_Y + 1.5 * ON_DECK + 0.12, -0.1); cookTag.userData.pick = "cook";
	// a slate in a wooden frame, a few lines of chalk on it
	const board = new t.Group(); board.userData.pick = "board";
	const frame = new t.Mesh(new t.BoxGeometry(0.02, 0.17, 0.23), new t.MeshStandardMaterial({ color: 0x6b4a2a, roughness: 0.9 }));
	const slate = new t.Mesh(new t.BoxGeometry(0.01, 0.14, 0.2), new t.MeshStandardMaterial({ color: 0x24302a, roughness: 0.95 })); slate.position.x = 0.008;
	board.add(frame, slate);
	for (let i = 0; i < 4; i++) { const line = new t.Mesh(new t.BoxGeometry(0.004, 0.008, 0.06 + ((i * 37) % 7) / 60), new t.MeshBasicMaterial({ color: 0xd8d8cc })); line.position.set(0.014, 0.045 - i * 0.03, -0.03 + ((i * 13) % 5) / 100); board.add(line); }
	board.position.set(0.432, DECK_Y + 0.15, 0.16);
	const boardTag = nameTag(t, tr("Tafel"), "#e8e2c8"); boardTag.position.set(0.45, DECK_Y + 0.33, 0.16); boardTag.userData.pick = "board";
	group.add(cook.group, cookTag, board, boardTag);
	return group;
}

/** The land of every room as columns rising from below the water: one merged mesh, coloured by kind and greyed by its fog. */
function islands(t: T, atlas: AtlasView, chart: Chart, tiles: Record<string, { walk: boolean }>, state: AtlasState | null): import("three").Mesh {
	const pos: number[] = [], col: number[] = [], c = new t.Color(), grey = new t.Color(0x8a919c);
	for (const r of atlas.rooms) {
		const { px, py } = roomAt(chart, r), haze = Math.min(0.85, ((state?.fog[r.roomId] ?? 0) / 3.5));
		r.ground.forEach((row, y) => [...row].forEach((k, x) => {
			const v = tile3d(k, !!tiles[k]?.walk);
			if (v.water) return;
			c.setHex(v.color).lerp(grey, haze);
			const x0 = px + x, z0 = py + y, x1 = x0 + 1, z1 = z0 + 1, top = v.height * LAND_LIFT, low = -0.6, s = 0.72;
			const faces: Array<[number[], number]> = [
				[[x0, top, z0, x0, top, z1, x1, top, z0, x1, top, z0, x0, top, z1, x1, top, z1], 1],
				[[x0, low, z1, x1, low, z1, x0, top, z1, x1, low, z1, x1, top, z1, x0, top, z1], s],
				[[x1, low, z0, x0, low, z0, x1, top, z0, x0, low, z0, x0, top, z0, x1, top, z0], s],
				[[x1, low, z1, x1, low, z0, x1, top, z1, x1, low, z0, x1, top, z0, x1, top, z1], s],
				[[x0, low, z0, x0, low, z1, x0, top, z0, x0, low, z1, x0, top, z1, x0, top, z0], s],
			];
			for (const [p, k2] of faces) { pos.push(...p); for (let i = 0; i < 6; i++) col.push(c.r * k2, c.g * k2, c.b * k2); }
		}));
	}
	const g = new t.BufferGeometry(); g.setAttribute("position", new t.Float32BufferAttribute(pos, 3)); g.setAttribute("color", new t.Float32BufferAttribute(col, 3)); g.computeVertexNormals();
	return new t.Mesh(g, new t.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: true }));
}

/** Each island's name over the middle of its land, the same size on the screen however far. */
function names(t: T, atlas: AtlasView, chart: Chart): import("three").Group {
	const group = new t.Group(), mids = new Map<string, { x: number; z: number; n: number }>();
	for (const r of atlas.rooms) {
		const { px, py } = roomAt(chart, r);
		r.ground.forEach((row, y) => [...row].forEach((k, x) => {
			if (k === "~") return;
			const m = mids.get(r.island) ?? { x: 0, z: 0, n: 0 };
			m.x += px + x + 0.5; m.z += py + y + 0.5; m.n++; mids.set(r.island, m);
		}));
	}
	for (const [island, m] of mids) {
		const card = nameCard(t, tr(island), 0, false);
		card.position.set(m.x / m.n, 3.2, m.z / m.n);
		group.add(card);
	}
	return group;
}

export function VoyageView3D(props: VoyageProps) {
	const host = useRef<HTMLDivElement>(null);
	const latest = useRef(props);
	latest.current = props;
	// the scene's hook for the passengers on deck: set when the scene stands, called when they change
	const live = useRef<{ sync: () => void } | null>(null);
	const deckSig = props.deck.map((c) => `${c.charId}:${c.name}:${c.look ? JSON.stringify(c.look) : c.skin}:${outfitKey(c.worn)}`).join("|");
	useEffect(() => { live.current?.sync(); }, [deckSig, props.me]);

	useEffect(() => {
		let dead = false, frame = 0;
		let cleanup = () => {};
		void (async () => {
			try {
				const [t, { createAtmosphere }] = await Promise.all([import("three"), import("./atmosphere3d.ts")]);
				const el = host.current;
				if (dead || !el) return;
				// the ship's material (props3d.ts) takes the occlusion of the map's view: its uniforms are set up here as there
				installAo(t); installThrift(t);
				const { atlas, atlasState, tiles, liner } = latest.current;
				const chart = chartOf(atlas, liner);
				const renderer = new t.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
				renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
				renderer.outputColorSpace = t.SRGBColorSpace;
				renderer.toneMapping = t.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.55;
				el.querySelector(".map-canvas")?.replaceChildren(renderer.domElement);
				const canvas = renderer.domElement;
				canvas.style.touchAction = "none";

				const scene = new t.Scene(), fog = new t.FogExp2(0xb8c1c7, 0.006); scene.fog = fog;
				const camera = new t.PerspectiveCamera(42, 1, 0.1, 1200);
				const air = createAtmosphere(t, renderer, scene, fog);
				const hemi = steadyLight(new t.HemisphereLight(0xd9edff, 0x2a3a4a, 0.3)); scene.add(hemi);
				const sun = steadyLight(new t.DirectionalLight(0xfff1cf, 2.2)); scene.add(sun); scene.add(sun.target);

				// the sea over the whole chart and well beyond it, deep everywhere (no shore of its own: the islands rise through it)
				const water = waterMaterial(t, ["~"], () => true, 1);
				const sea = new t.Mesh(new t.PlaneGeometry(chart.w + 800, chart.h + 800), water);
				sea.rotation.x = -Math.PI / 2; sea.position.set(chart.w / 2, 0.06, chart.h / 2); scene.add(sea);
				const land = islands(t, atlas, chart, tiles, atlasState); scene.add(land);
				const cards = names(t, atlas, chart); scene.add(cards);
				// the ship, its bow to +x, its waterline at 0
				const ship = new t.Group(), hull = propMesh(t, linerGeometry(t, SHIP_LEN));
				// the ship's geometry and material are shared with the map's view (cached): never freed here
				hull.userData.keep = true; ship.add(hull); scene.add(ship);

				// held upright the view is narrow: the camera starts farther off, so the whole ship is in it
				// the cook and the board: their names are sized with the ship's (fit below)
				const aboard = crew(t); ship.add(aboard);

				const view = { turn: -Math.PI / 2 - 0.5, lift: 0.22, dist: Math.min(ZOOM.max, ZOOM.start / Math.min(1, (el.clientWidth || 1) / (el.clientHeight || 1))) };
				const ptrs = new Map<number, { x: number; y: number }>();
				let spread = 0;
				// a tap (one finger, hardly moved) on the cook or the board opens the galley or the board
				let tap: { x: number; y: number } | null = null;
				const ray = new t.Raycaster(); ray.camera = camera;
				const picked = (e: PointerEvent): "cook" | "board" | null => {
					const r = canvas.getBoundingClientRect();
					ray.setFromCamera(new t.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
					for (const hit of ray.intersectObject(aboard, true)) for (let o: import("three").Object3D | null = hit.object; o; o = o.parent) if (o.userData.pick) return o.userData.pick as "cook" | "board";
					return null;
				};
				const down = (e: PointerEvent) => { tap = ptrs.size === 0 ? { x: e.clientX, y: e.clientY } : null; canvas.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; spread = Math.hypot(a!.x - b!.x, a!.y - b!.y); } };
				const move = (e: PointerEvent) => {
					const was = ptrs.get(e.pointerId);
					if (!was) return;
					ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
					if (ptrs.size === 1) { view.turn += (e.clientX - was.x) * 0.006; view.lift = Math.min(1.2, Math.max(0.04, view.lift + (e.clientY - was.y) * 0.004)); }
					else if (ptrs.size === 2) { const [a, b] = [...ptrs.values()], now = Math.hypot(a!.x - b!.x, a!.y - b!.y); if (spread > 0 && now > 0) view.dist = Math.min(ZOOM.max, Math.max(ZOOM.min, view.dist * (spread / now))); spread = now; }
				};
				const up = (e: PointerEvent) => {
					ptrs.delete(e.pointerId); spread = 0;
					if (e.type === "pointerup" && tap && ptrs.size === 0 && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 8) { const what = picked(e); if (what) latest.current.onDeck?.(what); }
					tap = null;
				};
				const wheel = (e: WheelEvent) => { e.preventDefault(); view.dist = Math.min(ZOOM.max, Math.max(ZOOM.min, view.dist * Math.exp(Math.sign(e.deltaY) * 0.12))); };
				canvas.addEventListener("pointerdown", down); canvas.addEventListener("pointermove", move); canvas.addEventListener("pointerup", up); canvas.addEventListener("pointercancel", up);
				canvas.addEventListener("wheel", wheel, { passive: false });

				// the names keep a size in screen pixels (as MapView3D fitSprites): a sprite without size attenuation is measured in
				// parts of the view's height (and a figure's name on deck in its scaled group: divided by the scale again)
				const fit = (root: import("three").Object3D) => {
					const perPx = (2 * Math.tan((camera.fov * Math.PI) / 360)) / (el.clientHeight || 1);
					root.traverse((o) => { const px = o.userData.px as [number, number] | undefined; if (px) o.scale.set(px[0] * perPx, px[1] * perPx, 1); });
				};
				const resize = () => {
					const w = el.clientWidth || 1, h = el.clientHeight || 1; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
					fit(cards); fit(ship);
				};
				const watch = new ResizeObserver(resize); watch.observe(el); resize();

				let lightAt = -Infinity, hourFor = -1, pos = { x: chart.w / 2, z: chart.h / 2, heading: 0 };
				live.current = { sync: () => sync(t, ship, latest.current.deck, latest.current.me, fit) };
				live.current.sync();
				const tick = (ms: number) => {
					if (dead) return;
					const p = latest.current, worldMs = p.worldTime ? shownWorldMs(p.worldTime.v, p.worldTime.at, Date.now()) : 0;
					const on = shipOn(chart, p.liner, worldMs);
					// a way's points are cells: the ship sails over their middles, as the islands' columns stand on theirs
					if (on) pos = { x: on.x + 0.5, z: on.y + 0.5, heading: on.heading };
					const sec = ms / 1000;
					setWaterTime(sec);
					// on the swell: a slow roll and pitch, a little heave
					ship.position.set(pos.x, Math.sin(sec * 0.9) * 0.04, pos.z);
					ship.rotation.set(Math.sin(sec * 0.7) * 0.035, -pos.heading, Math.sin(sec * 0.5 + 1) * 0.02, "YXZ");
					// the camera stands off the ship and turns with its heading, so the view holds while the ship turns on its way
					const az = pos.heading + view.turn, cx = pos.x + Math.cos(az) * Math.cos(view.lift) * view.dist, cz = pos.z + Math.sin(az) * Math.cos(view.lift) * view.dist;
					camera.position.set(cx, 0.6 + Math.sin(view.lift) * view.dist, cz); camera.lookAt(pos.x, 0.6, pos.z);
					if (ms - lightAt > 1000) {
						lightAt = ms;
						const hour = p.worldTime ? calendar(worldMs).millisOfDay / WORLD_HOUR_MS : 13;
						if (Math.abs(hour - hourFor) > 0.02) {
							hourFor = hour;
							const from = shadowLightAt(hour), d = daylightAt(hour);
							sun.position.set(pos.x + from.dir[0] * 60, from.dir[1] * 60, pos.z + from.dir[2] * 60); sun.target.position.set(pos.x, 0, pos.z);
							sun.intensity = (from.body === "sun" ? 5 : 2.4) * from.strength;
							hemi.intensity = 0.12 + 0.9 * (1 - d);
							scene.environmentIntensity = 0.45; renderer.toneMappingExposure = 0.55 * (1 + 0.6 * (1 - d));
							air.update(hour, 0);
						}
					}
					renderer.render(scene, camera);
					frame = requestAnimationFrame(tick);
				};
				frame = requestAnimationFrame(tick);
				cleanup = () => {
					cancelAnimationFrame(frame); watch.disconnect();
					canvas.removeEventListener("pointerdown", down); canvas.removeEventListener("pointermove", move); canvas.removeEventListener("pointerup", up); canvas.removeEventListener("pointercancel", up); canvas.removeEventListener("wheel", wheel);
					air.dispose();
					scene.traverse((o) => { if (o.userData.keep) return; const m = o as import("three").Mesh; m.geometry?.dispose?.(); const mat = m.material as import("three").Material | import("three").Material[] | undefined; for (const x of Array.isArray(mat) ? mat : mat ? [mat] : []) { (x.userData.dispose as (() => void) | undefined)?.(); (x as import("three").MeshBasicMaterial).map?.dispose(); x.dispose(); } });
					renderer.dispose(); canvas.remove();
				};
			} catch (e) {
				if (!dead) latest.current.onFail(`3D konnte nicht gestartet werden (${(e as Error).message || "WebGL nicht verfügbar"}).`);
			}
		})();
		return () => { dead = true; live.current = null; cleanup(); };
	}, [props.atlas, props.liner]);

	return (
		<div className="map map-3d voyage" ref={host}>
			<div className="map-canvas" />
			{props.controls}
		</div>
	);
}
