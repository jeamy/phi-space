// The pdf worker (docs/forum-seite-plan-2026-11-26.en.md, section 6): where the sandbox process cannot make namespaces
// for its children (in Docker), it hands each PDF to this process, which runs in a container of its own with no
// network, no Space, no file of the forum and nothing mounted but the directory of its socket. It reads each PDF in a
// child (pdf-extract.ts, Node's permission model, bounded heap and time) and answers on the same connection:
//
//   in:   a line of JSON { pages, textBytes, bytes }, then the PDF's bytes
//   out:  a line of JSON, what pdf-extract.ts says (or code "sandbox": what went wrong with the child)
//
// It starts only where it can isolate: in a container without a network interface but loopback ("contained"; each job
// there as a user of its own, job-users.ts), or with user namespaces (this machine, the tests). When it cannot end
// what a job left, it ends, and its container starts afresh.
//
//   FORUM_PDF_WORKER=/run/pdf/pdf.sock node --experimental-strip-types server/pdf-worker.ts
import { chmodSync, existsSync, unlinkSync } from "node:fs";
import net from "node:net";
import { networkInterfaces } from "node:os";
import { dirname } from "node:path";
import { pathToFileURL } from "node:url";
import { PDF_LIMITS } from "./pdf-extract.ts";
import { extractIsolated, namespaces, spawnIsolated, VM_READS, type Isolation } from "./isolate.ts";
import { asOwner, JobUsers, wallProblem } from "./job-users.ts";
import { PDF_MAX_BYTES } from "./sandbox-ask.ts";

/** The user of the socket: the one the sandbox process runs as (node, in the image). */
const SOCKET_UID = 1000;

/** Contained when no interface but loopback is there, else user namespaces, else nothing. */
export function workerIsolation(): { mode: "contained" } | { mode: "unshare" } | null {
	const outside = Object.values(networkInterfaces()).flat().filter((i) => i && !i.internal);
	return outside.length === 0 ? { mode: "contained" } : namespaces();
}

/** A script's VM for the sandbox process on the other end of `c`: started isolated, its lines relayed both ways, killed
 *  when the connection ends or at `ms`. pi-codemode is loaded by the child alone. */
function relayScript(c: net.Socket, rest: Buffer, iso: Exclude<Isolation, { mode: "worker" }>, ms: number): void {
	void Promise.resolve().then(() => {
		if (c.destroyed) return;
		const child = spawnIsolated(VM_READS[0]!, [], { iso, hide: [], read: VM_READS, memoryMb: 64 + Math.max(4, Number(process.env.FORUM_SCRIPT_MEMORY_MB || 32)), pdf: false });
		child.stdin.on("error", () => {});
		const end = () => { child.kill("SIGKILL"); c.destroy(); };
		const timer = setTimeout(end, ms);
		child.on("exit", () => { clearTimeout(timer); c.end(); });
		// the sandbox's end gone (the connection is half-open by default here): the VM goes with it
		const gone = () => { clearTimeout(timer); child.kill("SIGKILL"); c.destroy(); };
		c.on("end", gone); c.on("close", gone); c.on("error", gone);
		c.removeAllListeners("data");
		if (rest.length) child.stdin.write(rest);
		c.pipe(child.stdin);
		child.stdout.pipe(c, { end: false });
	}, () => c.destroy());
}

export function startPdfWorker(path: string, o: { timeoutMs?: number; memoryMb?: number; at?: number } = {}) {
	const way = workerIsolation();
	if (!way) throw new Error("the pdf worker runs only without a network or with user namespaces");
	const problem = way.mode === "contained" ? wallProblem(dirname(path)) : null;
	if (problem) throw new Error(`the pdf worker cannot keep its jobs apart: ${problem}`);
	const asSocketOwner = <T>(fn: () => T): T => (way.mode === "contained" ? asOwner(SOCKET_UID, fn) : fn());
	asSocketOwner(() => { if (existsSync(path)) unlinkSync(path); });
	let running = 0;
	const at = o.at ?? 2;
	// more users than jobs at once: one is cleared while the next job runs as another
	const users = way.mode === "contained" ? new JobUsers(at + 2, (uid) => { console.error(`[pdf-worker] the processes of ${uid} could not be ended: the worker ends`); process.exit(1); }) : null;
	const server = net.createServer({ allowHalfOpen: true }, (c) => {
		if (running >= at) { c.end(JSON.stringify({ ok: false, code: "sandbox", message: "the pdf worker is busy" }) + "\n"); return; }
		const uid = users ? users.take() : 0;
		if (uid === null) { c.end(JSON.stringify({ ok: false, code: "sandbox", message: "the pdf worker is busy" }) + "\n"); return; }
		const iso: Exclude<Isolation, { mode: "worker" }> = way.mode === "contained" ? { mode: "contained", uid } : way;
		running++;
		const parts: Buffer[] = [];
		let got = 0, head: { pages: number; textBytes: number; bytes: number } | null = null, done = false;
		const answer = (r: unknown) => { if (done) return; done = true; c.end(JSON.stringify(r) + "\n"); };
		// the connection is the job: when it is over, whatever the job left is ended before its user is used again
		c.on("close", () => { done = true; running--; if (users) void users.giveBack(uid); });
		c.on("error", () => {});
		c.on("data", (d: Buffer) => {
			if (done) return;
			parts.push(d); got += d.length;
			if (!head) {
				const all = Buffer.concat(parts), nl = all.indexOf(10);
				if (nl < 0) { if (all.length > 200) answer({ ok: false, code: "sandbox", message: "no request" }); return; }
				// a script (scripts.ts): its VM in a child here, the lines relayed both ways until either side ends
				try { const h = JSON.parse(all.subarray(0, nl).toString("utf8")) as { script?: unknown; ms?: unknown }; if (h.script === true) { done = true; c.pause(); relayScript(c, all.subarray(nl + 1), iso, Math.min(60_000, Math.max(1000, Number(h.ms) || 5000))); return; } } catch { /* below */ }
				try {
					const h = JSON.parse(all.subarray(0, nl).toString("utf8")) as { pages: number; textBytes: number; bytes: number };
					if (![h.pages, h.textBytes, h.bytes].every((n) => Number.isInteger(n) && n > 0) || h.bytes > PDF_MAX_BYTES) throw new Error();
					head = { pages: Math.min(h.pages, PDF_LIMITS.pages), textBytes: Math.min(h.textBytes, PDF_LIMITS.textBytes), bytes: h.bytes };
				} catch { answer({ ok: false, code: "sandbox", message: "no request" }); return; }
				parts.length = 0; parts.push(all.subarray(nl + 1)); got = parts[0]!.length;
			}
			if (got > head.bytes) answer({ ok: false, code: "sandbox", message: "more bytes than announced" });
		});
		c.on("end", () => {
			if (done) return;
			if (!head || got !== head.bytes) { answer({ ok: false, code: "sandbox", message: "the PDF arrived incomplete" }); return; }
			const h = head;
			void extractIsolated(Buffer.concat(parts), h, { iso, hide: [], timeoutMs: o.timeoutMs, memoryMb: o.memoryMb }).then(answer, (e) => answer({ ok: false, code: "sandbox", message: String((e as Error).message).slice(0, 200) }));
		});
	});
	return new Promise<{ isolation: string; close(): Promise<void> }>((ok, fail) => {
		server.once("error", fail);
		const listen = (then: () => void) => asSocketOwner(() => server.listen(path, then));
		listen(() => {
			asSocketOwner(() => chmodSync(path, 0o600));
			ok({ isolation: way.mode, close: () => new Promise<void>((r) => server.close(() => r())) });
		});
	});
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
	const path = process.env.FORUM_PDF_WORKER;
	if (!path?.startsWith("/")) throw new Error("FORUM_PDF_WORKER: the absolute path of the socket to listen on");
	const w = await startPdfWorker(path, { timeoutMs: Math.max(1000, Number(process.env.FORUM_PDF_TIMEOUT_S || 30) * 1000), memoryMb: Math.max(64, Number(process.env.FORUM_PDF_MEMORY_MB || 256)) });
	console.log(`[pdf-worker] reading PDFs on ${path}, isolated by ${w.isolation}`);
	const shutdown = async () => { setTimeout(() => process.exit(0), 3000).unref(); await w.close(); process.exit(0); };
	process.on("SIGINT", () => void shutdown());
	process.on("SIGTERM", () => void shutdown());
}
