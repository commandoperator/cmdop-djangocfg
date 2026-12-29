'use client';

import { ChatComposer } from '../../../chat/ui';

import { ComposerBehaviour } from './composer-behaviour';
import type { Dictation } from './dictation/dictation';
import { DictationLine } from './dictation/dictation-line';
import { DictationRow } from './dictation/dictation-row';
import { useDictationView, type SpeechMenu } from './dictation/use-dictation';
import { suggestionIcon } from './suggestion-icons';
import { useSentPrompts } from './use-sent-prompts';

interface Props {
  speech: SpeechMenu;
  /** Absent when the host wants none (`voice: false`). */
  dictation?: Dictation;
  draftRoom: string;
  focusWhen?: boolean;
  refocus?: boolean;
  /** The phone-sized composer (see `AssistantChat composer`). */
  compact?: boolean;
  placeholder?: string;
}

/** The widget's composer with its recall fed from the live transcript and our behaviour mounted inside. Must sit inside the chat. */
export function AssistantComposer({ speech, dictation, draftRoom, focusWhen, refocus, compact, placeholder }: Props) {
  const history = useSentPrompts();
  const { kind } = useDictationView(dictation);
  return <ChatComposer above={dictation ? <DictationLine dictation={dictation} /> : undefined} listening={dictation && !compact && (kind === 'listening' || kind === 'writing') ? <DictationRow dictation={dictation} /> : undefined} history={history} speechLanguage={speech} draftRoom={draftRoom} stacked={!compact} compact={compact} placeholder={placeholder} suggestionIcon={suggestionIcon} toolbarEnd={<ComposerBehaviour dictation={dictation} focusWhen={focusWhen} refocus={refocus} />} />;
}
