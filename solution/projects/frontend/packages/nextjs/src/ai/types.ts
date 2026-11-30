/**
 * AI Documentation Types
 */

export interface SearchResult {
  title: string;
  content: string;
  url: string;
  score: number;
  category: string;
}

export interface SearchOptions {
  limit?: number;
  category?: string;
}

/** Explicit compatible remote provider. Retained for source compatibility. */
export interface McpConfig {
  mcpServers: {
    'djangocfg-docs': {
      url: string;
    };
  };
}

export interface ApiSearchResponse {
  results: Array<{
    title: string;
    content?: string;
    snippet?: string;
    url: string;
    score?: number;
    category?: string;
  }>;
}

/** Local, installed executable; never a remote URL or automatic npm download. */
export interface LocalMcpConfig {
  mcpServers: {
    'djangocfg-docs': { command: string; args: string[] };
  };
}
