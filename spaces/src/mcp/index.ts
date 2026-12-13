// phi-spaces/mcp: the tool contract, the schema check, the HTTP runtime, the limits and CORS of the MCP layer
// (docs/mcp-contract.en.md). The authorization server is `phi-spaces/mcp/auth` (phase 2), the local server
// `phi-spaces/mcp/stdio`.
export { allowed, annotationsOf, checkTools, effectiveScopes, isToolError, ToolError } from "./tools.ts";
export type { ContextFor, McpContext, McpPerson, McpTool, ScopeIncludes, ToolAnnotations, ToolKind } from "./tools.ts";
export { checkSchema, validate } from "./schema.ts";
export type { JsonSchema } from "./schema.ts";
export { hostMatches, mcpHandler, resourceMetadataUrl, stepUpScopes, visibilityOf } from "./handler.ts";
export type { AccessResult, Grantable, McpEvent, McpHandler, McpHandlerOptions } from "./handler.ts";
export { callTool, DEFAULT_2025, dispatch, headerValue, PROTOCOL_2026, PROTOCOLS_2025, RPC, rpcError, SUPPORTED_VERSIONS, toolError } from "./protocol.ts";
export type { CallResult, DispatchOptions, Reply, ServerInfo, Visibility } from "./protocol.ts";
export { checkOrigin, CORS_MAX_AGE, corsHeaders, corsPreflight, MCP_ALLOWED_HEADERS, originAllowed, withCors } from "./cors.ts";
export type { CorsRoute, OriginRule } from "./cors.ts";
export {
	estimateTokens, FOREIGN_CONTENT_NOTE, IMAGE_MAX_BYTES, IMAGE_MAX_PIXELS, imageContent, imageSize, isMcpResult, mcpResult,
	memoryRateLimit, page, RESULT_MAX_TOKENS, resultTokens,
} from "./limits.ts";
export type { ImageContent, McpResult, Page, PageOptions, PageRequest, RateLimitResult, ResultContent, ResultInput, TextContent } from "./limits.ts";
