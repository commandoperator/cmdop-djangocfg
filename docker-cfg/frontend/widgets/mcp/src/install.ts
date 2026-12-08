/**
 * The MCP endpoint a host offers, without React: safe on the server.
 *
 * Assistants connect by OAuth: the setup button copies a prompt, the agent reads `/agent-setup/prompt.md` and adds
 * the server by URL. No key is built into any command or link here. `MCP_KEY_HEADER` stays exported for hosts that
 * document key access for scripts.
 */

export const MCP_KEY_HEADER = 'X-MCP-Access-Key';

/** The server a host offers. */
export interface McpServer {
  /** The MCP endpoint, e.g. `https://api.example.com/mcp/`. */
  url: string;
  /** The key a client registers it under: lowercase, no spaces (`carapis`). */
  alias: string;
  /** The project's display name; the setup button prefers the server's own `resource_name`. */
  name: string;
}

/** One trailing slash, no surrounding space: `https://api.example.com/mcp` → `https://api.example.com/mcp/`. */
export function normalizeMcpEndpoint(endpoint: string): string {
  return `${endpoint.trim().replace(/\/+$/, '')}/`;
}
