// npm run rehearse [-- --from <folder>] [--bin <folder>] [--host big] [--keep]: starts this checkout's world servers on a COPY of the game as it
// stands, before they go live (docs/betrieb.en.md, "The rehearsal before a deploy"). What it found missing on 2027-01-02: rooms that had grown made
// the loader's transaction too large, and West and Ost did not start; every start put out the fires.
//
// The copies come from big (read there only, by SQLite's backup, and taken away again) or from a folder of world-<region>.sqlite[.gz] (`--from`, a
// backup). They lie in a folder of their own that only the user can read, and are deleted at the end (`--keep` leaves them). The binaries are built
// from this checkout (`--bin`: a folder with finished ones). No model process, no web process, no connection to the running game.
//
// It passes when, twice in a row (the new version's first start, and a restart after it): every region's world is ready within READY_MS and on this
// version, no process ends or says an error, every fire that still has fuel burns on, and nobody has lost anything (belongings.ts).
//
// Exit code: 0 it may go live, 1 it must not, 2 the rehearsal could not be made.
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { chmodSync, copyFileSync, createReadStream, createWriteStream, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { pipeline } from "node:stream/promises";
import { createGunzip } from "node:zlib";
import { worldNow } from "../server/engine/worldtime.ts";
import type { WorldClockFields } from "../server/model.ts";
import { compare, readStore, survey, type Store } from "./belongings.ts";

const ROOT = resolve(import.meta.dirname, ".."), REGIONS = ["west", "nord", "ost", "sued"] as const;
const READY_MS = 120_000, WATCH_MS = 20_000;
const arg = (name: string) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; };
const from = arg("--from"), host = arg("--host") ?? "big", keep = process.argv.includes("--keep");
const DATA = "/home/mux/.local/share/docker/volumes/phi-spaces-mmo_mmo-space-data/_data";
const say = (s: string) => console.log(s), pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
class Unusable extends Error {}

const cache = process.env.XDG_CACHE_HOME || join(homedir(), ".cache");
mkdirSync(cache, { recursive: true });
const dir = mkdtempSync(join(cache, "mmo-rehearsal-"));
chmodSync(dir, 0o700);
const running = new Set<ChildProcess>();
const clean = () => { for (const p of running) p.kill("SIGKILL"); if (!keep) rmSync(dir, { recursive: true, force: true }); };
for (const s of ["SIGINT", "SIGTERM", "SIGHUP"] as const) process.on(s, () => { clean(); process.exit(2); });

/** The copies, unpacked, in `dir`/before. */
async function fetchCopies(): Promise<void> {
	const into = join(dir, "before");
	mkdirSync(into, { mode: 0o700 });
	if (!from) {
		say(`Copying the four regions from ${host} …`);
		// read only there: a consistent copy, checked, packed, and gone again when it is here
		const ssh = (script: string) => execFileSync("ssh", ["-o", "BatchMode=yes", "-o", "ConnectTimeout=10", host, "bash -s"], { input: script, encoding: "utf8", timeout: 300_000, stdio: ["pipe", "pipe", "inherit"] }).trim();
		const there = ssh("umask 077; mktemp -d");
		if (!/^\/tmp\/tmp\.\w+$/.test(there)) throw new Unusable(`${host}: no folder for the copies`);
		try {
			ssh(`set -e; umask 077; for r in ${REGIONS.join(" ")}; do sqlite3 -readonly ${DATA}/world-$r.sqlite ".timeout 8000" ".backup ${there}/world-$r.sqlite"; [ "$(sqlite3 ${there}/world-$r.sqlite 'pragma quick_check')" = ok ]; gzip ${there}/world-$r.sqlite; done`);
			execFileSync("scp", ["-q", "-o", "BatchMode=yes", ...REGIONS.map((r) => `${host}:${there}/world-${r}.sqlite.gz`), into], { timeout: 300_000 });
		} finally { ssh(`rm -r ${there}`); }
	}
	for (const r of REGIONS) {
		const file = join(into, `world-${r}.sqlite`), packed = [join(from ? resolve(from) : into, `world-${r}.sqlite.gz`), ...(from ? [join(resolve(from), `world-${r}.sqlite`)] : [])].find((f) => existsSync(f));
		if (!packed) throw new Unusable(`no world-${r}.sqlite in ${from}`);
		if (packed.endsWith(".gz")) { await pipeline(createReadStream(packed), createGunzip(), createWriteStream(file, { mode: 0o600 })); if (!from) rmSync(packed); } else copyFileSync(packed, file);
	}
}
const stores = (side: string): Store[] => REGIONS.map((r) => readStore(join(dir, side, `world-${r}.sqlite`), Date.now(), r));
const of = (s: Store, type: string) => s.entries.filter((e) => e.type === type).map((e) => e.fields);

/** One process of the game: what it says is kept; `wants`: the line that says it is ready. */
function start(bin: string, name: string, env: Record<string, string>, wants: RegExp) {
	const clear = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith("SPACES_MMO_") && !k.startsWith("PHI_"))), lines: string[] = [];
	const p = spawn(join(bin, name), [], { cwd: ROOT, env: { ...clear, SPACES_MMO_ROOT: ROOT, ...env }, stdio: ["ignore", "pipe", "pipe"] });
	running.add(p);
	const shown = `${name} ${env.SPACES_MMO_REGION}`;
	let ended: string | null = null;
	p.on("error", (e) => { ended = e.message; });
	p.on("exit", (code, signal) => { running.delete(p); ended ??= `ended (${signal ?? code})`; });
	for (const s of [p.stdout, p.stderr]) s.on("data", (b: Buffer) => lines.push(...b.toString().split("\n").filter((l) => l.trim())));
	const wrong = () => (ended ? `${shown} ${ended}: ${lines.slice(-3).join(" | ") || "without a word"}` : lines.some((l) => /error|panic|exceeds|the limit is/i.test(l)) ? `${shown}: ${lines.filter((l) => /error|panic|exceeds|the limit is/i.test(l)).slice(0, 3).join(" | ")}` : null);
	return {
		wrong,
		async ready() {
			for (const until = Date.now() + READY_MS; Date.now() < until; await pause(200)) { const w = wrong(); if (w) throw new Error(w); if (lines.some((l) => wants.test(l))) return; }
			throw new Error(`${shown}: not ready within ${READY_MS / 1000} s: ${lines.slice(-3).join(" | ") || "without a word"}`);
		},
		async stop() {
			if (ended) return;
			p.kill("SIGTERM");
			for (const until = Date.now() + 15_000; !ended && Date.now() < until; await pause(50));
			if (!ended) { p.kill("SIGKILL"); await pause(500); }
		},
	};
}

/** Starts the four regions on the copies, watches them a while, stops them: what went wrong. */
async function play(bin: string, settings: Record<string, string>): Promise<string[]> {
	const addr = (r: string) => `unix:${join(dir, `${r}.sock`)}`, regions = REGIONS.map((r) => `${r}=${addr(r)}`).join(","), all: ReturnType<typeof start>[] = [];
	try {
		const spaces = REGIONS.map((r) => start(bin, "mmo-space", { ...settings, SPACES_MMO_REGION: r, SPACES_MMO_SPACES: "world", SPACES_MMO_DATA: join(dir, "data"), SPACES_MMO_LISTEN: addr(r) }, /ready: world on/));
		all.push(...spaces);
		await Promise.all(spaces.map((p) => p.ready()));
		const game = REGIONS.map((r) => start(bin, "mmo-world", { ...settings, SPACES_MMO_REGION: r, SPACES_MMO_SPACE: addr(r), SPACES_MMO_REGIONS: regions }, /\[world\] ready/));
		all.push(...game);
		const found = (await Promise.allSettled(game.map((p) => p.ready()))).flatMap((r) => (r.status === "rejected" ? [(r.reason as Error).message] : []));
		if (found.length) return found;
		await pause(WATCH_MS);
		return all.flatMap((p) => p.wrong() ?? []);
	} catch (e) { return [(e as Error).message]; } finally {
		// the workers first: they give back what they hold
		for (const p of all.slice(REGIONS.length)) await p.stop();
		await Promise.all(all.slice(0, REGIONS.length).map((p) => p.stop()));
	}
}

/** What differs in the copies from what may: the version, the fires, what everyone owns. */
function check(before: Store[], version: number): string[] {
	const after = stores("data"), wrong: string[] = [];
	after.forEach((s, i) => {
		const r = REGIONS[i]!, clock = of(s, "WorldClock")[0] as WorldClockFields | undefined, now = clock ? worldNow(clock, Date.now()) : 0, on = of(s, "WorldLoaded")[0]?.version;
		if (on !== version) wrong.push(`${r}: version ${on}, not ${version}`);
		const burning = new Set(of(s, "Flame").map((f) => f.beaconId)), out = of(before[i]!, "Flame").filter((f) => Number(f.until) > now && !burning.has(f.beaconId)).map((f) => f.beaconId);
		if (out.length) wrong.push(`${r}: the start put out ${out.join(", ")}`);
	});
	for (const f of compare(survey(before), survey(after))) if (f.lost.length && !f.npc) wrong.push(`${f.name} lost ${f.lost.slice(0, 5).join(", ")}${f.lost.length > 5 ? ` and ${f.lost.length - 5} more` : ""}`);
	return wrong;
}

async function main(): Promise<number> {
	const bin = resolve(arg("--bin") ?? join(ROOT, "rust/target/release"));
	if (!arg("--bin")) { say("Building the servers of this checkout …"); execFileSync("cargo", ["build", "--release", "--quiet"], { cwd: join(ROOT, "rust"), stdio: "inherit", timeout: 1_800_000 }); }
	await fetchCopies();
	mkdirSync(join(dir, "data"), { mode: 0o700 });
	for (const r of REGIONS) copyFileSync(join(dir, "before", `world-${r}.sqlite`), join(dir, "data", `world-${r}.sqlite`));
	const before = stores("before"), scale = String(of(before[0]!, "GridFormat")[0]?.gridScale ?? 1);
	const version = (JSON.parse(readFileSync(join(ROOT, "worlds/leuchtfeuer", scale === "1" ? "world.json" : `world-scale${scale}.json`), "utf8")) as { version: number }).version;
	say(`The game stands at version ${[...new Set(before.map((s) => of(s, "WorldLoaded")[0]?.version))].join("/")}; this checkout is ${version}.`);
	// as big's .env has them (docs/betrieb.en.md "Settings")
	const settings = { SPACES_MMO_GRID_SCALE: scale, SPACES_MMO_STACKS: arg("--stacks") ?? "1" };
	for (const round of ["the first start", "a restart"]) {
		const t = Date.now(), wrong = await play(bin, settings);
		if (!wrong.length) wrong.push(...check(before, version));
		if (wrong.length) { say(`FAILED at ${round}:\n${wrong.map((x) => `  - ${x.slice(0, 400)}`).join("\n")}\nThis version must not go live.`); return 1; }
		say(`ok: ${round} (${Math.round((Date.now() - t) / 1000)} s): four regions ready, the fires burn, nobody lost anything.`);
	}
	say("The rehearsal passed: this version may go live (with the yes it needs).");
	return 0;
}
let code = 2;
try { code = await main(); } catch (e) { console.error(`The rehearsal could not be made: ${(e as Error).message}`); } finally { clean(); }
if (keep) say(`The copies are in ${dir}: they hold the players' data, delete them.`);
process.exit(code);
