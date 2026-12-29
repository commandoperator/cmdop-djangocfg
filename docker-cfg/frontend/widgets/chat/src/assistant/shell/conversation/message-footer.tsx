'use client';

import { Check, Copy } from 'lucide-react';
import type { ReactNode } from 'react';

import { ActionsBlock, actionsOf } from '../../../chat/blocks';
import { MessageActions, MessageTime, useCopyAction } from '../../../chat/ui';
import { useChatCopy } from '../../../i18n';
import { useMessageIds, useTurn } from '../../../chat/store';
import { type ChatMessage } from '../../../chat/core';

/** Under each message: the answer's buttons (`actions`), then the row with copy, and the time it was sent (shown with the actions). (Retry and the rest are the host's inventory, added here when the backend can honour them.) */
export function MessageFooter({ message, children, note }: { message: ChatMessage; /** The host's own row under the default one (see `AssistantChat footer`). */ children?: ReactNode; /** Said right under the answer, above the row. */ note?: ReactNode }) {
  const copy = useChatCopy().message;
  // Only the newest message keeps its actions in view; every other row shows them on hover or focus, so the transcript stays quiet.
  const ids = useMessageIds();
  const last = ids[ids.length - 1] === message.id;
  // While an answer is on its way the newest row is still unfinished: no copy, no time, nothing to act on yet. An assistant row with no text has none either.
  const { isStreaming } = useTurn();
  const empty = message.role !== 'user' && !message.parts.some((part) => part.type === 'text' && part.text.trim() !== '');
  const action = useCopyAction(message, {
    label: copy.copy,
    copiedLabel: copy.copied,
    icon: <Copy className="size-3.5" aria-hidden="true" />,
    copiedIcon: <Check className="size-3.5" aria-hidden="true" />,
    write: async (text) => {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch {
        return false;
      }
    },
  });
  // Another participant's line sits on the left like the assistant's.
  const mine = message.role === 'user' && message.from !== 'other';
  // The row of a question just sent keeps its room, unseen: added when the answer opens, it pushed "Thinking" down.
  const shown = last && !isStreaming;
  const row =
    (isStreaming && last && !mine) || empty ? null : (
      <div className={`flex items-center gap-2 ${mine ? 'justify-end' : 'justify-start'}`}>
        <MessageActions message={message} actions={action ? [action] : []} className={shown ? 'opacity-100' : 'opacity-0'} />
        <MessageTime message={message} className={shown ? 'opacity-100' : undefined} />
      </div>
    );
  // The buttons come with the finished answer, so the reader stands in front of them and not of a text that is still growing.
  const actions = mine || (isStreaming && last) ? null : actionsOf(message);
  if (!children && !actions && !note) return row;
  return (
    <div className="flex flex-col gap-1">
      {note}
      {actions ? <ActionsBlock data={actions} /> : null}
      {row}
      {children}
    </div>
  );
}
