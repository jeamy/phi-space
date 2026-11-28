// The VM of one script (docs/forum-seite-plan-2026-11-26.en.md, section 6, *Scripts*): a child the sandbox process (or
// the pdf worker, in Docker) starts isolated for each run, as it does for a PDF: no network, the Space's socket
// covered, Node's permission model letting it read pi-codemode and the QuickJS module and nothing else. It holds no
// tool: everything a script may call (`read`) is answered by the sandbox process on the other end of the pipe.
//
//   in:   a line of JSON { request, maxBudget, maxMemory }, then one line for each reply to an exchange
//   out:  a line of JSON { m: [...] } for each exchange (pi-codemode's RemoteCodemodeSandbox protocol)
//
// It ends when the VM has stopped; the sandbox process kills it at the run's time limit in any case.
import { createInterface } from "node:readline";
import { loadQuickJSWasm, serveCodemodeRemote, type CodemodeRemoteReply, type CodemodeRemoteRequest } from "@earendil-works/pi-codemode";

const lines = createInterface({ input: process.stdin, crlfDelay: Infinity })[Symbol.asyncIterator]();
const next = async (): Promise<string | null> => { const r = await lines.next(); return r.done ? null : r.value; };

const head = await next();
if (!head) process.exit(2);
const { request, maxBudget, maxMemory } = JSON.parse(head) as { request: CodemodeRemoteRequest; maxBudget: number; maxMemory: number };
await serveCodemodeRemote(request, async (messages) => {
	process.stdout.write(JSON.stringify({ m: messages }) + "\n");
	const reply = await next();
	return reply === null ? { type: "stop" } : (JSON.parse(reply) as CodemodeRemoteReply);
}, { wasm: loadQuickJSWasm(), maxInterruptBudget: maxBudget, maxMemoryLimitBytes: maxMemory });
process.exit(0);
