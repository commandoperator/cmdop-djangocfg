/**
 * iPhone plays a video fullscreen in its own system player, where no DOM of ours can be drawn. On an iPhone policy (`nativeFullscreen.ts`)
 * our fullscreen button opens that player on purpose (`webkitEnterFullscreen`); elsewhere a film can still get there through iOS's own UI.
 * When something of ours must show (the end screen), the film returns to the inline picture, which our skin owns. Nothing happens where
 * these APIs are absent (every other browser).
 */
interface WebkitPresentation {
  webkitPresentationMode?: string;
  webkitSetPresentationMode?: (mode: string) => void;
  webkitDisplayingFullscreen?: boolean;
  webkitExitFullscreen?: () => void;
}

/** True when the element was in Safari's native fullscreen and is inline again. */
export function leaveNativeFullscreen(media: object | null | undefined): boolean {
  const el = media as WebkitPresentation | null | undefined;
  if (!el) return false;
  if (el.webkitPresentationMode === 'fullscreen' && typeof el.webkitSetPresentationMode === 'function') {
    el.webkitSetPresentationMode('inline');
    return true;
  }
  // Entered by `webkitEnterFullscreen` (the iPhone policy): the matching exit.
  if (el.webkitDisplayingFullscreen === true && typeof el.webkitExitFullscreen === 'function') {
    el.webkitExitFullscreen();
    return true;
  }
  return false;
}
