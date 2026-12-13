# Client ID Metadata Documents of real MCP clients (test data)

Fetched on 2026-12-02 for `w1-system-mcp` (W1_SYSTEM, `tests/fixtures/cimd/`) and copied here on 2026-12-03 for the MCP
layer of phi-spaces (docs/mcp-contract.en.md, "Clients"). The tests of `phi-spaces/mcp/auth` check against these
files. Fetch them again before a client is accepted on big and note any difference here.

| File | `client_id` (the address it is fetched from) | What matters |
| --- | --- | --- |
| `claude.json` | `https://claude.ai/oauth/mcp-oauth-client-metadata` | `none`; redirect `https://claude.ai/api/mcp/auth_callback`; also lists the `jwt-bearer` grant |
| `claude-code.json` | `https://claude.ai/oauth/claude-code-client-metadata` | `none`; redirects `http://localhost/callback` and `http://127.0.0.1/callback` without a port: loopback redirects match on any port (RFC 8252) |
| `chatgpt.json` | `https://chatgpt.com/oauth/client.json` | `private_key_jwt` with `RS256` through `jwks_uri`; also names `none` in `token_endpoint_auth_methods_supported` (not a standard field); `logo_uri` |
| `vscode.json` | `https://vscode.dev/oauth/client-metadata.json` | `none`, `application_type: native`; answers `403` to a browser-like user agent that looks like Firefox, so the fetch sends a neutral one of its own |
