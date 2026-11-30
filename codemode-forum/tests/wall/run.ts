// The wall around the pdf worker's jobs (server/job-users.ts), in the container itself with the settings of
// docker/docker-compose.yml, this checkout's server mounted over the image's: what a job's user can reach, that
// nothing of a job is left when its user is used again, also after a fork bomb, and that the work still goes: a PDF and
// the script test of tests/scripts.test.ts over this worker. Run it after a change to the worker, its container, Node,
// pdfjs or pi-codemode, and on a server of another kind (rootless Docker). Not part of npm test: it needs Docker and
// the image (docker:image). It changes nothing but a compose project of its own, which it removes.
//
//   npm run test:wall            WALL_QUICK=1: without the script test (where no packages are installed)
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { JOB_LIMITS } from "../../server/job-users.ts";

const ROOT = fileURLToPath(new URL("../..", import.meta.url)), NAME = "phi-forum-wall";
const dir = mkdtempSync(join(tmpdir(), "wall-")), over = join(dir, "over.yml");
const quick = process.env.WALL_QUICK === "1" || process.getuid?.() !== 1000;
if (!quick) mkdirSync(join(dir, "run"), { mode: 0o700 });
writeFileSync(over, JSON.stringify({ name: NAME, services: { pdf: { container_name: NAME, volumes: [`${join(ROOT, "server")}:/opt/phi-spaces/codemode-forum/server:ro`, `${join(ROOT, "tests", "wall")}:/wall:ro`, ...(quick ? [] : [`${join(dir, "run")}:/run/pdf`])] } } }));
const docker = (args: string[], input?: string) => { const r = spawnSync("docker", args, { encoding: "utf8", input, timeout: 120_000 }); return { ok: r.status === 0, out: `${r.stdout ?? ""}${r.stderr ?? ""}`.trim() }; };
const compose = (...args: string[]) => docker(["compose", "-p", NAME, "--env-file", "/dev/null", "-f", join(ROOT, "docker", "docker-compose.yml"), "-f", over, "--profile", "nano", ...args]);
const as = (uid: number, ...cmd: string[]) => docker(["exec", "--user", `${uid}:${uid}`, NAME, ...cmd]);
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** A number, or NaN for anything else (an empty answer too: the container could not start the question). */
const numberOf = (s: string) => (/^\d+$/.test(s) ? Number(s) : NaN);
/** The processes of a job's user in the container, seen from outside its wall. */
const left = (uid: number) => numberOf(as(0, "sh", "-c", `n=0; for p in /proc/[0-9]*; do if grep -qE "^Uid:[[:space:]]+${uid}[[:space:]]" $p/status 2>/dev/null && ! grep -q "^State:.Z" $p/status 2>/dev/null; then n=$((n+1)); fi; done; echo $n`).out);
const restarts = () => numberOf(docker(["inspect", NAME, "--format", "{{.RestartCount}}"]).out);
let failed = 0;
const check = (what: string, ok: boolean, more = "") => { console.log(`${ok ? "ok    " : "FAILED"} ${what}${ok || !more ? "" : `: ${more}`}`); if (!ok) failed++; };

/** The user a script's VM runs as now, or NaN. */
const vmUser = () => numberOf(as(0, "sh", "-c", 'for p in /proc/[0-9]*; do if tr "\\0" " " < $p/cmdline 2>/dev/null | grep -q "^[^ ]*node .*script-vm"; then while read -r k v _; do if [ "$k" = Uid: ]; then echo "$v"; fi; done < $p/status; fi; done 2>/dev/null').out);
/** A job that holds its user until `end`: a script's VM waiting for the rest of its first line. */
async function job(): Promise<{ uid: number; end(): Promise<void> }> {
	const c = spawn("docker", ["exec", "-i", "--user", "1000:1000", NAME, "node", "-e", `
		const c = require("net").createConnection("/run/pdf/pdf.sock"); c.on("error", () => process.exit()); c.on("close", () => process.exit());
		c.write(JSON.stringify({ script: true, ms: 60000 }) + "\\n{"); process.stdin.on("end", () => process.exit()).resume();`], { stdio: ["pipe", "ignore", "inherit"] });
	const over = new Promise<void>((r) => c.on("exit", () => r()));
	let uid = NaN;
	for (let n = 0; n < 50 && !(uid > 20_000); n++) { await wait(100); uid = vmUser(); }
	if (!(uid > 20_000)) throw new Error(`no job runs as a user of its own (${uid})`);
	return { uid, end: async () => { c.stdin.end(); await over; } };
}
/** The worker, restarted or not, with nothing of the job's user left. */
async function clean(what: string, uid: number, mayRestart: boolean, before: number) {
	let n = NaN;
	for (const end = Date.now() + 30_000; Date.now() < end; await wait(200)) { n = left(uid); if (n === 0) break; }
	check(`${what}: nothing is left`, n === 0, `${n} processes`);
	if (!mayRestart) check(`${what}: without a restart`, restarts() === before);
	else console.log(`       (restarts of the container: ${restarts() - before})`);
}

try {
	const up = compose("up", "-d", "--no-build", "--no-deps", "pdf");
	if (!up.ok) throw new Error(up.out);
	await wait(2500);
	const log = docker(["logs", NAME]).out;
	check("the worker starts and has checked its wall", /isolated by contained/.test(log), log);
	const first = restarts();

	const a = await job();
	check("a job runs as one process of its own user", left(a.uid) === 1, `${left(a.uid)} processes`);
	const reach = as(a.uid + 1, "node", "/wall/probe.mjs").out.split("\n");
	check("another job's user reaches nothing", reach.length === 1 && reach[0] === "end", reach.join("; "));
	docker(["exec", "-d", "--user", `${a.uid}:${a.uid}`, NAME, "sh", "-c", 'setsid sh -c "while :; do sleep 100; done" & setsid sleep 300 & wait']);
	await wait(800);
	check("a job can leave processes behind", left(a.uid) >= 4, `${left(a.uid)} processes`);
	await a.end();
	await clean("after a job with detached processes", a.uid, false, first);

	const b = await job();
	const bomb = ["sh", "-c", "while :; do sleep 300 & done"];
	docker(["exec", "-d", "--user", `${b.uid}:${b.uid}`, NAME, ...JOB_LIMITS, ...bomb]);
	await wait(1500);
	const most = left(b.uid);
	check("a fork bomb with a job's limits takes 32 processes at most", most > 2 && most <= 32, `${most} processes`);
	await b.end();
	await clean("after it", b.uid, false, first);
	const c = await job();
	docker(["exec", "-d", "--user", `${c.uid}:${c.uid}`, NAME, ...bomb]);
	await wait(1500);
	await c.end();
	await clean("after one without any limit but the container's", c.uid, true, first);
	await wait(3000);
	const pdf = as(1000, "node", "--no-warnings", "--experimental-strip-types", "-e", `import("/opt/phi-spaces/codemode-forum/server/isolate.ts").then(async (m) => { for (let i = 0; i < 6; i++) console.log((await m.askWorker("/run/pdf/pdf.sock", Buffer.from("no pdf"), { pages: 3, textBytes: 1000 }, 15000)).code); process.exit(); });`).out;
	check("the worker goes on reading PDFs, one job after the other", pdf === Array(6).fill("broken").join("\n"), pdf);

	const starts = () => docker(["logs", NAME]).out.split("isolated by contained").length - 1;
	for (const how of [["kill", "start"], ["restart"]]) {
		const before = starts();
		for (const cmd of how) docker([cmd, NAME]);
		for (const end = Date.now() + 15_000; Date.now() < end && starts() === before; ) await wait(200);
		check(`after docker ${how.join(" and ")} the worker is there again`, starts() > before, docker(["logs", "--tail", "8", NAME]).out);
	}

	if (quick) console.log("skipped the script and the PDF test over this worker");
	else for (const [file, name] of [["scripts", "in the containers' way"], ["workspace-files", "the pdf worker of the containers"]] as const) {
		const r = spawnSync(process.execPath, ["--no-warnings", "--experimental-strip-types", "--import", "./tests/test-env.ts", "--test", "--test-reporter=tap", `--test-name-pattern=${name}`, `tests/${file}.test.ts`], { cwd: ROOT, encoding: "utf8", timeout: 240_000, env: { ...process.env, FORUM_TEST_WORKER: join(dir, "run", "pdf.sock") } });
		check(`${file}.test.ts over this worker`, r.status === 0 && /^# pass [1-9]/m.test(r.stdout), r.stdout.slice(-1500));
	}
} finally {
	compose("down", "-v", "--remove-orphans");
	rmSync(dir, { recursive: true, force: true });
}
console.log(failed ? `${failed} failed` : "the wall holds");
process.exit(failed ? 1 : 0);
