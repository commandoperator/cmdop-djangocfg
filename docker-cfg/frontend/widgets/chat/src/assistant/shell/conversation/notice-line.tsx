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
 * or the assistant cannot answer for now (`unavailable`: the transcript says so, the line offers the site's contact page; without one there is no line).
 */
export function NoticeLine({ notice, onRetry, contact }: Props) {
  const copy = useAssistantCopy();
  if (notice === 'unavailable' && !contact) return null;
  return (
    <div role="status" className="px-4 pb-2 text-xs text-muted-foreground">
      {notice === 'unavailable' && contact ? (
        <Button asChild size="sm" variant="outline">
          <a href={contact.href}>
            <Mail aria-hidden className="size-4" />
            {contact.label ?? copy.contactUs}
          </a>
        </Button>
      ) : notice === 'reconnecting' ? (
        copy.reconnecting
      ) : (
        <span className="inline-flex items-center gap-2">
          {copy.stalled}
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
