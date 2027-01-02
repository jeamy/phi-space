// The 3D view before and after a change, on the same scene (docs/messprotokoll-fall5.en.md; docs/3D-V3/README.md): a world in
// memory with its clock stopped at one hour and the same beds, fields and things in Graue Bucht every time, and an exported page
// (`npm run build`, a copy of out/) looked at in headless Chromium or in Chrome on a phone over adb. It takes a picture
// per zoom and, with --fps, runs the page's own FPS measurement and prints its line. No npc process runs: nothing moves.
//
//   node --no-warnings --experimental-strip-types tests/perf/view3d.ts --pages <export>[,<export>…] [--out <dir>]
//     --zoom 1.4,3.4    the zooms looked at (default 1.4)       --hour 14    the world's hour
//     --fps [n]         n measurements of 34 s per zoom, the exports taking turns (default 1)
//     --figures 12      so many other players in the room in chosen looks, every second one walking to and fro
//     --go Dünen        the figures leave Graue Bucht by this exit first and the room beyond is looked at (its things are the
//                       world's own)
//     --angle 90        where the camera stands round the room (90: south, the start view)
//     --ratio 1         the picture's pixels per CSS pixel (?ratio=, holds the automatic resolution off)
//     --phone <serial>  Chrome on this adb device (ADB names adb); the page reaches this machine by `adb reverse`, so no
//                       port is opened to the network; only the tab opened here is touched, and closed at the end
//     VIEW3D_CHROME     Chromium's flags for the graphics card (without one: --use-angle=swiftshader --enable-unsafe-swiftshader)
//     --hold            keeps the world and the page open until Ctrl-C
import "../test-env.ts";
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { FOREVER } from "phi-spaces";
import { resolvePrototype, spawn as spawnItem } from "../../server/engine/prototypes.ts";
import { loadWorld } from "../../server/engine/world.ts";
import type { BedFields, FieldFields, WorldClockFields } from "../../server/model.ts";
import { gridScale } from "../../shared/rules.ts";
import { WORLD_HOUR_MS } from "../../shared/worldtime.ts";
import { appearanceLine } from "../../shared/appearance.ts";
import { eventually, placeFootprint, Player, startServer, startStack } from "../stack.ts";

const args = process.argv.slice(2);
const opt = (name: string, or = "") => { const i = args.indexOf(`--${name}`); return i < 0 ? or : args[i + 1] && !args[i + 1]!.startsWith("--") ? args[i + 1]! : "1"; };
const pages = opt("pages", "out").split(",").map((p) => resolve(p)), out = resolve(opt("out", ".local/view3d/shots")), zooms = opt("zoom", "1.4").split(",").map(Number);
const hour = Number(opt("hour", "14")), rounds = Number(opt("fps", "0")), ratio = opt("ratio", "1"), phone = opt("phone"), adbBin = process.env.ADB || "adb";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const adb = (...a: string[]) => execFileSync(adbBin, ["-s", phone, ...a], { encoding: "utf8" });
mkdirSync(out, { recursive: true });

// ---- the world ----
const ROOM = "graue-bucht", w = await loadWorld(), g = gridScale();
const stack = await startStack({ worldEnv: { SPACES_MMO_CLOCK_DECAY: "1" } }), s = stack.space;
const servers: Array<{ name: string; url: string; port: number; close(): Promise<void> }> = [];
const closers: Array<() => unknown> = [];
let failed: unknown = null, closing: Promise<void> | null = null;
/** Everything opened here goes, also after Ctrl-C or a timeout: the tab, the ports on the phone, the processes. */
const closeAll = () => closing ??= (async () => {
	for (const c of closers.reverse()) try { await c(); } catch { /* the device or the browser is gone */ }
	for (const v of servers) await v.close();
	await stack.close();
})();
for (const sig of ["SIGINT", "SIGTERM"] as const) process.once(sig, () => void closeAll().finally(() => process.exit(130)));
try {
	await eventually(async () => (await s.readAll({ type: "WorldClock" }))[0], 30_000, "the world");
	const clock = (await s.take({ type: "WorldClock" }, 5_000))!.fields as unknown as WorldClockFields, now = hour * WORLD_HOUR_MS;
	await s.write({ type: "WorldClock", fields: { ...clock, paused: true, worldAnchorMs: now, realAnchorMs: Date.now() } as never }, null, FOREVER);
	for (const e of await s.readAll({ type: "Item", fields: { location: ROOM } })) await s.takeIfExists({ id: e.id }, 0);
	for (const e of await s.readAll({ type: "Fog", fields: { room: ROOM } })) { await s.takeIfExists({ id: e.id }, 0); await s.write({ type: "Fog", fields: { room: ROOM, level: 0 } }, null, FOREVER); }
	// the fire burns as long as the clock stands: no fog comes
	await s.write({ type: "Flame", fields: { beaconId: "feuer-bucht", until: now + 1000 * WORLD_HOUR_MS, litAt: now } as never }, null, FOREVER);
	const theirs = { owner: "bench", ownerName: "Tomke", accountId: "bench", beaconId: "feuer-bucht", points: 1, untilWorldMs: FOREVER, at: 0 };
	const bed = async (id: string, x: number, y: number, plants: Array<[string, 0 | 1 | 2 | 3]>, over: Partial<BedFields> = {}) => {
		const f: BedFields = { ...theirs, bedId: id, room: ROOM, x: x * g, y: y * g, w: 2 * g, h: 2 * g, sponsors: [], wateredWorldMs: now, weedy: false, dueWorldMs: FOREVER, ...over,
			plants: plants.map(([sort, stage], i) => ({ x: (x + (i % 2)) * g, y: (y + (i >> 1)) * g, sort, stage, dueWorldMs: FOREVER })) };
		await placeFootprint(s, ROOM, id, f); await s.write({ type: "Bed", fields: f as never }, null, FOREVER);
	};
	const field = async (id: string, x: number, y: number, over: Partial<FieldFields>) => {
		const f: FieldFields = { ...theirs, fieldId: id, room: ROOM, x: x * g, y: y * g, w: 4 * g, h: 3 * g, stage: "brach", crop: null, seeds: 0, seedNeed: 4, work: 0, workNeed: 2, yields: [], soil: 1, by: {}, human: 0, other: 0, lastGroup: null, tired: 0, lastHarvestWorldMs: 0, dueWorldMs: FOREVER, ...over };
		await placeFootprint(s, ROOM, id, f); await s.write({ type: "Field", fields: f as never }, null, FOREVER);
	};
	await bed("bench-1", 13, 11, []);
	await bed("bench-2", 16, 11, [["moehre", 1], ["moehre", 2], ["strandkohl", 2], ["strandkohl", 1]]);
	await bed("bench-3", 4, 12, [["strandnelke", 2], ["duenenrose", 2], ["nebelblume", 2], ["strandnelke", 0]], { kind: "zier" });
	await bed("bench-4", 1, 12, [["strandkohl", 3], ["moehre", 0]], { weedy: true });
	await field("bench-5", 19, 11, {});
	await field("bench-6", 13, 13, { stage: "saat", crop: "weizen", seeds: 4, work: 1 });
	const things = ["treibholz", "muschel", "stein", "tang", "treibholz", "holzbuendel", "bernstein", "muschel", "bohle", "scheit", "tauwerk", "muenze", "ziegel", "treibholz", "stein", "lehm", "kohl", "moehre", "apfel", "fass", "obstkiste", "tangseil", "kartoffel", "sand"];
	for (const [i, proto] of things.entries()) {
		const p = await eventually(() => resolvePrototype(s, proto), 10_000, proto), x = 6 + (i % 8) * 1.5, y = 5 + Math.floor(i / 8);
		// the same id every time: a thing's turn and form follow it
		await spawnItem(s, null, w, p, { location: ROOM, x: Math.round(x) * g, y: y * g });
	}
	for (const [i, e] of (await s.readAll({ type: "Item", fields: { location: ROOM } })).sort((a, b) => Number(a.fields.y) - Number(b.fields.y) || Number(a.fields.x) - Number(b.fields.x)).entries()) {
		await s.takeIfExists({ id: e.id }, 0); await s.write({ type: e.type, types: e.types, fields: { ...e.fields, itemId: `bench-item-${i}` } } as never, null, FOREVER);
	}
	for (const [i, dir] of pages.entries()) servers.push({ name: basename(dir), ...(await startServer({ stack, pages: dir, port: Number(opt("port", "3970")) + i, accountOptions: {} })) });

	for (let i = 0; i < Number(opt("figures", "0")); i++) {
		const p = new Player(servers[0]!.url), x = 4 + (i % 6) * 2, y = i < 6 ? 8 : 13, go = (dx: number) => p.send(`move ${(x + dx) * g} ${y * g}`);
		await p.post("/api/register", { name: `Statist${i}`, password: "geheim-123" }); await p.play();
		p.send(`avatar ${appearanceLine({ body: i % 4, coat: i % 8, hair: (i * 3) % 8, skin: i % 5, hat: (i >> 1) % 4, glasses: i % 5 === 1, gloves: i % 3 === 0 })}`);
		go(0);
		let there = false; const walk = i % 2 ? setInterval(() => go((there = !there) ? 3 : 0), 1500) : null;
		closers.push(async () => { if (walk) clearInterval(walk); await p.leave(); });
	}

	// ---- the browser ----
	let base: string, chrome: ChildProcess | null = null;
	if (phone) {
		for (const v of servers) { adb("reverse", `tcp:${v.port}`, `tcp:${v.port}`); closers.push(() => adb("reverse", "--remove", `tcp:${v.port}`)); }
		adb("shell", "am", "start", "-a", "android.intent.action.VIEW", "-d", `${servers[0]!.url}/?view3d`, "-n", "com.android.chrome/com.google.android.apps.chrome.Main");
		adb("forward", "tcp:9377", "localabstract:chrome_devtools_remote"); closers.push(() => adb("forward", "--remove", "tcp:9377"));
		base = "http://127.0.0.1:9377";
	} else {
		const profile = mkdtempSync(join(tmpdir(), "view3d-"));
		chrome = spawn("chromium-browser", ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--no-first-run", "--hide-scrollbars", "--window-size=1280,800", ...(process.env.VIEW3D_CHROME ?? "--use-angle=gl-egl --ignore-gpu-blocklist").split(" "), `${servers[0]!.url}/?view3d`], { stdio: ["ignore", "ignore", "pipe"] });
		closers.push(async () => { chrome!.kill(); await sleep(500); rmSync(profile, { recursive: true, force: true }); });
		base = await new Promise<string>((ok) => { let buf = ""; chrome!.stderr!.on("data", (d) => { buf += d; const m = /DevTools listening on ws:\/\/([^/]+)/.exec(buf); if (m) ok(`http://${m[1]}`); }); });
	}
	const tab = await eventually(async () => ((await fetch(`${base}/json`).then((r) => r.json()).catch(() => [])) as Array<{ id: string; url: string; type: string; webSocketDebuggerUrl: string }>).find((x) => x.type === "page" && x.url.includes("?view3d")), 20_000, "the page's tab");
	closers.push(() => fetch(`${base}/json/close/${tab.id}`).catch(() => {}));
	const ws = new WebSocket(tab.webSocketDebuggerUrl), waiting = new Map<number, (m: any) => void>(), lines: string[] = [];
	await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = () => no(new Error("no debugger")); });
	let n = 0;
	ws.onmessage = (e) => {
		const m = JSON.parse(String(e.data));
		if (m.id) { waiting.get(m.id)?.(m); waiting.delete(m.id); }
		else if (m.method === "Runtime.consoleAPICalled") { const text = m.params.args.map((a: any) => a.value ?? a.description).join(" "); if (text.startsWith("[fps]")) lines.push(text.slice(6)); else if (m.params.type === "error" || m.params.type === "warning") console.error(`  page: ${text.slice(0, 600)}`); }
		else if (m.method === "Runtime.exceptionThrown") console.error("  page:", m.params.exceptionDetails.exception?.description?.slice(0, 600));
	};
	const send = (method: string, params: object = {}): Promise<any> => new Promise((ok, no) => { const id = ++n; waiting.set(id, (m) => (m.error ? no(new Error(`${method}: ${m.error.message}`)) : ok(m.result))); ws.send(JSON.stringify({ id, method, params })); });
	const run = async (expression: string) => (await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true })).result.value;
	await send("Page.enable"); await send("Runtime.enable");
	if (!phone) await send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });

	const open = async (v: typeof servers[number], zoom: number) => {
		const go = async (settle: number) => { await send("Page.navigate", { url: `${v.url}/?view3d&ratio=${ratio}` }); await sleep(settle); };
		await go(1500);
		const name = `Mess${v.port}`;
		// signed in once per address; a phone's Chrome keeps an earlier world's cookie, which this world does not know
		await run(`(async () => { const p = (u, b) => fetch(u, { method: "POST", headers: { "content-type": "application/json", "x-mmo": "1" }, body: JSON.stringify(b) }).then((r) => r.status);
			const b = { name: ${JSON.stringify(name)}, password: "geheim-123" }; const r = await p("/api/login", b); if (r !== 200) await p("/api/register", b);
			for (const [k, x] of Object.entries({ "mmo.renderer": "3d", "mmo.textOnly": "0", "mmo.3d.zoom": "${zoom}", "mmo.3d.angle": String(${Number(opt("angle", "90"))} * Math.PI / 180), "mmo.3d.tilt": "15" })) localStorage.setItem(k, x); })()`);
		await go(phone ? 12000 : 15000);
		// a new figure is welcomed over the whole map: no thanks
		if (await run(`(() => { const b = [...document.querySelectorAll("button")].find((b) => /^(Nein, ich schaue|No, I)/.test(b.textContent)); b?.click(); return !!b; })()`)) await sleep(8000);
		if (phone) await run(`navigator.wakeLock?.request("screen").then((l) => { window.__lock = l; }, () => {})`);
	};
	const place = async (v: typeof servers[number]) => {
		// both accounts stand at the same cell
		const c = (await s.readAll({ type: "Character", fields: { name: `Mess${v.port}` } }))[0];
		if (c) return `${c.fields.x},${c.fields.y}`;
		return "?";
	};
	// every account signs in once first: each run then shows the same figures
	for (const v of servers) {
		await open(v, zooms[0]!);
		if (!opt("go")) continue;
		// the figure's own page is away for the walk: one session of an account at a time says less
		await send("Page.navigate", { url: "about:blank" });
		const p = new Player(v.url); await p.post("/api/login", { name: `Mess${v.port}`, password: "geheim-123" }); await p.play();
		await eventually(async () => { p.send(`go ${opt("go")}`); await sleep(1500); return (await s.readAll({ type: "Character", fields: { name: `Mess${v.port}` } }))[0]?.fields.room !== ROOM; }, 20_000, `through the exit ${opt("go")}`);
		await p.leave();
	}
	for (const zoom of zooms) for (const v of servers) {
		await open(v, zoom);
		const { data } = await send("Page.captureScreenshot", { format: "png" });
		writeFileSync(join(out, `${v.name}-${phone ? "phone-" : ""}${hour}h-z${zoom}.png`), Buffer.from(data, "base64"));
		console.log(`${v.name} zoom ${zoom}: picture taken, the figure at ${await place(v)}`);
	}
	const results = new Map<string, any[]>();
	// taking turns, so a phone that grows warm slows both
	for (let i = 0; i < rounds; i++) for (const zoom of zooms) for (const v of i % 2 ? [...servers].reverse() : servers) {
		await open(v, zoom);
		const from = lines.length;
		if (!(await run(`(() => { const b = document.querySelector(".hud-fps"); b?.click(); return !!b; })()`))) throw new Error("no FPS button: the 3D view does not run");
		const line = await eventually(async () => lines[from], 60_000, "the FPS line"), r = JSON.parse(line), key = `${v.name} z${zoom}`;
		results.set(key, [...(results.get(key) ?? []), r]);
		console.log(`${key} #${i + 1}: ${line}`);
	}
	const median = (a: number[]) => [...a].sort((x, y) => x - y)[a.length >> 1]!;
	for (const [key, r] of results) console.log(`${key}: ${r.length} runs, median fps ${median(r.map((x) => x.fps))}, p50 ${median(r.map((x) => x.p50Ms))} ms, p95 ${median(r.map((x) => x.p95Ms))} ms, draw calls ${median(r.map((x) => x.drawCalls))}, triangles ${median(r.map((x) => x.triangles))}`);
	if (opt("hold")) { console.log("open:", servers.map((v) => v.url).join(" ")); await new Promise(() => {}); }
} catch (e) { failed = e; }
await closeAll();
if (failed) { console.error(failed); process.exit(1); }
process.exit(0);
