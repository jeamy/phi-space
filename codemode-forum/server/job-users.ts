// Users of their own for the jobs of the pdf worker (pdf-worker.ts) in its container: each job (a PDF's reader, a
// script's VM) runs as a user no other running job has, with no rights, and after it every process of that user is
// ended before the user is given to another job. The worker itself is the container's root with three capabilities and
// no others (SETUID and SETGID to start a job as its user, KILL to end what is left of it; docker-compose.yml). A job's
// user can write nowhere: the root file system is read-only, /tmp and /dev/shm are the worker's alone, the socket's
// directory is the forum's user's alone, and shared memory, semaphores and message queues are switched off.
import { spawn, spawnSync } from "node:child_process";
import { readdirSync, readFileSync, unlinkSync } from "node:fs";

const FIRST_UID = 20_001;
/** Starts a job's program: its user has at most so many processes and threads (node alone has about a dozen), so that
 *  a job cannot take the ones the worker needs to end it; no memory of it is written to a file. Two jobs and the worker
 *  stay below the container's pids_limit. */
export const JOB_LIMITS = ["prlimit", "--nproc=32:32", "--core=0:0", "--"];
/** How long ending a job's processes may take; after it the worker ends, and its container with everything in it. */
const CLEAR_MS = 5000;
const ENV = { PATH: "/usr/bin:/bin" } as unknown as NodeJS.ProcessEnv;

/** The processes of a user, by their real uid; a process that has ended and waits for its parent is none. */
function processesOf(uid: number): number[] {
	const own: number[] = [];
	for (const pid of readdirSync("/proc")) {
		if (!/^\d+$/.test(pid)) continue;
		let status: string;
		try { status = readFileSync(`/proc/${pid}/status`, "utf8"); } catch { continue; /* it has just ended */ }
		if (new RegExp(`^Uid:\\s+${uid}\\s`, "m").test(status) && !/^State:\s+[ZX]/m.test(status)) own.push(Number(pid));
	}
	return own;
}

/** Ends every process of a job's user and says whether none is left. */
export async function clearUser(uid: number, ms = CLEAR_MS): Promise<boolean> {
	for (const end = Date.now() + ms; Date.now() < end; ) {
		// as the user itself: one call signals all its processes at once, so none can start another meanwhile
		const swept = await new Promise<boolean>((done) => {
			const c = spawn("/bin/sh", ["-c", "kill -9 -1; exit 0"], { uid, gid: uid, stdio: "ignore", env: ENV, cwd: "/" });
			const timer = setTimeout(() => { c.kill("SIGKILL"); done(false); }, 1000);
			c.on("exit", (code) => { clearTimeout(timer); done(code === 0); });
			c.on("error", () => { clearTimeout(timer); done(false); });
		});
		const left = processesOf(uid);
		if (swept && left.length === 0) return true;
		// (the one above may not start when the job used up the container's processes)
		for (const pid of left) try { process.kill(pid, "SIGKILL"); } catch { /* it has ended */ }
		await new Promise((r) => setTimeout(r, 20));
	}
	return false;
}

/** Why jobs cannot be kept apart here, or null. Asked once, before the worker takes a job. */
export function wallProblem(socketDir: string): string | null {
	if (process.getuid?.() !== 0) return "it must run as the container's root, with the capabilities SETUID, SETGID and KILL alone";
	const caps = /^CapEff:\s+([0-9a-f]+)$/m.exec(readFileSync("/proc/self/status", "utf8"))?.[1] ?? "";
	if (BigInt(`0x${caps || "0"}`) !== 0xe0n) return `it has other capabilities than SETUID, SETGID and KILL (${caps})`;
	for (const [name, off] of [["kernel/shmmni", /^0$/], ["kernel/msgmni", /^0$/], ["kernel/sem", /\s0$/], ["fs/mqueue/queues_max", /^0$/]] as const) {
		const v = readFileSync(`/proc/sys/${name}`, "utf8").trim();
		if (!off.test(v)) return `${name} is ${v}, not 0`;
	}
	const r = spawnSync(JOB_LIMITS[0]!, [...JOB_LIMITS.slice(1), "/bin/sh", "-c", 'for d in "$@"; do if [ -w "$d" ]; then echo "$d"; fi; done; echo end', "sh", "/", "/tmp", "/var/tmp", "/dev/shm", socketDir], { uid: FIRST_UID, gid: FIRST_UID, encoding: "utf8", env: ENV, cwd: "/", timeout: 5000 });
	const lines = (r.stdout ?? "").split("\n").filter(Boolean);
	if (r.status !== 0 || lines.at(-1) !== "end") return "a job cannot be started as a user of its own";
	return lines.length > 1 ? `a job could write to ${lines.slice(0, -1).join(", ")}` : null;
}

/** The users jobs run as: each is given to one job and comes back when nothing of that job is left. */
export class JobUsers {
	readonly #free: number[];
	readonly #stuck: (uid: number) => void;
	/** `stuck`: a user's processes could not be ended. */
	constructor(n: number, stuck: (uid: number) => void) {
		this.#free = Array.from({ length: n }, (_, i) => FIRST_UID + i);
		this.#stuck = stuck;
	}
	take(): number | null { return this.#free.shift() ?? null; }
	async giveBack(uid: number): Promise<void> {
		if (await clearUser(uid).catch(() => false)) this.#free.push(uid);
		else this.#stuck(uid);
	}
}

/** Runs `fn` (what it does at once, not what it waits for) as the user and group `uid`, the owner of the socket's
 *  directory: the worker's root may not enter another user's directory. */
export function asOwner<T>(uid: number, fn: () => T): T {
	process.setegid!(uid);
	process.seteuid!(uid);
	try { return fn(); } finally { process.seteuid!(0); process.setegid!(0); }
}

/** Removes the socket a worker before this one left (it has none when it was ended cleanly). Not asked with existsSync:
 *  that asks for the real user, here the container's root, who may not look into the directory, and says no. */
export function removeSocket(path: string): void {
	try { unlinkSync(path); } catch (e) { if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e; }
}
