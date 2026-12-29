import type { Attachment, ChatMessage, MessagePart } from '../../../chat/core';

import type { StoredMessage } from '../../wire/stored';
import { storedTraceParts } from '../../wire/trace';

/**
 * A stored message as a widget message. A `running` or `cancelled` one reads as interrupted: the thread never shows a spinner without a stream behind it
 * (a running message is resolved by `reconcile`, which reseeds the thread when the server finishes it). `follow`: a stream will be behind it, so a running one is
 * `streaming` and the store goes on with it. Parts are kept whatever their `kind`: the host's
 * renderers draw the kinds they know, as for a live answer.
 */
export function fromStored(message: StoredMessage, failedText: string, follow = false): ChatMessage {
  // What the answer did comes first, as it did live (steps, then the words that followed).
  const parts: MessagePart[] = storedTraceParts(message.id, message.trace);
  // The text, cut where the parts stood; a part without a place follows it.
  const following = follow && message.status === 'running';
  const after: MessagePart[] = [];
  let pos = 0;
  let pieces = 0;
  const say = (end: number) => {
    if (end > pos) parts.push({ id: `${message.id}:t${pieces++ || ''}`, type: 'text', text: message.text.slice(pos, end) });
    pos = Math.max(pos, end);
  };
  let placed = false;
  message.parts.forEach((part, index) => {
    const drawn: MessagePart = { id: `${message.id}:w${index}`, type: 'data', kind: part.kind, data: part.data };
    placed = part.text_offset !== undefined;
    if (part.text_offset !== undefined) say(Math.min(part.text_offset, message.text.length));
    (placed ? parts : after).push(drawn);
  });
  // The stream goes on behind the last card, not in the text before it: an empty piece is where its words go.
  if (following && placed && pos === message.text.length) parts.push({ id: `${message.id}:t${pieces || ''}`, type: 'text', text: '' });
  say(message.text.length);
  for (const file of message.attachments ?? []) {
    const attachment: Attachment = { id: file.id, name: file.name, mime: file.mime, size: file.size, kind: file.kind as Attachment['kind'], url: file.url };
    parts.push({ id: `${message.id}:file:${file.id}`, type: 'attachment', attachment });
  }
  parts.push(...after);
  const status: ChatMessage['status'] =
    following ? { state: 'streaming' } : message.status === 'done' ? { state: 'complete' } : message.status === 'error' ? { state: 'failed', message: failedText } : { state: 'interrupted' };
  return { id: message.id, role: message.role, parts, status, createdAt: Date.parse(message.created_at) || 0 };
}

/** A hidden feedback turn is stored as a user row with no words (`sendFeedback`): it has no bubble, so it is left out. */
export const fromStoredThread = (messages: readonly StoredMessage[], failedText: string, follow = false): ChatMessage[] =>
  messages
    .filter((m) => !(m.role === 'user' && !m.text && m.parts.length === 0 && !m.attachments?.length))
    .map((m, index, shown) => fromStored(m, failedText, follow && index === shown.length - 1));
