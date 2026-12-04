'use client';

import React from 'react';

import { Link } from '@djangocfg/ui-core/components';

import { useAiAgentPolicy } from './context';
import { useAiAgentCopy } from './i18n';
import { COMMERCIAL_NOTICE, type AiAgentPolicy } from './types';

export interface AiAgentNoticeProps {
  /** Policy to show; defaults to the one from `BaseApp` (`aiAgents`). */
  policy?: AiAgentPolicy;
  className?: string;
}

/**
 * The visible one-line notice: "Automated access, including AI agents and AI browsers acting for a user, is not
 * permitted on this site. AI agent policy". Plain, visible text — the same for people and agents; never hidden.
 * Renders nothing in allow mode.
 */
export function AiAgentNotice({ policy: policyProp, className }: AiAgentNoticeProps) {
  const fromContext = useAiAgentPolicy();
  const policy = policyProp ?? fromContext;
  const copy = useAiAgentCopy();
  if (policy.mode === 'allow') return null;
  const text = policy.notice?.trim() || (policy.mode === 'protect-commercial' ? COMMERCIAL_NOTICE : copy.notice);
  const url = policy.policyUrl;
  const external = Boolean(url && /^https?:\/\//.test(url));
  return (
    <p data-ai-agent-notice="" className={`text-xs text-muted-foreground ${className ?? ''}`}>
      {text}
      {url ? (
        <>
          {' '}
          {external ? (
            <a href={url} rel="terms-of-service" className="underline underline-offset-2 hover:text-foreground">
              {copy.policyLink}
            </a>
          ) : (
            <Link href={url} rel="terms-of-service" className="underline underline-offset-2 hover:text-foreground">
              {copy.policyLink}
            </Link>
          )}
        </>
      ) : null}
    </p>
  );
}
