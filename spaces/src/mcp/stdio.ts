// A local MCP server over stdin/stdout without sign-in (docs/mcp-contract.en.md, section 4): newline-delimited JSON-RPC,
// every tool visible, a fixed context. For development only; no application starts it in production.
import { createInterface } from "node:readline";
import type { Readable, Writable } from "node:stream";
import { dispatch, RPC, rpcError, type ServerInfo } from "./protocol.ts";
import type { McpTool } from "./tools.ts";

export type StdioOptions<C> = {
	server: ServerInfo;
	tools: readonly McpTool<any, C>[];
	context: C | (() => C | Promise<C>);
	error?: (e: Error) => void;
	/** process.stdin and process.stdout by default */
	input?: Readable;
	output?: Writable;
};

export function runStdio<C>(o: StdioOptions<C>): { close(): void; done: Promise<void> } {
	const input = o.input ?? process.stdin, output = o.output ?? process.stdout;
	const context = typeof o.context === "function" ? o.context as () => C | Promise<C> : () => o.context as C;
	const lines = createInterface({ input, crlfDelay: Infinity });
	const write = (body: unknown) => { output.write(`${JSON.stringify(body)}\n`); };
	let queue = Promise.resolve();
	const done = new Promise<void>((resolve) => lines.on("close", () => { void queue.then(resolve); }));
	lines.on("line", (line) => {
		if (!line.trim()) return;
		// one answer after the other, in the order of the requests
		queue = queue.then(async () => {
			let msg: unknown;
			try { msg = JSON.parse(line); } catch { write(rpcError(null, RPC.parse, "Parse error")); return; }
			const r = await dispatch(msg, {
				server: o.server, tools: o.tools, headers: null, error: o.error,
				visibility: () => ({ kind: "yes" }),
				run: async (t, args) => t.run(args, await context()),
			});
			if (r.body) write(r.body);
		}).catch((e) => { try { o.error?.(e instanceof Error ? e : new Error(String(e))); } catch { /* ignore */ } });
	});
	return { close: () => lines.close(), done };
}
