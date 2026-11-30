/**
 * DjangoCFG Documentation Client
 *
 * Static documentation client; explicit custom legacy API remains supported.
 */

import { API_INFO_ENDPOINT, API_SEARCH_ENDPOINT, DEFAULT_TIMEOUT, DOCS_BASE_URL } from './constants';

import { fetchKnowledge, searchKnowledge, type KnowledgeIndex } from './knowledge';

import type { SearchResult, SearchOptions, McpConfig, LocalMcpConfig, ApiSearchResponse } from './types';

/**
 * Client for static documentation or an explicitly configured legacy API.
 */
export class DjangoCfgDocsClient {
  private baseUrl: string;
  private timeout: number;
  private transport: 'static' | 'legacy';
  private index: Promise<KnowledgeIndex> | null = null;
  private expires = 0;

  constructor(baseUrl: string = DOCS_BASE_URL, timeout: number = DEFAULT_TIMEOUT,
              transport: 'static' | 'legacy' = baseUrl.replace(/\/$/, '') === DOCS_BASE_URL ? 'static' : 'legacy') {
    const url = new URL(baseUrl);
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.search || url.hash)
      throw Error('Invalid documentation provider URL');
    if (url.hostname === 'djangocfg.com' || url.hostname.endsWith('.djangocfg.com'))
      throw Error('Retired Django CFG documentation service; use the canonical static index.');
    if (transport === 'legacy' && url.origin === DOCS_BASE_URL)
      throw Error('The canonical documentation site is static, not an MCP API.');
    if (!Number.isFinite(timeout) || timeout <= 0)
      throw Error('Invalid documentation request timeout');
    this.baseUrl = baseUrl.replace(/\/$/, '');
    this.timeout = timeout;
    this.transport = transport;
  }

  private async knowledge(): Promise<KnowledgeIndex> {
    if (!this.index || Date.now() >= this.expires) {
      this.expires = Date.now() + 300_000;
      this.index = fetchKnowledge(this.baseUrl, this.timeout).catch(err => {
        this.index = null;
        this.expires = 0;
        throw err;
      });
    }
    return this.index;
  }

  private async makeRequest<T>(endpoint: string, params?: Record<string, string | number>): Promise<T> {
    let url = `${this.baseUrl}${endpoint}`;

    if (params) {
      const searchParams = new URLSearchParams();
      for (const [key, value] of Object.entries(params)) {
        searchParams.set(key, String(value));
      }
      url = `${url}?${searchParams.toString()}`;
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), this.timeout);

    try {
      const response = await fetch(url, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          'User-Agent': 'DjangoCFG-AI-Client/1.0',
        },
        signal: controller.signal,
      });

      if (!response.ok) {
        throw new Error(`HTTP Error ${response.status}: ${response.statusText}`);
      }

      return await response.json();
    } finally {
      clearTimeout(timeoutId);
    }
  }

  /**
   * Search documentation.
   */
  async search(query: string, options: SearchOptions = {}): Promise<SearchResult[]> {
    if (this.transport === 'static') {
      if (!query.trim()) return [];
      return searchKnowledge(await this.knowledge(), query, options);
    }
    const { limit = 5, category } = options;

    const params: Record<string, string | number> = { q: query, limit };
    if (category) {
      params.category = category;
    }

    const data = await this.makeRequest<ApiSearchResponse>(API_SEARCH_ENDPOINT, params);

    const results = data.results || (Array.isArray(data) ? data : []);

    return results.map((item) => ({
      title: item.title || '',
      content: item.content || item.snippet || '',
      url: item.url || '',
      score: item.score || 0,
      category: item.category || '',
    }));
  }

  /**
   * Get detailed info about a specific topic.
   */
  async getInfo(topic: string): Promise<Record<string, unknown>> {
    if (this.transport === 'static') {
      const index = await this.knowledge();
      const results = searchKnowledge(index, topic, { limit: 3 });
      return { topic, origin: index.origin, results,
        pages: results.map(r => index.pages.find(p => index.origin + p.path === r.url)) };
    }
    return this.makeRequest(API_INFO_ENDPOINT, { topic });
  }

  /**
   * Get MCP server configuration for AI assistants.
   */
  getMcpConfig(): McpConfig {
    if (this.transport !== 'legacy') {
      throw Error('No hosted documentation MCP service. Use getLocalMcpConfig() or explicitly configure a compatible remote provider.');
    }
    return {
      mcpServers: {
        'djangocfg-docs': {
          url: `${this.baseUrl}/mcp`,
        },
      },
    };
  }
}

// Default client instance
let defaultClient: DjangoCfgDocsClient | null = null;

function getClient(): DjangoCfgDocsClient {
  if (!defaultClient) {
    defaultClient = new DjangoCfgDocsClient();
  }
  return defaultClient;
}

/**
 * Search DjangoCFG documentation.
 *
 * @example
 * ```ts
 * const results = await search('database configuration');
 * results.forEach(r => console.log(r.title, r.url));
 * ```
 */
export async function search(query: string, options: SearchOptions = {}): Promise<SearchResult[]> {
  return getClient().search(query, options);
}

/**
 * Get documentation as formatted text.
 *
 * @example
 * ```ts
 * const docs = await getDocs('How to configure PostgreSQL?');
 * console.log(docs);
 * ```
 */
export async function getDocs(query: string, limit: number = 3): Promise<string> {
  const results = await search(query, { limit });

  if (results.length === 0) {
    return `No documentation found for: ${query}`;
  }

  const output: string[] = [];

  results.forEach((r, i) => {
    output.push(`## ${i + 1}. ${r.title}`);
    output.push(r.content);
    if (r.url) {
      output.push(`📖 Read more: ${r.url}`);
    }
    output.push('');
  });

  return output.join('\n');
}

/**
 * Get detailed info about a topic.
 */
export async function getInfo(topic: string): Promise<Record<string, unknown>> {
  return getClient().getInfo(topic);
}

/**
 * Get MCP server configuration.
 */
export function getMcpConfig(): McpConfig {
  return getClient().getMcpConfig();
}

/** Configuration for the locally installed, read-only documentation server. */
export function getLocalMcpConfig(): LocalMcpConfig {
  return { mcpServers: { 'djangocfg-docs': { command: 'djangocfg-docs', args: ['serve'] } } };
}
