/** The parts of the map element the two-finger mode touches; a plain object in tests. */
export type TouchSurface = { style: { touchAction: string } };

/** The parts of a touch event the two-finger mode reads. */
type TouchLike = Event & { touches: { length: number } };

/**
 * One finger scrolls the page over the map, two fingers move and zoom it. MapKit takes every touch on the map
 * (touch-action: none). Here the browser keeps one-finger drags and scrolls the page, which cancels MapKit's pointer,
 * and shows `hint(true)` until a moment after the finger lifts. Two fingers stay MapKit's: the page may pinch (iOS
 * cancels MapKit's pointers on a pinch the page may not take), but the handlers stop it, so MapKit pans and zooms. A
 * tap never moves, so it still reaches the pins. Returns the cleanup, which restores the element's touch-action.
 */
export function installTwoFingerPan(
  element: TouchSurface,
  node: EventTarget,
  hint: (shown: boolean) => void,
  hintDelay = 1200,
): () => void {
  const previous = element.style.touchAction;
  element.style.touchAction = "pan-x pan-y pinch-zoom";
  let timer: ReturnType<typeof setTimeout> | undefined;
  let shown = false;
  const onStart = (event: Event) => {
    if ((event as TouchLike).touches.length > 1 && event.cancelable) event.preventDefault();
  };
  const onMove = (event: Event) => {
    if ((event as TouchLike).touches.length > 1) {
      if (event.cancelable) event.preventDefault();
      clearTimeout(timer);
      shown = false;
      hint(false);
      return;
    }
    if (shown) return;
    shown = true;
    clearTimeout(timer);
    hint(true);
  };
  // The hint stays while the finger is down and a moment after, long enough to read.
  const onEnd = (event: Event) => {
    if ((event as TouchLike).touches.length || !shown) return;
    shown = false;
    clearTimeout(timer);
    timer = setTimeout(() => hint(false), hintDelay);
  };
  // Safari's own pinch gesture, which would zoom the page.
  const onGesture = (event: Event) => event.preventDefault();
  const listeners: [string, (event: Event) => void, AddEventListenerOptions?][] = [
    ["touchstart", onStart, { passive: false }],
    ["touchmove", onMove, { passive: false }],
    ["touchend", onEnd],
    ["touchcancel", onEnd],
    ["gesturestart", onGesture],
    ["gesturechange", onGesture],
  ];
  for (const [type, listener, options] of listeners) node.addEventListener(type, listener, options);
  return () => {
    element.style.touchAction = previous;
    for (const [type, listener] of listeners) node.removeEventListener(type, listener);
    clearTimeout(timer);
    hint(false);
  };
}
