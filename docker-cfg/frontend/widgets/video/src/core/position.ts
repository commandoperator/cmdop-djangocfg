/**
 * The second a film really stands at. An element that was reloaded (a fresh source after a break, a failover) reports `currentTime` 0
 * until its metadata is in, and the recovery then moves it back: that 0 is the reload's, not the viewer's, and must never be taken for
 * where they are (it would restart the film from the beginning on the next retry, copy switch or resume).
 */
export interface Timed {
  readonly readyState?: number;
  readonly currentTime: number;
}

/** Whether `el.currentTime` can be trusted: it can once the element has its metadata (an element without `readyState` always is). */
export function hasPosition(el: Timed): boolean {
  return el.readyState === undefined || el.readyState > 0;
}

/** `el.currentTime` when it can be trusted, otherwise the last trusted second (`last`). */
export function positionOf(el: Timed, last: number): number {
  return hasPosition(el) ? el.currentTime : last;
}
