// Isolating a child that opens hostile input (a PDF, a script's VM), shared by the sandbox process (sandbox-host.ts),
// the pdf worker (pdf-worker.ts) and the script runner (script-runner.ts). It holds no Space connection.
//
//   unshare   (Linux with user namespaces) a network of its own with nothing in it, and a mount namespace in which the
//             directory of the Space's socket is covered by an empty one
//   worker    (FORUM_PDF_WORKER=<unix socket path>; Docker) the work goes over that socket to the pdf worker in a
//             container of its own with no network, no Space and no file of the forum
//   contained inside that container: the child as a user of its own (job-users.ts), the container is the wall
//
// The child itself: Node's permission model lets it read its own entry and what it is handed and nothing else, with a
// bounded heap.
import { spawn, spawnSync } from "node:child_process";
import net from "node:net";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseTarget } from "phi-spaces";
import { ROOT } from "./env.ts";
import type { PdfText } from "./pdf-extract.ts";
import { JOB_LIMITS } from "./job-users.ts";
import { DEFAULT_SPACE } from "./space.ts";

/** How a child is kept from the rest: "contained" only inside the pdf worker's container without a network. */
export type Isolation = { mode: "unshare" } | { mode: "worker"; socket: string } | { mode: "contained"; uid: number };

const EXTRACTOR = fileURLToPath(new URL("./pdf-extract.ts", import.meta.url));
const PDFJS = join(ROOT, "node_modules", "pdfjs-dist");

/** How the children are isolated here, or null when they cannot be (then no PDF is opened). */
export function isolation(env: Readonly<Record<string, string | undefined>> = process.env): Exclude<Isolation, { mode: "contained" }> | null {
	if (env.FORUM_PDF_WORKER) {
		if (!env.FORUM_PDF_WORKER.startsWith("/")) throw new Error("FORUM_PDF_WORKER: the absolute path of the pdf worker's unix socket");
		return { mode: "worker", socket: env.FORUM_PDF_WORKER };
	}
	return namespaces();
}

/** User namespaces for a child, or null where they cannot be made. */
export function namespaces(): { mode: "unshare" } | null {
	if (process.platform !== "linux") return null;
	const probe = spawnSync("unshare", ["-rnm", "true"], { stdio: "ignore", timeout: 5000 });
	return probe.status === 0 ? { mode: "unshare" } : null;
}

/** The directories a child must not reach although the sandbox process does: the one of the Space's socket. */
export function hiddenDirs(spaceSpec = process.env.FORUM_SPACE || DEFAULT_SPACE): string[] {
	const t = parseTarget(spaceSpec) as { kind?: string; path?: string };
	return t.kind === "unix" && t.path ? [dirname(t.path)] : [];
}

/** Starts `script` (with `args`) isolated as described above; `read`: further paths the child may read (pdfjs-dist
 *  unless `pdf` is false). */
export function spawnIsolated(script: string, args: string[], o: { iso: { mode: "unshare" } | { mode: "contained"; uid: number }; hide: string[]; read?: string[]; memoryMb?: number; pdf?: boolean }): import("node:child_process").ChildProcessByStdio<import("node:stream").Writable, import("node:stream").Readable, null> {
	const node = [process.execPath, "--no-warnings", "--experimental-strip-types", "--permission", ...[script, join(ROOT, "package.json"), ...(o.pdf === false ? [] : [PDFJS]), ...(o.read ?? [])].map((p) => `--allow-fs-read=${p}`), `--max-old-space-size=${o.memoryMb ?? 256}`, script, ...args];
	const env = { PATH: "/usr/bin:/bin", NODE_OPTIONS: "" } as unknown as NodeJS.ProcessEnv;
	if (o.iso.mode === "contained") return spawn(JOB_LIMITS[0]!, [...JOB_LIMITS.slice(1), ...node], { stdio: ["pipe", "pipe", "ignore"], env, cwd: "/", uid: o.iso.uid, gid: o.iso.uid });
	// a mount namespace of its own: an empty file system over every hidden directory, then the child
	const cover = 'for d in "$@"; do [ "$d" = -- ] && break; mount -t tmpfs -o size=64k,mode=0 none "$d" || exit 97; done; while [ "$1" != -- ]; do shift; done; shift; exec "$@"';
	return spawn("unshare", ["-rnm", "--", "/bin/sh", "-c", cover, "sh", ...o.hide, "--", ...node], { stdio: ["pipe", "pipe", "ignore"], env, cwd: "/" });
}

/** What a PDF's reader answered, in the one form it has; anything else throws. */
export function pdfAnswer(line: string): PdfText {
	const r = JSON.parse(line) as Record<string, unknown> | null;
	const pages = Number.isInteger(r?.pages) ? (r!.pages as number) : undefined;
	if (r?.ok === true && typeof r.text === "string" && pages !== undefined) return { ok: true, pages, text: r.text };
	if (r?.ok === false && typeof r.code === "string" && typeof r.message === "string") return { ok: false, code: r.code.slice(0, 20), ...(pages !== undefined ? { pages } : {}), message: r.message.slice(0, 300) } as PdfText;
	throw new Error("no answer of a PDF's reader");
}

/** The text of a PDF from an isolated child; what went wrong with the child itself is a result too. */
export async function extractIsolated(bytes: Buffer, lim: { pages: number; textBytes: number }, o: { iso: Isolation; hide: string[]; timeoutMs?: number; memoryMb?: number }): Promise<PdfText | { ok: false; code: "sandbox"; message: string }> {
	if (o.iso.mode === "worker") return askWorker(o.iso.socket, bytes, lim, (o.timeoutMs ?? 30_000) + 5000);
	const child = spawnIsolated(EXTRACTOR, [String(lim.pages), String(lim.textBytes)], { ...o, iso: o.iso });
	const out: Buffer[] = [];
	child.stdout!.on("data", (c: Buffer) => { if (out.reduce((n, x) => n + x.length, 0) < 3 * lim.textBytes) out.push(c); });
	child.stdin!.on("error", () => {});
	child.stdin!.end(bytes);
	const timeoutMs = o.timeoutMs ?? 30_000;
	const code = await new Promise<number | string | null>((ok) => {
		const timer = setTimeout(() => { child.kill("SIGKILL"); ok("timeout"); }, timeoutMs);
		child.on("exit", (c, sig) => { clearTimeout(timer); ok(c ?? sig); });
		child.on("error", () => { clearTimeout(timer); ok("error"); });
	});
	if (code === "timeout") return { ok: false, code: "sandbox", message: `reading the PDF took longer than ${Math.round(timeoutMs / 1000)} s` };
	try { return pdfAnswer(Buffer.concat(out).toString("utf8").trim().split("\n").at(-1) ?? ""); }
	catch { return { ok: false, code: "sandbox", message: code === 97 ? "the sandbox could not isolate the reader" : `the reader ended without an answer (${String(code)}; memory or a crash)` }; }
}

/** A PDF read by the pdf worker: a line of JSON with the limits and the size, the bytes, and one line of JSON back. */
export function askWorker(socket: string, bytes: Buffer, lim: { pages: number; textBytes: number }, timeoutMs: number): Promise<PdfText | { ok: false; code: "sandbox"; message: string }> {
	return new Promise((done) => {
		const out: Buffer[] = [];
		let size = 0, over = false;
		const c = net.createConnection(socket);
		const fail = (message: string) => { over = true; c.destroy(); done({ ok: false, code: "sandbox", message }); };
		const timer = setTimeout(() => fail(`reading the PDF took longer than ${Math.round(timeoutMs / 1000)} s`), timeoutMs);
		c.on("connect", () => { c.write(JSON.stringify({ pages: lim.pages, textBytes: lim.textBytes, bytes: bytes.length }) + "\n"); c.end(bytes); });
		c.on("data", (d: Buffer) => { size += d.length; if (size > 3 * lim.textBytes + 4096) { clearTimeout(timer); fail("the pdf worker answered too much"); } else out.push(d); });
		c.on("error", (e) => { clearTimeout(timer); if (!over) fail(`the pdf worker cannot be reached (${(e as NodeJS.ErrnoException).code ?? e.message})`); });
		c.on("close", () => {
			clearTimeout(timer);
			if (over) return;
			try { done(pdfAnswer(Buffer.concat(out).toString("utf8").trim())); }
			catch { done({ ok: false, code: "sandbox", message: "the pdf worker ended without an answer" }); }
		});
	});
}


/** What a script's VM child (script-vm.ts) may read: its own entry, pi-codemode and the QuickJS module. */
export const VM_READS = [fileURLToPath(new URL("./script-vm.ts", import.meta.url)), join(ROOT, "node_modules", "@earendil-works", "pi-codemode"), join(ROOT, "node_modules", "quickjs-wasi")];
