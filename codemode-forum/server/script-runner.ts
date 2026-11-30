// Running one script (scripts.ts) on the sandbox's side: pi-codemode's RemoteCodemodeSandbox keeps the host role here
// (the one global `read`, the deadline, the record of calls) while the VM runs in a child that is isolated as a PDF's
// reader is (sandbox-host.ts): with user namespaces here, or in the pdf worker's container without a network
// (pdf-worker.ts) in Docker. The child is killed when the run ends, also when a script computes on past its time.
//
// Only the sandbox process and the pdf worker load this module (and with it pi-codemode): it refuses to load anywhere
// else, and tests/scripts.test.ts holds the import graphs of web, agents, model and sources free of it.
import net from "node:net";
import { RemoteCodemodeSandbox, type CodemodeRemote, type CodemodeRemoteMessage, type CodemodeRemoteReply } from "@earendil-works/pi-codemode";
import { spawnIsolated, VM_READS, type Isolation } from "./isolate.ts";
import { boundedLines } from "./lines.ts";
import { scriptLimits, type ScriptResult } from "./scripts.ts";

if (!/(sandbox-host|pdf-worker)\.ts$/.test(process.argv[1] ?? "")) throw new Error("script-runner.ts runs in the sandbox process or the pdf worker only");

/** QuickJS's interrupt budget: large, the child is killed at the script's time in any case. */
const BUDGET = 2_000_000_000;

/** A channel of JSON lines to a VM: a child of this process, or one the pdf worker starts. */
type Channel = { send(line: string): void; lines: AsyncIterable<string>; close(): void; ended: Promise<void> };

function childChannel(iso: { mode: "unshare" }, hide: string[], memoryMb: number, over: (why: string) => void): Channel {
	const c = spawnIsolated(VM_READS[0]!, [], { iso, hide, read: VM_READS, memoryMb, pdf: false });
	c.stdin.on("error", () => {});
	const ended = new Promise<void>((r) => { c.on("exit", () => r()); c.on("error", () => r()); });
	return { send: (l) => { if (!c.stdin.destroyed) c.stdin.write(l + "\n"); }, lines: boundedLines(c.stdout, over), close: () => { c.kill("SIGKILL"); c.stdout.destroy(); }, ended };
}
function socketChannel(path: string, head: unknown, over: (why: string) => void): Channel {
	const s = net.createConnection(path);
	s.on("error", () => {});
	const ended = new Promise<void>((r) => s.on("close", () => r()));
	s.write(JSON.stringify(head) + "\n");
	return { send: (l) => { if (!s.destroyed) s.write(l + "\n"); }, lines: boundedLines(s, over), close: () => { s.destroy(); }, ended };
}

/** A VM for one execution: the start goes down the channel, each exchange comes up as a line and its reply goes down. */
function remoteOn(open: () => Channel, maxMemory: number, onOpen: (c: Channel) => void, refused: { message?: string }): CodemodeRemote {
	return {
		async execute(request, exchange) {
			const ch = open();
			onOpen(ch);
			ch.send(JSON.stringify({ request, maxBudget: BUDGET, maxMemory }));
			try {
				for await (const line of ch.lines) {
					let messages: CodemodeRemoteMessage[];
					// a line without messages is the worker's own answer (busy, no request): the run fails with its words
					try { const got = JSON.parse(line) as { m?: CodemodeRemoteMessage[]; message?: unknown }; if (!Array.isArray(got.m)) { refused.message = String(got.message ?? "the sandbox's worker refused the script").slice(0, 200); break; } messages = got.m; } catch { break; }
					const reply: CodemodeRemoteReply = await exchange(messages);
					ch.send(JSON.stringify(reply));
					if (messages.some((m) => (m as { type?: string } | null)?.type === "done" || (m as { type?: string } | null)?.type === "failure")) break;
				}
			} finally { ch.close(); }
		},
	};
}

/** The time a VM's child takes to start (node and the QuickJS module), not counted as the script's. */
const START_MS = 800;

/** Runs `code` with `read` as its one global; the result as the room keeps it. The script's time is its own: the
 *  time its `read` calls wait for the sources is not counted. */
export async function runScript(code: string, o: { iso: Isolation; hide: string[]; read: (path: string) => Promise<string> }): Promise<Omit<ScriptResult, "requestId" | "session" | "ts">> {
	const lim = scriptLimits(), maxMemory = lim.memoryMb << 20, began = Date.now(), reads: string[] = [];
	const channels: Channel[] = [];
	let waited = 0, waiting = 0, since = 0, cut = false;
	const refused: { message?: string } = {};
	const over = (why: string) => { refused.message = why; };
	const open = o.iso.mode === "worker" ? (() => socketChannel((o.iso as { socket: string }).socket, { script: true, ms: lim.ms + START_MS + 60_000 }, over)) : (() => childChannel(o.iso as { mode: "unshare" }, o.hide, 64 + lim.memoryMb, over));
	const sandbox = new RemoteCodemodeSandbox({
		remote: () => remoteOn(open, maxMemory, (c) => channels.push(c), refused),
		// the deadline is kept by the watch below; this one only ends a run that waits on its reads for long
		timeoutMs: lim.ms + START_MS + 60_000, memoryLimitBytes: maxMemory, interruptBudget: BUDGET,
		globals: [{ name: "read", spread: true, description: "the text of a file of the task's sources, e.g. read(\"docs:stars.csv\")", execute: async (args: unknown) => {
			const path = String((args as unknown[])[0] ?? "").slice(0, 300);
			if (reads.length >= lim.reads) throw new Error(`a script reads at most ${lim.reads} files`);
			reads.push(path);
			if (waiting++ === 0) since = Date.now();
			try { return await o.read(path); }
			finally { if (--waiting === 0) waited += Date.now() - since; }
		} }],
	});
	const own = () => Date.now() - began - waited - (waiting ? Date.now() - since : 0);
	// the VM's child ends at the script's time, also one that still computes (a remote VM is not interrupted from here)
	const watch = setInterval(() => { if (own() > lim.ms + START_MS) { cut = true; channels.forEach((c) => c.close()); } }, 25);
	let res: Awaited<ReturnType<RemoteCodemodeSandbox["execute"]>>;
	try { res = await sandbox.execute(code); }
	finally { clearInterval(watch); channels.forEach((c) => c.close()); await sandbox.close().catch(() => {}); }
	const ms = Math.max(0, own() - START_MS);
	const output = res.output.filter((x) => x.type === "text").map((x) => (x as { text: string }).text).join("\n").slice(0, 4000);
	if (!res.ok) {
		const kind = cut || res.error.kind === "timeout" ? "timeout" : res.error.kind;
		const error = kind === "timeout" ? `it ran longer than ${lim.ms} ms` : refused.message ?? `${res.error.name ? `${res.error.name}: ` : ""}${res.error.message}`.slice(0, 600);
		return { ok: false, error, kind, ...(output ? { output } : {}), reads, ms: kind === "timeout" ? lim.ms : ms };
	}
	let value: string;
	try { value = JSON.stringify(res.value) ?? "undefined"; }
	catch { return { ok: false, error: "its result cannot be written as JSON", kind: "result", ...(output ? { output } : {}), reads, ms }; }
	if (Buffer.byteLength(value) > lim.resultBytes) return { ok: false, error: `its result has ${Buffer.byteLength(value)} bytes, more than ${lim.resultBytes}`, kind: "result", ...(output ? { output } : {}), reads, ms };
	return { ok: true, value, ...(output ? { output } : {}), reads, ms };
}
