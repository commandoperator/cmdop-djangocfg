/**
 * Pseudo-fullscreen: our skin pinned to the viewport, for the one browser family where the element Fullscreen API is missing but the video
 * can still go fullscreen in the system player (iPhone Safari and every iPhone browser, which are all WebKit). There Video.js falls back to
 * `webkitSetPresentationMode('fullscreen')`, iOS's own player, and our controls, pause shelf, recommendations and brand vanish. Everywhere
 * else (desktop, Android, iPad, which has element fullscreen) the real API stays. Pure rules only; the store feature, the hook and the CSS
 * live in `ui/videojs/fullscreen/` and `styles/video/pseudo-fullscreen.css`.
 */

/** Set on `<html>` while the skin is pinned: the host lifts its own wrapper (no transform, a z-index above the site chrome) by it. */
export const PSEUDO_FULLSCREEN_ATTR = 'data-video-pseudo-fullscreen';

/** The key our history entry carries, so the system Back gesture leaves pseudo-fullscreen instead of the page. */
export const PSEUDO_FULLSCREEN_HISTORY_KEY = 'videoPseudoFullscreen';

interface FullscreenSupport {
  fullscreenEnabled?: boolean;
  webkitFullscreenEnabled?: boolean;
}

/**
 * True exactly when the document has no element fullscreen (neither the standard nor the prefixed flag) and a video element can still be
 * put into the system player. Feature detection only, no user-agent reading. `probe` is a fresh `<video>`, as Video.js itself probes.
 */
export function needsPseudoFullscreen(doc: FullscreenSupport | null | undefined, probe: object | null | undefined): boolean {
  if (!doc || doc.fullscreenEnabled || doc.webkitFullscreenEnabled) return false;
  return typeof (probe as { webkitSetPresentationMode?: unknown } | null | undefined)?.webkitSetPresentationMode === 'function';
}

interface PageDocument {
  documentElement: { setAttribute(name: string, value: string): void; removeAttribute(name: string): void };
}

/**
 * Pin the page under the player by marking `<html>`; returns the undo. The page's scroll is stopped by that mark in
 * `pseudo-fullscreen.css` and not by an inline style: a chat or a menu under the player holds its own inline lock, and whoever
 * restores what it found gives back the other's "hidden" when they close out of order. The page then never scrolls again.
 */
export function pinPage(doc: PageDocument): () => void {
  doc.documentElement.setAttribute(PSEUDO_FULLSCREEN_ATTR, '');
  return () => doc.documentElement.removeAttribute(PSEUDO_FULLSCREEN_ATTR);
}

/** The history state to push on entering: the current one (a router keeps its own fields there) plus our mark. */
export function markedHistoryState(state: unknown): Record<string, unknown> {
  const base = state && typeof state === 'object' ? (state as Record<string, unknown>) : {};
  return { ...base, [PSEUDO_FULLSCREEN_HISTORY_KEY]: true };
}

/** True when the current history entry is the one we pushed. */
export function isMarkedHistoryState(state: unknown): boolean {
  return Boolean(state && typeof state === 'object' && (state as Record<string, unknown>)[PSEUDO_FULLSCREEN_HISTORY_KEY] === true);
}
