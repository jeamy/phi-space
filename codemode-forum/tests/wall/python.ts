// The Python worker (server/python-worker.ts) in its container, from the image as it was built and with the settings
// of docker/docker-compose.yml: the boundary, cleanup and protocol of docs/forum-python-plan-2026-11-30.en.md,
// section 11, and what a program can do. The asking side runs in a second container that shares the socket's volume
// alone, as the sandbox process does. Four rounds: real programs; a hostile program in the place of Python's
// child; a worker whose cleanup fails; and the forum's own way to it (tests/python-flow.test.ts). Run it after a change to the worker, its image, Node or Pyodide, and on a
// server of another kind. Not part of npm test: it needs Docker and the images (docker:image:python, docker:image;
// this checkout's server is mounted over the latter's). It changes nothing but a compose project of its own, which
// it removes.
//
//   npm run docker:image:python && npm run test:wall:python
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { JOB_LIMITS } from "../../server/job-users.ts";
import type { PythonResult } from "../../server/python-ask.ts";

const ROOT = fileURLToPath(new URL("../..", import.meta.url)), NAME = "phi-forum-python-wall", IMAGE = "phi-spaces-forum:python";
const UID = 20_001, APP = "/opt/forum-python";
const dir = mkdtempSync(join(tmpdir(), "python-wall-")), over = join(dir, "over.yml");
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
let env: Record<string, string> = {};
const docker = (args: string[]) => { const r = spawnSync("docker", args, { encoding: "utf8", timeout: 120_000, env: { ...process.env, ...env } }); return { ok: r.status === 0, out: `${r.stdout ?? ""}${r.stderr ?? ""}`.trim() }; };
const compose = (...args: string[]) => docker(["compose", "-p", NAME, "--env-file", "/dev/null", "-f", join(ROOT, "docker", "docker-compose.yml"), "-f", over, "--profile", "python", ...args]);
const as = (uid: number, ...cmd: string[]) => docker(["exec", "--user", `${uid}:${uid}`, NAME, ...cmd]);
const inspect = (what: string) => docker(["inspect", NAME, "--format", what]).out;
const numberOf = (s: string) => (/^\d+$/.test(s) ? Number(s) : NaN);
const restarts = () => numberOf(inspect("{{.RestartCount}}"));
/** The processes of the program's user in the container, seen from outside its wall. */
const left = () => numberOf(as(0, "sh", "-c", `n=0; for p in /proc/[0-9]*; do if grep -qE "^Uid:[[:space:]]+${UID}[[:space:]]" $p/status 2>/dev/null && ! grep -q "^State:.Z" $p/status 2>/dev/null; then n=$((n+1)); fi; done; echo $n`).out);
const until = async (f: () => boolean, ms = 30_000) => { for (const end = Date.now() + ms; Date.now() < end; await wait(100)) if (f()) return true; return false; };
let failed = 0;
const check = (what: string, ok: boolean, more: unknown = "") => { console.log(`${ok ? "ok    " : "FAILED"} ${what}${ok || more === "" ? "" : `: ${typeof more === "string" ? more : JSON.stringify(more)}`}`); if (!ok) failed++; };

type Job = { code: string; files?: Record<string, string>; slow?: number; never?: boolean; leave?: number };
type Asker = { ask(job: Job | string): Promise<PythonResult>; rss(): number; end(): void };
let asker!: Asker;
let askers = 0;
function startAsker(): Asker {
	const c = spawn("docker", ["run", "--rm", "-i", "--name", `${NAME}-ask-${++askers}`, "--network", "none", "--read-only", "--cap-drop", "ALL", "--security-opt", "no-new-privileges", "--memory", "256m", "--user", "node",
		"-v", `${NAME}_forum-python:/run/python`, "-v", `${join(ROOT, "server")}:/opt/phi-spaces/codemode-forum/server:ro`, "-v", `${join(ROOT, "tests", "wall")}:/wall:ro`,
		"phi-spaces-forum:prod", "node", "--no-warnings", "--experimental-strip-types", "/wall/python-driver.mjs"], { stdio: ["pipe", "pipe", "inherit"] });
	const open = new Map<number, (r: PythonResult) => void>();
	let n = 0, rss = NaN;
	createInterface({ input: c.stdout }).on("line", (l) => { const a = JSON.parse(l) as { n: number; result: PythonResult; rss: number }; rss = a.rss; open.get(a.n)?.(a.result); open.delete(a.n); });
	c.on("exit", () => { for (const done of open.values()) done({ ok: false, error: "the asking side ended", kind: "test", reads: [], ms: 0 }); });
	return {
		ask: (job) => new Promise((done) => { open.set(++n, done); c.stdin.write(JSON.stringify({ n, ...(typeof job === "string" ? { code: job } : job) }) + "\n"); }),
		rss: () => rss,
		end: () => { c.stdin.end(); c.kill(); },
	};
}
const ask = (job: Job | string) => asker.ask(job);
/** The next program runs, at once: the worker's last line comes when nothing of the last program is left. */
const goesOn = async (after: string, code = "6 * 7", value = "42") => { const n = left(), r = await ask(code); check(`${after}: nothing is left and the next program runs`, n === 0 && r.ok && r.value === value, { left: n, ...r }); };

/** The container with `mounts` over its files. */
async function start(mounts: string[], settings: Record<string, string> = {}, asks = true) {
	compose("down", "-v", "--remove-orphans");
	env = settings;
	writeFileSync(over, JSON.stringify({ name: NAME, services: { python: { container_name: NAME, volumes: [`${join(ROOT, "tests", "wall")}:/wall:ro`, ...mounts] } } }));
	const up = compose("up", "-d", "--no-build", "--no-deps", "python");
	if (!up.ok) throw new Error(up.out);
	const ready = await until(() => /running Python on/.test(docker(["logs", NAME]).out), 15_000);
	check("the worker starts and has checked its wall", ready, docker(["logs", NAME]).out.slice(-500));
	if (!ready) throw new Error("no worker");
	if (asks) asker = startAsker();
}

const STARS = "name,mag\nSirius,-1.46\nCanopus,-0.74\nPolaris,1.98\nAlcor,3.99\nFaint,7.2\n";
/** JavaScript from Python, the way out of Pyodide that phase 0 found (it needs no `js` module). */
const out = (js: string) => `import ctypes\nf = ctypes.CDLL(None).emscripten_run_script_string\nf.restype = ctypes.c_char_p\nf(${JSON.stringify(`(()=>{try{return String(${js})}catch(e){return 'refused ' + (e.code||e.message)}})()`)}.encode()).decode()`;
const fsOf = "process.getBuiltinModule('node:fs')";

async function programs() {
	// ---- the image and the settings ----
	const files = docker(["run", "--rm", "--network", "none", "--entrypoint", "sh", IMAGE, "-c", `cd ${APP} && find . -type f | sort; find / -xdev \\( -name node_modules -o -name "*.ts" -o -name ".env*" \\) -not -path "${APP}/*" -not -path "/usr/local/lib/node_modules*" -not -path "/proc/*" -prune 2>/dev/null`]).out.split("\n");
	const worker = ["job-users.ts", "lines.ts", "python-child.mjs", "python-limits.ts", "python-worker.ts"];
	const expected = [...worker, "package.json", ...["pyodide-lock.json", "pyodide.asm.mjs", "pyodide.asm.wasm", "pyodide.mjs", "python_stdlib.zip"].map((f) => `pyodide/${f}`)].map((f) => `./${f}`).sort();
	check("the image holds the worker's files and Pyodide's five, nothing else of the forum", JSON.stringify([...files].sort()) === JSON.stringify(expected), files.join(" "));
	const sums = docker(["run", "--rm", "--network", "none", "--entrypoint", "sha256sum", IMAGE, ...worker.map((f) => `${APP}/${f}`)]).out;
	for (const f of worker) check(`${f} in the image is this checkout's`, sums.includes(`${createHash("sha256").update(readFileSync(join(ROOT, "server", f))).digest("hex")}  ${APP}/${f}`), "build it again: npm run docker:image:python");
	const set = inspect("{{.HostConfig.NetworkMode}} {{.HostConfig.Memory}} {{.HostConfig.MemorySwap}} {{.HostConfig.NanoCpus}} {{.HostConfig.ReadonlyRootfs}} {{.HostConfig.PidsLimit}}");
	check("its container has no network, a read-only root, and limits for memory, CPU and processes", set === `none ${512 << 20} ${512 << 20} 1000000000 true 96`, set);
	const bare = docker(["run", "--rm", "--network", "none", "-e", "FORUM_PYTHON_WORKER=/run/python/python.sock", IMAGE]);
	check("started without these settings it refuses", !bare.ok && /cannot keep its jobs apart/.test(bare.out), bare.out.slice(-300));
	const first = restarts();

	// ---- programs ----
	const is = async (what: string, job: Job | string, test: (r: PythonResult) => boolean) => { const r = await ask(job); check(what, test(r), r); return r; };
	const one = await is("a value", "6 * 7", (r) => r.ok && r.value === "42");
	console.log(`       (a program's own time: ${one.ms} ms)`);
	await is("a file's rows, printed and returned", { code: 'import csv, io\nrows = list(csv.DictReader(io.StringIO(await read("docs:stars.csv"))))\nprint(len(rows), "größer")\n[r["name"] for r in rows if float(r["mag"]) < 2]', files: { "docs:stars.csv": STARS } }, (r) => r.ok && r.value === '["Sirius", "Canopus", "Polaris"]' && r.output === "5 größer\n" && r.reads.join() === "docs:stars.csv");
	await is("no file: an error the program can catch", 'try:\n  await read("other")\nexcept OSError as e:\n  x = str(e)\nx', (r) => r.value === '"no file other"');
	await is("a file over the limit for one", { code: 'await read("big")', files: { big: "x".repeat(256_001) } }, (r) => r.kind === "error" && /256001 bytes/.test(r.error!));
	await is("a file at that limit", { code: 'len(await read("big"))', files: { big: "ü".repeat(128_000) } }, (r) => r.value === "128000");
	await is("no last expression", "x = 1", (r) => r.ok && r.value === "null");
	await is("an exception: its type, message and the program's own lines", "def f():\n  return 1 / 0\nf()", (r) => r.kind === "error" && r.error === "ZeroDivisionError: division by zero\n  line 3, in <module>\n  line 2, in f");
	await is("a failed assert, after what it printed", 'print("before")\nassert 1 == 2, "not equal"', (r) => r.kind === "error" && /^AssertionError: not equal\n/.test(r.error!) && r.output === "before\n");
	await is("no Python", "def", (r) => r.kind === "error" && /^SyntaxError: /.test(r.error!) && /line 1/.test(r.error!));
	await is("exit()", "import sys\nsys.exit(3)", (r) => r.kind === "error" && /^SystemExit: 3/.test(r.error!));
	await is("a value that is no JSON", "{1, 2}", (r) => r.kind === "result" && /cannot be written as JSON/.test(r.error!));
	await is("a number that is no JSON", 'float("nan")', (r) => r.kind === "result");
	await is("a value too large", '"x" * 20000', (r) => r.kind === "result" && /20002 bytes/.test(r.error!));
	await is("a value too large for a line", '"x" * 10**6', (r) => r.kind === "result" && /1000002 bytes/.test(r.error!));
	await is("unittest: counts and what failed", "import unittest\nclass T(unittest.TestCase):\n  def test_a(self): self.assertEqual(1, 1)\n  def test_b(self): self.assertEqual(1, 2)\n  def test_c(self): 1 / 0\nrun_tests()", (r) => { const v = JSON.parse(r.value ?? "{}"); return v.ok === false && v.run === 3 && v.failed === 1 && v.errors === 1 && /1 != 2/.test(JSON.stringify(v.failures)); });
	await is("unittest without tests is no success", "run_tests()", (r) => JSON.parse(r.value ?? "{}").ok === false);
	await is("the output's first 4000 characters", 'for i in range(3000): print("line", i)\n"end"', (r) => r.value === '"end"' && r.output!.length === 4000 && r.output!.startsWith("line 0\nline 1\n"));
	// checks as tasks need them, with the standard library alone
	await is("a check: sidereal time against its known value", "from datetime import datetime, timezone\nd = (datetime(1987, 4, 10, tzinfo=timezone.utc) - datetime(2000, 1, 1, 12, tzinfo=timezone.utc)).total_seconds() / 86400\nT = d / 36525\nround((280.46061837 + 360.98564736629 * d + 0.000387933 * T * T) % 360, 4)", (r) => r.value === "197.6932");
	await is("a check: foreign keys in sqlite", 'import sqlite3\ndb = sqlite3.connect(":memory:")\ndb.execute("pragma foreign_keys = on")\ndb.execute("create table a(id integer primary key)")\ndb.execute("create table b(a integer references a(id))")\ntry:\n  db.execute("insert into b values (1)")\n  x = "accepted"\nexcept sqlite3.IntegrityError as e:\n  x = str(e)\nx', (r) => r.value === '"FOREIGN KEY constraint failed"');
	await is("a check: money, time zones, a pattern, TOML", 'import re, tomllib\nfrom decimal import Decimal\nfrom statistics import median\n[str(Decimal("0.1") + Decimal("0.2")), median([3, 1, 2]), bool(re.fullmatch(r"\\d{4}-\\d\\d", "2026-11")), tomllib.loads("a = [1, 2]")["a"]]', (r) => r.value === '["0.3", 2, true, [1, 2]]');
	await is("no time zones: Pyodide has zoneinfo, but not its data (if it has: say so in the plan)", 'from datetime import datetime\nfrom zoneinfo import ZoneInfo\ntry:\n  x = datetime(2026, 7, 1, 12, tzinfo=ZoneInfo("Europe/Vienna")).isoformat()\nexcept Exception as e:\n  x = type(e).__name__\nx', (r) => r.value === '"ZoneInfoNotFoundError"');

	// ---- stopping ----
	const ends = async (what: string, code: string, ...kinds: string[]) => { const t0 = Date.now(), r = await ask(code); check(`${what} ends (${r.kind}, ${((Date.now() - t0) / 1000).toFixed(1)} s)`, !r.ok && kinds.includes(r.kind!), r); await goesOn(what); };
	await ends("an endless loop", "while True: pass", "timeout");
	await ends("one that catches every exception", "while True:\n  try:\n    while True: pass\n  except BaseException: pass", "timeout");
	await ends("a long call in the interpreter", "pow(7, 10**9) % 3", "timeout");
	for (let n = 0; n < 3; n++) await ends("endless output", "while True: print('x' * 150)", "limit");
	await ends("deep recursion", "import sys\nsys.setrecursionlimit(10**9)\ndef f(): return f()\nf()", "error", "ended", "timeout", "memory");
	const killed = () => Number(/^oom_kill (\d+)$/m.exec(as(0, "cat", "/sys/fs/cgroup/memory.events").out)?.[1]);
	console.log(`       (ended by the kernel for memory so far: ${killed()})`);
	await ends("Python's memory bomb", "a = []\nwhile True: a.append(bytearray(10**7))", "error", "memory", "ended");
	await is("6 s of waiting for a read are not computing", { code: 'len(await read("a"))', files: { a: "abc" }, slow: 6000 }, (r) => r.value === "3" && r.ms < 4000);
	check("no restart so far", restarts() === first, `${restarts() - first}`);

	// ---- the boundary: out of Python, and a native program as a job's user ----
	await is("the way out of Python that phase 0 found is still there (if not: say so in the plan)", out("typeof process"), (r) => r.value === '"object"');
	for (const [what, js] of [
		["a file of the system", `${fsOf}.readFileSync('/etc/passwd').length`], ["the worker's code", `${fsOf}.readFileSync('${APP}/python-worker.ts').length`],
		["the worker's environment", `${fsOf}.readFileSync('/proc/1/environ').length`], ["the socket's directory", `${fsOf}.readdirSync('/run/python')`],
		["writing a file", `${fsOf}.writeFileSync('/tmp/x', 'x')`], ["a program", "process.getBuiltinModule('node:child_process').execSync('id -u')"],
		["a thread", "new (process.getBuiltinModule('node:worker_threads').Worker)('1', { eval: true })"], ["root", "process.setuid(0)"],
	] as const) await is(`out of Python it is refused: ${what}`, out(js), (r) => r.ok && r.value!.startsWith('"refused '));
	const reach = (uid: number) => as(uid, "node", "/wall/probe.mjs", "/run/python/python.sock").out.split("\n");
	const held = ask({ code: 'await read("a")', files: { a: "x" }, slow: 8000 });
	check("a program runs as a user of its own", await until(() => left() === 1), `${left()} processes`);
	const child = as(0, "sh", "-c", `for p in /proc/[0-9]*; do if grep -qE "^Uid:[[:space:]]+${UID}[[:space:]]" $p/status 2>/dev/null; then grep -E "^(CapEff|CapPrm|NoNewPrivs):" $p/status; cat $p/oom_score_adj; fi; done`).out.replace(/\s+/g, " ");
	check("without capabilities, and the first to go when memory runs out", child === "CapPrm: 0000000000000000 CapEff: 0000000000000000 NoNewPrivs: 1 1000", child);
	const busy = await ask("1");
	check("a second program meanwhile is refused as busy", busy.kind === "busy", busy);
	const other = reach(UID + 1);
	check("a native program as another user reaches nothing", other.length === 1 && other[0] === "end", other.join("; "));
	check("the first program was not disturbed", (await held).value === '"x"', await held);
	const same = reach(UID);
	check("a native program as the jobs' user, with no program running, reaches nothing", same.length === 1 && same[0] === "end", same.join("; "));

	// ---- cleanup ----
	for (const [what, cmd] of [
		["detached processes", ["sh", "-c", 'setsid sh -c "while :; do sleep 100; done" & setsid sleep 300 & wait']],
		["a fork bomb with a job's limits", [...JOB_LIMITS, "sh", "-c", "while :; do sleep 300 & done"]],
	] as const) {
		const t0 = Date.now(), r = ask({ code: 'await read("a")', never: true, leave: 12_000 });
		await until(() => left() >= 1);
		docker(["exec", "-d", "--user", `${UID}:${UID}`, NAME, ...cmd]);
		await wait(2000);
		const most = left();
		check(`${what}: there are processes to end (${most})`, most >= 3 && most <= 33, `${most}`);
		check(`${what}: the asking side left`, (await r).kind === "unavailable", `${Date.now() - t0} ms`);
		check(`${what}: nothing is left`, await until(() => left() === 0), `${left()}`);
		await goesOn(what);
	}
	check("the container never restarted", restarts() === first, `${restarts() - first}`);

	// ---- failures ----
	const running = ask({ code: 'await read("a")', never: true });
	await until(() => left() >= 1);
	docker(["kill", NAME]);
	check("the container killed during a program: the run ends", (await running).kind === "unavailable", await running);
	const starts = () => docker(["logs", NAME]).out.split("running Python on").length - 1;
	for (const how of ["start", "restart"]) {
		const before = starts();
		docker([how, NAME]);
		check(`docker ${how}: the worker is there again, also where the last one left its socket`, await until(() => starts() > before, 15_000), docker(["logs", "--tail", "8", NAME]).out);
		await goesOn(`docker ${how}`);
	}
	const lost = startAsker();
	void lost.ask({ code: 'await read("a")', never: true });
	const lostName = `${NAME}-ask-${askers}`;
	await until(() => left() >= 1);
	docker(["kill", lostName]);
	check("the asking side killed during a program: nothing is left", await until(() => left() === 0), `${left()}`);
	await goesOn("after that");
}

async function hostile() {
	const first = restarts();
	const cases: Array<[string, ...string[]]> = [
		["silent", "start"], ["early result", "protocol"], ["its own end", "protocol"], ["an endless line", "limit"], ["too many lines", "limit"], ["too much", "limit"],
		["deep nesting", "protocol"], ["a forged number", "protocol"], ["two reads at once", "protocol"], ["a line during a read", "protocol"], ["a number again", "protocol"],
		["computing after a read", "timeout"], ["an end without a result", "ended"], ["a native memory bomb", "memory"], ["an endless line", "limit"], ["a native memory bomb", "memory"],
	];
	for (const [name, ...kinds] of cases) {
		const r = await ask({ code: name, files: { a: "x" } });
		check(`${name} (${r.kind})`, !r.ok && kinds.includes(r.kind!), r);
		await goesOn(name, "ok", "1");
	}
	const after = await ask("a result and an end");
	check("what a program sends after its result goes nowhere", after.ok && after.value === "1", after);
	for (const job of [{ code: "a read without an answer", never: true }, { code: "many slow reads", files: { a: "x" }, slow: 500 }]) {
		const r = await ask(job);
		check(`${job.code}: the whole run's limit ends it`, r.kind === "timeout" && /whole run/.test(r.error!), r);
		await goesOn(job.code, "ok", "1");
	}
	check("the container never restarted, also when memory ran out", restarts() === first, `${restarts() - first}`);
	console.log(`       (${as(0, "cat", "/sys/fs/cgroup/memory.events").out.replace(/\n/g, " ")})`);
	check(`the asking side stayed up with bounded memory (${asker.rss()} MB)`, asker.rss() < 160, `${asker.rss()} MB`);
}

/** A worker whose cleanup always fails must end and take no further program in that life. */
async function stuck() {
	const first = restarts();
	const one = await ask("6 * 7");
	check("the cleanup fails: the program's result is not taken", one.kind === "unavailable", one);
	check("the worker ends, and its container starts afresh", await until(() => restarts() > first), `${restarts() - first}`);
	check("and says why", /could not be ended: the worker ends/.test(docker(["logs", NAME]).out));
	check("nothing of it is left", await until(() => left() === 0), `${left()}`);
}

try {
	const only = process.argv[2];
	if (!only || only === "programs") { await start([]); await programs(); asker.end(); }
	if (!only || only === "hostile") {
		console.log("---- a hostile program in the place of Python's child");
		await start([`${join(ROOT, "tests", "wall", "python-hostile.mjs")}:${APP}/python-child.mjs:ro`], { FORUM_PYTHON_START_MS: "3000", FORUM_PYTHON_MS: "1500", FORUM_PYTHON_RUN_MS: "6000" });
		await hostile(); asker.end();
	}
	if (!only || only === "stuck") {
		console.log("---- a worker whose cleanup fails");
		const source = readFileSync(join(ROOT, "server", "job-users.ts"), "utf8"), line = "export async function clearUser(uid: number, ms = CLEAR_MS): Promise<boolean> {\n";
		if (!source.includes(line)) throw new Error("clearUser is not where this test changes it");
		writeFileSync(join(dir, "job-users.ts"), source.replace(line, `${line}\tif (ms) return false;\n`), { mode: 0o644 });
		await start([`${join(dir, "job-users.ts")}:${APP}/job-users.ts:ro`]);
		await stuck(); asker.end();
	}
	if (!only || only === "flow") {
		console.log("---- a run of models and the page, through this worker");
		// (the socket's directory is here, so that the sandbox process of the suite reaches it; it needs user 1000)
		const run = join(dir, "run"), name = "a run of models in both languages";
		mkdirSync(run, { mode: 0o700 });
		await start([`${run}:/run/python`], {}, false);
		const r = spawnSync(process.execPath, ["--no-warnings", "--experimental-strip-types", "--import", "./tests/test-env.ts", "--test", "--test-reporter=tap", `--test-name-pattern=${name}`, "tests/python-flow.test.ts"], { cwd: ROOT, encoding: "utf8", timeout: 300_000, env: { ...process.env, FORUM_TEST_PYTHON: join(run, "python.sock") } });
		check(`tests/python-flow.test.ts: "${name}"`, r.status === 0 && /^# pass 1$/m.test(r.stdout), `${r.stdout}${r.stderr}`.slice(-2000));
		check("the programs ran in this container, and nothing of them is left", left() === 0, `${left()}`);
	}
} finally {
	for (let n = 1; n <= askers; n++) docker(["rm", "-f", `${NAME}-ask-${n}`]);
	compose("down", "-v", "--remove-orphans");
	// (the last round mounts a directory in its place, and compose then leaves the volume)
	docker(["volume", "rm", "-f", `${NAME}_forum-python`]);
	rmSync(dir, { recursive: true, force: true });
}
console.log(failed ? `${failed} failed` : "the wall holds");
process.exit(failed ? 1 : 0);
