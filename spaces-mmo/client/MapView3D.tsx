"use client";
// Optional Three.js view of the same authoritative 2D room as MapView. Heights, lighting and decoration are visual
// only; clicks are converted back to integer grid cells and every action still goes through a server command.
//
// The renderer, camera and render loop are made once; a room change swaps only the ground and its things. The camera looks
// at the middle of the room and stays there while the own figure is well inside the picture, so a step moves the figure and
// nothing else: no sliding ground, no rebuilt scene. When the figure walks towards the edge the view moves along with it
// (follow); a player who drags the view to look round keeps what he looks at until the figure walks again.
import { useEffect, useMemo, useRef, useState } from "react";
import type { AtlasState, AtlasView, CharView, ObjView } from "../shared/frames.ts";
import { AREA_KINDS } from "../shared/footprints.ts";
import { seatAt, turned, type Pose } from "../shared/seats.ts";
import { animateFigure, makeFigure, poseFigure, rideFigure, type Figure } from "./figure3d.ts";
import { lighthouseLamp, lighthouseTick, type LighthouseLamp } from "./lighthouse3d.ts";
import { ease, ROW_IN_MS, ROW_OUT_MS, rowboat, rowOars, rowPath, seatRower } from "./rowing3d.ts";
import { lookShare, sailboat, sailPlan, sailShare, sailState, sailTick, seatSailor, shorePath, type Sailboat, type SailMode } from "./sailing3d.ts";
import { onFpsParts, onFpsStart, sayFps } from "./fps.ts";
import type { MapRendererProps } from "./MapRenderer.tsx";
import { pinch } from "./pinch.ts";
import { tr } from "./i18n/index.ts";
import { buildingModel, greenhouseGlass, linerGeometry, sceneryModel } from "./buildings3d.ts";
import { outfitKey } from "./clothes2d.ts";
import { headsOut, isFerry } from "./exits.ts";
import { FLIERS, horseGeometry, sown, RIDE_LEGS, ROOTED, SWIMMERS, buildingGeometry, cropGeometry, fenceGeometry, fieldCropGeometry, fireGeometry, jettyGeometry, keeperGeometry, PLANT_VARIANTS, FRUIT_AT, TREE_SORT_MODELS, willowRods, placeLook, plantGeometry, prepareModelDetails, propMaterial, contactShadow, propMesh, merge, cached, plainMaterial, solidMesh, propShadow, propShadows, setNight, TINTED, ruinGeometry, signGeometry, siteGeometry, wildGeometry, type Part, type PlantModel } from "./props3d.ts";
import { railPoints, sleeperSpots, stepsAt } from "./trackShape.ts";
import { shadowSizeAt, closeBlur, fixedRatio, frameSummary, SHARP, sharpen, sharpness, type Sharpness } from "./closeup3d.ts";
import { Blooms, type BloomPlace } from "./bloom3d.ts";
import { POST } from "./post3d.ts";
import { AO, aoHider, createAoBaker, installAo, tuneAo } from "./ao3d.ts";
import { MOVING_LAYER, splitShadows, steadyLight } from "./shadow3d.ts";
import { installThrift } from "./thrift3d.ts";
import { setWaterTime, waterMaterial } from "./water3d.ts";
import { GROUND, groundLooks } from "./ground3d.ts";
import { START_VIEW } from "./viewPreferences.ts";
import { atModelLevel, updateModelDetails, type ModelLevel } from "./modelDetail3d.ts";
import { stableHash, tile3d } from "./terrain3d.ts";
import { ITEM_SIZE, itemGeometry } from "./items3d.ts";
import { soilGeometry, soilMaterial, SOIL_TOP } from "./soil3d.ts";
import { grass, grassTick, grassTufts, windForce } from "./grass3d.ts";
import { terraceMeshes, type TerraceLook } from "./terraces3d.ts";
import { cameraElevation, clampTilt, clampZoom, daylightAt, intoFrame, shadowLightAt, wheelView, ZOOM_MAX, ZOOM_MIN, ZOOM_STEP } from "./camera3d.ts";
import { calendar, shownWorldMs, WORLD_HOUR_MS } from "../shared/worldtime.ts";
import { fishItem, fishModel, type FishKind, pondFish, type PondFish } from "./fish3d.ts";
import { blockUnder, fishFor, fishSchool, islandBlock, nameCard, swimFish, type Fish, type SeaEdge } from "./block3d.ts";
import { loadDecorLooks, loadTileLooks, type TileLook } from "./tiles3d.ts";
import { cellEdge, toCell, toWorld } from "./cell3d.ts";
import { gridScale } from "../shared/rules.ts";
import { indexOf, walkGrid } from "../shared/grid.ts";
import { roadBeds } from "./road-beds.ts";
import { plantSpot } from "./bed-spots.ts";
import { isTouch } from "./useShell.ts";
import { showNow } from "./newyear.ts";
import { TAP, listenViewKeys, viewMotion, type ViewKey } from "./viewKeys.ts";
import { CREATURE_PX, liftLabels, nearestSeen, touchPick, touchTargets, type LabelBox } from "./touch.ts";

type T = typeof import("three");
type O3 = import("three").Object3D;
type Entry = { /** the horse it sits on (engine/commands/ride.ts) */ mount?: { horse: O3; legs: O3[] }; /** how it sits or lies on a seat (shared/seats.ts) */ pose?: Pose; /** how its seat is turned */ facing?: number; /** The fish of a pond. */ pond?: PondFish; /** An animal of the meadow: how it moves about its place. */ friend?: "flies" | "sits" | "stands" | "glows" | "swims"; obj: O3; target: import("three").Vector3; fig?: Figure; flame?: { light: import("three").PointLight; cone: O3 }; /** The own figure's lantern, lit in the dark. */ lantern?: { light: import("three").PointLight; glow: import("three").Mesh }; /** A lighthouse's lamp and its turning beams, lit in the dark. */ beam?: LighthouseLamp; kind?: string; progress?: number; sig?: string; /** The name on a figure. */ shown?: string; /** An animal's body, looked up once. */ body?: O3 | null; /** The look a figure was made for (the object sync saw). */ look?: CharView["look"] };
/** What a bed shows: rebuilt when its plants or weeds change. */
const bedSig = (o: ObjView) => (o.kind === "road" ? `${o.roadState}:${o.paved}:${(o.runs?.[0] ?? []).map((c) => `${c.x},${c.y}`).join(" ")}` : o.kind === "track" ? (o.runs ?? []).map((r) => r.map((c) => `${c.x},${c.y}`).join(" ")).join("|") : o.kind === "bed" ? `${o.weedy ? 1 : 0}${o.fenced ? "f" : ""}|${(o.plants ?? []).map((p) => `${p.x},${p.y},${p.stage},${p.color}`).join(";")}` : o.kind === "field" ? `${o.fieldStage}|${o.cropModel ?? ""}|${o.color ?? ""}${o.fenced ? "f" : ""}` : o.kind === "tree" ? `${o.treeStage}|${o.ripe ? 1 : 0}` : o.kind === "building" && (o.herd || o.keeper || o.fenced) ? `${o.herd ?? ""}${o.herdCount ?? ""}+${o.herdYoung ?? 0}|${o.keeper ?? ""}|${o.fenced ? "f" : ""}` : undefined);
type Scene3D = {
	/** The own figure's row from jetty to jetty (rowing3d.ts): what is asked for, and what is under way. */
	rowWant?: { kind: "out" | "in"; from: string; since: number; boat: "row" | "sail"; mode: SailMode } | null; rowKey?: string;
	/** a rowing boat with its oars, or a sailing boat (sailing3d.ts) and what heels in it, with the mode it sails in */
	row?: { group: O3; oars: import("three").Group[]; sail?: { boat: Sailboat; hull: O3; mode: SailMode }; fig: Figure; from: import("three").Vector3; to: import("three").Vector3; start: number; dur: number; kind: "out" | "in" } | null; rowHideUntil?: number;
	t: T;
	renderer: import("three").WebGLRenderer;
	post: ReturnType<typeof import("./post3d.ts").createPost>;
	/** the sky, its light on everything and the fog's colour (atmosphere3d.ts) */
	air: import("./atmosphere3d.ts").Atmosphere;
	/** when the shadow map was last drawn (ms) */
	shadowAt: number;
	/** the resolution as it follows the frame rate (sharpness) */
	sharp: Sharpness;
	/** a running measurement: per frame its time, its draw calls, and the JavaScript in it (moving things, drawing) */
	measurement: { at: number; times: number[]; calls: number[]; moves: number[]; draws: number[]; remaining: number; full0: number | null } | null;
	/** a room change under way (since when the new room is built) and how long the last one took to its first frame */
	roomChange?: { since: number; built: boolean } | null; roomMs?: number | null;
	/** a running measurement by parts (PARTS): which part is left out, since when, and the frames so far */
	parts: { step: number; at: number; times: number[]; draws: number[]; lines: string[]; base: number } | null;
	detailAt: number;
	/** the room's occlusion (ao3d.ts): the baker, what stays out of its heights, whether a bake is due and the last one's time */
	ao: ReturnType<typeof createAoBaker>;
	aoHide: (out: boolean) => void;
	/** the tufts of grass (grass3d.ts), a child of the plants; in the room's view hidden */
	grass?: O3 | null;
	aoDue: boolean;
	aoAt: number;
	/** the shadow map in a still part, kept, and the figures drawn on top (shadow3d.ts) */
	shadows: ReturnType<typeof splitShadows>;
	catalogue?: boolean;
	scene: import("three").Scene;
	camera: import("three").PerspectiveCamera;
	fog: import("three").FogExp2;
	/** the sun by day, the moon at night: its shadow map is fitted to the room (lightRoom), its place follows the clock */
	sun: import("three").DirectionalLight;
	/** a little light from all round on top of the sky's own (atmosphere3d.ts), so the night keeps its shapes */
	hemi: import("three").HemisphereLight;
	/** the daylight last applied (1 day, 0 night), the world hour and fog level it was set for, and when it was last worked out */
	light: number;
	lightFor: string;
	lightAt: number;
	/** the fish behind the room's sea sides (block3d.ts) */
	fish: Fish[];
	school: ReturnType<typeof fishSchool> | null;
	/** dev only: a world hour that overrides the clock for the light (probeHour) */
	hourProbe?: number | null;
	host: HTMLDivElement;
	canvas: HTMLCanvasElement;
	room: MapRendererProps["room"];
	world: MapRendererProps["world"];
	ground: import("three").Group | null;
	/** the other rooms of the island as blocks round this one, and what they were built for */
	island: import("three").Group | null;
	islandFor: string;
	/** the middle of the island and how far its blocks reach from it: the camera turns to it on the island level */
	islandMid: { x: number; z: number; reach: number };
	/** whether the names of figures and things show (not on the island level) */
	named: boolean;
	/** the speech bubbles over figures: who, the sprite, when it goes */
	bubbles: Map<string, { sprite: import("three").Sprite; until: number; key: string }>;
	/** the plants on the ground (built again when a building, site, ruin or bed comes onto them or goes), their pictures,
	 *  and the covered cells they were built for */
	plants: import("three").Group | null;
	plantLooks: Map<string, import("three").Texture>;
	plantsFor: string;
	/** the objects sync last saw: what only they decide is worked out again when they change, not at every step of a figure */
	objsFor: Map<string, ObjView> | null;
	chars: Map<string, Entry>;
	objs: Map<string, Entry>;
	angle: number;
	zoom: number;
	tilt: number;
	/** cells under a field, bed or building: they stand at its top (the highest ground it covers), not their own */
	raised: Map<string, number>;
	/** how far the player dragged the view from the middle of the room, on the ground (world x and z) */
	panX: number;
	panZ: number;
	/** the own figure walked and the view is to keep it in the picture (follow); `held`: the player moves the view just now */
	follow?: boolean; held?: boolean;
	/** the distance of the camera to the middle of the room, and the fog level: together they give the fog's density */
	dist: number;
	/** Unlit point lights that keep their number (padLights). */
	spares: import("three").PointLight[];
	level: number;
	size: { w: number; h: number };
	/** the marked end of a walk (MapRendererProps goal): a cell's square on its ground */
	goalMark?: import("three").Mesh | null;
	frame: number;
	resize: ResizeObserver;
};

const LONG_PRESS_MS = 500;
const DRAG_PX = 12;
const clamp = (n: number, a: number, b: number) => Math.max(a, Math.min(b, n));

export function MapView3D(props: MapRendererProps) {
	const host = useRef<HTMLDivElement>(null);
	const state = useRef<Scene3D | null>(null);
	const latest = useRef(props);
	latest.current = props;
	const [ready, setReady] = useState(false);
	// what the mouse and fingers do to the view: the wheel and a pinch zoom, dragging turns (the pointer code reads these through a ref)
	const view = useRef({ zoomBy: (_f: number) => {}, turned: (_a: number) => {}, tiltBy: (_d: number) => {} });
	const [angle, setAngle] = useState(() => stored("mmo.3d.angle", START_VIEW.angle));
	const [zoom, setZoom] = useState(() => clampZoom(stored("mmo.3d.zoom", START_VIEW.zoom)));
	const [tilt, setTilt] = useState(() => clampTilt(stored("mmo.3d.tilt", START_VIEW.tilt)));
	view.current = { zoomBy: (f) => setZoom((z) => clampZoom(z * f)), turned: (a) => setAngle(a), tiltBy: (d) => setTilt((v) => clampTilt(v + d)) };
	const previousReset = useRef(props.viewReset);
	useEffect(() => {
		if (previousReset.current === props.viewReset) return;
		previousReset.current = props.viewReset;
		setAngle(START_VIEW.angle); setZoom(START_VIEW.zoom); setTilt(START_VIEW.tilt);
		const s = state.current;
		if (s) { s.angle = START_VIEW.angle; s.zoom = START_VIEW.zoom; s.tilt = START_VIEW.tilt; s.panX = s.panZ = 0; positionCamera(s); }
	}, [props.viewReset]);
	// the keys of the view: while one is held the camera moves every frame, and where it came to rest is the view then
	useEffect(() => {
		let frame = 0, before = 0, held: ReadonlySet<ViewKey> = new Set();
		const move = (s: Scene3D, dt: number) => {
			const m = viewMotion(held, dt);
			s.zoom = clampZoom(s.zoom * m.zoom); s.angle += m.turn; s.tilt = clampTilt(s.tilt + m.tilt); positionCamera(s);
		};
		const keep = () => { const s = state.current; if (s) { setAngle(s.angle); setZoom(s.zoom); setTilt(s.tilt); } };
		const step = (now: number) => {
			const s = state.current;
			if (s) move(s, Math.min(0.05, Math.max(0, now - before) / 1000));
			before = now; frame = requestAnimationFrame(step);
		};
		const off = listenViewKeys(true, (k, keys, repeat) => {
			const s = state.current;
			if (repeat || !s) return;
			if (k === "reset") { s.angle = START_VIEW.angle; s.zoom = START_VIEW.zoom; s.tilt = START_VIEW.tilt; s.panX = s.panZ = 0; positionCamera(s); keep(); return; }
			held = new Set([k]); move(s, TAP); held = keys;
			if (!frame) { before = performance.now(); frame = requestAnimationFrame(step); }
		}, () => { cancelAnimationFrame(frame); frame = 0; keep(); });
		return () => { off(); cancelAnimationFrame(frame); };
	}, []);

	// the top bar's "FPS" button: 2 seconds of warm-up, then 30 seconds of frames (client/fps.ts)
	useEffect(() => onFpsStart(() => {
		const s = state.current;
		if (!s || s.measurement) return;
		s.measurement = { at: performance.now(), times: [], calls: [], moves: [], draws: [], remaining: 32, full0: null };
		sayFps({ running: true, remaining: 32 });
	}), []);

	useEffect(() => onFpsParts(() => {
		const s = state.current;
		if (!s || s.measurement || s.parts) return;
		s.parts = { step: 0, at: performance.now(), times: [], draws: [], lines: [], base: 0 };
		PARTS[0]!.leave(s, true);
		sayFps({ running: true, remaining: Math.ceil(PARTS.length * (PART_SETTLE_MS + PART_MS) / 1000) });
	}), []);

	// once: the renderer, the lights, the camera and the loop
	useEffect(() => {
		let dead = false;
		const visibility = () => { if (document.hidden && state.current?.measurement) { state.current.measurement = null; sayFps({ running: false, fps: null, note: "Messung abgebrochen: Tab war im Hintergrund." }); } };
		document.addEventListener("visibilitychange", visibility);
		void (async () => {
			try {
				const [t, { createPost }, { createAtmosphere }] = await Promise.all([import("three"), import("./post3d.ts"), import("./atmosphere3d.ts")]);
				if (dead || !host.current) return;
				installAo(t); installThrift(t); // before any material is drawn
				const renderer = new t.WebGLRenderer({ antialias: false, powerPreference: "high-performance" }); // the picture is smoothed in post3d.ts's own target
				renderer.setPixelRatio(fullRatio());
				renderer.outputColorSpace = t.SRGBColorSpace;
				// the filmic tone curve (v3): the sun may be brighter than white without burning out (post3d.ts applies it)
				renderer.toneMapping = t.ACESFilmicToneMapping; renderer.toneMappingExposure = LIGHT.exposure;
				renderer.setClearColor(0x10171c, 1);
				programs = { renderer, held: new Set() };
				host.current.querySelector(".map-canvas")?.replaceChildren(renderer.domElement);

				const scene = new t.Scene();
				const fog = new t.FogExp2(0xb8c1c7, 0); scene.fog = fog;
				const camera = new t.PerspectiveCamera(38, 1, 0.1, 160); camera.layers.enable(1); camera.layers.enable(MOVING_LAYER);
				const post = createPost(renderer, scene, camera), air = createAtmosphere(t, renderer, scene, fog); renderer.info.autoReset = false;
				const hemi = steadyLight(new t.HemisphereLight(0xd9edff, 0x3a4a2a, 0.2)); scene.add(hemi);
				const sun = steadyLight(new t.DirectionalLight(0xfff1cf, 2.2));
				sun.position.set(-6, 12, 8); scene.add(sun); scene.add(sun.target);
				// the sun casts shadows (v2): one map fitted to the room (lightRoom)
				renderer.shadowMap.enabled = true; renderer.shadowMap.type = t.PCFShadowMap;
				sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.025; sun.shadow.radius = SHADOW_SOFT;

				const s: Scene3D = { t, renderer, post, measurement: null, parts: null, detailAt: -Infinity, ao: createAoBaker(t, renderer), aoHide: () => {}, aoDue: false, aoAt: -Infinity, shadows: splitShadows(t, renderer, sun), shadowAt: -Infinity, sharp: sharpness(), scene, camera, fog, sun, hemi, air, light: 1, lightFor: "", lightAt: 0, fish: [], school: null, host: host.current, canvas: renderer.domElement, room: props.room, world: props.world, ground: null, island: null, islandFor: "", islandMid: { x: 0, z: 0, reach: 0 }, named: true, bubbles: new Map(), plants: null, plantLooks: new Map(), plantsFor: "-", objsFor: null, chars: new Map(), objs: new Map(), angle: stored("mmo.3d.angle", START_VIEW.angle), zoom: clampZoom(stored("mmo.3d.zoom", START_VIEW.zoom)), tilt: clampTilt(stored("mmo.3d.tilt", START_VIEW.tilt)), raised: new Map(), panX: 0, panZ: 0, dist: 30, level: 0, size: { w: 0, h: 0 }, frame: 0, resize: null as unknown as ResizeObserver, spares: spareLights(t, scene) };
				// figures and the island's other rooms stay out of the room's heights
				s.aoHide = aoHider(scene, () => [s.island, s.goalMark ?? null, s.grass ?? null, ...[...s.chars.values()].map((e) => e.obj)]);
				s.resize = new ResizeObserver(() => resize(s));
				s.resize.observe(host.current);
				pointer(s, latest, view);
				state.current = s;
				resize(s);

				let before = performance.now();
				const frame = (now: number) => {
					if (dead) return;
					const elapsed = now - before, dt = Math.min(0.05, elapsed / 1000); before = now;
					if (document.hidden) {
						if (s.measurement) { s.measurement = null; sayFps({ running: false, fps: null, note: "Messung abgebrochen: Tab war im Hintergrund." }); }
						s.frame = requestAnimationFrame(frame); return;
					}
					// the nature book lies over the whole map (book/NatureBook.tsx): nothing to draw under it
					if (document.body.dataset.covered) { s.frame = requestAnimationFrame(frame); return; }
					// the resolution holds still while the parts are measured: they are compared with one another
					// with a fixed ratio (?ratio=, measuring mode) the resolution never follows the frames
					if (!s.parts && FIXED_RATIO === null && sharpen(s.sharp, elapsed, now)) setRatio(s);
					s.renderer.info.reset();
					const began = s.measurement || s.parts ? performance.now() : 0;
					const rowing = rowTick(s, now, latest.current), moved = step(s, dt, now / 1000, latest.current.me) || rowing;
					if (s.follow && !s.row) follow(s, dt, latest.current);
					bubbleTick(s);
					if (s.grass) grassTick(s.grass, s.zoom, now / 1000, dt, windForce(latest.current.wind));
					if (s.named) liftNames(s, latest.current.me);
					// on the island level the fish are too small to see: neither moved nor drawn
					if (s.school) { s.school.group.visible = s.zoom > 0.3; if (s.school.group.visible) { swimFish(s.fish, now / 1000); s.school.draw(); } }
					if (now - s.lightAt > 500) { s.lightAt = now; daylight(s, latest.current.worldTime ?? null); }
					if (now - s.detailAt >= 150) { updateModelDetails(t, s.scene, s.camera, s.zoom); (s.plants?.userData.blooms as Blooms | undefined)?.place(s.camera, s.size.h / (2 * Math.tan((s.camera.fov * Math.PI) / 360))); s.detailAt = now; }
					// the occlusion anew when the room's things or plants changed, at most once a second
					if (s.aoDue && s.ground && now - s.aoAt >= 1000) { s.aoDue = false; s.aoAt = now; const { W, H } = extent(s.room); s.ao.bake(s.scene, { x0: -W / 2, z0: -H / 2, w: W, d: H }, s.aoHide); }
					// the shadow map only when a caster moved; what stands still is drawn into it once a second (a model's
					// level of detail, a thing moving slowly), at once when the sun moved (daylight) or the things changed
					// (sync), and between those only the figures are drawn anew, over the kept still part (shadow3d.ts)
					const still = now - s.shadowAt >= SHADOW_EVERY_MS;
					if (still) { s.shadowAt = now; s.shadows.redrawStill(); }
					const shadows = moved || still;
					const drawing = s.measurement || s.parts ? performance.now() : 0;
					padLights(s);
					s.post.render(closeBlur(s.zoom), shadows);
					if (s.parts) measureParts(s, elapsed, now, performance.now() - drawing);
					// a room change ends with the first frame drawn of the new room
					if (s.roomChange?.built) { s.roomMs = performance.now() - s.roomChange.since; s.roomChange = null; }
					if (s.measurement) {
						const m = s.measurement, seconds = Math.max(0, 32 - Math.floor((now - m.at) / 1000));
						if (seconds !== m.remaining) { m.remaining = seconds; sayFps({ running: true, remaining: seconds }); }
						if (now - m.at >= 2000) { m.full0 ??= s.shadows.fullDraws(); m.times.push(elapsed); m.calls.push(renderer.info.render.calls); m.moves.push(drawing - began); m.draws.push(performance.now() - drawing); }
						if (now - m.at >= 32000) {
							const sum = frameSummary(m.times, m.calls, renderer.info.render.triangles, renderer.info.memory.geometries), fulls = s.shadows.fullDraws() - (m.full0 ?? 0);
							const mean = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0), size = renderer.getDrawingBufferSize(new t.Vector2());
							// what tells a slow graphics card from slow JavaScript: the time inside the frame's own code against the frame's
							// whole time (the rest is the card and the browser), the work handed over, and how far the resolution gave way
							sayFps({ running: false, fps: sum.fps, detail: [
								`${sum.fps.toFixed(1)} FPS · Frame ${sum.p50Ms.toFixed(0)} ms (95 %: ${sum.p95Ms.toFixed(0)} ms)`,
								`JavaScript: bewegen ${mean(m.moves).toFixed(1)} ms, zeichnen ${mean(m.draws).toFixed(1)} ms`,
								`${Math.round(sum.drawCalls)} Draw-Calls · ${Math.round(sum.triangles / 1000)} Tsd. Dreiecke · Zoom ${s.zoom.toFixed(2)}`,
								`Bild ${size.x}×${size.y} px · Schärfe ${Math.round(s.sharp.scale * 100)} % · Gerät ${deviceRatio().toFixed(2)}×${FIXED_RATIO !== null ? ` · Pixelrate fest ${FIXED_RATIO}×` : ""}`,
								`Frame 99 %: ${sum.p99Ms.toFixed(0)} ms · Schatten ganz gezeichnet: ${fulls} (${(fulls / 30).toFixed(1)}/s)${s.roomMs != null ? ` · letzter Raumwechsel ${Math.round(s.roomMs)} ms` : ""}`,
							] });
							// the same as one line for the protocol (docs/messprotokoll-fall5.en.md), on the console of a remote debugger
							console.info(`[fps] ${JSON.stringify({ room: s.room.roomId, zoom: +s.zoom.toFixed(2), fps: +sum.fps.toFixed(1), p50Ms: +sum.p50Ms.toFixed(1), p95Ms: +sum.p95Ms.toFixed(1), p99Ms: +sum.p99Ms.toFixed(1), drawCalls: Math.round(sum.drawCalls), triangles: sum.triangles, fullShadows: fulls, pixels: `${size.x}x${size.y}`, sharpness: s.sharp.scale, fixedRatio: FIXED_RATIO, roomMs: s.roomMs ?? null })}`);
							s.measurement = null;
						}
					}
					s.frame = requestAnimationFrame(frame);
				};
				s.frame = requestAnimationFrame(frame);
				setReady(true);
			} catch (e) {
				if (!dead) latest.current.onFail(`3D konnte nicht gestartet werden (${(e as Error).message || "WebGL nicht verfügbar"}).`);
			}
		})();
		return () => {
			dead = true; document.removeEventListener("visibilitychange", visibility);
			const s = state.current;
			if (!s) return;
			if (s.measurement) { s.measurement = null; sayFps({ running: false, fps: null, note: "Messung abgebrochen: 3D-Ansicht wurde neu gestartet." }); }
			cancelAnimationFrame(s.frame); s.resize.disconnect(); unpointer(s); programs = null; s.post.dispose(); s.ao.dispose(); s.shadows.dispose(); s.air.dispose(); dispose(s.scene); s.renderer.dispose(); s.canvas.remove(); state.current = null;
		};
	}, []);

	// per room: the ground and the things on it; the renderer and the camera stay
	useEffect(() => {
		const s = state.current;
		if (!ready || !s) return;
		let dead = false;
		if (s.room.roomId !== props.room.roomId) { s.panX = 0; s.panZ = 0; s.roomChange = { since: performance.now(), built: false }; }
		s.room = props.room; s.world = props.world;
		for (const m of [s.chars, s.objs]) for (const id of [...m.keys()]) remove(s, m, id);
		// the old ground and its plants go at once: until the new ground stands, sync puts nothing on the old one
		if (s.ground) { s.scene.remove(s.ground); dispose(s.ground); s.ground = null; s.school = null; s.fish = []; }
		if (s.plants) { s.scene.remove(s.plants); dispose(s.plants); s.plants = null; s.grass = null; }
		s.plantsFor = "-"; s.objsFor = null; s.ao.clear(); s.aoAt = -Infinity;
		void (async () => {
			let looks = new Map<string, TileLook>(), plants = new Map<string, import("three").Texture>();
			// the tile art only for a kind of land without a photographed ground (ground3d.ts); the water is water3d.ts's
			const art = props.room.ground.some((row) => [...row].some((key) => !GROUND[key] && !tile3d(key, !!props.world.tiles[key]?.walk).water));
			if (art) try { looks = await loadTileLooks(s.t, props.world, s.renderer.capabilities.getMaxAnisotropy()); } catch { /* flat colours */ }
			try { plants = await loadDecorLooks(s.t, props.world); } catch { /* a bare room */ }
			if (dead || state.current !== s) return;
			if (s.ground) { s.scene.remove(s.ground); dispose(s.ground); }
			s.ground = buildTerrain(s, looks);
			shade(s.ground, true);
			s.scene.add(s.ground);
			lightRoom(s);
			s.plantLooks = plants; s.plantsFor = "-"; // sync builds the plants
			sync(s, latest.current.chars, latest.current.objs, latest.current.me, true);
			s.aoDue = true;
			resize(s);
			if (!s.row && !s.rowWant) follow(s, Infinity, latest.current); // one comes in at the edge of a room
			if (s.roomChange) s.roomChange.built = true;
		})();
		return () => { dead = true; };
	}, [ready, props.room, props.world]);

	useEffect(() => { if (state.current) sync(state.current, props.chars, props.objs, props.me, false); }, [props.chars, props.objs, props.me]);
	// the own row (App: rowing): out of the place it starts from while the page holds that place, in at the new one
	useEffect(() => {
		const s = state.current, r = props.rowing;
		if (!s || !ready || !r) return;
		const kind = r.out ? "out" : "in", key = `${r.at}:${kind}`;
		if (s.rowKey === key || (kind === "in" && Date.now() - r.at > 25_000)) return;
		s.rowKey = key; s.rowWant = { kind, from: r.from, since: performance.now(), boat: r.boat ?? "row", mode: r.mode ?? "arbeit" };
	}, [ready, props.rowing]);
	useEffect(() => { if (state.current) applyFog(state.current, props.fog); }, [props.fog, ready]);
	// the marked end of a walk (App: walkGoal), as in 2D: the cell a tap chose, shown before the figure gets there
	useEffect(() => {
		const s = state.current;
		if (!s || !ready) return;
		if (!s.goalMark) {
			const mark = new s.t.Mesh(new s.t.PlaneGeometry(1, 1), new s.t.MeshBasicMaterial({ color: 0xaed83c, transparent: true, opacity: 0.45, depthWrite: false }));
			mark.rotation.x = -Math.PI / 2; mark.renderOrder = 4; mark.userData.unshaded = true; s.goalMark = mark; s.scene.add(mark);
		}
		const g = props.goal;
		s.goalMark.visible = !!g && !!s.ground;
		if (g) { s.goalMark.position.copy(at(s, g.x, g.y, 0.03)); s.goalMark.scale.setScalar(cellEdge() * 0.85); }
	}, [props.goal, ready, props.room]);
	// what was said: a bubble over the speaker for a few seconds, shown up close (zoom ≥ 1.6)
	useEffect(() => { if (state.current && ready) speak(state.current, props.said ?? []); }, [props.said, props.chars, ready]);
	// the island round the room: rebuilt when the room, the map, the fog or the people on it change
	// (the blocks only for the room, the map and the fog; the people only redraw the name cards, which is cheap)
	const fogOf = props.atlasState?.fog, peopleOf = props.atlasState?.people, roomsOf = props.atlas?.rooms.length, roomId = props.room.roomId;
	const islandKey = useMemo(() => (roomsOf !== undefined && fogOf ? `${roomId}|${roomsOf}|${JSON.stringify(fogOf)}` : ""), [roomId, roomsOf, fogOf]);
	const cardsKey = useMemo(() => (peopleOf ? `${islandKey}|${JSON.stringify(peopleOf)}` : ""), [islandKey, peopleOf]);
	useEffect(() => {
		const s = state.current;
		if (!ready || !s || s.islandFor === islandKey) return;
		if (s.island) { s.scene.remove(s.island); dispose(s.island); s.island = null; }
		s.islandFor = islandKey;
		if (!props.atlas || !props.atlasState) return;
		s.island = buildIsland(s, props.atlas, props.atlasState);
		shade(s.island, true); s.scene.add(s.island); positionCamera(s);
	}, [ready, islandKey]);
	useEffect(() => {
		const s = state.current;
		if (ready && s?.island && props.atlas && props.atlasState) { islandCards(s, props.atlas, props.atlasState); positionCamera(s); }
	}, [ready, cardsKey]);
	// the view is written down when it has rested for a moment (three synchronous writes at every step of a zoom or a
	// turn held the frame up), and when the map goes
	const resting = useRef({ angle, zoom, tilt, due: false });
	const keep = () => { const v = resting.current; if (!v.due) return; v.due = false; store("mmo.3d.angle", v.angle); store("mmo.3d.zoom", v.zoom); store("mmo.3d.tilt", v.tilt); };
	useEffect(() => {
		const v = resting.current;
		if (v.angle !== angle || v.zoom !== zoom || v.tilt !== tilt) { v.angle = angle; v.zoom = zoom; v.tilt = tilt; v.due = true; }
		if (state.current) { state.current.angle = angle; state.current.zoom = zoom; state.current.tilt = tilt; positionCamera(state.current); }
		const timer = setTimeout(keep, 300);
		return () => clearTimeout(timer);
	}, [angle, zoom, tilt, ready]);
	useEffect(() => keep, []);
	// where the camera stands, for the arrows (they follow the view)
	const onTurn = props.onTurn;
	useEffect(() => { onTurn?.(angle); }, [angle, onTurn]);

	return (
		<div className="map map-3d" ref={host}>
			<div className="map-canvas" />
			{/* close up the edges darken and the fog becomes a vignette (v2, close level) */}
			<div className="map-3d-vignette" aria-hidden="true" style={{ opacity: clamp((zoom - 1) / 2.5, 0, 0.85) }} />
			<div className="map-zoom map-3d-controls" role="group" aria-label="3D-Ansicht">
				<button onClick={() => setAngle((a) => a - Math.PI / 4)} aria-label="Karte links drehen" title="Alt + ←">↶</button>
				<button onClick={() => setAngle((a) => a + Math.PI / 4)} aria-label="Karte rechts drehen" title="Alt + →">↷</button>
				<button onClick={() => setZoom((z) => clampZoom(z * ZOOM_STEP))} disabled={zoom >= ZOOM_MAX} aria-label="Vergrößern" title="+">+</button>
				<button onClick={() => setZoom((z) => clampZoom(z / ZOOM_STEP))} disabled={zoom <= ZOOM_MIN} aria-label="Verkleinern" title="−">−</button>
			</div>
			{props.controls}
			<span className="map-mode-label">3D · Darstellung, Spielregeln bleiben 2D</span>
		</div>
	);
}

const dims = (room: MapRendererProps["room"]) => ({ w: room.ground[0]?.length ?? 0, h: room.ground.length });
/** The room's extent in world units (cell3d.ts): its cells times a cell's edge `e`. */
const extent = (room: MapRendererProps["room"]) => { const { w, h } = dims(room), e = cellEdge(); return { W: w * e, H: h * e, e }; };

/** The ground (terraces3d.ts): the land as rounded terraces, one mesh per kind with the tile art on top and over its
 *  rounded edge, earth on its wall; the water as one surface under the whole room, so the rounded corners at the coast
 *  show water. The plants stand on it as pictures that face the camera (flat ones smaller). */
function buildTerrain(s: Scene3D, looks: Map<string, TileLook>): import("three").Group {
	const { t, room, world } = s, { w, h } = dims(room);
	const group = new t.Group(); group.userData.owned = true;
	const kind = (key: string) => tile3d(key, !!world.tiles[key]?.walk);
	// made when first needed: what is made here and never put on a mesh would stay on the graphics card for good
	let earth: import("three").MeshStandardMaterial | null = null;
	// photographed surfaces where the kind has one (ground3d.ts), else the tile art as before
	const pbr = groundLooks(t, room.ground, (key) => kind(key).water, s.renderer.capabilities.getMaxAnisotropy());
	const lookOf = (key: string): TerraceLook => {
		const visual = kind(key), look = looks.get(key), real = pbr(key, visual.color);
		if (real) return real;
		const top = new t.MeshStandardMaterial({ color: look ? 0xffffff : visual.color, map: look?.frames[0] ?? null, roughness: 0.95 });
		// the rounded edge carries the tile art on, a little darker as it turns away from the sky
		const flank = new t.MeshStandardMaterial({ color: look ? 0xd4d4d4 : new t.Color(visual.color).multiplyScalar(0.85), map: look?.frames[0] ?? null, roughness: 0.95 });
		return { top, flank, wall: earth ??= new t.MeshStandardMaterial({ color: 0x6b5236, roughness: 1 }) };
	};
	for (const mesh of terraceMeshes(t, room.ground, kind, lookOf)) group.add(mesh);
	// the water: the room's commonest water kind as one surface under everything, any other one in its cells as before
	const wet = new Map<string, Array<{ x: number; y: number }>>();
	for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const k = room.ground[y]![x]!; if (kind(k).water) { const a = wet.get(k) ?? []; a.push({ x, y }); wet.set(k, a); } }
	const main = [...wet].sort((a, b) => b[1].length - a[1].length)[0]?.[0];
	// the surface (water3d.ts): one material for all the room's water, whatever its kind
	let top: import("three").MeshStandardMaterial | null = null;
	const waterMaterials = (key: string) => {
		const visual = kind(key);
		const side = new t.MeshStandardMaterial({ color: new t.Color(visual.color).multiplyScalar(0.6), roughness: 1 });
		top ??= waterMaterial(t, room.ground, (key) => kind(key).water);
		return [side, side, top, side, side, side];
	};
	const { W, H, e } = extent(room);
	if (main) {
		const height = kind(main).height, box = new t.BoxGeometry(W - 0.004, height, H - 0.004);
		// the top face's uvs in world units, so the tile art repeats once a world unit
		const uv = box.getAttribute("uv") as import("three").BufferAttribute;
		for (let i = 8; i < 12; i++) uv.setXY(i, uv.getX(i) * W, uv.getY(i) * H);
		const sea = new t.Mesh(box, waterMaterials(main)); sea.position.y = height / 2; sea.userData.pick = true; sea.userData.water = true; group.add(sea);
	}
	let geometry: import("three").BoxGeometry | null = null;
	for (const [key, cells] of wet) {
		if (key === main) continue;
		const mesh = new t.InstancedMesh(geometry ??= new t.BoxGeometry(1, 1, 1), waterMaterials(key), cells.length), matrix = new t.Matrix4();
		cells.forEach((c, i) => { const height = surface(room, world, c.x, c.y); matrix.compose(new t.Vector3(toWorld(c.x, w, e), height / 2, toWorld(c.y, h, e)), new t.Quaternion(), new t.Vector3(e, Math.max(0.04, height), e)); mesh.setMatrixAt(i, matrix); });
		mesh.instanceMatrix.needsUpdate = true; mesh.computeBoundingSphere(); mesh.userData.pick = true; mesh.userData.water = true; group.add(mesh);
	}
	// the room as a diorama block: strata and sea under the tiles, its shadow on the void (block3d.ts)
	const block = blockUnder(t, room.ground, world.tiles);
	block.userData.block = true;
	s.fish = fishFor(block.userData.seaEdges as SeaEdge[], W, H, stableHash(room.roomId));
	s.school = s.fish.length ? fishSchool(t, s.fish) : null;
	if (s.school) { block.add(s.school.group); swimFish(s.fish, 0); s.school.draw(); }
	// under the ground and the water nothing takes the room's occlusion: its heights lie over all of it (ao3d.ts)
	const noAo = (o: import("three").Object3D) => { const m = (o as import("three").Mesh).material; if (m) for (const x of Array.isArray(m) ? m : [m]) x.userData.noAo = true; };
	block.traverse(noAo);
	for (const o of group.children) if (o.userData.water) noAo(o);
	group.add(block);
	return group;
}

/** The plants of the room, never on a cell a building, site, ruin or bed covers: trees and bushes as models, flowers and
 *  herbs as pictures that face the camera (flat ones smaller). */
/** The wild flowers the 3D map adds on free grass: their forms (props3d.ts) and colours. */
const WILD_SORTS = ["flower", "flower", "rose", "mist"] as const;
/** The small plants of the ground, and a flower's colour where the world names none (plantGeometry's own). */
const SMALL_PLANTS = new Set<string>(["flower", "herb", "grass", "fern"]), FLOWER_COLOUR = 0xf4f0e6;
/** The decor that stands upright with a crown, and how near to one (world units) no plant of the page's own grows. */
const UPRIGHT = new Set<string>(["tree", "conifer", "bush", "berrybush"]), CLEARANCE = 0.75;
const BLOOM = [0xe8443a, 0xf08a24, 0xf2d23a, 0xf4f0e6, 0xe86aa8, 0xb04ad0, 0x5a6ee8, 0x4ab0e8, 0xd8344a, 0xffb0c8, 0x9a3ad0, 0xffe680];

function buildPlants(s: Scene3D, covered: Set<string>, free: Set<string>): import("three").Group {
	const { t, room, world } = s, { w, h } = dims(room), plants = s.plantLooks, e = cellEdge(), g = gridScale();
	const group = new t.Group(); group.userData.owned = true;
	const materials = new Map<string, import("three").SpriteMaterial>();
	const wx = (x: number) => toWorld(x, w, e), wz = (y: number) => toWorld(y, h, e);
	// trees and bushes as models (props3d.ts), one instanced mesh per shape; turn and size come from the cell
	// A mesh covers a patch of 4×4 cells, not the room: the close level of detail is set per mesh by its distance and a
	// budget of triangles (modelDetail3d.ts), so only the trees and bushes near the camera get their fine leaves. The small
	// plants have a mesh a level of detail for the whole room (bloom3d.ts), and flowers of every colour are in one mesh,
	// the blossom's colour being the instance's (props3d.ts, TINTED).
	const models = new Map<string, Array<{ x: number; y: number; turn: number; size: number; colour?: number }>>();
	for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
		const key = room.decor?.[y]?.[x] ?? " ", d = world.decor?.[key];
		if (!d?.model || covered.has(`${x},${y}`)) continue;
		// the patches cover the same ground at every scale (cells of scale 1)
		const look = placeLook(`${room.roomId}:${x}:${y}`), flower = d.model === "flower", patch = 4 * g;
		const at = `${d.model}:${look.variant}:${flower ? "" : d.tint ?? ""}:${Math.floor(x / patch)},${Math.floor(y / patch)}`;
		const list = models.get(at) ?? []; list.push({ x, y, turn: look.turn, size: look.size, ...(flower ? { colour: d.tint ?? FLOWER_COLOUR } : {}) }); models.set(at, list);
	}
	// v3: on free grass flowers of every sort and colour, on the beach palms; only for the eye (the world's decor, which
	// the game counts, stays as it is), placed by the cell so that everyone sees the same
	const extra = new Map<string, Array<{ x: number; y: number; turn: number; size: number; dx: number; dz: number; colour?: number }>>();
	const add = (key: string, c: { x: number; y: number; turn: number; size: number; dx: number; dz: number; colour?: number }) => { const l = extra.get(key) ?? []; l.push(c); extra.set(key, l); };
	// the soft shadows under trees, bushes and palms: one instanced mesh for the room
	const shadows: Array<{ x: number; y: number; z: number; size: number }> = [];
	const shadow = (c: { x: number; y: number }, size: number) => shadows.push({ x: wx(c.x), y: surface(room, world, c.x, c.y) + 0.012, z: wz(c.y), size });
	// the plants the page adds stay out of an upright plant's crown: no cell nearer to one than CLEARANCE (at scale 1 every
	// other cell is farther, so nothing changes there)
	const crowned = new Set<string>(), reach = Math.ceil(CLEARANCE / e);
	for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
		const d = world.decor?.[room.decor?.[y]?.[x] ?? " "];
		if (!d?.model || !(UPRIGHT.has(d.model) || TREE_SORT_MODELS.has(d.model))) continue;
		for (let dy = -reach; dy <= reach; dy++) for (let dx = -reach; dx <= reach; dx++) if ((dx || dy) && Math.hypot(dx, dy) * e < CLEARANCE) crowned.add(`${x + dx},${y + dy}`);
	}
	// a quarter as likely per cell at scale 2 (a cell is a quarter of the ground), the thresholds whole: 28 in 100 and 7
	// in 100 at scale 1, 28 in 400 and 7 in 400 at scale 2
	const odds = 100 * g * g;
	for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
		const ground = room.ground[y]?.[x], decor = room.decor?.[y]?.[x] ?? " ";
		if ((decor !== " " && world.decor?.[decor]) || covered.has(`${x},${y}`) || crowned.has(`${x},${y}`)) continue;
		const roll = stableHash(`${room.roomId}:${x}:${y}:bloom`);
		if (ground === "," && roll % odds < 28) {
			for (let k = 0; k < 1 + ((roll >>> 8) % 2); k++) {
				const r = stableHash(`${room.roomId}:${x}:${y}:${k}`), sort = WILD_SORTS[(r >>> 4) % WILD_SORTS.length]!, colour = BLOOM[(r >>> 9) % BLOOM.length]!;
				// one mesh per sort and shape: the blossom's colour is the instance's (props3d.ts, TINTED)
				add(`${sort}:${(r >>> 14) % PLANT_VARIANTS}`, { x, y, turn: ((r >>> 17) % 628) / 100, size: 0.75 + ((r >>> 21) % 40) / 100, dx: (((r >>> 24) % 60) - 30) / 100, dz: (((r >>> 3) % 60) - 30) / 100, colour });
			}
		} else if (ground === "." && !free.has(`${x},${y}`) && roll % odds < 7) {
			add(`palm:${(roll >>> 8) % PLANT_VARIANTS}`, { x, y, turn: ((roll >>> 11) % 628) / 100, size: 0.85 + ((roll >>> 20) % 30) / 100, dx: 0, dz: 0 });
		}
	}
	// the small plants each as finely as it is large on the screen (bloom3d.ts), one kind's in the room together
	const blooms = new Blooms(t), small = new Map<string, { geo: import("three").BufferGeometry; places: BloomPlace[] }>();
	const up = new t.Vector3(0, 1, 0), q = new t.Quaternion();
	const placeOfPlant = (c: { x: number; y: number; turn: number; size: number; dx?: number; dz?: number; colour?: number }): BloomPlace => ({
		matrix: new t.Matrix4().compose(new t.Vector3(wx(c.x) + (c.dx ?? 0) * e, surface(room, world, c.x, c.y), wz(c.y) + (c.dz ?? 0) * e), q.setFromAxisAngle(up, c.turn), new t.Vector3(c.size, c.size, c.size)),
		...(c.colour !== undefined ? { colour: new t.Color().setHex(c.colour) } : {}),
	});
	const addSmall = (kind: string, geo: import("three").BufferGeometry, places: BloomPlace[]) => { const had = small.get(kind); if (had) had.places.push(...places); else small.set(kind, { geo, places }); };
	for (const [key, cells] of extra) {
		const [sort, variant] = key.split(":") as [string, string], places = cells.map(placeOfPlant);
		if (sort === "flower") addSmall(`flower:${variant}:`, plantGeometry(t, "flower", Number(variant), TINTED), places);
		else if (sort !== "palm") addSmall(`${sort}::`, cropGeometry(t, sort as "rose" | "mist", 2, TINTED), places);
		else {
			const mesh = new t.InstancedMesh(plantGeometry(t, "palm", Number(variant)), propMaterial(t, "many"), cells.length);
			places.forEach((p, i) => mesh.setMatrixAt(i, p.matrix)); mesh.instanceMatrix.needsUpdate = true; mesh.computeBoundingSphere(); group.add(mesh);
			for (const c of cells) shadow(c, 1);
		}
	}
	for (const [at, cells] of models) {
		const [model, variant, tint] = at.split(":") as [PlantModel, string, string], v = Number(variant) % PLANT_VARIANTS;
		const geo = plantGeometry(t, model, v, model === "flower" ? TINTED : tint ? Number(tint) : undefined), places = cells.map(placeOfPlant);
		if (SMALL_PLANTS.has(model)) { addSmall(`${model}:${v}:${model === "flower" ? "" : tint}`, geo, places); continue; }
		const mesh = new t.InstancedMesh(geo, propMaterial(t, "many"), cells.length);
		places.forEach((p, i) => mesh.setMatrixAt(i, p.matrix)); mesh.instanceMatrix.needsUpdate = true; mesh.computeBoundingSphere(); group.add(mesh);
		const tall = model === "tree" || model === "conifer";
		if (model === "tree" || model === "conifer" || model === "bush" || model === "berrybush") for (const c of cells) shadow(c, tall ? 1.1 : 0.8);
	}
	for (const { geo, places } of small.values()) group.add(...blooms.add(geo, propMaterial(t, places[0]!.colour ? "tinted" : "many"), places));
	group.userData.blooms = blooms;
	if (shadows.length) group.add(propShadows(t, shadows));
	for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
		const key = room.decor?.[y]?.[x] ?? " ", d = world.decor?.[key], map = plants.get(key);
		if (!d || !map || d.model || covered.has(`${x},${y}`)) continue;
		let material = materials.get(key);
		if (!material) { material = new t.SpriteMaterial({ map, color: d.tint ?? 0xffffff, alphaTest: 0.5 }); materials.set(key, material); }
		const sprite = new t.Sprite(material), size = d.upright ? 1 : 0.6;
		sprite.center.set(0.5, 0);
		sprite.scale.set((d.w / world.tileSize) * size, (d.h / world.tileSize) * size, 1);
		sprite.position.set(wx(x), surface(room, world, x, y), wz(y));
		group.add(sprite);
	}
	return group;
}

/** Moves everything one frame on. Returns whether something that casts a shadow moved (the frame draws the shadow map
 *  anew only then, and a few times a second anyway). */
/** The own row (rowing3d.ts): starts what was asked for once the place, its ground and the own figure are there, moves the
 *  boat and keeps the own figure hidden while it sits in it. True while the boat moves (the shadows follow it). */
function rowTick(s: Scene3D, now: number, props: MapRendererProps): boolean {
	const me = props.me, own = s.chars.get(me), want = s.rowWant;
	if (want && !s.row) {
		const here = want.kind === "out" ? s.room.roomId === want.from : s.room.roomId !== want.from;
		if (now - want.since > 8_000) s.rowWant = null;
		else if (here && s.ground && own) {
			s.rowWant = null;
			const c = props.chars.get(me), sail = want.boat === "sail";
			const jetty = c && [...props.objs.values()].filter((o) => o.location === s.room.roomId && ((o.kind === "building" && (o.plan === "steg" || /steg|jetty/i.test(o.name))) || (o.kind === "scenery" && o.model === "steg")))
				.sort((a, b) => Math.hypot(a.x - c.x, a.y - c.y) - Math.hypot(b.x - c.x, b.y - c.y))[0];
			const water = (key: string) => tile3d(key, !!s.world.tiles[key]?.walk).water;
			// a sail ends in a bay, which may have no jetty near the figure: then it lands on the shore before it
			const near = jetty && c && (!sail || want.kind === "out" || Math.hypot(jetty.x - c.x, jetty.y - c.y) * cellEdge() <= 4) ? jetty : undefined;
			const path = (near && rowPath(s.room.ground, water, near)) || (sail && c ? shorePath(s.room.ground, water, c) : null);
			if (c && path) {
				const { w, h } = dims(s.room), e = cellEdge(), key = s.room.ground[Math.floor(path.moor.y)]?.[Math.floor(path.moor.x)] ?? "";
				const sea = tile3d(key, !!s.world.tiles[key]?.walk).height;
				// the paths are in cells (rowing3d.ts, sailing3d.ts), points on the grid's lines and between them
				const v = (p: { x: number; y: number }) => new s.t.Vector3((p.x - w / 2) * e, sea, (p.y - h / 2) * e);
				const fig = makeFigure(s.t, { id: me, skin: c.skin, own: true, ai: false, ...(c.look ? { style: c.look } : {}), ...(c.worn ? { worn: c.worn } : {}) });
				if (sail) {
					// out past the jetty's way to the open sea; in from the sea to the jetty or the shore (sailPlan: how long, how far)
					const plan = sailPlan(want.mode, want.kind);
					const len = Math.hypot(path.out.x - path.moor.x, path.out.y - path.moor.y) || 1, dir = { x: (path.out.x - path.moor.x) / len, y: (path.out.y - path.moor.y) / len };
					// plan.far in world units
					const far = (k: number) => v({ x: path.moor.x + (dir.x * k) / e, y: path.moor.y + (dir.y * k) / e });
					const [from, to] = want.kind === "out" ? [v(path.moor), far(plan.far)] : [far(plan.far), v(path.moor)];
					const boat = sailboat(s.t);
					seatSailor(fig); boat.group.add(fig.group);
					const turn = new s.t.Group(); turn.add(boat.group); turn.position.copy(from);
					turn.rotation.y = -Math.atan2(to.z - from.z, to.x - from.x);
					shade(turn, false); s.scene.add(turn);
					s.row = { group: turn, oars: [], sail: { boat, hull: boat.group, mode: want.mode }, fig, from, to, start: now, dur: want.kind === "out" ? plan.ms - 200 : plan.ms, kind: want.kind };
				} else {
					const [from, to] = want.kind === "out" ? [v(path.moor), v(path.out)] : [v(path.out), v(path.moor)];
					const { group, oars } = rowboat(s.t);
					seatRower(fig); group.add(fig.group);
					const turn = new s.t.Group(); turn.add(group); turn.position.copy(from);
					group.rotation.y = -Math.atan2(to.z - from.z, to.x - from.x);
					shade(turn, false); s.scene.add(turn);
					s.row = { group: turn, oars, fig, from, to, start: now, dur: want.kind === "out" ? ROW_OUT_MS - 200 : ROW_IN_MS, kind: want.kind };
				}
			}
		}
	}
	const r = s.row;
	if (own && (r || now < (s.rowHideUntil ?? 0))) own.obj.visible = false;
	if (!r) return false;
	const p = Math.min(1, (now - r.start) / r.dur);
	if (r.sail) {
		r.group.position.lerpVectors(r.from, r.to, sailShare(r.kind, p));
		r.group.position.y = r.from.y;
		sailTick(r.sail.boat, r.sail.hull, now / 1000, sailState(r.kind, p), r.fig);
		lookAtIsland(s, r.group.position, lookShare(r.sail.mode, r.kind, p));
	} else {
		r.group.position.lerpVectors(r.from, r.to, ease(p));
		r.group.position.y = r.from.y + Math.sin(now / 420) * 0.025;
		rowOars(r.oars, now / 1000, r.fig);
	}
	if (p >= 1) {
		s.scene.remove(r.group); dispose(r.group); s.row = null;
		if (r.sail) positionCamera(s); // the player's own view again
		// out: the old place stays a moment longer (App), with the figure gone from its jetty
		if (r.kind === "out") s.rowHideUntil = now + 3_000;
		else { s.rowHideUntil = 0; if (own) own.obj.visible = true; }
	}
	return true;
}

/** At leisure the camera looks from the sea at the island (sailing3d.ts lookShare): it stands seaward of the boat, a little
 *  above the water, and looks past the boat at the middle of the island, so the boat sails towards it away from the island
 *  or away from it towards the island; `share` blends it with the player's own view (0: that view alone). The island
 *  round the room shows meanwhile, as on the island level. */
const look = { pos: null as import("three").Vector3 | null, quat: null as import("three").Quaternion | null, cam: null as import("three").PerspectiveCamera | null };
function lookAtIsland(s: Scene3D, boat: import("three").Vector3, share: number): void {
	if (share <= 0) return;
	positionCamera(s);
	const t = s.t, mid = s.islandMid.reach > 0 ? new t.Vector3(s.islandMid.x, 0, s.islandMid.z) : new t.Vector3(0, 0, 0);
	const away = new t.Vector3(boat.x - mid.x, 0, boat.z - mid.z);
	if (away.lengthSq() < 1e-6) away.set(1, 0, 0);
	away.normalize();
	look.cam ??= new t.PerspectiveCamera(); look.pos ??= new t.Vector3(); look.quat ??= new t.Quaternion();
	// seaward of the boat and a little to its side, so the boat stands in the picture and not in front of the lens
	const side = new t.Vector3(-away.z, 0, away.x);
	const eye = boat.clone().addScaledVector(away, 6).addScaledVector(side, 2.2); eye.y = boat.y + 2.4;
	const aim = boat.clone().lerp(mid, 0.45); aim.y = boat.y + 0.9;
	look.cam.position.copy(eye); look.cam.lookAt(aim);
	look.pos.copy(s.camera.position).lerp(eye, share);
	look.quat.copy(s.camera.quaternion).slerp(look.cam.quaternion, share);
	s.camera.position.copy(look.pos); s.camera.quaternion.copy(look.quat);
	if (s.camera.far < 400) { s.camera.far = 400; s.camera.updateProjectionMatrix(); }
	for (const o of s.island?.children ?? []) if (!o.userData.cards) o.visible = true;
}

/** How many point lights the picture always has. Their number is part of every lit material's shader, so a room with a
 *  fire after one without (or a lantern just made) had all of them compiled anew, a stall of some tenths of a second at
 *  every change of rooms: unlit spares make up the number. A room with more lights than this counts them all. */
const POINT_LIGHTS = 3;
function spareLights(t: T, scene: import("three").Scene): import("three").PointLight[] {
	return Array.from({ length: POINT_LIGHTS }, () => { const light = steadyLight(new t.PointLight(0x000000, 0, 1)); scene.add(light); return light; });
}
function padLights(s: Scene3D): void {
	let lit = 0;
	for (const e of s.chars.values()) if (e.lantern) lit++;
	for (const e of s.objs.values()) lit += (e.flame ? 1 : 0) + (e.beam ? 1 : 0);
	s.spares.forEach((light, i) => { light.visible = i < POINT_LIGHTS - lit; });
}

function step(s: Scene3D, dt: number, time: number, me: string): boolean {
	setWaterTime(time);
	const k = 1 - Math.exp(-12 * dt);
	let moved = false;
	for (const [id, e] of s.chars) {
		const x0 = e.obj.position.x, z0 = e.obj.position.z;
		e.obj.position.lerp(e.target, id === me ? k : k * 0.9);
		if (e.fig) { animateFigure(e.fig, e.obj.position.x - x0, e.obj.position.z - z0, dt, time); if (e.mount) rideFigure(e.fig, e.mount.legs, e.mount.horse); else { e.fig.legL.rotation.z = e.fig.legR.rotation.z = 0; poseFigure(e.fig, e.pose, e.facing); } }
		if (Math.abs(e.obj.position.x - x0) + Math.abs(e.obj.position.z - z0) > 1e-4 || (e.fig && e.fig.swing > 0.02)) moved = true;
		if (id === me) {
			lantern(s, e, time);
			if (!s.held && Math.hypot(e.obj.position.x - x0, e.obj.position.z - z0) > 1e-3) s.follow = true;
		}
	}
	for (const e of s.objs.values()) {
		if (e.kind === "animal") {
			// an animal from the fog hops towards its cell and turns to where it goes
			const body = e.body ??= e.obj.getObjectByName("body") ?? null, dx = e.target.x - e.obj.position.x, dz = e.target.z - e.obj.position.z, far = Math.hypot(dx, dz);
			if (body && e.friend) {
				// one of the meadow: it flies about its place, or hops a step now and then
				const p = time * 0.7 + e.obj.id * 1.7;
				if (e.friend === "glows") for (const [i, light] of body.children.entries()) {
					// each goes its own slow way over the grass and shines and fades in its own time
					const a = time * (0.22 + i * 0.03) + i * 1.9, shine = Math.max(0, Math.sin(time * (0.8 + i * 0.09) + i * 2.3));
					light.position.set(Math.sin(a) * (0.5 + i * 0.16), 0.3 + Math.sin(a * 1.7 + i) * 0.16, Math.cos(a * 0.9 + i) * (0.5 + i * 0.14)); light.scale.setScalar(0.25 + shine * 0.95);
				}
				else if (e.friend === "stands") { /* rooted */ }
				// a slow round on the water, rocking a little, its head where it goes
				else if (e.friend === "swims") { const a = p * 0.16; body.position.set(Math.sin(a) * 0.55, Math.sin(p * 1.9) * 0.012, Math.cos(a) * 0.4); body.rotation.y = Math.atan2(Math.cos(a) * 0.55, -Math.sin(a) * 0.4); }
				else if (e.friend === "flies") { body.position.set(Math.sin(p) * 0.35, 0.45 + Math.sin(p * 2.3) * 0.12, Math.cos(p * 0.8) * 0.35); body.rotation.y = p + Math.PI / 2; body.rotation.z = Math.sin(time * 18) * 0.12; }
				else { const hop = Math.max(0, Math.sin(p * 1.3) - 0.93) * 14; body.position.y = Math.abs(Math.sin(hop * Math.PI)) * 0.06; body.rotation.y += hop > 0 ? 0.01 : 0; }
			}
			else if (body && far > 0.05) { body.rotation.y = Math.atan2(dx, dz); body.position.y = Math.abs(Math.sin(time * 14)) * 0.12; }
			else if (body) body.position.y = 0;
		}
		if (e.obj.position.distanceToSquared(e.target) > 1e-8) moved = true;
		e.obj.position.lerp(e.target, k);
		if (e.flame) {
			// the fire's light flickers, and reaches further in the dark (daylight sets s.light)
			const on = e.flame.light.userData.lit as boolean, dark = 1 - Math.max(0, s.light), id = e.obj.id;
			const flicker = 1 + Math.sin(time * 9 + id) * 0.06 + Math.sin(time * 23.7 + id * 3) * 0.05 + Math.sin(time * 5.3 + id * 7) * 0.04;
			e.flame.cone.visible = on; e.flame.cone.scale.y = on ? 1 + Math.sin(time * 9 + id) * 0.07 : 1;
			e.flame.light.intensity = on ? (4 + 6 * dark) * flicker : 0; e.flame.light.distance = 4 + 3 * dark;
		}
		if (e.beam) lighthouseTick(e.beam, s.light, time);
		// from far off the fish of a pond are too small to see
		if (e.pond) { e.pond.group.visible = s.zoom > 0.4; if (e.pond.group.visible) e.pond.swim(time); }
	}
	return moved;
}

/** How far a glow-worm's shine reaches around it. */
const GLOW = 0.11;
let glowParts: { core: import("three").Mesh; halo: import("three").Mesh } | null = null;
/** Glow-worms: a handful of small green lights that need no lamp, each a bright point in a soft ball (the materials are shared by all). */
function glowing(t: T): O3 {
	if (!glowParts) {
		const core = new t.MeshBasicMaterial({ color: 0xf0ffb0, fog: false }), halo = new t.MeshBasicMaterial({ color: 0x9ee83a, transparent: true, opacity: 0.28, depthWrite: false, blending: t.AdditiveBlending, fog: false });
		core.userData.shared = halo.userData.shared = true; core.userData.noAo = halo.userData.noAo = true;
		const small = new t.IcosahedronGeometry(0.022, 1), wide = new t.IcosahedronGeometry(GLOW, 2); small.userData.shared = wide.userData.shared = true;
		glowParts = { core: new t.Mesh(small, core), halo: new t.Mesh(wide, halo) };
	}
	const body = new t.Group(); body.name = "body";
	for (let i = 0; i < 7; i++) {
		const light = new t.Group(), core = glowParts.core.clone(), halo = glowParts.halo.clone();
		core.userData.unshaded = halo.userData.unshaded = true; halo.renderOrder = 3; light.add(core, halo); body.add(light);
	}
	return body;
}

let glassMaterial: import("three").MeshStandardMaterial | null = null;
/** Panes of glass (a greenhouse's): clear, a little green, glossy, so the sky shows in them and the plants behind them;
 *  they cast no shadow and take none, and write no depth, so what stands behind them is drawn. */
function glassPanes(t: T, geometry: import("three").BufferGeometry): import("three").Mesh {
	glassMaterial ??= new t.MeshStandardMaterial({ color: 0xcfeee6, roughness: 0.06, metalness: 0.2, transparent: true, opacity: 0.3, depthWrite: false, side: t.DoubleSide });
	glassMaterial.userData.noAo = true; glassMaterial.userData.shared = true;
	const glass = new t.Mesh(geometry, glassMaterial); glass.userData.unshaded = true; glass.renderOrder = 2;
	return glass;
}

/** The own figure carries a lantern: from dusk on it lights the way round it, warm and flickering, brighter the darker it
 *  is; by day it is out. The light is there from the start (at 0), so lighting it compiles no shader anew. */
function lantern(s: Scene3D, e: Entry, time: number): void {
	if (!e.lantern) {
		const t = s.t, light = steadyLight(new t.PointLight(0xffb45a, 0, 5, 1.6));
		light.position.set(0.28, 0.75, 0.12);
		const glow = new t.Mesh(new t.BoxGeometry(0.09, 0.13, 0.09), new t.MeshBasicMaterial({ color: 0xffd08a }));
		glow.position.set(0.28, 0.5, 0.12); glow.visible = false;
		e.obj.add(light, glow);
		e.lantern = { light, glow };
	}
	const on = Math.min(1, Math.max(0, (0.7 - Math.max(0, s.light)) / 0.4));
	const flicker = 1 + Math.sin(time * 11) * 0.05 + Math.sin(time * 27.3) * 0.04;
	e.lantern.light.intensity = on * 5.5 * flicker; e.lantern.light.distance = 3.5 + 2 * on;
	e.lantern.glow.visible = on > 0.05;
}

function sync(s: Scene3D, chars: Map<string, CharView>, objs: Map<string, ObjView>, me: string, snap: boolean): void {
	if (!s.ground) return; // the room's ground is not built yet: the build calls this when it is
	// a figure's step brings the same objects again: the raised cells, the things and the plants stay as they are
	const things = snap || objs !== s.objsFor;
	if (things) {
		s.raised = new Map();
		for (const o of objs.values()) if (o.location === s.room.roomId && AREA.has(o.kind)) {
			const { top } = areaGround(s, o);
			for (let y = o.y; y < o.y + (o.h ?? 1); y++) for (let x = o.x; x < o.x + (o.w ?? 1); x++) s.raised.set(`${x},${y}`, top);
		}
	}
	for (const id of [...s.chars.keys()]) if (!chars.has(id)) remove(s, s.chars, id);
	for (const [id, c] of chars) {
		let e = s.chars.get(id);
		// an alias or a new look shows at once: the figure is made anew (the same look object is the same look)
		const sig = `${c.look ? JSON.stringify(c.look) : ""}${outfitKey(c.worn)}${c.rides ? "|rides" : ""}`;
		let heading: number | undefined; // a figure made anew keeps facing where it faced
		if (e && (e.shown !== c.name || (e.sig ?? "") !== sig)) { heading = e.fig?.heading; remove(s, s.chars, id); e = undefined; }
		if (!e) {
			const fig = makeFigure(s.t, { id, skin: c.skin, own: id === me, ai: !!c.ai, ...(c.look ? { style: c.look } : {}), ...(c.worn ? { worn: c.worn } : {}), ...(c.rides ? { rides: true } : {}) });
			if (heading !== undefined) fig.heading = heading;
			fig.group.add(label(s.t, c.settler ? `${c.name} (Siedler)` : c.name, id === me ? "#dfff73" : c.ai ? "#9fd3ff" : "#ffffff"));
			let mount: Entry["mount"];
			if (c.rides) {
				const horse = new s.t.Group(), legs = RIDE_LEGS.map(([x, y, z]) => { const leg = propMesh(s.t, horseGeometry(s.t, "leg")); leg.position.set(x, y, z); return leg; });
				horse.add(propMesh(s.t, horseGeometry(s.t, "body")), ...legs); horse.scale.setScalar(1.12); fig.group.add(horse); mount = { horse, legs };
				for (const o of fig.group.children) if (o.userData.label) o.position.y += 0.4;
			}
			e = { obj: fig.group, target: at(s, c.x, c.y, 0), fig, shown: c.name, sig, ...(mount ? { mount } : {}) }; e.obj.position.copy(e.target); shade(e.obj, false);
			// a figure moves often: its own layer, drawn into the shadow map over the kept still part (shadow3d.ts)
			e.obj.traverse((o) => { if ((o as import("three").Mesh).isMesh) o.layers.set(MOVING_LAYER); }); if (!s.named) e.obj.traverse((o) => { if (o.userData.label) o.visible = false; }); fitSprites(s, e.obj); s.scene.add(e.obj); s.chars.set(id, e);
		}
		e.look = c.look;
		// on a lounger or a chair: in its middle, lying or sitting
		const seat = seatAt(c, [...objs.values()].filter((o) => o.location === s.room.roomId));
		if (e.pose !== seat?.pose) { if (seat) e.pose = seat.pose; else delete e.pose; }
		e.facing = turned(seat?.turn);
		e.target.copy(at(s, c.x, c.y, 0));
		if (seat) { const d = dims(s.room); e.target.x = toWorld(seat.x, d.w); e.target.z = toWorld(seat.y, d.h); }
		if (snap) e.obj.position.copy(e.target);
	}
	// a fire burns down by the clock, not by a change of the objects
	for (const [id, e] of s.objs) if (e.flame) e.flame.light.userData.lit = (objs.get(id)?.until ?? 0) > Date.now();
	if (!things) return;
	s.objsFor = objs; s.aoDue = true; s.shadowAt = -Infinity;
	for (const id of [...s.objs.keys()]) if (!objs.has(id) || objs.get(id)?.location !== s.room.roomId) {
		const e = s.objs.get(id)!;
		// cleared scenery sinks away instead of vanishing
		if (e.kind === "scenery" && !objs.has(id)) { s.objs.delete(id); fadeOut(s, e.obj); } else remove(s, s.objs, id);
	}
	for (const [id, obj] of objs) {
		if (obj.location !== s.room.roomId) continue;
		let e = s.objs.get(id);
		// a site that became a building (or got further) is drawn anew
		if (e && (e.kind !== obj.kind || e.progress !== obj.progress || e.sig !== bedSig(obj))) { remove(s, s.objs, id); e = undefined; }
		if (!e) { e = obj.kind === "track" ? track(s, obj) : obj.kind === "road" ? road(s, obj) : object(s.t, worldSized(obj), me, outOf(s, obj)); plinth(s, obj, e.obj); prepareModelDetails(s.t, e.obj); e.target.copy(placeOf(s, obj)); e.obj.position.copy(e.target); shade(e.obj, true); if (!s.named) e.obj.traverse((o) => { if (o.userData.label) o.visible = false; }); fitSprites(s, e.obj); s.scene.add(e.obj); s.objs.set(id, e); }
		e.target.copy(placeOf(s, obj));
		if (e.flame) { const lit = (obj.until ?? 0) > Date.now(); e.flame.light.userData.lit = lit; }
	}
	// nothing grows where something is built or dug
	const covered = new Set<string>();
	for (const o of objs.values()) if (o.location === s.room.roomId && (o.kind === "building" || o.kind === "site" || o.kind === "ruin" || o.kind === "bed" || o.kind === "field"))
		for (let y = o.y; y < o.y + (o.h ?? 1); y++) for (let x = o.x; x < o.x + (o.w ?? 1); x++) covered.add(`${x},${y}`);
	for (const o of objs.values()) if (o.location === s.room.roomId && o.kind === "road") for (const c of o.runs?.[0] ?? []) covered.add(`${c.x},${c.y}`);
	// where the paths of the room run: no palm stands in a way out, on a fire or at the spawn
	const free = new Set<string>(s.room.spawn ? [`${s.room.spawn.x},${s.room.spawn.y}`] : []);
	for (const o of objs.values()) if (o.location === s.room.roomId && (o.kind === "exit" || o.kind === "beacon" || o.kind === "scenery"))
		for (let y = o.y - (o.kind === "exit" ? 1 : 0); y < o.y + (o.h ?? 1) + (o.kind === "exit" ? 1 : 0); y++) for (let x = o.x - (o.kind === "exit" ? 1 : 0); x < o.x + (o.w ?? 1) + (o.kind === "exit" ? 1 : 0); x++) free.add(`${x},${y}`);
	const key = `${[...covered].sort().join(";")}|${[...free].sort().join(";")}`;
	if (key !== s.plantsFor) {
		if (s.plants) { s.scene.remove(s.plants); dispose(s.plants); }
		s.plants = buildPlants(s, covered, free); s.detailAt = -Infinity; shade(s.plants, false); s.scene.add(s.plants); s.plantsFor = key;
		// no tuft where something stands or a plant with a crown grows; added after `shade`: grass casts no shadow
		const { room, world } = s, height = (k: string) => tile3d(k, !!world.tiles[k]?.walk).height;
		const upright = (x: number, y: number) => { const m = world.decor?.[room.decor?.[y]?.[x] ?? " "]?.model; return !!m && (UPRIGHT.has(m) || TREE_SORT_MODELS.has(m)); };
		s.grass = grass(s.t, grassTufts(room.roomId, room.ground, height, (x, y) => covered.has(`${x},${y}`) || upright(x, y)), height(","));
		s.grass.visible = false; s.plants.add(s.grass);
	}
}

/** Where an object stands: its cell, or the middle of the cells a site or building covers. */
/** Earth under a field, bed or building that reaches over a lower terrace, down to that terrace. */
function plinth(s: Scene3D, obj: ObjView, group: O3): void {
	if (!AREA.has(obj.kind)) return;
	const { top, bottom } = areaGround(s, obj), drop = top - bottom;
	if (drop < 0.01) return;
	const w = (obj.w ?? 1) * cellEdge(), d = (obj.h ?? 1) * cellEdge();
	// its top a hair over the highest ground: level with it, the two fought for the same pixels and the grass flickered
	// through the earth
	const lift = 0.006;
	const t = s.t, high = Math.round((drop + lift) * 1000) / 1000;
	const earth = new t.Mesh(cached(`plinth:${w}x${d}:${high}`, () => merge(t, [{ g: new t.BoxGeometry(w * 0.98, high, d * 0.98), c: 0x4a3322, m: "rock" }], "plinth")), soilMaterial(t));
	earth.position.y = (lift - drop) / 2; group.add(earth);
}

function placeOf(s: Scene3D, obj: ObjView): import("three").Vector3 {
	if (obj.kind === "track" || obj.kind === "road") return new s.t.Vector3(); // its pieces stand where they lie
	const v = at(s, obj.x, obj.y, 0), e = cellEdge();
	v.x += (((obj.w ?? 1) - 1) / 2) * e; v.z += (((obj.h ?? 1) - 1) / 2) * e;
	return v;
}

/** The island railway's tracks (App, engine/rail.ts): sleepers on every cell and two rails from cell to cell, on the
 *  ground of each cell. */
function track(s: Scene3D, obj: ObjView): Entry {
	const t = s.t, group = new t.Group(); group.userData.owned = true;
	// all sleepers are one mesh and all rails another: a mesh a piece was over a hundred draw calls for a line of 20 cells
	const sleepers: Part[] = [], rails: Part[] = [], e = cellEdge(), g = gridScale();
	for (const run of obj.runs ?? []) run.forEach((c, i) => {
		const here = at(s, c.x, c.y, 0), { d1, d2 } = stepsAt(run, i);
		// the piece's points are in cell units (x right, y down = world x, z), times a cell's edge; the gauge and the
		// sleepers' spacing stay in world units (at scale 2 one sleeper of a straight cell's two, two of a bend's three)
		if (i > 0 || !obj.fromStation) for (const [n, k] of sleeperSpots(d1, d2).entries()) if (n % g === 0) sleepers.push({ g: new t.BoxGeometry(0.1, 0.03, 0.42), c: 0x4a3522, p: [here.x + k.x * e, here.y + 0.02, here.z + k.y * e], r: [0, Math.atan2(k.ax, k.ay), 0] });
		for (const side of [0.12, -0.12]) {
			const pts = railPoints(d1, d2, side / e);
			for (let n = 0; n + 1 < pts.length; n++) {
				const a = pts[n]!, b = pts[n + 1]!, len = Math.hypot(b.x - a.x, b.y - a.y) * e;
				rails.push({ g: new t.BoxGeometry(len + 0.02, 0.04, 0.04), c: 0x9aa0a8, p: [here.x + ((a.x + b.x) / 2) * e, here.y + 0.05, here.z + ((a.y + b.y) / 2) * e], r: [0, -Math.atan2(b.y - a.y, b.x - a.x), 0] });
			}
		}
	});
	if (sleepers.length) group.add(solidMesh(t, sleepers, "track"));
	if (rails.length) group.add(solidMesh(t, rails, "rail", 0.4, 0.6));
	return { obj: group, target: new t.Vector3(), kind: "track", sig: bedSig(obj) };
}

/** A road (engine/commands/road.ts): its paved cells as a bed of grey slabs with a kerb, flat on the ground of each cell;
 *  of a road being built the rest as two pegs a cell, of a planned one a small yellow mark a cell. */
function road(s: Scene3D, obj: ObjView): Entry {
	const t = s.t, group = new t.Group(); group.userData.owned = true;
	// every bed, slab and peg of the road is one mesh: a paved cell alone would be ten draw calls
	const parts: Part[] = [], marks: Part[] = [], paved = obj.paved ?? 0, e = cellEdge();
	const cells = obj.runs?.[0] ?? [], walk = walkGrid(s.world.tiles, s.room.ground);
	// the slabs on whole cells of scale 1 (road-beds.ts): at scale 2 the road's line of cells is half the path it follows
	for (const b of roadBeds(cells, paved, (x, y) => walk.open[indexOf(walk, { x, y })] === 1)) {
		if (!b.paved) continue;
		const here = at(s, b.x, b.y, 0), i = b.x + b.y;
		parts.push({ g: new t.BoxGeometry(e, 0.03, e), c: 0x6f675a, p: [here.x, here.y + 0.015, here.z], m: "none" });
		for (let j = 0; j < 3; j++) for (let k = 0; k < 3; k++) parts.push({ g: new t.BoxGeometry(0.28 * e, 0.025, 0.28 * e), c: (i + j + k) % 2 ? 0x9c9383 : 0x8f8676, p: [here.x + (-0.32 + j * 0.32) * e, here.y + 0.04, here.z + (-0.32 + k * 0.32) * e], m: "none" });
	}
	cells.forEach((c, i) => {
		const here = at(s, c.x, c.y, 0);
		// a peg and a mark keep their size
		if (i < paved) return;
		if (obj.roadState === "build") {
			for (const [dx, dz] of [[-0.35, -0.35], [0.35, 0.35]] as const) parts.push({ g: new t.BoxGeometry(0.05, 0.22, 0.05), c: 0x6b4a2e, p: [here.x + dx * e, here.y + 0.11, here.z + dz * e] });
		} else marks.push({ g: new t.CylinderGeometry(0.07, 0.07, 0.02, 8), c: 0xf0d060, p: [here.x, here.y + 0.02, here.z] });
	});
	if (marks.length) group.add(solidMesh(t, marks, "road-mark", 0.8, 0, 0x403010));
	if (parts.length) { const g = merge(t, parts, "road"); g.userData.shared = false; group.add(propMesh(t, g)); }
	return { obj: group, target: new t.Vector3(), kind: "road", sig: bedSig(obj) };
}

/** An object's view with its area in world units (cell3d.ts): the models are made of world units, so at scale 2 an
 *  area of 4 × 2 cells is the model of 2 × 1 at scale 1. A thing without an area keeps a cell of scale 1. */
function worldSized(o: ObjView): ObjView {
	const e = cellEdge();
	return e === 1 ? o : { ...o, ...(o.w !== undefined ? { w: o.w * e } : {}), ...(o.h !== undefined ? { h: o.h * e } : {}) };
}

/** The way out over the rim an exit lies on (anything else: south). */
function outOf(s: Scene3D, o: ObjView): readonly [number, number] {
	if (o.kind !== "exit") return [0, 1];
	const { w, h } = dims(s.room);
	return ([[-1, 0], [1, 0], [0, -1], [0, 1]] as const).find(([x, y]) => headsOut(o, x, y, w, h)) ?? [0, 1];
}
/** The marked patch of an exit, `w`×`d` in world units: a mat that shines a little at night too, with two arrows pointing out. */
function exitMat(t: T, w: number, d: number, out: readonly [number, number], ferry: boolean): import("three").Mesh {
	const tone = ferry ? 0x2f9fe0 : 0x9ccc2e, white = 0xffffff, across = out[0] ? d : w, deep = out[0] ? w : d;
	const mat = new t.Mesh(cached(`exit-mat:${across}:${deep}:${tone}`, () => {
		const parts: Part[] = [{ g: new t.BoxGeometry(across * 0.94, 0.02, deep * 0.94), c: tone, p: [0, 0.02, 0], m: "none" }];
		for (const side of [-1, 1]) parts.push({ g: new t.BoxGeometry(0.05, 0.05, deep * 0.96), c: white, p: [side * across * 0.47, 0.03, 0], m: "none" });
		// an arrow is two bars meeting at its tip, towards +z
		for (const z of [-0.2, 0.16]) for (const side of [-1, 1]) parts.push({ g: new t.BoxGeometry(across * 0.42, 0.012, 0.09), c: white, p: [side * across * 0.14, 0.036, deep * z], r: [0, side * 0.75, 0], m: "none" });
		return merge(t, parts, "exit-mat");
	}), exitMaterial ??= Object.assign(new t.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, emissive: 0xffffff, emissiveIntensity: 0.12 }), { userData: { shared: true } }));
	mat.rotation.y = Math.atan2(out[0], out[1]);
	return mat;
}
let exitMaterial: import("three").MeshStandardMaterial | null = null;
/** A thing's model; `obj` as worldSized gives it (its area in world units). */
function object(t: T, obj: ObjView, me: string, out: readonly [number, number] = [0, 1]): Entry {
	const group = new t.Group(); group.userData.owned = true;
	const e: Entry = { obj: group, target: new t.Vector3(), kind: obj.kind, ...(obj.progress !== undefined ? { progress: obj.progress } : {}), ...(obj.kind === "bed" || obj.kind === "field" || obj.kind === "building" || obj.kind === "tree" ? { sig: bedSig(obj) } : {}) };
	if (obj.kind === "cart") {
		// a two-wheeled cart: a box of planks on an axle, its shafts on the ground
		// one mesh, made once and shared with its levels of detail
		group.add(new t.Mesh(cached("cart", () => {
			const wood = 0x8a6a44, dark = 0x4a3522, parts: Part[] = [{ g: new t.BoxGeometry(0.7, 0.22, 0.46), c: wood, p: [0, 0.34, 0], m: "none" }];
			for (const z of [-0.26, 0.26]) parts.push({ g: new t.CylinderGeometry(0.2, 0.2, 0.05, 12), c: dark, p: [0, 0.2, z], r: [Math.PI / 2, 0, 0], m: "none" }, { g: new t.BoxGeometry(0.42, 0.04, 0.04), c: dark, p: [0.52, 0.16, z * 0.8], r: [0, 0, -0.35], m: "none" });
			return merge(t, parts, "cart");
		}), plainMaterial(t)));
		group.add(propShadow(t, 0.7, 0.5));
		return e;
	}
	if (obj.kind === "train") {
		// the island railway's train at the platform (App, engine/rail.ts): a little engine and a carriage on the station's
		// own track, which runs along its front (buildings3d.ts station)
		// one mesh per size, made once and shared with its levels of detail
		const z = (obj.h ?? 1) * 0.34, len = Math.min(2.6, (obj.w ?? 1) * 0.9), x0 = -len / 2;
		group.add(new t.Mesh(cached(`train:${len}:${z}`, () => {
			const green = 0x2f5a3a, black = 0x222428, red = 0x8a2a22, cream = 0xe8e0c8, parts: Part[] = [];
			const box = (w: number, h: number, d: number, c: number, x: number, y: number) => parts.push({ g: new t.BoxGeometry(w, h, d), c, p: [x, y, z], m: "none" });
			// the engine: a boiler, a cab, a chimney
			const engine = len * 0.45;
			parts.push({ g: new t.CylinderGeometry(0.13, 0.13, engine * 0.62, 12), c: green, p: [x0 + engine * 0.31, 0.38, z], r: [0, 0, Math.PI / 2], m: "none" });
			box(engine * 0.36, 0.34, 0.3, green, x0 + engine * 0.8, 0.42);
			box(engine * 0.42, 0.04, 0.34, black, x0 + engine * 0.8, 0.61);
			parts.push({ g: new t.CylinderGeometry(0.05, 0.04, 0.16, 8), c: black, p: [x0 + engine * 0.12, 0.56, z], m: "none" });
			box(engine, 0.08, 0.28, black, x0 + engine / 2, 0.24);
			// the carriage, cream with a red band and a dark roof
			const car = len - engine - 0.06, cx = x0 + engine + 0.06 + car / 2;
			box(car, 0.3, 0.3, cream, cx, 0.42); box(car + 0.01, 0.06, 0.31, red, cx, 0.36); box(car + 0.06, 0.04, 0.34, black, cx, 0.59); box(car, 0.08, 0.28, black, cx, 0.24);
			for (const wx of [x0 + engine * 0.2, x0 + engine * 0.75, cx - car * 0.3, cx + car * 0.3]) for (const side of [-0.15, 0.15]) parts.push({ g: new t.CylinderGeometry(0.07, 0.07, 0.03, 10), c: black, p: [wx, 0.2, z + side], r: [Math.PI / 2, 0, 0], m: "none" });
			return merge(t, parts, "train");
		}), plainMaterial(t, 0.7)));
		return e;
	}
	if (obj.kind === "liner") {
		// the large ship lying in the bay by its timetable (App, engine/liner.ts), its bow to +x, turned when it lies along y
		const ship = propMesh(t, linerGeometry(t, Math.max(obj.w ?? 1, obj.h ?? 1)));
		if ((obj.h ?? 1) > 1) ship.rotation.y = -Math.PI / 2;
		group.add(ship);
		return e;
	}
	if (obj.kind === "zone") {
		// a zone of the town hall: a tint just above the ground
		const tint = new t.Mesh(new t.BoxGeometry(obj.w ?? 1, 0.01, obj.h ?? 1), new t.MeshBasicMaterial({ color: Number.parseInt((obj.color ?? "#5fbf6a").slice(1), 16), transparent: true, opacity: 0.22, depthWrite: false }));
		tint.position.y = 0.03; group.add(tint);
		return e;
	}
	if (obj.kind === "bed") {
		// a mound of dug earth, the weeds on it in the same mesh (soil3d.ts); each plant at its cell by its stage
		const w = obj.w ?? 1, d = obj.h ?? 1;
		group.add(new t.Mesh(soilGeometry(t, "bed", w, d, placeLook(obj.id).variant, { weedy: !!obj.weedy }), soilMaterial(t)));
		// the seeds and stalks of plants without a model are one mesh, their flower heads (a little smoother) another
		const parts: Part[] = [], heads: Part[] = [], stem = 0x4f8a3a;
		if (obj.fenced) group.add(propMesh(t, fenceGeometry(t, w, d))); // hares keep out (wild.ts)
		// the cottage garden's ways of pale stone cross in its middle
		if (obj.bedKind === "bauern") for (const [across, long] of [[true, w], [false, d]] as const) { const n = Math.round(long * 3); for (let i = 0; i < n; i++) { const at = -long / 2 + ((i + 0.5) / n) * long; parts.push({ g: new t.BoxGeometry(across ? long / n - 0.04 : 0.22, 0.035, across ? 0.22 : long / n - 0.04), c: i % 2 ? 0xb8ab8c : 0xa89a7c, p: [across ? at : 0, SOIL_TOP + 0.03, across ? 0 : at] }); } }
		// each plant in the middle of its cell of the bed (p.x, p.y cells from the bed's corner), alone in a block of a cell
		// of scale 1 in that block's middle (bed-spots.ts); `obj` is world-sized, its area in cells is w, d over the edge
		const edge = cellEdge(), cellsOf = { w: Math.round(w / edge), h: Math.round(d / edge) };
		for (const p of obj.plants ?? []) {
			const spot = plantSpot(p, obj.plants ?? [], cellsOf), px = spot.x * edge - w / 2, pz = spot.y * edge - d / 2;
			if (p.model) { const crop = propMesh(t, cropGeometry(t, p.model, p.stage, Number.parseInt(p.color.slice(1), 16))); crop.position.set(px, SOIL_TOP, pz); crop.rotation.y = placeLook(`${obj.id}:${p.x}:${p.y}`).turn; group.add(crop); continue; }
			if (p.stage === 0) { parts.push(...sown(t, [px, SOIL_TOP, pz])); continue; }
			const tall = p.stage === 1 ? 0.2 : p.stage === 2 ? 0.38 : 0.15;
			parts.push({ g: new t.CylinderGeometry(0.03, 0.03, tall, 5), c: p.stage === 3 ? 0x7a6a4a : stem, p: [px, 0.08 + tall / 2, pz] });
			if (p.stage === 2) heads.push({ g: new t.SphereGeometry(0.17, 10, 8), c: Number.parseInt(p.color.slice(1), 16), p: [px, 0.08 + tall + 0.08, pz] });
		}
		if (parts.length) group.add(solidMesh(t, parts, "bed"));
		if (heads.length) group.add(solidMesh(t, heads, "bed-heads", 0.7));
		return e;
	}
	if (obj.kind === "tree") {
		// a planted tree (engine/commands/trees.ts): the scenery's tree or conifer, smaller while it grows; its ripe crop as
		// little balls in the fruit's colour round the crown
		const k = [0.35, 0.65, 1][obj.treeStage ?? 2]!, look = placeLook(obj.id);
		const form = obj.model === "conifer" || TREE_SORT_MODELS.has(obj.model ?? "") ? (obj.model as PlantModel) : "tree";
		const tree = propMesh(t, plantGeometry(t, form, look.variant % PLANT_VARIANTS));
		tree.scale.setScalar(k); tree.rotation.y = look.turn; group.add(tree);
		group.add(propShadow(t, 1.1 * k, 1.1 * k));
		// a pollard willow with its rods grown, ready to be cut
		if (obj.ripe && obj.cut && form === "willow") { const rods = propMesh(t, willowRods(t, look.variant % PLANT_VARIANTS)); rods.scale.setScalar(k); rods.rotation.y = look.turn; group.add(rods); }
		if (obj.ripe && !obj.cut) {
			// the seven fruits are one mesh, made once per colour and size
			const colour = Number.parseInt((obj.color ?? "#d8402a").slice(1), 16);
			group.add(new t.Mesh(cached(`fruit:${form}:${colour}:${k}`, () => { const at = FRUIT_AT[form] ?? FRUIT_AT.tree!; return merge(t, [0, 1, 2, 3, 4, 5, 6].map((i): Part => { const a = (i / 7) * Math.PI * 2; return { g: form === "pear" ? new t.SphereGeometry(0.06, 8, 6).scale(0.85, 1.3, 0.85) : new t.SphereGeometry(form === "berry" || form === "heath" ? 0.034 : form === "olive" ? 0.042 : 0.06, 8, 6), c: colour, p: [Math.cos(a) * at.out * k, (at.low + (i % 3) * at.step) * k, Math.sin(a) * at.out * k], m: "none" }; }), "fruit"); }), plainMaterial(t, 0.6)));
		}
		return e;
	}
	if (obj.kind === "field") {
		// ploughed soil in rows along x (soil3d.ts); on it by the stage short green shoots, or tall stalks in the crop's colour
		const w = obj.w ?? 1, d = obj.h ?? 1, stage = obj.fieldStage ?? "brach";
		// the soil and its ridges are one mesh, the rows of the crop another; a sowing in progress: the ridges so far
		const crops: Part[] = [], rows = Math.max(2, d * 2);
		group.add(new t.Mesh(soilGeometry(t, stage === "brach" ? "fallow" : "field", w, d, placeLook(obj.id).variant, stage === "saat" ? { rows: Math.ceil((obj.progress ?? 0) * rows) } : {}), soilMaterial(t)));
		if (obj.fenced) group.add(propMesh(t, fenceGeometry(t, w, d))); // deer keep out (wild.ts)
		if (stage === "brach" || stage === "saat") return e;
		if (obj.cropModel) {
			const ripe = stage === "reif" || stage === "spaet", color = Number.parseInt((obj.color ?? "#d9b44a").slice(1), 16);
			const crop = propMesh(t, fieldCropGeometry(t, obj.cropModel, w, d, ripe ? 1 : 0.4, color, stage === "spaet")); crop.position.y = SOIL_TOP; group.add(crop);
			return e;
		}
		const colour = new t.Color(stage === "reif" || stage === "spaet" ? Number.parseInt((obj.color ?? "#d9b44a").slice(1), 16) : 0x5f9a3a);
		if (stage === "spaet") colour.multiplyScalar(0.7);
		const tall = stage === "waechst" ? 0.18 : 0.42;
		for (let r = 0; r < rows; r++) {
			const z = -d / 2 + (r + 0.5) * (d / rows);
			crops.push({ g: new t.BoxGeometry(w * 0.88, tall, 0.14), c: colour.getHex(), p: [0, 0.1 + tall / 2, z] });
		}
		if (crops.length) group.add(solidMesh(t, crops, "field-rows", 0.9));
		return e;
	}
	// houses, sites, ruins, the fire and exits are models (props3d.ts), a variant per thing (its id)
	const w = obj.w ?? 1, d = obj.h ?? 1, variant = placeLook(obj.id).variant;
	if (obj.kind === "ruin") {
		group.add(propShadow(t, w * 1.05, d * 1.05), propMesh(t, ruinGeometry(t, w, d, variant)));
		return e;
	}
	if (obj.kind === "building" || obj.kind === "site") {
		const color = Number.parseInt((obj.color ?? "#8a6a44").slice(1), 16);
		group.add(propShadow(t, w * 1.15, d * 1.15));
		const body = propMesh(t, obj.kind === "building" ? (buildingModel(t, obj.plan, (obj.turn ?? 0) % 2 ? d : w, (obj.turn ?? 0) % 2 ? w : d, variant) ?? buildingGeometry(t, obj.plan, w, d, color, variant, obj.herd, obj.herdCount, obj.herdYoung)) : siteGeometry(t, obj.plan, w, d, color, obj.progress ?? 0));
		if (obj.turn) body.rotation.y = turned(obj.turn);
		// a jetty's deck stands above the water: a tap on it is its cell (pointer, cell), not the water the ray meets behind it
		if (obj.kind === "building" && obj.plan === "steg") body.userData.deck = true;
		// likewise every building: a tap on the scarecrow's hat, a roof or a hen is that building, not the grass seen behind it
		else if (obj.kind === "building") Object.assign(body.userData, { deck: true, of: obj.id });
		group.add(body);
		// one's own site says so above it
		if (obj.kind === "site" && obj.ownerId === me) { const mark = label(t, "Deine Baustelle", "#dfff73"); mark.position.y = 1.3; group.add(mark); }
		// a coop with a fence round it (foxes keep out), a dog or cat on guard at its front corner (wild.ts, animals.ts)
		if (obj.kind === "building" && obj.fenced) group.add(propMesh(t, fenceGeometry(t, w + 0.5, d + 0.5)));
		if (obj.kind === "building" && obj.plan === "leuchtturm") e.beam = lighthouseLamp(t, group);
		if (obj.kind === "building" && obj.plan === "fischteich" && (obj.herd === "karpfen" || obj.herd === "forelle")) { e.pond = pondFish(t, obj.herd, w, d, obj.x * 31 + obj.y, propMaterial(t), obj.herdCount); e.pond.swim(0); group.add(e.pond.group); }
		if (obj.kind === "building" && obj.plan === "gewaechshaus") { const odd = (obj.turn ?? 0) % 2, panes = glassPanes(t, greenhouseGlass(t, odd ? d : w, odd ? w : d)); panes.rotation.y = turned(obj.turn); group.add(panes); }
		if (obj.kind === "building" && obj.keeper) { const k = propMesh(t, keeperGeometry(t, obj.keeper, variant)); k.position.set(w / 2 + 0.05, 0, d / 2 + 0.05); k.rotation.y = 0.6; group.add(k); }
		return e;
	}
	if (obj.kind === "animal") {
		// a hare, deer, fox, mouse or gull (wild.ts): it hops or trots and looks where it goes (step)
		const body = propMesh(t, wildGeometry(t, obj.animal, variant)); body.rotation.y = (variant / 3) * Math.PI * 2; body.name = "body";
		if (obj.animal === "gluehwuermchen") { e.friend = "glows"; group.add(glowing(t)); return e; }
		if (obj.friend && ROOTED.has(obj.animal ?? "")) { e.friend = "stands"; group.add(propShadow(t, 0.2, 0.2), body); return e; }
		if (obj.friend && SWIMMERS.has(obj.animal ?? "")) { e.friend = "swims"; group.add(body); return e; }
		if (obj.friend) { e.friend = FLIERS.has(obj.animal ?? "") ? "flies" : "sits"; group.add(propShadow(t, 0.22, 0.22), body); return e; }
		const size = obj.animal === "reh" ? 0.8 : obj.animal === "maus" ? 0.2 : obj.animal === "moewe" ? 0.35 : 0.5;
		group.add(propShadow(t, size, size), body);
		return e;
	}
	if (obj.kind === "beacon") {
		group.add(propShadow(t, 1.1, 1.1), propMesh(t, fireGeometry(t)));
		const cone = new t.Mesh(new t.ConeGeometry(0.17, 0.5, 7), new t.MeshStandardMaterial({ color: 0xffa23a, emissive: 0xff7a14, emissiveIntensity: 1.6, transparent: true, opacity: 0.92, flatShading: true })); cone.position.y = 0.6; group.add(cone);
		const light = steadyLight(new t.PointLight(0xff9d32, 0, 4)); light.position.y = 0.85; group.add(light);
		e.flame = { light, cone };
	} else if (obj.kind === "scenery") {
		const w = obj.w ?? 1, d = obj.h ?? 1;
		const mesh = sceneryModel(t, obj.model, w, d, variant) ?? (["huette", "felsen", "mauer", "turm", "meiler"].includes(obj.model ?? "") ? ruinGeometry(t, w, d, variant) : obj.model === "netz" ? fenceGeometry(t, w, d) : obj.model === "steg" || obj.model === "planken" ? jettyGeometry(t, w, d) : siteGeometry(t, undefined, w, d, 0x6b4a2e, 1));
		group.add(propMesh(t, mesh));
	} else if (obj.kind === "exit") {
		const sign = propMesh(t, signGeometry(t)); sign.rotation.y = (variant / 3) * Math.PI * 2; group.add(sign);
		const ferry = isFerry(obj.name), mark = label(t, tr(obj.to ?? obj.name), ferry ? "#9fdcff" : "#dfff73"); mark.position.y = 1.1; group.add(mark);
		// the one marked patch one leaves by, arrows on it pointing out over the rim (exits.ts): green for a way, blue for the ferry
		group.add(exitMat(t, obj.w ?? 1, obj.h ?? 1, out, ferry));
	} else if (fishItem(obj.icon)) {
		// a fish (fresh or smoked) lies on its side on the ground instead of its picture (fish3d.ts)
		const f = fishItem(obj.icon)!, fish = fishModel(t, f.kind, propMaterial(t), f.smoked);
		fish.group.rotation.x = Math.PI / 2; fish.group.position.y = 0.03; fish.group.scale.setScalar(1.4); fish.tail.rotation.y = 0.25;
		const turn = new t.Group(); turn.rotation.y = (variant / 3) * Math.PI * 2; turn.add(fish.group);
		group.add(propShadow(t, 0.45, 0.2), turn);
	} else if (itemGeometry(t, obj.icon, variant)) {
		// a thing with a model lies on the ground (items3d.ts), its shadow the sun's and the room's occlusion
		const thing = new t.Mesh(itemGeometry(t, obj.icon, variant)!, plainMaterial(t, 0.75)); thing.rotation.y = placeLook(obj.id).turn; thing.scale.setScalar(ITEM_SIZE); group.add(thing);
	} else if (obj.icon) {
		// the thing's picture as a small sign that always faces the camera
		const sprite = new t.Sprite(new t.SpriteMaterial({ map: iconTexture(t, obj.icon), transparent: true, alphaTest: 0.1 }));
		sprite.position.y = 0.28; sprite.scale.set(0.5, 0.5, 1);
		// a shadow on the ground at its foot, so it lies there instead of floating: wider than the picture and a little
		// towards the camera (it looks from the south), where the upright picture does not hide it
		const shade = contactShadow(t, 0.62, 0.36); shade.position.z = 0.08;
		group.add(shade, sprite);
	} else {
		const rock = new t.Mesh(new t.DodecahedronGeometry(0.15), new t.MeshStandardMaterial({ color: Number.parseInt(obj.glyph?.color.slice(1) ?? "b9c26d", 16), roughness: 0.85 })); rock.position.y = 0.16; group.add(contactShadow(t, 0.42, 0.36), rock);
	}
	return e;
}

/** How high the middle of a figure's body stands over its cell (world units). */
const FIGURE_MIDDLE = 0.6;
const nameAt = { v: null as import("three").Vector3 | null };
/** The figures' names lifted on the screen until none covers another (touch.ts liftLabels): a name is drawn the same size
 *  at every distance, so four figures side by side would carry four names in one place. */
function liftNames(s: Scene3D, me: string): void {
	const v = (nameAt.v ??= new s.t.Vector3()), boxes: LabelBox[] = [], labels = new Map<string, import("three").Sprite>();
	const w = s.size.w || 1, h = s.size.h || 1;
	for (const [id, e] of s.chars) {
		const label = e.obj.children.find((o) => o.userData.label) as import("three").Sprite | undefined;
		if (!label || !label.visible || !e.obj.visible) continue;
		v.copy(e.obj.position); v.y += label.position.y; v.project(s.camera);
		if (v.z > 1) continue;
		const [, rowPx] = label.userData.px as [number, number], textPx = (label.userData.textPx as number | undefined) ?? 120;
		// the text's own height is about half the sprite's (its canvas leaves room round it)
		const tall = rowPx * 0.55, cx = ((v.x + 1) / 2) * w, cy = ((1 - v.y) / 2) * h;
		boxes.push({ id, x: cx - textPx / 2, y: cy - tall / 2, w: textPx, h: tall, first: id === me });
		labels.set(id, label);
	}
	const lifts = boxes.length > 1 ? liftLabels(boxes) : new Map<string, number>();
	for (const [id, label] of labels) label.center.y = 0.5 - (lifts.get(id) ?? 0) / (label.userData.px as [number, number])[1];
}

/** A thing's picture as a texture, loaded once per URL and kept sharp (pixel art). */
const iconTextures = new Map<string, import("three").Texture>();
function iconTexture(t: T, url: string): import("three").Texture {
	let tex = iconTextures.get(url);
	if (!tex) {
		tex = new t.TextureLoader().load(url);
		tex.magFilter = t.NearestFilter; tex.minFilter = t.NearestFilter; tex.colorSpace = t.SRGBColorSpace;
		tex.userData.shared = true; // kept when a thing goes (dispose)
		iconTextures.set(url, tex);
	}
	return tex;
}

function label(t: T, text: string, color: string): import("three").Sprite {
	const canvas = document.createElement("canvas"), ctx = canvas.getContext("2d")!;
	canvas.width = 256; canvas.height = 48; ctx.font = "600 22px sans-serif"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
	ctx.lineWidth = 5; ctx.strokeStyle = "rgba(0,0,0,.8)"; ctx.strokeText(text.slice(0, 24), 128, 24); ctx.fillStyle = color; ctx.fillText(text.slice(0, 24), 128, 24);
	// how wide the name is on the screen (the canvas's 256 px are drawn 180 px wide): liftNames keeps them apart
	const textPx = (Math.min(256, ctx.measureText(text.slice(0, 24)).width + 10) * 180) / 256;
	const texture = new t.CanvasTexture(canvas); texture.colorSpace = t.SRGBColorSpace;
	// the same size on the screen at every zoom (v2): close up a name no longer covers the figure
	const sprite = new t.Sprite(new t.SpriteMaterial({ map: texture, transparent: true, depthTest: false, sizeAttenuation: false }));
	sprite.position.y = 1.4; sprite.userData.px = [180, 34]; sprite.userData.textPx = textPx; sprite.renderOrder = 10; sprite.userData.label = true; return sprite;
}

/** The visual height of a cell: the tile's own height. (terrain3d's small per-cell variation is left out here: even a
 *  hundredth of a unit between neighbours shows as a dark seam between the tiles.) */
function surface(room: MapRendererProps["room"], world: MapRendererProps["world"], x: number, y: number): number {
	const key = room.ground[y]?.[x] ?? "";
	return tile3d(key, !!world.tiles[key]?.walk).height;
}

const AREA = AREA_KINDS;
/** The highest and the lowest ground under a field, bed or building: it stands on the highest (else the higher terrace
 *  next to it would cover it), with a plinth of earth down to the lowest. */
function areaGround(s: Scene3D, o: ObjView): { top: number; bottom: number } {
	let top = -Infinity, bottom = Infinity;
	for (let y = o.y; y < o.y + (o.h ?? 1); y++) for (let x = o.x; x < o.x + (o.w ?? 1); x++) { const g = surface(s.room, s.world, x, y); top = Math.max(top, g); bottom = Math.min(bottom, g); }
	return { top, bottom };
}

/** The world position of a cell, standing on its ground (or on the field, bed or building over it). */
function at(s: Scene3D, x: number, y: number, above: number): import("three").Vector3 {
	const { w, h } = dims(s.room);
	return new s.t.Vector3(toWorld(x, w), (s.raised.get(`${x},${y}`) ?? surface(s.room, s.world, x, y)) + above, toWorld(y, h));
}

/** The world units between two blocks on the island level. */
const ISLAND_GAP = 5;
/** The other rooms of the island this one lies on, as blocks round it at their places on the world map (AtlasView x, y:
 *  one step per room), each with a lid of flat tile colours greyed by its fog, and a name card with how many are there.
 *  The room's own name card floats over its own block. Tapping a block does nothing: changing rooms stays a command. */
function buildIsland(s: Scene3D, atlas: AtlasView, state: AtlasState): import("three").Group {
	const { t, room, world } = s, group = new t.Group(); group.userData.owned = true;
	const here = atlas.rooms.find((r) => r.roomId === room.roomId);
	if (!here) return group;
	const { W: w, H: h } = extent(room), cards = new t.Group(); cards.userData.cards = true;
	const mids: Array<{ x: number; z: number }> = [];
	for (const r of atlas.rooms) {
		if (r.island !== here.island) continue;
		const x = (r.x - here.x) * (w + ISLAND_GAP), z = (r.y - here.y) * (h + ISLAND_GAP);
		if (r.roomId !== room.roomId) {
			const block = islandBlock(t, r.ground, world.tiles, (state.fog[r.roomId] ?? 0) / 3.5);
			block.position.set(x, 0, z); group.add(block);
		}
		mids.push({ x, z });
	}
	group.add(cards);
	islandCards(s, atlas, state, group);
	const mx = mids.reduce((a, m) => a + m.x, 0) / mids.length, mz = mids.reduce((a, m) => a + m.z, 0) / mids.length;
	s.islandMid = { x: mx, z: mz, reach: Math.max(...mids.map((m) => Math.hypot(m.x - mx, m.z - mz))) + Math.hypot(w, h) / 2 };
	return group;
}

const BUBBLE_MS = 8000, BUBBLE_ZOOM = 1.6;
/** A speech bubble: the speaker's words on a light card with a tail, the same size on the screen. */
function bubble(t: T, text: string): import("three").Sprite {
	const canvas = document.createElement("canvas"), g = canvas.getContext("2d")!;
	canvas.width = 512; canvas.height = 160; g.font = "500 30px sans-serif"; g.textBaseline = "middle";
	const words = text.split(/\s+/), lines: string[] = [];
	for (const word of words) { const last = lines[lines.length - 1]; if (last !== undefined && g.measureText(`${last} ${word}`).width < 440) lines[lines.length - 1] = `${last} ${word}`; else lines.push(word); }
	const shown = lines.slice(0, 2); if (lines.length > 2) shown[1] = `${shown[1]!.slice(0, 26)}…`;
	const wide = Math.min(500, Math.max(...shown.map((l) => g.measureText(l).width)) + 40), high = 24 + shown.length * 38;
	g.fillStyle = "rgba(244,234,208,.96)"; g.beginPath(); g.roundRect((512 - wide) / 2, 4, wide, high, 18); g.fill();
	g.beginPath(); g.moveTo(240, 4 + high); g.lineTo(256, 4 + high + 22); g.lineTo(272, 4 + high); g.fill();
	g.fillStyle = "#2b2418"; shown.forEach((l, i) => g.fillText(l, (512 - wide) / 2 + 20, 4 + 12 + 19 + i * 38));
	const texture = new t.CanvasTexture(canvas); texture.colorSpace = t.SRGBColorSpace;
	const sprite = new t.Sprite(new t.SpriteMaterial({ map: texture, transparent: true, depthTest: false, sizeAttenuation: false, fog: false }));
	sprite.center.set(0.5, 0); sprite.userData.px = [290, 91]; sprite.position.y = 1.85; sprite.renderOrder = 11;
	return sprite;
}
/** Puts a bubble over each figure whose name said something in the last seconds (the latest line wins), and takes off the
 *  ones that are over. */
function speak(s: Scene3D, said: Array<{ from: string; text: string; at: number }>): void {
	const now = Date.now(), latest = new Map<string, { text: string; at: number }>();
	for (const m of said) if (now - m.at < BUBBLE_MS) latest.set(m.from, m);
	for (const [id, e] of s.chars) {
		const m = e.shown ? latest.get(e.shown) : undefined, had = s.bubbles.get(id), key = m ? `${m.at}:${m.text}` : "";
		if (had && had.key === key) continue;
		if (had) { e.obj.remove(had.sprite); dispose(had.sprite); s.bubbles.delete(id); }
		if (!m) continue;
		// the log line names the speaker first ("Name: text"); the bubble stands over them already
		const words = m.text.startsWith(`${e.shown}:`) ? m.text.slice(e.shown!.length + 1).trim() : m.text;
		const sprite = bubble(s.t, words); sprite.visible = s.zoom >= BUBBLE_ZOOM; fitSprites(s, sprite);
		e.obj.add(sprite); s.bubbles.set(id, { sprite, until: m.at + BUBBLE_MS, key });
	}
}
/** Every frame: bubbles show only up close and go when their time is over. */
function bubbleTick(s: Scene3D): void {
	if (!s.bubbles.size) return;
	const now = Date.now(), near = s.zoom >= BUBBLE_ZOOM;
	for (const [id, b] of s.bubbles) {
		if (now > b.until) { b.sprite.parent?.remove(b.sprite); dispose(b.sprite); s.bubbles.delete(id); continue; }
		b.sprite.visible = near;
	}
}

/** The name cards over the island's blocks: each room's name and how many are there, drawn again when the counts change. */
function islandCards(s: Scene3D, atlas: AtlasView, state: AtlasState, group = s.island): void {
	const cards = group?.children.find((o) => o.userData.cards);
	const here = atlas.rooms.find((r) => r.roomId === s.room.roomId);
	if (!cards || !here) return;
	for (const c of [...cards.children]) { cards.remove(c); dispose(c); }
	const { W: w, H: h } = extent(s.room);
	for (const r of atlas.rooms) {
		if (r.island !== here.island) continue;
		const [humans = 0, npcs = 0] = state.people[r.roomId] ?? [];
		const card = nameCard(s.t, r.name, humans + npcs, r.roomId === s.room.roomId);
		card.position.set((r.x - here.x) * (w + ISLAND_GAP), 1.2, (r.y - here.y) * (h + ISLAND_GAP) - r.ground.length / 2 - 1);
		cards.add(card);
	}
	fitSprites(s, cards);
}

/** Names, cards and bubbles keep a size in screen pixels (`userData.px`, width and height): a sprite without size
 *  attenuation is measured in parts of the view's height, so the same name would be tiny on a phone held sideways and
 *  large on one held upright. */
function fitSprites(s: Scene3D, root: O3): void {
	const perPx = (2 * Math.tan((s.camera.fov * Math.PI) / 360)) / Math.max(1, s.size.h || 900);
	root.traverse((o) => { const px = o.userData.px as [number, number] | undefined; if (px) { o.layers.set(1); o.scale.set(px[0] * perPx, px[1] * perPx, 1); } });
}

/** Every mesh of `root` casts a shadow; the ground and the things lying on it also take them (`receive`). Sprites and the
 *  soft blobs under things neither cast nor take one. */
function shade(root: O3, receive: boolean): void {
	root.traverse((o) => {
		const m = o as import("three").Mesh;
		if (!m.isMesh) return;
		// under water nothing casts or takes the sun's shadow (block3d.ts: the sea side, the seabed, the fish)
		if (m.userData.unshaded) { m.castShadow = m.receiveShadow = false; return; }
		const basic = (Array.isArray(m.material) ? m.material[0] : m.material)?.type === "MeshBasicMaterial";
		m.castShadow = !basic; m.receiveShadow = receive && !basic;
	});
}
/** Fits the shadow map to the room: an orthographic box round the block, the light where the clock puts it (daylight). */
function lightRoom(s: Scene3D): void {
	const { W, H } = extent(s.room), r = Math.hypot(W, H) / 2 + 2, cam = s.sun.shadow.camera;
	cam.left = -r; cam.right = r; cam.top = r; cam.bottom = -r; cam.near = 0.5; cam.far = r * 4; cam.updateProjectionMatrix();
	s.lightFor = ""; s.lightAt = 0;
}
/** How bright the picture is under the tone curve, the sun's and the moon's light, and the sky's light on everything. */
/** The pixel ratio at full sharpness: the screen's, at most 2. */
const deviceRatio = () => Math.min(2, window.devicePixelRatio || 1);
/** The measuring mode (closeup3d.ts fixedRatio): the page's `?ratio=` fixes the pixel ratio and holds sharpen() off. */
const FIXED_RATIO = typeof location === "undefined" ? null : fixedRatio(location.search);
const fullRatio = () => FIXED_RATIO ?? deviceRatio();
function setRatio(s: Scene3D): void {
	s.renderer.setPixelRatio(Math.max(Math.min(SHARP.floor, fullRatio()), fullRatio() * s.sharp.scale));
	s.size = { w: 0, h: 0 }; resize(s);
	// the shadow map gives way with the picture; its softness is in texels, so it follows the size and a shadow's edge
	// stays as wide on the ground
	const side = shadowSizeAt(s.sharp.scale), shadow = s.sun.shadow;
	if (shadow.mapSize.x !== side) { shadow.mapSize.set(side, side); shadow.radius = SHADOW_SOFT * side / 4096; shadow.map?.dispose(); shadow.map = null; s.shadowAt = -Infinity; }
}
/** How soft a shadow's edge is, in texels of the full map (4096). */
const SHADOW_SOFT = 2.5;

/** The parts of the picture a device is asked about, one left out at a time (`leave(s, true)`, and put back). */
const PARTS: Array<{ name: string; leave(s: Scene3D, out: boolean): void }> = [
	{ name: "alles", leave() {} },
	{ name: "ohne Verdeckung", leave(s, out) { s.post.leaveOut({ ao: out }); } },
	{ name: "ohne Verdeckung, Bloom", leave(s, out) { s.post.leaveOut({ ao: out, bloom: out }); } },
	{ name: "ohne Schatten", leave(s, out) { s.sun.castShadow = !out; s.shadowAt = -Infinity; } },
	{ name: "ohne Pflanzen", leave(s, out) { if (s.plants) s.plants.visible = !out; } },
	{ name: "ohne Dinge, Figuren", leave(s, out) { for (const m of [s.objs, s.chars]) for (const e of m.values()) e.obj.visible = !out; } },
	{ name: "nur Boden, Wasser", leave(s, out) { bare(s, out); s.post.leaveOut({ ao: out, bloom: out }); } },
	{ name: "… ohne Nachbearbeitung", leave(s, out) { bare(s, out); s.post.leaveOut({ ao: out, bloom: out, post: out }); } },
	{ name: "… Boden ohne Anisotropie", leave(s, out) { bare(s, out); s.post.leaveOut({ ao: out, bloom: out }); sharpTextures(s.ground, !out); } },
];
/** For measurements: the ground's pictures without their anisotropic filtering, and back. */
function sharpTextures(root: O3 | null, sharp: boolean): void {
	root?.traverse((o) => {
		const m = (o as import("three").Mesh).material;
		if (!m) return;
		for (const x of Array.isArray(m) ? m : [m]) for (const key of ["map", "normalMap", "roughnessMap", "metalnessMap", "aoMap"] as const) {
			const tex = (x as import("three").MeshStandardMaterial)[key];
			if (!tex) continue;
			tex.userData.anisotropy ??= tex.anisotropy;
			const want = sharp ? tex.userData.anisotropy as number : 1;
			if (tex.anisotropy !== want) { tex.anisotropy = want; tex.needsUpdate = true; }
		}
	});
}
/** Only the ground and the water, without shadows: no plants, things or figures. */
function bare(s: Scene3D, out: boolean): void {
	if (s.plants) s.plants.visible = !out;
	for (const m of [s.objs, s.chars]) for (const e of m.values()) e.obj.visible = !out;
	s.sun.castShadow = !out; s.shadowAt = -Infinity;
}
/** A part is left out for this long before its frames count (shaders are made anew), and then measured for this long. */
const PART_SETTLE_MS = 2000, PART_MS = 2500;
/** One frame of the measurement by parts: counts it, and at the end of a part notes its frame time and goes on. */
function measureParts(s: Scene3D, elapsed: number, now: number, drawMs: number): void {
	const p = s.parts!, since = now - p.at;
	if (since >= PART_SETTLE_MS) { p.times.push(elapsed); p.draws.push(drawMs); }
	if (since < PART_SETTLE_MS + PART_MS) return;
	const mean = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0), frame = mean(p.times), part = PARTS[p.step]!;
	if (p.step === 0) p.base = frame;
	p.lines.push(`${part.name}: ${frame.toFixed(0)} ms${p.step ? ` (${frame - p.base >= 0 ? "+" : "−"}${Math.abs(frame - p.base).toFixed(0)})` : ""} · JS ${mean(p.draws).toFixed(0)} ms`);
	part.leave(s, false);
	p.step++; p.at = now; p.times = []; p.draws = [];
	const next = PARTS[p.step];
	if (next) { next.leave(s, true); sayFps({ running: true, remaining: Math.ceil((PARTS.length - p.step) * (PART_SETTLE_MS + PART_MS) / 1000) }); return; }
	const size = s.renderer.getDrawingBufferSize(new s.t.Vector2());
	sayFps({ running: false, fps: p.base ? 1000 / p.base : null, detail: [`Frame-Zeit je Teil · Bild ${size.x}×${size.y} px · Zoom ${s.zoom.toFixed(2)}`, ...p.lines] });
	s.parts = null;
}

/** How often the shadow map is drawn when nothing that casts a shadow moves. */
const SHADOW_EVERY_MS = 1000;
/** `nightLift`: how much the exposure rises in the dark (an eye used to the night), so the land stays readable by moonlight. */
const LIGHT = { exposure: 0.55, sun: 5, moon: 2.4, sky: 0.45, nightLift: 0.6 };
/** On a phone or tablet (a coarse pointer) the night is much lighter: a small screen, often outdoors or dimmed, showed
 *  little more than the lamps at the desktop's night. The moon and the light from all round stronger, the eye more used
 *  to the dark; the day stays as it is (everything below is weighed by the night, 1 − daylight). */
const TOUCH_NIGHT = { moon: 1.6, hemi: 2, nightLift: 2.2 };
/** Day and night from the world's clock (v3): the sun crosses the sky from east to west and the moon follows it, the
 *  shadows turn with them, the sky and its light on everything follow (atmosphere3d.ts), the light is warm near the
 *  horizon, and the lamplit faces of the models glow in the dark (props3d.ts, setNight). Visual only; without a clock it
 *  stays early afternoon. */
const NOON = 0xfff4e0, MOON = 0x8fa6d8, DUSK = 0xff9a4e;
let daylightTone: import("three").Color | null = null;
function daylight(s: Scene3D, clock: { v: import("../shared/worldtime.ts").WorldTimeView; at: number } | null): void {
	const hour = s.hourProbe != null ? s.hourProbe : showNow() ? 22 : clock ? calendar(shownWorldMs(clock.v, clock.at, Date.now())).millisOfDay / WORLD_HOUR_MS : 13;
	const key = `${hour.toFixed(2)}|${s.level}`;
	if (key === s.lightFor) return;
	s.lightFor = key;
	const tone = (daylightTone ??= new s.t.Color());
	const from = shadowLightAt(hour), d = daylightAt(hour), r = Math.hypot(extent(s.room).W, extent(s.room).H) / 2 + 2;
	s.sun.position.set(from.dir[0] * r * 1.6, from.dir[1] * r * 1.6, from.dir[2] * r * 1.6); s.sun.target.position.set(0, 0, 0);
	// under fog the sun is a pale disc: less of its light comes straight, more from all round (the sky's own haze)
	const clear = 1 - s.level * 0.22, touch = isTouch();
	if (from.body === "sun") { s.sun.intensity = LIGHT.sun * from.strength * clear; s.sun.color.setHex(NOON).lerp(tone.setHex(DUSK), from.warm); }
	else { s.sun.intensity = LIGHT.moon * (touch ? TOUCH_NIGHT.moon : 1) * from.strength * clear; s.sun.color.setHex(MOON); }
	s.light = d;
	s.hemi.intensity = 0.12 + 0.9 * (touch ? TOUCH_NIGHT.hemi : 1) * (1 - d);
	s.hemi.color.setHex(0x6a7cae).lerp(tone.setHex(0xd9edff), d);
	s.scene.environmentIntensity = LIGHT.sky; s.renderer.toneMappingExposure = LIGHT.exposure * (1 + (touch ? TOUCH_NIGHT.nightLift : LIGHT.nightLift) * (1 - d));
	s.air.update(hour, s.level); s.post.daylight(d);
	s.shadowAt = -Infinity;
	setNight(Math.min(1, (1 - d) * 1.3));
}

/** The camera looks at the middle of the room (moved by the drag) from a distance that shows all of it at zoom 1; only
 *  dragging, turning and zooming move it. Its elevation follows the zoom (camera3d.ts): steep from afar, flat up close.
 *  The far plane follows the distance, so the room stays in view at the island's end of the slider. */
function positionCamera(s: Scene3D): void {
	if (s.catalogue) return;
	const { W: w, H: h } = extent(s.room), aspect = s.camera.aspect || 1, elevation = cameraElevation(s.zoom, s.tilt);
	// from the approach outwards the view turns from the room to the middle of the island, and may be dragged over all of it
	const toIsland = s.island && s.islandMid.reach > 0 ? clamp((0.6 - s.zoom) / 0.3, 0, 1) : 0, reach = s.islandMid.reach * toIsland;
	s.panX = clamp(s.panX, -w / 2 - reach, w / 2 + reach); s.panZ = clamp(s.panZ, -h / 2 - reach, h / 2 + reach);
	const lookX = s.panX + s.islandMid.x * toIsland, lookZ = s.panZ + s.islandMid.z * toIsland;
	const radius = Math.hypot(w, h) / 2;
	const half = Math.min(Math.atan(Math.tan((s.camera.fov * Math.PI) / 360) * aspect), (s.camera.fov * Math.PI) / 360);
	const d = (radius / Math.sin(half)) * 0.74 / s.zoom;
	s.camera.position.set(lookX + Math.cos(s.angle) * Math.cos(elevation) * d, 0.2 + Math.sin(elevation) * d, lookZ + Math.sin(s.angle) * Math.cos(elevation) * d);
	s.camera.lookAt(lookX, 0.2, lookZ);
	const far = d + radius * 4 + 60;
	if (Math.abs(s.camera.far - far) > 1) { s.camera.far = far; s.camera.updateProjectionMatrix(); }
	s.dist = d; applyFog(s, s.level);
	const cards = s.island?.children.find((o) => o.userData.cards);
	if (cards) cards.visible = s.zoom <= 0.6;
	// the neighbours stand round the room up to the room level; closer in they would only crowd the edges
	for (const o of s.island?.children ?? []) if (!o.userData.cards) o.visible = s.zoom <= 1.2;
	// on the island level the rooms' cards speak; the names of figures and things would only crowd them
	const named = s.zoom > 0.6;
	if (named !== s.named) { s.named = named; for (const m of [s.chars, s.objs]) for (const e of m.values()) e.obj.traverse((o) => { if (o.userData.label) o.visible = named; }); }
}
/** How much of the middle of the room the fog hides, by level (the haze at the camera's distance): 0, 20 %, 35 %, 50 %.
 *  FogExp2 hides 1 − e^−(density·distance)², so the density follows from the distance: a fixed density would drown the
 *  whole room in grey as soon as the camera has to stand far enough away to show all of it. */
const FOG_HIDES = [0, 0.2, 0.35, 0.5];
function applyFog(s: Scene3D, level: number): void {
	if (s.level !== clamp(level, 0, 3)) s.lightAt = 0;
	s.level = clamp(level, 0, 3);
	const hides = FOG_HIDES[s.level]!;
	s.fog.density = hides > 0 ? Math.sqrt(-Math.log(1 - hides)) / Math.max(1, s.dist) : 0;
}
/** Moves the view over the ground so that the own figure, when it stands too near the edge of the picture or outside it,
 *  comes back to the nearest place inside (camera3d.ts intoFrame): softly, or at once with `dt` Infinity. */
function follow(s: Scene3D, dt: number, props: MapRendererProps): void {
	const own = s.chars.get(props.me);
	s.follow = false;
	// on the island level the picture is the island, not the room
	if (!own || s.catalogue || s.zoom <= 0.3) return;
	const t = s.t, body = own.obj.position.clone(); body.y += 0.5;
	s.camera.updateMatrixWorld();
	const behind = body.clone().applyMatrix4(s.camera.matrixWorldInverse).z > -s.camera.near, seen = body.clone().project(s.camera);
	const to = behind ? { x: 0, y: 0 } : intoFrame(seen.x, seen.y, props.insetBottom ? props.insetBottom / Math.max(1, s.size.h) : 0);
	if (!to) return;
	// the point at the figure's height that is seen there now: the view moved by the difference shows the figure there
	const ray = new t.Raycaster(); ray.setFromCamera(new t.Vector2(to.x, to.y), s.camera);
	const there = ray.ray.intersectPlane(new t.Plane(new t.Vector3(0, 1, 0), -body.y), new t.Vector3());
	if (!there) return;
	// the farther out, the faster: on a narrow picture a figure is over its edge in two steps
	const out = behind ? 1 : Math.hypot(seen.x - to.x, seen.y - to.y);
	const dx = body.x - there.x, dz = body.z - there.z, k = 1 - Math.exp(-(7 + 30 * out) * dt), x = s.panX, z = s.panZ;
	s.panX += dx * k; s.panZ += dz * k; positionCamera(s);
	// on until it is there (or the view is at the end of its room)
	s.follow = Math.hypot(dx, dz) > 0.02 && Math.hypot(s.panX - x, s.panZ - z) > 1e-4;
}
/** Sets the drawing size only when it really changed: setSize clears the picture, and a clear that nothing needs is a flicker. */
function resize(s: Scene3D): void {
	const box = s.host.getBoundingClientRect(), w = Math.max(1, Math.round(box.width)), h = Math.max(260, Math.round(box.height || box.width * 0.62));
	if (w !== s.size.w || h !== s.size.h) { s.size = { w, h }; s.renderer.setSize(w, h, false); s.post.resize(w, h); s.camera.aspect = w / h; s.camera.updateProjectionMatrix(); fitSprites(s, s.scene); }
	positionCamera(s);
}

function showCatalogue(s: Scene3D, names: string[], level: ModelLevel): void {
	const { t } = s, previous = s.scene.getObjectByName("model-catalogue");
	if (previous) { s.scene.remove(previous); dispose(previous); }
	for (const child of s.scene.children) if (!(child instanceof t.Light) && child !== s.sun.target) child.visible = false;
	const gallery = new t.Group(); gallery.name = "model-catalogue"; gallery.userData.modelCatalogue = true; gallery.userData.owned = true;
	const columns = 5, rows = Math.ceil(names.length / columns);
	for (const [index, name] of names.entries()) {
		const [kind, model] = name.split(":"), group = new t.Group();
		atModelLevel(level, () => {
			let geometry: import("three").BufferGeometry | null = null;
			if (kind === "plant") geometry = plantGeometry(t, model as PlantModel, 0);
			else if (kind === "crop") geometry = cropGeometry(t, model as Parameters<typeof cropGeometry>[1], 2, 0xd2a181);
			else if (kind === "field") geometry = fieldCropGeometry(t, model as Parameters<typeof fieldCropGeometry>[1], 2, 2, 1, 0xd3b963, false);
			else if (kind === "scenery") geometry = sceneryModel(t, model, 2, 2, 0);
			else if (kind === "wild") geometry = wildGeometry(t, model, 0);
			else if (kind === "keeper") geometry = keeperGeometry(t, model!, 0);
			else if (kind === "pen") geometry = buildingGeometry(t, "gehege", 2, 2, 0x9a7a4a, 0, model);
			else if (kind === "figure") group.add(makeFigure(t, { id: "catalogue", skin: 0, own: true, ai: false }).group);
			else if (kind === "cart" || kind === "train") group.add(object(t, { id: name, kind, name, location: s.room.roomId, x: 0, y: 0 } as ObjView, "").obj);
			else if (kind === "track") {
				const { w, h } = dims(s.room);
				group.add(track(s, { id: name, kind: "track", name, location: s.room.roomId, x: 0, y: 0, runs: [[{ x: w / 2 - 1, y: h / 2 }, { x: w / 2, y: h / 2 }, { x: w / 2 + 1, y: h / 2 + 1 }]] } as ObjView).obj);
			} else if (kind === "liner") geometry = linerGeometry(t, 8);
			else if (kind === "site") geometry = siteGeometry(t, "huette", 2, 2, 0x9a7a4a, 0.6);
			else if (kind === "ruin") geometry = ruinGeometry(t, 2, 2, 0);
			else if (kind === "sign") geometry = signGeometry(t);
			else if (kind === "fire") geometry = fireGeometry(t);
			else if (kind === "fish" || kind === "smoked") { const f = fishModel(t, model as FishKind, propMaterial(t), kind === "smoked"); f.tail.rotation.y = 0.3; group.add(f.group); }
			else if (kind === "fence") geometry = fenceGeometry(t, 2, 2);
			else { geometry = buildingModel(t, name, 2, 2, 0) ?? buildingGeometry(t, name, 2, 2, 0x9a7a4a, 0); if (name === "gewaechshaus") group.add(glassPanes(t, greenhouseGlass(t, 2, 2))); }
			if (geometry) group.add(propMesh(t, geometry));
			prepareModelDetails(t, group);
			group.traverse((o) => { const mesh = o as import("three").Mesh; if (mesh.geometry?.userData.modelVariant) { mesh.geometry = mesh.geometry.userData.modelVariant(level); mesh.userData.modelLevel = level; } if (o.userData.detailOnly) o.visible = level === "near"; });
		});
		const bounds = new t.Box3().setFromObject(group), size = bounds.getSize(new t.Vector3()), factor = Math.min(kind === "fish" || kind === "smoked" ? 9 : 1, 2.8 / Math.max(size.x, size.z), 2.7 / size.y);
		group.scale.setScalar(factor); group.position.set((index % columns - 2) * 3.5, -bounds.min.y * factor, (Math.floor(index / columns) - (rows - 1) / 2) * 4);
		gallery.add(group);
		const plate = new t.Mesh(new t.BoxGeometry(3.1, 0.06, 3.1), new t.MeshStandardMaterial({ color: 0x668e45, roughness: 1 })); plate.position.set(group.position.x, -0.07, group.position.z); gallery.add(plate);
		const caption = label(t, name, "#e5e9ed"); caption.position.set(group.position.x, -0.1, group.position.z + 1.7); gallery.add(caption);
	}
	s.catalogue = true; s.zoom = 1.4; s.scene.add(gallery); shade(gallery, true);
	s.camera.position.set(0, 22, 27); s.camera.lookAt(0, 0, 0); s.camera.updateProjectionMatrix(); fitSprites(s, gallery);
}

function pointer(s: Scene3D, latest: { current: MapRendererProps }, view: { current: { zoomBy: (f: number) => void; turned: (angle: number) => void; tiltBy: (degrees: number) => void } }): void {
	const t = s.t, ray = new t.Raycaster(), mouse = new t.Vector2(), plane = new t.Plane(new t.Vector3(0, 1, 0), -0.25), hit = new t.Vector3();
	/** The point of the ground at a place on the screen. */
	const ground = (x: number, y: number) => {
		const r = s.canvas.getBoundingClientRect(); mouse.set(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
		s.camera.updateMatrixWorld(); ray.setFromCamera(mouse, s.camera);
		return ray.ray.intersectPlane(plane, hit);
	};
	/** The cell under the pointer: where the ray meets the terrain first (the terraces stand at different heights, so a
	 *  flat plane would name the cell behind a raised one); off the terrain, none. */
	const cell = (e: PointerEvent) => {
		const r = s.canvas.getBoundingClientRect(); mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
		s.camera.updateMatrixWorld(); ray.setFromCamera(mouse, s.camera);
		const terrain: import("three").Object3D[] = s.ground?.children.filter((o) => o.userData.pick) ?? [];
		s.scene.traverse((o) => { if (o.userData.deck) terrain.push(o); });
		const { w, h } = dims(s.room);
		const first = ray.intersectObjects(terrain, false)[0];
		if (first) {
			// a point on a wall lies on the line between two cells: a hair into the face it hit is the cell it belongs to
			const p = first.point.clone(), n = first.face?.normal;
			if (n) p.addScaledVector(n, -0.01);
			let x = toCell(p.x, w), y = toCell(p.z, h);
			// what sticks out over its cells (an arm, a roof) still is the building
			const own = first.object.userData.of ? latest.current.objs.get(first.object.userData.of as string) : undefined;
			if (own) { x = Math.min(own.x + (own.w ?? 1) - 1, Math.max(own.x, x)); y = Math.min(own.y + (own.h ?? 1) - 1, Math.max(own.y, y)); }
			if (x >= 0 && y >= 0 && x < w && y < h) return { x, y };
		}
		if (!ground(e.clientX, e.clientY)) return null;
		const x = toCell(hit.x, w), y = toCell(hit.z, h);
		return x >= 0 && y >= 0 && x < w && y < h ? { x, y } : null;
	};
	/** A finger names a figure, a thing or an exit within TOUCH_PX of it on the screen (touch.ts), a figure by its feet or
	 *  the middle of its body; a mouse names the cell. */
	const picked = (e: PointerEvent, at: { x: number; y: number } | null) => {
		if (e.pointerType !== "touch") return at;
		const l = latest.current, r = s.canvas.getBoundingClientRect();
		return touchPick(at, { x: e.clientX, y: e.clientY }, touchTargets(l.chars, l.objs, s.room.roomId, l.me), (x, y, body) => {
			const p = at3(x, y, body ? FIGURE_MIDDLE : 0).project(s.camera);
			return p.z > 1 ? null : { x: r.left + ((p.x + 1) / 2) * r.width, y: r.top + ((1 - p.y) / 2) * r.height };
		});
	};
	const at3 = (x: number, y: number, above: number) => at(s, x, y, above);
	/** The cell of the figure whose speech bubble is under the pointer (a tap there opens that figure's menu: accept an
	 *  offer it made, look at it, chat), or none. */
	// sprites live on layer 1 (fitSprites): a ray of its own sees them
	const talkRay = new t.Raycaster(); talkRay.layers.set(1);
	const bubbleAt = (x: number, y: number) => {
		const shown = [...s.bubbles].filter(([, b]) => b.sprite.visible);
		if (!shown.length) return null;
		const r = s.canvas.getBoundingClientRect(); mouse.set(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
		s.camera.updateMatrixWorld(); talkRay.setFromCamera(mouse, s.camera);
		const first = talkRay.intersectObjects(shown.map(([, b]) => b.sprite), false)[0];
		const id = first && shown.find(([, b]) => b.sprite === first.object)?.[0], c = id ? latest.current.chars.get(id) : undefined;
		return c ? { x: c.x, y: c.y } : null;
	};
	/** The cell of the meadow's animal drawn under the pointer, or none: a ladybird flies over its cell and beside it, so the ray
	 *  meets the grass behind it, and it is far smaller than a finger. */
	const creatureAt = (e: PointerEvent) => {
		const l = latest.current, r = s.canvas.getBoundingClientRect(), seen: Array<{ x: number; y: number; size?: number; cell: { x: number; y: number } }> = [], v = new t.Vector3(), edge = new t.Vector3();
		s.camera.updateMatrixWorld();
		for (const [id, entry] of s.objs) {
			const o = entry.friend && l.objs.get(id);
			if (!o) continue;
			// glow-worms: each light flies a way off their cell, and one taps a light; one that is dark just now is not seen
			if (entry.friend === "glows") {
				for (const light of entry.body?.children ?? []) {
					if (light.scale.x < 0.35) continue;
					light.getWorldPosition(v); edge.setFromMatrixColumn(s.camera.matrixWorld, 0).multiplyScalar(GLOW * light.getWorldScale(new t.Vector3()).x).add(v).project(s.camera); v.project(s.camera);
					if (v.z <= 1) seen.push({ x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height, size: Math.hypot((edge.x - v.x) * r.width, (edge.y - v.y) * r.height) / 2, cell: { x: o.x, y: o.y } });
				}
				continue;
			}
			(entry.body ?? entry.obj).getWorldPosition(v).project(s.camera);
			if (v.z <= 1) seen.push({ x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height, cell: { x: o.x, y: o.y } });
		}
		return nearestSeen({ x: e.clientX, y: e.clientY }, seen, e.pointerType === "touch" ? CREATURE_PX.touch : CREATURE_PX.mouse)?.cell ?? null;
	};
	// for automated checks in development only: the cell a screen point names, and where a point of a cell is on the screen
	if (process.env.NODE_ENV !== "production") Object.assign(s.canvas, {
		probeCell: (clientX: number, clientY: number) => cell({ clientX, clientY } as PointerEvent),
		probeBubble: (clientX: number, clientY: number) => bubbleAt(clientX, clientY),
		probeDetail: () => {
			const barrels: Array<{ near: boolean; distance: number }> = [];
			s.scene.traverse((o) => { const mesh = o as import("three").Mesh; if (String(mesh.geometry?.userData.model ?? "").startsWith("barrel")) barrels.push({ near: mesh.userData.modelLevel === "near", distance: s.camera.position.distanceTo(mesh.getWorldPosition(new t.Vector3())) }); });
			return { barrels, blur: closeBlur(s.zoom) };
		},
		/** the whole state of the view, for measurements */
		probeState: () => s,
		probeView: () => ({ zoom: s.zoom, angle: s.angle, tilt: s.tilt, elevation: cameraElevation(s.zoom, s.tilt), bubbles: s.bubbles.size }),
		probeCatalogue: (names: string[], level: ModelLevel = "room") => showCatalogue(s, names, level),
		probeModels: () => {
			const models: Array<{ name: string; level: string; triangles: number }> = [];
			s.scene.traverse((o) => { const mesh = o as import("three").Mesh; if (mesh.geometry?.userData.modelVariant) models.push({ name: mesh.geometry.userData.model, level: mesh.userData.modelLevel ?? "room", triangles: mesh.geometry.getAttribute("position").count / 3 }); });
			return models;
		},
		/** a world hour for the light instead of the clock (screenshots of the night) */
		probeHour: (hour: number | null) => { s.hourProbe = hour; s.lightAt = 0; },
		/** the light as set: the fog's colour (the sky near the horizon), the sun's strength, the daylight */
		probeLight: () => ({ fog: s.fog.color.toArray(), sun: s.sun.intensity, daylight: s.light, level: s.level }),
		/** the numbers of the picture (post3d.ts), to try others */
		/** other numbers for the light (LIGHT), the picture (POST) and the occlusion (AO), to try them */
		probeTune: (light: Partial<typeof LIGHT>, post: Partial<typeof POST> = {}, ao: Partial<typeof AO> = {}) => { Object.assign(LIGHT, light); Object.assign(POST, post); Object.assign(AO, ao); tuneAo(); s.aoDue = true; s.aoAt = -Infinity; s.post.tune(); s.lightFor = ""; s.lightAt = 0; },
		/** a fog level instead of the room's (0 to 3) */
		probeFog: (level: number) => applyFog(s, level),
		probeScreen: (x: number, y: number, dx = 0, dz = 0) => { const p = at(s, x, y, 0).add(new t.Vector3(dx, 0, dz)).project(s.camera), r = s.canvas.getBoundingClientRect(); return { x: r.left + ((p.x + 1) / 2) * r.width, y: r.top + ((1 - p.y) / 2) * r.height }; },
	});
	let down: { x: number; y: number; at: { x: number; y: number } | null; talk?: boolean; long: boolean; turn: boolean; timer: ReturnType<typeof setTimeout> } | null = null;
	/** Degrees of tilt per px the two fingers move up or down together. */
	const TILT_PER_PX = 0.15;
	const fingers = pinch();
	const onDown = (e: PointerEvent) => {
		if (e.button === 2) return;
		// a second finger: a pinch, no tap, no long press, no turn
		if (fingers.down(e.pointerId, e.clientX, e.clientY)) { if (down) clearTimeout(down.timer); if (dragged) view.current.turned(s.angle); down = null; dragged = false; return; }
		if (fingers.active) return;
		// the wheel held down turns the view (no tap, no menu)
		if (e.button === 1) { e.preventDefault(); down = { x: e.clientX, y: e.clientY, at: null, long: false, turn: true, timer: setTimeout(() => {}, 0) }; return; }
		// a speech bubble stands over its speaker (also over the sea): a tap on it is a tap on the speaker's menu
		// likewise an animal of the meadow: its menu says what it is
		const talk = bubbleAt(e.clientX, e.clientY) ?? creatureAt(e), at = talk ?? picked(e, cell(e)); down = { x: e.clientX, y: e.clientY, at, talk: !!talk, long: false, turn: false, timer: setTimeout(() => { if (down?.at) { down.long = true; latest.current.onMenu(down.at.x, down.at.y, e.clientX, e.clientY); } }, LONG_PRESS_MS) };
	};
	// dragging moves the view over the ground as in 2D, the ground stays under the pointer; with the wheel held down or
	// with Shift it turns the view
	// around the room (the camera follows the pointer live, the angle is kept when the pointer is lifted)
	let last = { x: 0, y: 0 }, dragged = false;
	const onMove = (e: PointerEvent) => {
		const spread = fingers.move(e.pointerId, e.clientX, e.clientY);
		// two fingers zoom and turn at once: the room turns with them (the state too: its effect would set the old angle back)
		if (spread !== null) {
			s.held = true; s.follow = false;
			// two fingers up or down together tilt the camera (as Alt+wheel does), the rest of the gesture only that; a finger
			// up makes the view flatter, down steeper
			if (fingers.gesture === "tilt") {
				const d = fingers.lift * TILT_PER_PX;
				if (d) { view.current.tiltBy(d); s.tilt = clampTilt(s.tilt + d); positionCamera(s); }
				fingers.rebase();
				return;
			}
			if (fingers.gesture === null) return; // not clear yet: neither zoom nor turn for the first few px
			// what lies between the fingers stays there: the view moves over the ground by what the zoom and the turn shifted
			const c = fingers.center!, before = ground(c.x, c.y)?.clone(), a = s.angle - fingers.twist, z = clampZoom(s.zoom * spread);
			view.current.zoomBy(spread); view.current.turned(a);
			s.angle = a; s.zoom = z; positionCamera(s);
			const after = ground(c.x, c.y);
			if (before && after) { s.panX += before.x - after.x; s.panZ += before.z - after.z; positionCamera(s); }
			fingers.rebase();
			return;
		}
		if (!down) return;
		if (!dragged && Math.hypot(e.clientX - down.x, e.clientY - down.y) > DRAG_PX) { dragged = true; clearTimeout(down.timer); down.at = null; last = { x: down.x, y: down.y }; s.canvas.setPointerCapture?.(e.pointerId); }
		if (!dragged) return;
		s.held = true; s.follow = false; // the player looks round
		const dx = e.clientX - last.x, dy = e.clientY - last.y; last = { x: e.clientX, y: e.clientY };
		if (down.turn || e.shiftKey) s.angle += dx * 0.008; // the room turns with the pointer
		else {
			// world units per pixel at the point looked at; the ground is foreshortened in depth by the camera's elevation
			const unit = (2 * s.dist * Math.tan((s.camera.fov * Math.PI) / 360)) / Math.max(1, s.size.h);
			const fx = -Math.cos(s.angle), fz = -Math.sin(s.angle); // forward on the ground; right is (-fz, fx)
			const side = dx * unit, depth = (dy * unit) / Math.sin(cameraElevation(s.zoom, s.tilt));
			s.panX += fz * side + fx * depth; s.panZ += -fx * side + fz * depth;
		}
		positionCamera(s);
	};
	const onUp = (e: PointerEvent) => { fingers.up(e.pointerId); if (!fingers.active) s.held = false; if (!down) return; clearTimeout(down.timer); if (down.at && !down.long) { if (down.talk) latest.current.onMenu(down.at.x, down.at.y, e.clientX, e.clientY); else latest.current.onCell(down.at.x, down.at.y); } if (dragged) view.current.turned(s.angle); dragged = false; down = null; };
	// a click of the wheel scrolls the page by itself in some browsers: not on the map
	const onMouseDown = (e: MouseEvent) => { if (e.button === 1) e.preventDefault(); };
	let mapAlt = false;
	const onMapAlt = (e: KeyboardEvent) => {
		if (e.key !== "Alt") return;
		if (e.type === "keyup" && mapAlt) { e.preventDefault(); mapAlt = false; return; }
		if (s.canvas.matches(":hover") && !e.ctrlKey && !e.metaKey) { e.preventDefault(); mapAlt = e.type === "keydown"; }
	};
	const onBlur = () => { mapAlt = false; };
	window.addEventListener("keydown", onMapAlt, true); window.addEventListener("keyup", onMapAlt, true); window.addEventListener("blur", onBlur);
	const onWheel = (e: WheelEvent) => { e.preventDefault(); const action = wheelView(e.deltaY, e.altKey); if (e.altKey) { mapAlt = true; view.current.tiltBy(action.tiltDelta); } else view.current.zoomBy(action.zoomFactor); };
	const onContext = (e: MouseEvent) => { e.preventDefault(); const at = creatureAt(e as PointerEvent) ?? cell(e as PointerEvent); if (at) latest.current.onMenu(at.x, at.y, e.clientX, e.clientY); };
	Object.assign(s.canvas.dataset, { map3d: "1" }); s.canvas.addEventListener("pointerdown", onDown); s.canvas.addEventListener("pointermove", onMove); s.canvas.addEventListener("pointerup", onUp); s.canvas.addEventListener("pointercancel", onUp); s.canvas.addEventListener("contextmenu", onContext); s.canvas.addEventListener("wheel", onWheel, { passive: false }); s.canvas.addEventListener("mousedown", onMouseDown);
	(s.canvas as HTMLCanvasElement & { mapCleanup?: () => void }).mapCleanup = () => { if (down) clearTimeout(down.timer); window.removeEventListener("keydown", onMapAlt, true); window.removeEventListener("keyup", onMapAlt, true); window.removeEventListener("blur", onBlur); s.canvas.removeEventListener("pointerdown", onDown); s.canvas.removeEventListener("pointermove", onMove); s.canvas.removeEventListener("pointerup", onUp); s.canvas.removeEventListener("pointercancel", onUp); s.canvas.removeEventListener("contextmenu", onContext); s.canvas.removeEventListener("wheel", onWheel); s.canvas.removeEventListener("mousedown", onMouseDown); };
}
function fadeOut(s: Scene3D, obj: O3): void {
	const from = performance.now();
	const tick = () => {
		const k = 1 - (performance.now() - from) / 900;
		if (k <= 0 || state3dGone(s)) { s.scene.remove(obj); dispose(obj); return; }
		obj.scale.set(k, k * k, k);
		requestAnimationFrame(tick);
	};
	tick();
}
const state3dGone = (s: Scene3D) => !s.canvas.isConnected;
function unpointer(s: Scene3D): void { (s.canvas as HTMLCanvasElement & { mapCleanup?: () => void }).mapCleanup?.(); }
function stored(key: string, fallback: number): number { try { const raw = localStorage.getItem(key); if (raw === null) return fallback; const n = Number(raw); return Number.isFinite(n) ? n : fallback; } catch { return fallback; } }
function store(key: string, value: number): void { try { localStorage.setItem(key, String(value)); } catch { /* private window */ } }
function remove(s: Scene3D, map: Map<string, Entry>, id: string): void {
	const e = map.get(id);
	if (e) { s.scene.remove(e.obj); dispose(e.obj); }
	map.delete(id);
	// a figure's bubble went with it: a figure made anew under the same id gets the line again (speak)
	if (map === s.chars) s.bubbles.delete(id);
}
/** The renderer drops a shader's program when the last material using it is disposed, and a room takes its materials with
 *  it: the next one had the same programs compiled anew, a stall of some tenths of a second at every change of rooms. So
 *  the first material seen with a program stays undisposed (its textures go all the same): as many as there are programs. */
let programs: { renderer: import("three").WebGLRenderer; held: Set<string> } | null = null;
function holdsProgram(material: import("three").Material): boolean {
	if (!programs) return false;
	const own = (programs.renderer.properties.get(material) as { programs?: Map<string, unknown> }).programs;
	let holds = false;
	for (const key of own?.keys() ?? []) if (!programs.held.has(key)) { programs.held.add(key); holds = true; }
	return holds;
}
/** Frees what the 3D object made; the textures shared between rooms (tile art, the shadow) live on. */
function dispose(root: O3): void {
	root.traverse((o) => {
		const m = o as import("three").Mesh;
		// what the object itself holds on the graphics card, beside its geometry: an instanced mesh its instances'
		// buffers, a figure's skeleton its bone texture. Left out, every change of rooms kept the old room's, and the
		// page grew slower the longer one walked
		if ((m as import("three").InstancedMesh).isInstancedMesh) (m as import("three").InstancedMesh).dispose();
		(m as import("three").SkinnedMesh).skeleton?.dispose();
		// the models' geometries and materials are made once and shared (props3d.ts): only what an object owns goes
		if (!m.geometry?.userData.shared) m.geometry?.dispose?.();
		const materials = m.material ? (Array.isArray(m.material) ? m.material : [m.material]) : [];
		for (const material of materials) { if (material.userData.shared) continue; (material.userData.dispose as (() => void) | undefined)?.(); const mm = material as import("three").MeshStandardMaterial; if (mm.map && !mm.map.userData.shared) mm.map.dispose(); if (!holdsProgram(material)) material.dispose(); }
	});
}
