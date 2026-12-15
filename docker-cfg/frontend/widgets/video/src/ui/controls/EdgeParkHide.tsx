/** @jsxImportSource react */

'use client';

import { useEffect, useRef } from 'react';
import { selectControls, selectPlayback, usePlayer } from '@videojs/react';

import { edgeZone, movedPastJitter, parkDelay, type Point } from './edgePark';

/** What the pointer may rest on without counting as "parked": the bar, menus, buttons, sliders. That area follows the normal timeout. */
const UI_SELECTOR = '.video-controls, [popover], [role="menu"], [role="dialog"], [role="slider"], button, a, input, select';
/** An open menu or popover inside the player. */
const OPEN_SELECTOR = '[popover][data-open], [aria-expanded="true"]';

/**
 * Mounted by the skin. Watches the mouse on the player container and, when it rests in an edge zone, asks the controls feature to go
 * inactive after `EDGE_PARK.dwellMs` (the library's own idle is 2 s and stays as it is). Hiding goes through `toggleControls(false)`, so the
 * bar, the gradient, the cursor (`cursor-none` on the skin) and the captions lift all follow the one `data-controls-visible` state.
 * Touch is ignored (no hover); keys, clicks and focus never get in the way.
 */
export function EdgeParkHide() {
  const anchorEl = useRef<HTMLSpanElement>(null);
  const controls = usePlayer(selectControls);
  const playback = usePlayer(selectPlayback);
  const toggle = useRef(controls?.toggleControls);
  toggle.current = controls?.toggleControls;
  const playing = Boolean(playback) && !playback?.paused && !playback?.ended;
  const playingRef = useRef(playing);
  playingRef.current = playing;

  useEffect(() => {
    const root = anchorEl.current?.closest<HTMLElement>('.media-skin');
    if (!root) return;

    let timer: ReturnType<typeof setTimeout> | undefined;
    /** Where the dwell started: moves within the jitter of it keep it going. */
    let rest: Point | null = null;
    /** We hid the controls from a parked pointer; the pointer has not really moved since. */
    let parked = false;

    const clear = () => {
      clearTimeout(timer);
      timer = undefined;
      rest = null;
    };
    const busy = () => Boolean(root.querySelector(OPEN_SELECTOR));
    const keyboardFocus = () => Boolean(root.querySelector(':focus-visible'));

    const onMove = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse') return;
      const here = { x: event.clientX, y: event.clientY };
      if (parked) {
        if (rest && !movedPastJitter(rest, here)) {
          // Noise, not a move: keep controls and cursor away (the library would wake them on any pointer event).
          event.stopPropagation();
          return;
        }
        parked = false;
      }
      const box = root.getBoundingClientRect();
      const target = event.target instanceof Element ? event.target : null;
      const delay = parkDelay({
        zone: edgeZone({ x: here.x - box.left, y: here.y - box.top }, box),
        playing: playingRef.current,
        // A pressed button is a seek or volume drag (or a text selection): never park under it.
        busy: event.buttons !== 0 || busy(),
        overUi: Boolean(target?.closest(UI_SELECTOR)),
        keyboardFocus: keyboardFocus(),
      });
      if (delay === null) {
        clear();
        return;
      }
      if (timer && rest && !movedPastJitter(rest, here)) return;
      clear();
      rest = here;
      timer = setTimeout(() => {
        timer = undefined;
        if (!playingRef.current || busy() || keyboardFocus()) return;
        parked = true;
        toggle.current?.(false);
      }, delay);
    };
    // Any click, key, focus or touch ends the parked state at once (the library shows the controls on all of them).
    const wake = () => {
      parked = false;
      clear();
    };

    root.addEventListener('pointermove', onMove, { capture: true });
    root.addEventListener('pointerdown', wake, { capture: true });
    root.addEventListener('keydown', wake, { capture: true });
    root.addEventListener('focusin', wake, { capture: true });
    root.addEventListener('pointerleave', wake);
    return () => {
      root.removeEventListener('pointermove', onMove, { capture: true });
      root.removeEventListener('pointerdown', wake, { capture: true });
      root.removeEventListener('keydown', wake, { capture: true });
      root.removeEventListener('focusin', wake, { capture: true });
      root.removeEventListener('pointerleave', wake);
      clear();
    };
  }, []);

  return <span ref={anchorEl} hidden aria-hidden="true" />;
}
