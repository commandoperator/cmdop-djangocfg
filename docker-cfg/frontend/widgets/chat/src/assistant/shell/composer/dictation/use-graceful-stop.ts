import { useCallback, useRef } from 'react';

import type { ComposerNodes } from '../focus/use-composer-nodes';

/**
 * The microphone stays open after a stop is asked for, until the words stop arriving. Recognition runs behind the voice: the engine reports a phrase a few hundred
 * milliseconds after it was said, and the widget's stop closes the engine at once and drops what is still on its way. So the stop waits for the field to stay unchanged for
 * `QUIET_MS` (but at least that long, and never past `PATIENCE_MS`); the stop is then the widget's own, and its commit puts what was heard into the draft.
 */
export const QUIET_MS = 450;
export const PATIENCE_MS = 2500;
const POLL_MS = 80;

/**
 * Done. Live words are waited for, and then the microphone's own button, which the row hides meanwhile, ends the dictation. `endRecording` ends a recording
 * that is written down afterwards, and says whether there was one: there are no words to wait for then.
 */
export function useGracefulStop({ mic }: ComposerNodes, isListening: () => boolean, draftText: () => string, endRecording: () => boolean): () => void {
  const waiting = useRef(false);
  return useCallback(() => {
    if (waiting.current || !isListening() || endRecording()) return;
    waiting.current = true;
    const began = Date.now();
    let seen = draftText();
    let changed = began;
    const settle = () => {
      const now = Date.now();
      const text = draftText();
      if (text !== seen) {
        seen = text;
        changed = now;
      }
      // Cancelled meanwhile: a press now would start the next one.
      const listening = isListening();
      if (listening && now - changed < QUIET_MS && now - began < PATIENCE_MS) return void window.setTimeout(settle, POLL_MS);
      waiting.current = false;
      if (listening) mic()?.click();
    };
    window.setTimeout(settle, POLL_MS);
  }, [mic, isListening, draftText, endRecording]);
}
