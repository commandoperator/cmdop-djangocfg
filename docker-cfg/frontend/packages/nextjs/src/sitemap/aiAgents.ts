/**
 * AI agent policy for robots.txt: the token list and signal lines.
 *
 * The same list lives in django-cfg (`django_cfg/core/ai_agents/tokens.py`, with its sources); a backend test
 * compares the two. Review both at every release: vendors add tokens.
 *
 * `createRobots({ aiAgents: { mode: 'deny' } })` adds the token group to Next's `MetadataRoute.Robots`. That type
 * has no field for `Content-Signal` / `Content-Usage`, so a site that wants those lines serves the text itself with
 * `createRobotsTxtRoute` (an `app/robots.txt/route.ts` handler) instead of `app/robots.ts`.
 */

export type AiAgentMode = 'allow' | 'deny' | 'allow-all' | 'deny-all' | 'protect-commercial';

export interface AiAgentRobotsOptions {
  /** `protect-commercial` reserves training. `allow` (default) and `deny` retain their legacy rules. */
  mode?: AiAgentMode;
  /** Human-readable policy page, written as a comment in robots.txt. */
  policyUrl?: string;
}

/** robots.txt user-agent tokens of AI crawlers and user-triggered fetchers. Keep equal to the Python list. */
export const AI_AGENT_ROBOTS_TOKENS: readonly string[] = [
  'GPTBot',
  'ChatGPT-User',
  'OAI-SearchBot',
  'ClaudeBot',
  'Claude-User',
  'Claude-SearchBot',
  'PerplexityBot',
  'Perplexity-User',
  'Google-Extended',
  'Google-Agent',
  'CCBot',
];

/** Search and personal assistants inherit the site's wildcard rules in this preset. */
export const TRAINING_ROBOTS_TOKENS: readonly string[] = [
  'GPTBot',
  'ClaudeBot',
  'Google-Extended',
  'Applebot-Extended',
  'CCBot',
  'Bytespider',
  'meta-externalagent',
  'cohere-ai',
  'Diffbot',
];

export function restrictedTokens(mode?: AiAgentMode): readonly string[] {
  if (mode === 'protect-commercial') return TRAINING_ROBOTS_TOKENS;
  if (mode === 'deny' || mode === 'deny-all') return AI_AGENT_ROBOTS_TOKENS;
  return [];
}

/** Cloudflare Content Signals Policy line for the `*` group (search allowed, AI input and training not). */
export const CONTENT_SIGNAL = 'search=yes, ai-input=no, ai-train=no';

/** IETF AIPREF (draft-ietf-aipref-vocab / -attach) `Content-Usage` value. */
export const CONTENT_USAGE = 'train-ai=n, ai-use=n';

export const DEFAULT_DISALLOW = ['/account/', '/auth', '/api/'];

export interface RobotsTxtOptions {
  host?: string;
  /** Disallow patterns of the `*` group. Never `/`: people and search engines stay welcome. */
  disallow?: string[];
  sitemap?: string | string[];
  aiAgents?: AiAgentRobotsOptions;
}

/** Full robots.txt text: the `*` group (with signal lines in deny mode) and, in deny mode, the AI token group. */
export function renderRobotsTxt(opts: RobotsTxtOptions = {}): string {
  const tokens = restrictedTokens(opts.aiAgents?.mode);
  const commercial = opts.aiAgents?.mode === 'protect-commercial';
  const lines: string[] = [];
  if (tokens.length) {
    lines.push(commercial
      ? '# AI agent policy: AI search and assistants helping a person may access public pages. AI training and bulk commercial copying are prohibited.'
      : '# AI agent policy: automated access by AI agents is not permitted.');
    if (opts.aiAgents?.policyUrl) lines.push(`# Policy: ${opts.aiAgents.policyUrl}`);
    lines.push('');
    for (const token of tokens) lines.push(`User-agent: ${token}`);
    lines.push('Disallow: /', '');
  }
  lines.push('User-agent: *');
  if (tokens.length) {
    lines.push(
      `Content-Signal: ${commercial ? 'search=yes, ai-input=yes, ai-train=no' : CONTENT_SIGNAL}`,
      `Content-Usage: ${commercial ? 'train-ai=n' : CONTENT_USAGE}`,
    );
  }
  const disallow = opts.disallow ?? (commercial ? DEFAULT_DISALLOW : []);
  if (!commercial || !disallow.includes('/')) lines.push('Allow: /');
  for (const path of disallow) {
    if (commercial || path !== '/') lines.push(`Disallow: ${path}`);
  }
  const sitemaps = opts.sitemap === undefined ? [] : Array.isArray(opts.sitemap) ? opts.sitemap : [opts.sitemap];
  if (sitemaps.length) lines.push('', ...sitemaps.map((url) => `Sitemap: ${url}`));
  if (opts.host) lines.push(`Host: ${opts.host}`);
  return `${lines.join('\n')}\n`;
}

/**
 * `app/robots.txt/route.ts`: `export const GET = createRobotsTxtRoute({ host, sitemap, aiAgents: { mode: 'deny' } })`.
 * Use it instead of `app/robots.ts` when the signal lines are wanted (Next allows only one of the two).
 */
export function createRobotsTxtRoute(opts: RobotsTxtOptions): () => Response {
  const body = renderRobotsTxt(opts);
  return () => new Response(body, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}
