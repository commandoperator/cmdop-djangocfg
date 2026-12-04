/**
 * Server-safe meta helpers (no React, no 'use client'): import from `@djangocfg/layouts/ai-agents/meta` in a
 * `generateMetadata` / `metadata` export, so the tags are in the server HTML that non-JS fetchers read.
 *
 * ```ts
 * export const metadata = { ...aiAgentMetadata(policy, 'noindex, nofollow') };
 * ```
 */
import type { AiAgentPolicy } from './types';

export { isDenied, policyFromBackend } from './types';
export type { AiAgentMode, AiAgentPolicy, AiAgentPolicyJson } from './types';

/** `<meta name="robots">` / `X-Robots-Tag` directives for AI (a de-facto convention, not a standard). */
export const AI_ROBOTS_DIRECTIVES = ['noai', 'noimageai'] as const;

/** Comma-list union, existing order first, case-insensitive duplicates dropped. */
export function mergeRobotsContent(existing: string | null | undefined, extra: readonly string[]): string {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of [...(existing ?? '').split(','), ...extra]) {
    const item = raw.trim();
    if (item && !seen.has(item.toLowerCase())) {
      seen.add(item.toLowerCase());
      out.push(item);
    }
  }
  return out.join(', ');
}

export interface AiAgentMetadata {
  robots?: string;
  other?: Record<string, string>;
}

/**
 * Next `Metadata` fields for the policy: `robots` merged with the page's own value (e.g. `noindex` on a release
 * candidate host stays), and `tdm-reservation`. Allow mode returns `{}` — or just the given robots value.
 */
export function aiAgentMetadata(policy: AiAgentPolicy | null | undefined, robots?: string | null): AiAgentMetadata {
  if (policy?.mode === 'protect-commercial') {
    return { ...(robots ? { robots } : {}), other: { 'tdm-reservation': '1' } };
  }
  if (policy?.mode !== 'deny') return robots ? { robots } : {};
  return {
    robots: mergeRobotsContent(robots, AI_ROBOTS_DIRECTIVES),
    other: { 'tdm-reservation': '1' },
  };
}

/**
 * Fallback for apps that do not set the metadata on the server: completes `<head>` while the HTML is parsed —
 * merges `noai, noimageai` into an existing `<meta name="robots">` (never replacing it) or adds one, and adds
 * `<meta name="tdm-reservation" content="1">`. Client-side only, so crawlers without JS do not see it: prefer
 * `aiAgentMetadata` in the server metadata.
 */
export const AI_AGENT_META_SCRIPT = `(function(){try{
var d=document,h=d.head;if(!h)return;
var m=h.querySelector('meta[name="robots"]');
if(!m){m=d.createElement('meta');m.name='robots';m.content='';h.appendChild(m)}
var seen={},out=[];(m.getAttribute('content')||'').split(',').concat(['noai','noimageai']).forEach(function(x){x=x.trim();if(x&&!seen[x.toLowerCase()]){seen[x.toLowerCase()]=1;out.push(x)}});
m.setAttribute('content',out.join(', '));
if(!h.querySelector('meta[name="tdm-reservation"]')){var t=d.createElement('meta');t.name='tdm-reservation';t.content='1';h.appendChild(t)}
}catch(e){}})();`;
