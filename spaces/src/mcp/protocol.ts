// The JSON-RPC side of MCP for a stateless, tools-only server (docs/mcp-contract.en.md, 3.1 and 3.2): one message in,
// at most one answer out, the same for HTTP (handler.ts) and stdio (stdio.ts). Two generations on one endpoint:
// 2026-07-28 (no handshake; `_meta` per request, `server/discover`, the `MCP-Protocol-Version`, `Mcp-Method` and
// `Mcp-Name` headers) and 2025 (`initialize`, the `MCP-Protocol-Version` header). Sessions, streams, subscriptions,
// server-to-client requests and `input_required` results are not offered.
import { RESULT_MAX_TOKENS, isMcpResult, mcpResult, resultTokens, type ResultContent } from "./limits.ts";
import { validate } from "./schema.ts";
import { annotationsOf, isToolError, type McpTool } from "./tools.ts";

export const PROTOCOL_2026 = "2026-07-28";
export const PROTOCOLS_2025 = ["2025-11-25", "2025-06-18", "2025-03-26"] as const;
export const SUPPORTED_VERSIONS: readonly string[] = [PROTOCOL_2026, ...PROTOCOLS_2025];
/** The version a 2025 request means when it names none (the specification's default). */
export const DEFAULT_2025 = "2025-03-26";

const META = "io.modelcontextprotocol/";
export const META_VERSION = `${META}protocolVersion`;
export const META_CAPABILITIES = `${META}clientCapabilities`;
export const META_SERVER = `${META}serverInfo`;

/** JSON-RPC error codes the layer uses. */
export const RPC = {
	parse: -32700, invalidRequest: -32600, methodNotFound: -32601, invalidParams: -32602,
	headerMismatch: -32020, unsupportedVersion: -32022,
} as const;

export type ServerInfo = { name: string; version: string; instructions?: string };

/** What happens with a tool for the caller: listed and callable; listed, a call needs a step-up; or hidden. */
export type Visibility = { kind: "yes" } | { kind: "stepUp"; scopes: readonly [string, ...string[]] } | { kind: "hidden"; reason: "readOnly" | "scope" };

export type CallResult = { content: ResultContent[]; structuredContent?: Record<string, unknown>; isError?: true };

/** The answer to one message: an HTTP status, the JSON body or null (`202`), and a step-up for the HTTP layer. */
export type Reply = { status: number; body: Record<string, unknown> | null; stepUp?: readonly [string, ...string[]] };

export type DispatchOptions = {
	server: ServerInfo;
	tools: readonly McpTool[];
	visibility: (tool: McpTool) => Visibility;
	/** runs a visible tool with the caller's context */
	run: (tool: McpTool, input: unknown) => Promise<unknown>;
	/** the request's headers; null on stdio, where no header is checked */
	headers: Headers | null;
	error?: (e: Error) => void;
};

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

export const rpcError = (id: unknown, code: number, message: string, data?: unknown): Record<string, unknown> =>
	({ jsonrpc: "2.0", id: id ?? null, error: { code, message, ...(data !== undefined ? { data } : {}) } });

const reply = (status: number, body: Record<string, unknown> | null): Reply => ({ status, body });

/** A header value as the specification compares it: `=?base64?…?=` decoded, otherwise as sent. */
export function headerValue(h: Headers, name: string): string | null {
	const v = h.get(name);
	if (v === null) return null;
	const m = /^=\?base64\?([A-Za-z0-9+/=_-]*)\?=$/.exec(v);
	return m ? Buffer.from(m[1]!, "base64").toString("utf8") : v;
}

export const toolError = (text: string): CallResult => ({ content: [{ type: "text", text }], isError: true });

/** Runs one tool call: the arguments against the schema, the tool, its result within the cap; errors as tool errors. */
export async function callTool(tool: McpTool, args: unknown, run: (tool: McpTool, input: unknown) => Promise<unknown>, error?: (e: Error) => void): Promise<CallResult> {
	const input = args ?? {};
	const fault = validate(tool.input, input);
	if (fault) return toolError(`${tool.name}: ${fault}`);
	try {
		const value = await run(tool, input);
		const r = isMcpResult(value) ? value : mcpResult({ data: value });
		const tokens = resultTokens(r);
		if (tokens > RESULT_MAX_TOKENS) return toolError(`${tool.name}: the result is too large (about ${tokens} tokens, at most ${RESULT_MAX_TOKENS}). Ask again with a filter or a page (cursor).`);
		return { content: r.content, ...(r.structuredContent ? { structuredContent: r.structuredContent } : {}) };
	} catch (e) {
		if (isToolError(e)) return toolError(e.message);
		try { error?.(e instanceof Error ? e : new Error(String(e))); } catch { /* logging never breaks a call */ }
		return toolError(`${tool.name}: internal error.`);
	}
}

const hiddenText = (name: string, reason: "readOnly" | "scope") => reason === "readOnly"
	? `${name}: this connection or instance allows reading only.`
	: `${name}: this connection lacks the right for this tool, and it cannot be granted to it.`;

function toolList(o: DispatchOptions) {
	return o.tools.filter((t) => o.visibility(t).kind !== "hidden").map((t) => ({
		name: t.name, title: t.title, description: t.description, inputSchema: t.input, annotations: { title: t.title, ...annotationsOf(t) },
	}));
}

/** One parsed JSON-RPC message (never a batch: the caller refuses those). */
export async function dispatch(msg: unknown, o: DispatchOptions): Promise<Reply> {
	if (Array.isArray(msg)) return reply(400, rpcError(null, RPC.invalidRequest, "Batches are not supported"));
	if (!isObj(msg) || msg.jsonrpc !== "2.0") return reply(400, rpcError(null, RPC.invalidRequest, "Invalid Request"));
	// a response from the client, or a notification: accepted, nothing to answer
	if (msg.method === undefined && ("result" in msg || "error" in msg)) return reply(202, null);
	if (typeof msg.method !== "string") return reply(400, rpcError(msg.id, RPC.invalidRequest, "Invalid Request"));
	if (!("id" in msg)) return reply(202, null);
	const id = msg.id;
	if (typeof id !== "string" && typeof id !== "number") return reply(400, rpcError(null, RPC.invalidRequest, "Invalid Request: id"));
	const method = msg.method;
	if (msg.params !== undefined && !isObj(msg.params)) return reply(200, rpcError(id, RPC.invalidParams, "params is an object"));
	const params = (msg.params ?? {}) as Record<string, unknown>;
	const meta = isObj(params._meta) ? params._meta : null;
	const h = o.headers;
	const headerVersion = h ? h.get("mcp-protocol-version") : null;

	// the 2026-07-28 generation: a version in `_meta`, or named by the header
	if ((meta && META_VERSION in meta) || headerVersion === PROTOCOL_2026) {
		const version = meta?.[META_VERSION];
		if (typeof version !== "string" || !meta || !isObj(meta[META_CAPABILITIES])) {
			return reply(400, rpcError(id, RPC.invalidParams, `_meta needs ${META_VERSION} and ${META_CAPABILITIES}`));
		}
		if (version !== PROTOCOL_2026) return reply(400, rpcError(id, RPC.unsupportedVersion, "Unsupported protocol version", { supported: [PROTOCOL_2026], requested: version }));
		if (h) {
			if (headerValue(h, "mcp-protocol-version") !== version) return reply(400, rpcError(id, RPC.headerMismatch, "Header mismatch: MCP-Protocol-Version"));
			if (headerValue(h, "mcp-method") !== method) return reply(400, rpcError(id, RPC.headerMismatch, "Header mismatch: Mcp-Method"));
			if (method === "tools/call" && headerValue(h, "mcp-name") !== params.name) return reply(400, rpcError(id, RPC.headerMismatch, "Header mismatch: Mcp-Name"));
		}
		const done = (result: Record<string, unknown>) => reply(200, { jsonrpc: "2.0", id, result: { resultType: "complete", ...result, _meta: { [META_SERVER]: { name: o.server.name, version: o.server.version } } } });
		if (method === "server/discover") return done({ supportedVersions: [PROTOCOL_2026], capabilities: { tools: {} }, ...(o.server.instructions ? { instructions: o.server.instructions } : {}) });
		if (method === "ping") return done({});
		if (method === "tools/list") return done({ tools: toolList(o) });
		if (method === "tools/call") return toolsCall(id, params, o, done);
		return reply(h ? 404 : 200, rpcError(id, RPC.methodNotFound, `Method not found: ${method}`));
	}

	// the 2025 generation
	if (headerVersion !== null && !(PROTOCOLS_2025 as readonly string[]).includes(headerVersion)) {
		return reply(400, rpcError(id, RPC.unsupportedVersion, "Unsupported protocol version", { supported: SUPPORTED_VERSIONS, requested: headerVersion }));
	}
	const done = (result: Record<string, unknown>) => reply(200, { jsonrpc: "2.0", id, result });
	if (method === "initialize") {
		const asked = params.protocolVersion;
		const version = typeof asked === "string" && (PROTOCOLS_2025 as readonly string[]).includes(asked) ? asked : PROTOCOLS_2025[0];
		return done({ protocolVersion: version, capabilities: { tools: { listChanged: false } }, serverInfo: { name: o.server.name, version: o.server.version }, ...(o.server.instructions ? { instructions: o.server.instructions } : {}) });
	}
	if (method === "ping") return done({});
	if (method === "tools/list") return done({ tools: toolList(o) });
	if (method === "tools/call") return toolsCall(id, params, o, done);
	return reply(200, rpcError(id, RPC.methodNotFound, `Method not found: ${method}`));
}

async function toolsCall(id: string | number, params: Record<string, unknown>, o: DispatchOptions, done: (r: Record<string, unknown>) => Reply): Promise<Reply> {
	if (typeof params.name !== "string") return reply(200, rpcError(id, RPC.invalidParams, "tools/call needs a name"));
	if (params.arguments !== undefined && !isObj(params.arguments)) return reply(200, rpcError(id, RPC.invalidParams, "arguments is an object"));
	const tool = o.tools.find((t) => t.name === params.name);
	if (!tool) return reply(200, rpcError(id, RPC.invalidParams, `Unknown tool: ${params.name}`));
	const seen = o.visibility(tool);
	if (seen.kind === "hidden") return done(toolError(hiddenText(tool.name, seen.reason)));
	if (seen.kind === "stepUp") return { status: 403, body: rpcError(id, -32000, `Insufficient scope: ${tool.scope}`), stepUp: seen.scopes };
	return done(await callTool(tool, params.arguments, o.run, o.error));
}
