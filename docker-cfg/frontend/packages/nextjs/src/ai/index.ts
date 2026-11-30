/**
 * DjangoCFG AI Documentation Client
 *
 * Searches the canonical static documentation index. A custom legacy provider is opt-in.
 *
 * @example
 * ```ts
 * import { search, getDocs } from '@djangocfg/nextjs/ai';
 *
 * // Search documentation
 * const results = await search('database configuration');
 *
 * // Get formatted docs
 * const docs = await getDocs('How to configure PostgreSQL?');
 *
 * ```
 */

export { DjangoCfgDocsClient, search, getDocs, getInfo, getMcpConfig, getLocalMcpConfig } from './client';
export type { SearchResult, SearchOptions, McpConfig, LocalMcpConfig } from './types';
export {
  DOCS_BASE_URL,
  DOCS_INDEX_URL,
  MCP_BASE_URL,
  MCP_SERVER_URL,
  MCP_API_URL,
  AI_DOCS_HINT,
  AI_HINT,
} from './constants';
