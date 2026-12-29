import { useEffect, useLayoutEffect, useRef } from 'react';

import type { ComposerNodes } from './use-composer-nodes';

/** Send comes back where Done was. A second press meant for Done must not send a text that nobody has read. */
export const READ_FIRST_MS = 400;

interface Options {
  listening: boolean;
  writing: boolean;
  onDone: () => void;
}

/** What Enter in the field and a press on the main button mean around a dictation: Done while it listens, nothing while it is written down, and nothing for a moment after that. */
export function useMainButton({ field }: ComposerNodes, { listening, writing, onDone }: Options): void {
  const busy = listening || writing;
  const deafUntil = useRef(0);
  // Before the browser paints Send, so no press can come in between.
  useLayoutEffect(() => {
    if (!busy) return;
    return () => { deafUntil.current = Date.now() + READ_FIRST_MS; };
  }, [busy]);

  useEffect(() => {
    const node = field();
    const box = node?.closest('.composer-box');
    if (!node || !box) return;
    const swallow = (event: Event) => {
      event.preventDefault();
      event.stopImmediatePropagation();
    };
    // Not while the next dictation listens already: its Done is new and meant.
    const early = () => !busy && Date.now() < deafUntil.current;
    const isMain = (target: EventTarget | null) => target instanceof Element && target.closest('.composer-main') !== null;
    const onClick = (event: Event) => { if (early() && isMain(event.target)) swallow(event); };
    const onKey = (event: Event) => {
      const key = event as KeyboardEvent;
      if (key.key !== 'Enter' || key.shiftKey || key.altKey || key.ctrlKey || key.metaKey || key.isComposing) return;
      // The key held down since Done.
      if (key.repeat && isMain(key.target)) return swallow(event);
      if (key.target !== node || !(busy || early())) return;
      swallow(event);
      if (listening) onDone();
    };
    box.addEventListener('click', onClick, true);
    box.addEventListener('keydown', onKey, true);
    return () => {
      box.removeEventListener('click', onClick, true);
      box.removeEventListener('keydown', onKey, true);
    };
  }, [field, busy, listening, onDone]);
}
