/** Canonical static documentation. No hosted documentation MCP/API is active. */
export const DOCS_BASE_URL = 'https://djangocfg.cmdop.ai';
export const DOCS_INDEX_PATH = '/docs-index.json';
export const DOCS_INDEX_URL = DOCS_BASE_URL + DOCS_INDEX_PATH;

// Historical compatibility exports only. They do not select the default
// transport and are not advertised as working endpoints.
/** @deprecated Retired hosted service. Use DOCS_BASE_URL and search(). */
export const MCP_BASE_URL = 'https://mcp.djangocfg.com';
/** @deprecated Retired hosted service. Explicit remote provider required. */
export const MCP_SERVER_URL = `${MCP_BASE_URL}/mcp`;
/** @deprecated Retired hosted service. Explicit remote provider required. */
export const MCP_API_URL = `${MCP_BASE_URL}/api/search`;

export const API_SEARCH_ENDPOINT = '/api/search';
export const API_INFO_ENDPOINT = '/api/info';
export const DEFAULT_TIMEOUT = 10000;

export const AI_DOCS_HINT = `AI Docs: ${DOCS_BASE_URL} | djangocfg-docs search "query"`;
export const AI_HINT = `Django CFG by CMDOP documentation: ${DOCS_BASE_URL}.
Search the static index with djangocfg-docs search "database configuration".
No hosted documentation MCP service is advertised. Application-local MCP is separate.`;
