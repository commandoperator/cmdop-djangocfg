'use client';

import { useCallback, useEffect, useRef } from 'react';

import { useHotkey } from '@djangocfg/ui-core/hooks';
import { useComposer } from '../../../chat/composer';
import { useCapabilities, useTurn } from '../../../chat/store';

import { useCaretFocus } from './focus/use-caret-focus';
import { useAskTarget } from '../../../chat/store/composing/ask-target';
import { onAsk, pendingAsk, takePendingAsk } from '../../../chat/core';
import { usePendingAsk } from './handoff';
import { useComposerNodes } from './focus/use-composer-nodes';
import { DICTATION_TOGGLE } from './keys';
import { useFocusArea } from './focus/use-focus-area';
import type { Dictation } from './dictation/dictation';
import { useDictationDraft } from './dictation/use-dictation-draft';
import { useGracefulStop } from './dictation/use-graceful-stop';
import { useHeightFloor } from './focus/use-height-floor';
import { useDictationView } from './dictation/use-dictation';
import { useMainButton } from './focus/use-main-button';

interface Props {
  dictation?: Dictation;
  focusWhen?: boolean;
  refocus?: boolean;
}

/**
 * What the widget's composer lacks, mounted inside it (the `toolbarEnd` slot, the only place the draft's `send` is reachable). Renders nothing.
 *
 * While dictation is on, Enter is Done and Escape is Cancel wherever the focus is. Neither sends: the text is read first. The field's height and the caret are
 * handled by the hooks beside this file.
 */
export function ComposerBehaviour({ dictation, focusWhen = false, refocus = false }: Props) {
  const marker = useRef<HTMLSpanElement>(null);
  const nodes = useComposerNodes(marker);
  const { field } = nodes;
  const composer = useComposer();
  const latest = useRef(composer);
  latest.current = composer;
  useDictationDraft(dictation, nodes, latest);

  // A question asked from outside the assistant (`askAssistant`): into the draft, then sent once the draft holds it and sending is allowed.
  // Words the person had written and not sent come back after it; a question that is only offered never takes their place.
  const target = useAskTarget();
  const pending = usePendingAsk(target);
  const unsent = useRef('');
  const draftText = composer.draft.text;
  const canSend = composer.canSend;
  useEffect(() => {
    if (!pending || pendingAsk(target) !== pending) return;
    if (!pending.send) {
      if (!draftText.trim()) latest.current.setText(pending.text);
      takePendingAsk(target);
      return;
    }
    if (draftText !== pending.text) {
      if (draftText.trim()) unsent.current = draftText;
      latest.current.setText(pending.text);
      return;
    }
    if (canSend) {
      takePendingAsk(target);
      latest.current.send();
      if (unsent.current) latest.current.setText(unsent.current);
      unsent.current = '';
    }
  }, [target, pending, draftText, canSend]);

  // Asked while the chat is open: on a device with a keyboard the caret goes to the field, for the person's own words.
  useEffect(() => (refocus ? onAsk(() => field()?.focus(), target) : undefined), [target, refocus, field]);

  const { voice } = useCapabilities();
  const micIsThere = voice !== undefined && voice !== false;
  const view = useDictationView(dictation);
  const recording = view.kind === 'listening';
  useHeightFloor(nodes, recording);
  useFocusArea(nodes, marker, refocus);
  const { isStreaming } = useTurn();
  useCaretFocus(nodes, { focusWhen, refocus, recording, streaming: isStreaming, onSend: composer.onSend });

  const endRecording = useCallback(() => {
    if (!dictation?.isRecording()) return false;
    const shown = dictation.view();
    // Before the microphone is open there is nothing to be done with, only Cancel.
    if (shown.kind === 'listening' && shown.since !== null) dictation.stop();
    return true;
  }, [dictation]);
  const isListening = useCallback(() => dictation?.isListening() ?? false, [dictation]);
  const stop = useGracefulStop(nodes, isListening, useCallback(() => latest.current.draft.text, []), endRecording);
  useEffect(() => { if (dictation) dictation.finish = stop; }, [dictation, stop]);
  useMainButton(nodes, { listening: recording, writing: view.kind === 'writing', onDone: stop });

  // The field and the row's own buttons answer Enter themselves; this is for a focus anywhere else.
  useHotkey(
    'enter',
    (event) => {
      if (event.target instanceof HTMLTextAreaElement) return;
      stop();
    },
    { enabled: recording, inInput: true, preventDefault: true },
  );
  // One key to start and to stop, wherever the focus is. Stopping waits like every other stop; starting is the microphone's own press.
  useHotkey(DICTATION_TOGGLE, () => { if (recording) stop(); else if (view.kind !== 'writing') nodes.mic()?.click(); }, { inInput: true, preventDefault: true });
  useHotkey('escape', () => dictation?.cancel(), { enabled: recording || view.kind === 'writing', inInput: true, preventDefault: true });

  // Assistive technology and password managers learn the key from the button itself.
  const { mic } = nodes;
  useEffect(() => {
    mic()?.setAttribute('aria-keyshortcuts', 'Meta+D Control+D');
  }, [mic, micIsThere]);

  return <span ref={marker} hidden />;
}
