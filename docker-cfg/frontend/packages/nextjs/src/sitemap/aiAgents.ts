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

export type AiAgentMode = 'allow' | 'deny';

export interface AiAgentRobotsOptions {
  /** `allow` (default): nothing is added. `deny`: the AI token group and the signal lines. */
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

/** Cloudflare Content Signals Policy line for the `*` group (search allowed, AI input and training not). */
export const CONTENT_SIGNAL = 'search=yes, ai-input=no, ai-train=no';

/** IETF AIPREF (draft-ietf-aipref-vocab / -attach) `Content-Usage` value. */
export const CONTENT_USAGE = 'train-ai=n, ai-use=n';

export interface RobotsTxtOptions {
  host?: string;
  /** Disallow patterns of the `*` group. Never `/`: people and search engines stay welcome. */
  disallow?: string[];
  sitemap?: string | string[];
  aiAgents?: AiAgentRobotsOptions;
}

/** Full robots.txt text: the `*` group (with signal lines in deny mode) and, in deny mode, the AI token group. */
export function renderRobotsTxt(opts: RobotsTxtOptions = {}): string {
  const deny = opts.aiAgents?.mode === 'deny';
  const lines: string[] = [];
  if (deny) {
    lines.push('# AI agent policy: automated access by AI agents is not permitted.');
    if (opts.aiAgents?.policyUrl) lines.push(`# Policy: ${opts.aiAgents.policyUrl}`);
    lines.push('');
    for (const token of AI_AGENT_ROBOTS_TOKENS) lines.push(`User-agent: ${token}`);
    lines.push('Disallow: /', '');
  }
  lines.push('User-agent: *');
  if (deny) lines.push(`Content-Signal: ${CONTENT_SIGNAL}`, `Content-Usage: ${CONTENT_USAGE}`);
  lines.push('Allow: /');
  for (const path of (opts.disallow ?? []).filter((p) => p !== '/')) lines.push(`Disallow: ${path}`);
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
