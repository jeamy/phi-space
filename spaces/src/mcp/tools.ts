// The tool contract of the MCP layer (docs/mcp-contract.en.md, section 2). An application describes each tool once in
// this form; the HTTP runtime (handler.ts) and the local stdio server (stdio.ts) use the same list. A tool never sees the
// access token, and its context comes from the checked sign-in, never from its arguments.
import { checkSchema, type JsonSchema } from "./schema.ts";

export type ToolKind = "read" | "write";

/** Hints to the client after MCP (`ToolAnnotations`); `readOnlyHint` follows from the kind. */
export type ToolAnnotations = {
	readOnlyHint?: boolean;
	/** may overwrite or delete what exists; meaningful for writes only */
	destructiveHint?: boolean;
	/** the same call with the same arguments acts once */
	idempotentHint?: boolean;
	/** reaches things outside the service */
	openWorldHint?: boolean;
};

/** The signed-in person as the runtime knows it from the checked token. */
export type McpPerson = { subject: string; name?: string };

/** The context of a call, built by the runtime from the checked sign-in. */
export type McpContext = {
	person: McpPerson;
	/** the grant: one client's connection for this person */
	grant: string;
	/** the client's `client_id` (a CIMD address or a DCR id) */
	clientId: string;
	/** the source for logs, from the client's slug */
	source: `mcp:${string}`;
	/** the scopes of the access token, never wider than the grant */
	scopes: readonly string[];
	/** the grant or the instance allows reading only */
	readOnly: boolean;
};

/** One tool. `C` is the application's own context, built by `contextFor`. */
export type McpTool<I = any, C = any> = {
	/** unique, `[A-Za-z0-9_.-]{1,128}`; a contract towards the clients */
	name: string;
	title: string;
	/** for the model; never foreign content */
	description: string;
	kind: ToolKind;
	/** a JSON Schema object (schema.ts); the arguments are checked against it before `run` */
	input: JsonSchema;
	/** the scope a grant needs for this tool */
	scope: string;
	annotations?: Omit<ToolAnnotations, "readOnlyHint"> & { readOnlyHint?: boolean };
	run(input: I, ctx: C): Promise<unknown>;
};

/** Builds the application's context of a tool from the context of the sign-in. */
export type ContextFor<C> = (ctx: McpContext) => C | Promise<C>;

/** Which scope includes which, e.g. `{ "files:write": ["files:read"] }`; set by the application. */
export type ScopeIncludes = Readonly<Record<string, readonly string[]>>;

/** A refusal of a tool: its text reaches the client as a tool error. Recognised by its name, also across copies. */
export class ToolError extends Error {
	constructor(message: string) { super(message); this.name = "ToolError"; }
}

export const isToolError = (e: unknown): e is Error => e instanceof Error && e.name === "ToolError";

const NAME = /^[A-Za-z0-9_.-]{1,128}$/;

/** The annotations a tool reports: from its kind, completed by its own. */
export function annotationsOf(tool: Pick<McpTool, "kind" | "annotations">): ToolAnnotations {
	const own = tool.annotations ?? {};
	return tool.kind === "read" ? { ...own, readOnlyHint: true, destructiveHint: false } : { destructiveHint: true, ...own, readOnlyHint: false };
}

/** Checks a tool list once at start; throws at the first fault, returns the list unchanged. */
export function checkTools<L extends readonly McpTool[]>(tools: L): L {
	const names = new Set<string>();
	for (const t of tools) {
		if (typeof t.name !== "string" || !NAME.test(t.name)) throw new Error(`tool name not allowed: ${JSON.stringify(t.name)}`);
		if (names.has(t.name)) throw new Error(`tool named twice: ${t.name}`);
		names.add(t.name);
		if (typeof t.title !== "string" || !t.title.trim()) throw new Error(`${t.name}: no title`);
		if (typeof t.description !== "string" || !t.description.trim()) throw new Error(`${t.name}: no description`);
		if (typeof t.scope !== "string" || !t.scope.trim()) throw new Error(`${t.name}: no scope`);
		if (t.kind !== "read" && t.kind !== "write") throw new Error(`${t.name}: unknown kind`);
		if (t.kind === "read" && t.annotations?.readOnlyHint === false) throw new Error(`${t.name}: a read with readOnlyHint false`);
		if (t.kind === "write" && t.annotations?.readOnlyHint === true) throw new Error(`${t.name}: a write with readOnlyHint true`);
		if (typeof t.run !== "function") throw new Error(`${t.name}: no run`);
		try { checkSchema(t.input); } catch (e) { throw new Error(`${t.name}: ${(e as Error).message}`); }
	}
	return tools;
}

/** The scopes of a grant with everything they include. */
export function effectiveScopes(scopes: readonly string[], includes: ScopeIncludes = {}): Set<string> {
	const out = new Set<string>(), open = [...scopes];
	while (open.length) {
		const s = open.pop()!;
		if (out.has(s)) continue;
		out.add(s);
		open.push(...(includes[s] ?? []));
	}
	return out;
}

/** May this context use the tool? `scope`: the grant lacks it (step-up when grantable); `readOnly`: refused, no step-up. */
export function allowed(tool: Pick<McpTool, "kind" | "scope">, ctx: Pick<McpContext, "scopes" | "readOnly">, includes: ScopeIncludes = {}): "yes" | "scope" | "readOnly" {
	if (tool.kind === "write" && ctx.readOnly) return "readOnly";
	return effectiveScopes(ctx.scopes, includes).has(tool.scope) ? "yes" : "scope";
}
