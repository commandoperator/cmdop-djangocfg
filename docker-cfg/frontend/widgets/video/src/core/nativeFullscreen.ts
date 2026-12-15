/**
 * Which fullscreen a press of the button (double tap, `f`, a turn to landscape) gets. The host decides the device policy (it knows the
 * device from ui-core); this package only detects what the browser can do. Pure rules; the store feature is
 * `ui/videojs/fullscreen/feature.ts`, the React side `ui/fullscreen/FullscreenPolicy.tsx`. Plan `@dev/planned/player-mobile-native`.
 *
 * Measured in the iOS 18.5 Simulator (2026-11-13): `webkitEnterFullscreen` without a user gesture throws `InvalidStateError`, so a turn
 * to landscape on iPhone cannot open the system player by itself; the one-tap pill does. `screen.orientation.lock` does not exist there.
 */
import { needsPseudoFullscreen } from './pseudoFullscreen';

/** The host's call per device: `native` iPhone (the system player), `container` Android phone (element fullscreen + landscape), `default` as before. */
export type FullscreenPolicy = 'native' | 'container' | 'default';

/** What one fullscreen request does. `container` is the library's own element fullscreen; `pseudo` our skin pinned to the viewport. */
export type FullscreenPlan = 'native' | 'container' | 'pseudo' | 'none';

export interface FullscreenCapabilities {
  /** The element Fullscreen API (standard or prefixed). */
  element: boolean;
  /** `video.webkitEnterFullscreen`: the system player of iOS. */
  videoNative: boolean;
  /** No element fullscreen but the system player exists: today's pseudo-fullscreen (`pseudoFullscreen.ts`). */
  pseudo: boolean;
}

interface DocLike {
  fullscreenEnabled?: boolean;
  webkitFullscreenEnabled?: boolean;
}

/** Feature detection only. `probe` is a `<video>` (a fresh one or the playing one). */
export function fullscreenCapabilities(doc: DocLike | null | undefined, probe: object | null | undefined): FullscreenCapabilities {
  return {
    element: Boolean(doc?.fullscreenEnabled || doc?.webkitFullscreenEnabled),
    videoNative: typeof (probe as { webkitEnterFullscreen?: unknown } | null | undefined)?.webkitEnterFullscreen === 'function',
    pseudo: needsPseudoFullscreen(doc, probe),
  };
}

/**
 * The one rule. `native` only where the system player exists; a device the host calls iPhone that lacks it falls back like `default`.
 * `default` keeps today's behaviour: element fullscreen where it exists, else pseudo where the system player would take over, else none.
 */
export function fullscreenPlan(caps: FullscreenCapabilities, policy: FullscreenPolicy): FullscreenPlan {
  if (policy === 'native' && caps.videoNative) return 'native';
  if (caps.element) return 'container';
  if (caps.pseudo) return 'pseudo';
  return 'none';
}

/** Lock the screen to landscape only for a picture wider than tall, and only for the Android-phone policy (iPhone's player turns itself). */
export function wantsLandscape(policy: FullscreenPolicy, plan: FullscreenPlan, video: { videoWidth?: number; videoHeight?: number } | null | undefined): boolean {
  if (policy !== 'container' || plan !== 'container' || !video) return false;
  const w = video.videoWidth ?? 0;
  const h = video.videoHeight ?? 0;
  // Before the metadata the size is 0x0: a film is landscape far more often than not.
  return w === 0 || h === 0 || w > h;
}

interface OrientationLike {
  lock?: (type: string) => Promise<void>;
  unlock?: () => void;
}

/** `screen.orientation.lock('landscape')`, never throwing and never awaited by the UI (it rejects outside fullscreen and on many browsers). */
export function lockLandscape(orientation: OrientationLike | null | undefined): void {
  if (typeof orientation?.lock !== 'function') return;
  try {
    void orientation.lock('landscape').catch(() => undefined);
  } catch {
    // Older engines throw synchronously.
  }
}

export function unlockOrientation(orientation: OrientationLike | null | undefined): void {
  if (typeof orientation?.unlock !== 'function') return;
  try {
    orientation.unlock();
  } catch {
    // Nothing was locked.
  }
}

/** Whether the pill ("tap for full screen") should offer itself: a phone policy, a turn to landscape, the film playing, not fullscreen yet. */
export function offerTapFullscreen(policy: FullscreenPolicy, state: { landscape: boolean; playing: boolean; fullscreen: boolean }): boolean {
  return policy !== 'default' && state.landscape && state.playing && !state.fullscreen;
}

/** The language of the enabled native audio track (`video.audioTracks`), `null` when none is enabled or the list is absent. */
export function enabledAudioLanguage(tracks: ArrayLike<{ enabled: boolean; language?: string }> | null | undefined): string | null {
  if (!tracks) return null;
  for (let i = 0; i < tracks.length; i += 1) {
    const track = tracks[i];
    if (track?.enabled) return track.language || null;
  }
  return null;
}
