/**
 * AI agent policy for the frontend: the visible notice, meta tags and an `/ai-policy` page.
 * Server code (metadata exports) imports `@djangocfg/layouts/ai-agents/meta` instead.
 */
export { AiAgentNotice } from './AiAgentNotice';
export type { AiAgentNoticeProps } from './AiAgentNotice';
export { AiAgentMetaGuard } from './AiAgentMetaGuard';
export { AiAgentPolicyProvider, useAiAgentPolicy } from './context';
export { AiPolicyPage, aiPolicyConfig } from './AiPolicyPage';
export type { AiPolicyPageProps } from './AiPolicyPage';
export { AI_AGENT_DICTIONARIES, useAiAgentCopy } from './i18n';
export type { AiAgentCopy } from './i18n';
export { AI_AGENT_META_SCRIPT, AI_ROBOTS_DIRECTIVES, aiAgentMetadata, mergeRobotsContent } from './meta';
export type { AiAgentMetadata } from './meta';
export { isDenied, policyFromBackend } from './types';
export type { AiAgentMode, AiAgentPolicy, AiAgentPolicyJson } from './types';
