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

interface StyledElement {
  style: { overflow: string };
}

interface PageDocument {
  documentElement: StyledElement & { setAttribute(name: string, value: string): void; removeAttribute(name: string): void };
  body: StyledElement | null;
}

/**
 * Pin the page under the player: mark `<html>` and stop the page from scrolling behind it. Returns the undo, which puts back exactly the
 * inline values that were there (another lock that ran before us keeps its own).
 */
export function pinPage(doc: PageDocument): () => void {
  const root = doc.documentElement;
  const body = doc.body;
  const before = { root: root.style.overflow, body: body?.style.overflow ?? '' };
  root.setAttribute(PSEUDO_FULLSCREEN_ATTR, '');
  root.style.overflow = 'hidden';
  if (body) body.style.overflow = 'hidden';
  return () => {
    root.removeAttribute(PSEUDO_FULLSCREEN_ATTR);
    root.style.overflow = before.root;
    if (body) body.style.overflow = before.body;
  };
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
