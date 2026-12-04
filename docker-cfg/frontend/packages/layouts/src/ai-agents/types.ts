/**
 * The AI agent policy as the frontend sees it. The backend publishes the same object at `/cfg/ai-agents/`
 * (`DjangoConfig.ai_agents`); `policyFromBackend` maps its JSON.
 */
export type AiAgentMode = 'allow' | 'deny' | 'protect-commercial';

export const COMMERCIAL_NOTICE =
  'AI search and assistants helping a person may access public pages. AI training and bulk commercial copying are prohibited.';

export interface AiAgentPolicy {
  /** `allow` (default): nothing is rendered or emitted. `deny`: notice, meta tags. */
  mode: AiAgentMode;
  /** The policy page, absolute or a path on this site (e.g. `/ai-policy`). */
  policyUrl?: string | null;
  /**
   * Override of the notice sentence. One text for people and agents; when set it is shown as is in every
   * language. Full-deny notices have bundled translations. The commercial preset defaults to its English notice.
   */
  notice?: string | null;
}

/** Shape of `GET /cfg/ai-agents/` on a django-cfg backend. */
export interface AiAgentPolicyJson {
  mode: AiAgentMode;
  policy_url?: string | null;
  notice?: string | null;
  refuse_identified?: boolean;
}

export function policyFromBackend(json: AiAgentPolicyJson | null | undefined): AiAgentPolicy {
  if (!json || (json.mode !== 'deny' && json.mode !== 'protect-commercial')) return { mode: 'allow' };
  return { mode: json.mode, policyUrl: json.policy_url ?? null, notice: json.notice ?? null };
}

export function isDenied(policy: AiAgentPolicy | null | undefined): policy is AiAgentPolicy & { mode: 'deny' } {
  return policy?.mode === 'deny';
}
