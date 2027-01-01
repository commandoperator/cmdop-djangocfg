'use client';

import type { ComponentProps, ReactNode } from 'react';
import { MessageCircleQuestion } from 'lucide-react';

import { Button } from '@djangocfg/ui-core/components';

import { askAssistant, type AskInput } from '../../../chat/core';
import { useAskTarget } from '../../../chat/store/composing/ask-target';
import { useAssistantCopy } from '../../../i18n/assistant';

export interface AskAssistantButtonProps extends Omit<ComponentProps<typeof Button>, 'onClick' | 'children' | 'prompt'>, AskInput {
  /** The words on the button. Absent: "Ask about this" in the reader's language. */
  children?: ReactNode;
}

/** "Ask about this car": opens the assistant on `subject`, with a question or without one. Put it on a card or a product page. */
export function AskAssistantButton({ to, subject, prompt, send, children, variant = 'outline', size = 'sm', type = 'button', ...button }: AskAssistantButtonProps) {
  const copy = useAssistantCopy();
  const target = useAskTarget();
  // A list has many of them: each says what it is about to somebody who does not see the card around it.
  const name = subject && children === undefined ? `${copy.askAbout}: ${subject.label}` : undefined;
  return (
    // Pressed before the page is awake it opens then (`EarlyPress` of the layouts); one that also sends a question is left to the person.
    <Button
      aria-label={name}
      {...button}
      data-early-press={prompt?.trim() && send !== false ? undefined : 'open'}
      variant={variant}
      size={size}
      type={type}
      onClick={() => askAssistant({ to: to ?? target, subject, prompt, send })}
    >
      <MessageCircleQuestion aria-hidden className="size-4" />
      {children ?? copy.askAbout}
    </Button>
  );
}
