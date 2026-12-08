'use client';

import React from 'react';

import { Link } from '@djangocfg/ui-core/components';
import { cn } from '@djangocfg/ui-core/lib';

import { useAiAgentPolicy } from './context';
import { useAiAgentCopy } from './i18n';
import { COMMERCIAL_NOTICE, type AiAgentPolicy } from './types';

export interface AiAgentNoticeProps {
  /** Policy to show; defaults to the one from `BaseApp` (`aiAgents`). */
  policy?: AiAgentPolicy;
  /**
   * Where the line sits. `inline` (default): where you put it (footers). `page-end`: the last child of a page's
   * flex column (`flex min-h-… flex-col`); it takes `mt-auto`, so on a short page it rests at the bottom instead of
   * reading as body text mid-page. `under-form`: the small centred line under a form (the auth page).
   */
  placement?: 'inline' | 'page-end' | 'under-form';
  className?: string;
}

/** A legal footnote, not body text: one small muted line where it fits. */
const BASE = 'text-[11px] leading-4 text-muted-foreground text-pretty';
const LINK = 'underline decoration-muted-foreground/50 underline-offset-2 hover:text-foreground';
const PLACEMENT: Record<NonNullable<AiAgentNoticeProps['placement']>, string> = {
  inline: '',
  'page-end': 'mt-auto pt-6',
  'under-form': 'mt-4 text-center',
};

/**
 * The visible one-line notice: "Automated access, including AI agents and AI browsers acting for a user, is not
 * permitted on this site. AI agent policy". Plain, visible text — the same for people and agents; never hidden.
 * Renders nothing in allow mode.
 */
export function AiAgentNotice({ policy: policyProp, placement = 'inline', className }: AiAgentNoticeProps) {
  const fromContext = useAiAgentPolicy();
  const policy = policyProp ?? fromContext;
  const copy = useAiAgentCopy();
  if (policy.mode === 'allow') return null;
  const text = policy.notice?.trim() || (policy.mode === 'protect-commercial' ? COMMERCIAL_NOTICE : copy.notice);
  const url = policy.policyUrl;
  const external = Boolean(url && /^https?:\/\//.test(url));
  return (
    <p data-ai-agent-notice="" className={cn(BASE, PLACEMENT[placement], className)}>
      {text}
      {url ? (
        <>
          {' '}
          {external ? (
            <a href={url} rel="terms-of-service" className={LINK}>
              {copy.policyLink}
            </a>
          ) : (
            <Link href={url} rel="terms-of-service" className={LINK}>
              {copy.policyLink}
            </Link>
          )}
        </>
      ) : null}
    </p>
  );
}
