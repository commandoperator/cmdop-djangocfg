'use client';

import { Mail } from 'lucide-react';

import { Button } from '@djangocfg/ui-core/components';

import { useAssistantCopy, type SessionNotice } from '../../../i18n/assistant';

/** The site's own way to a person. */
export interface AssistantContact {
  href: string;
  /** Absent: "Contact us" in the reader's language. */
  label?: string;
}

interface Props {
  notice: SessionNotice;
  onRetry?: () => void;
  contact?: AssistantContact;
}

/**
 * The plain line above the composer when the connection dropped (`reconnecting`), an answer is still running past its budget (`stalled`, with Retry),
 * the earlier conversation did not load (`notLoaded`, with Retry), or the assistant cannot answer for now: the line offers the site's contact page. Without one,
 * `closed` (known before a question was asked) says it in a sentence, and `unavailable` draws nothing: the transcript has said it.
 * It never locks the field: a question asked all the same is tried, and an answer takes the line away.
 */
export function NoticeLine({ notice, onRetry, contact }: Props) {
  const copy = useAssistantCopy();
  if (notice === 'unavailable' && !contact) return null;
  return (
    <div role="status" className="px-4 py-2 text-xs text-muted-foreground">
      {(notice === 'unavailable' || notice === 'closed') && contact ? (
        <span className="flex flex-wrap items-center gap-2">
          {copy.unavailableHint}
          <Button asChild size="sm" variant="outline">
            <a href={contact.href}>
              <Mail aria-hidden className="size-4" />
              {contact.label ?? copy.contactUs}
            </a>
          </Button>
        </span>
      ) : notice === 'closed' ? (
        copy.errUnavailable
      ) : notice === 'reconnecting' ? (
        copy.reconnecting
      ) : (
        <span className="inline-flex items-center gap-2">
          {notice === 'notLoaded' ? copy.notLoaded : copy.stalled}
          {onRetry ? (
            <Button size="sm" variant="outline" onClick={onRetry}>
              {copy.retry}
            </Button>
          ) : null}
        </span>
      )}
    </div>
  );
}
