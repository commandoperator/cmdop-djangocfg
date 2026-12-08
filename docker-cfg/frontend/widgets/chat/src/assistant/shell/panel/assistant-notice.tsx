'use client';

import { X } from 'lucide-react';
import type { ReactNode } from 'react';

import { PanelIconButton } from '../../../chat/ui';
import { useAssistantCopy } from '../../../i18n/assistant';

export interface AssistantNoticeProps {
  /** The host's words or controls (a demo disclaimer, a "share the current order" switch). Clamped to two lines. */
  children: ReactNode;
  /** Shows a dismiss `X`; the host decides what dismissed means (and remembers it). */
  onDismiss?: () => void;
  /** Accessible name of the dismiss button. Absent: the bundled "Close". */
  dismissLabel?: string;
}

/** The quiet line under the panel header with a dismiss `X`: the frame's `notice` slot lays it out (a plain node there needs no wrapper). */
export function AssistantNotice({ children, onDismiss, dismissLabel }: AssistantNoticeProps) {
  const copy = useAssistantCopy();
  return (
    <div className="assistant-notice">
      <div className="assistant-notice-body">{children}</div>
      {onDismiss ? (
        <PanelIconButton label={dismissLabel ?? copy.close} onClick={onDismiss} className="-my-1 size-6 shrink-0">
          <X className="size-3.5" aria-hidden="true" />
        </PanelIconButton>
      ) : null}
    </div>
  );
}

/**
 * The slot under the header: one `note`, muted, two lines at most. The slot holds the padding and `.assistant-notice-line` the clamp, so a plain
 * node's third line is cut at the line box and never shows in the padding; an `AssistantNotice` (or a host component that renders one) brings
 * its own layout and dismiss. A notice that renders nothing leaves the line `:empty` and hides the slot, so a dismissed notice leaves no band.
 */
export function noticeNode(notice: ReactNode): ReactNode {
  if (notice === undefined || notice === null || notice === false) return null;
  return (
    <div role="note" className="assistant-notice-slot">
      <div className="assistant-notice-line">{notice}</div>
    </div>
  );
}
