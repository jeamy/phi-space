// The Python worker (docs/forum-python-plan-2026-11-30.en.md, sections 3.2 and 4): the supervisor of the container
// `python`, whose image holds nothing of the forum but this file and the four it needs (docker/Dockerfile, target python). It runs one program at a time in a child
// (python-child.mjs, Pyodide), as a user of its own (job-users.ts), and ends everything of that user before it takes
// the next. It is the container's root with three capabilities, so it interprets nothing a program sends: it looks at
// the first character of a line, counts, and passes the line on. Who asks (python-ask.ts) checks the rest.
//
//   in:   a line with the program, then one line for each answer to a `read`
//   out:  r  ready        o  output        ?  a read        =  the result or the error, the program's last line
//         !  the worker's own last line, which no program can send: why it ended
//            (done, start, time, run, limit, order, memory, ended, busy)
//
//   FORUM_PYTHON_WORKER=/run/python/python.sock node --experimental-strip-types python-worker.ts
import { spawn } from "node:child_process";
import { chmodSync } from "node:fs";
import net from "node:net";
import { networkInterfaces } from "node:os";
import { dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { asOwner, JOB_LIMITS, JobUsers, removeSocket, wallProblem } from "./job-users.ts";
import { boundedLines } from "./lines.ts";
import { FROM_PROGRAM, TO_PROGRAM, workerLimits } from "./python-limits.ts";

/** The user of the socket: the one the sandbox process runs as (node, in the forum's image). */
const SOCKET_UID = 1000;
const CHILD = fileURLToPath(new URL("./python-child.mjs", import.meta.url));
const PYODIDE = fileURLToPath(new URL("./pyodide", import.meta.url));

/** Runs one program for the other end of `c` as `uid`; says why it ended, after its child has. */
function run(c: net.Socket, uid: number): Promise<string> {
	const lim = workerLimits();
	return new Promise((finish) => {
		// when memory runs out, the kernel is to end the program and not the worker (choom); JOB_LIMITS bounds the rest
		const child = spawn("choom", ["-n", "1000", "--", ...JOB_LIMITS, process.execPath, "--no-warnings", "--permission", `--allow-fs-read=${CHILD}`, `--allow-fs-read=${PYODIDE}`, CHILD],
			{ uid, gid: uid, cwd: "/", stdio: ["pipe", "pipe", "ignore"], env: { PATH: "/usr/bin:/bin" } as unknown as NodeJS.ProcessEnv });
		const began = Date.now();
		let why = "", ready = false, reading = false, used = 0, since = 0, sent = 0, first = true, over = false;
		const stop = (w: string) => { why ||= w; child.kill("SIGKILL"); };
		const computed = () => used + (ready && !reading ? Date.now() - since : 0);
		const watch = setInterval(() => {
			if (Date.now() - began > lim.runMs) stop("run");
			else if (!ready ? Date.now() - began > lim.startMs : computed() > lim.ms) stop(ready ? "time" : "start");
		}, 25);
		const end = (w: string) => { if (over) return; over = true; clearInterval(watch); child.stdout.destroy(); finish(why || w); };
		child.on("error", () => end("ended"));
		// (a moment for lines already sent; a process it left may hold the pipe open, so its closing is not awaited)
		child.on("exit", (_code, signal) => setTimeout(() => end(signal === "SIGKILL" ? "memory" : "ended"), why ? 0 : 100));
		child.stdin.on("error", () => {});

		c.on("data", (d: Buffer) => {
			sent += d.length;
			if (sent > TO_PROGRAM) return stop("limit");
			if (why) return;
			child.stdin.write(d);
			for (const b of d) if (b === 10) {
				if (first) first = false;
				else if (reading) { reading = false; since = Date.now(); }
				else return stop("order");
			}
		});
		c.on("end", () => stop("ended"));
		c.on("close", () => stop("ended"));

		void (async () => {
			for await (const line of boundedLines(child.stdout, () => stop("limit"), FROM_PROGRAM)) {
				if (why) return;
				const tag = line[0];
				if (tag === "r" && !ready && line.length === 1) { ready = true; since = Date.now(); }
				else if (tag === "?" && ready && !reading) { reading = true; used += Date.now() - since; }
				else if (!((tag === "o" || tag === "=") && ready && !reading)) return stop("order");
				if (c.destroyed) return;
				if (!c.write(line + "\n")) await new Promise<void>((r) => { c.once("drain", r); c.once("close", r); });
				if (tag === "=") return stop("done");
			}
		})();
	});
}

export async function startPythonWorker(path: string): Promise<void> {
	if (Object.values(networkInterfaces()).flat().some((i) => i && !i.internal)) throw new Error("the python worker runs only without a network");
	const problem = wallProblem(dirname(path));
	if (problem) throw new Error(`the python worker cannot keep its jobs apart: ${problem}`);
	// one user, so one program at a time: it is free again when nothing of the last one is left
	const users = new JobUsers(1, (uid) => { console.error(`[python-worker] the processes of ${uid} could not be ended: the worker ends`); process.exit(1); });
	const server = net.createServer({ allowHalfOpen: true }, (c) => {
		c.on("error", () => {});
		const uid = users.take();
		if (uid === null) { c.resume(); c.end("!busy\n"); return; }
		// the last line comes when the user is cleared: who has read it can send the next program at once
		void run(c, uid).then(async (why) => {
			await users.giveBack(uid);
			c.end(`!${why}\n`);
			setTimeout(() => c.destroy(), 1000).unref();
		});
	});
	asOwner(SOCKET_UID, () => removeSocket(path));
	await new Promise<void>((ok, fail) => {
		server.once("error", fail);
		asOwner(SOCKET_UID, () => server.listen(path, ok));
	});
	asOwner(SOCKET_UID, () => chmodSync(path, 0o600));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
	const path = process.env.FORUM_PYTHON_WORKER;
	if (!path?.startsWith("/")) throw new Error("FORUM_PYTHON_WORKER: the absolute path of the socket to listen on");
	await startPythonWorker(path);
	console.log(`[python-worker] running Python on ${path}, one program at a time`);
	process.on("SIGINT", () => process.exit(0));
	process.on("SIGTERM", () => process.exit(0));
}
