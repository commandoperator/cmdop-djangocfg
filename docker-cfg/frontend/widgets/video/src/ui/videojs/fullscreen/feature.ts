import { definePlayerFeature, fullscreenFeature, videoFeatures, type VideoFeatures } from '@videojs/core/dom';

import { fullscreenCapabilities, fullscreenPlan, lockLandscape, unlockOrientation, wantsLandscape, type FullscreenPolicy } from '../../../core/nativeFullscreen';
import { needsPseudoFullscreen } from '../../../core/pseudoFullscreen';

type BaseState = ReturnType<typeof fullscreenFeature.state>;

export interface PseudoFullscreenState {
  /** `pseudo` where the element Fullscreen API is missing (iPhone), decided at attach; `element` everywhere else, the library's own path. */
  fullscreenMode: 'element' | 'pseudo';
  /** The skin is pinned to the viewport (`isFullscreen` is true with it, so every control shows its fullscreen state). */
  isPseudoFullscreen: boolean;
}

export interface FullscreenPolicyState {
  /** The host's device policy (`ui/fullscreen/FullscreenPolicy.tsx` writes it from context); `default` until it does. */
  fullscreenPolicy: FullscreenPolicy;
  setFullscreenPolicy(policy: FullscreenPolicy): void;
  /** The video is in iOS's system player, opened by our button (`webkitEnterFullscreen`). */
  isNativeFullscreen: boolean;
  /** We hold a landscape lock (Android policy); released when element fullscreen ends. */
  landscapeLocked: boolean;
}

interface NativeVideo {
  webkitEnterFullscreen?: () => void;
  webkitExitFullscreen?: () => void;
  videoWidth?: number;
  videoHeight?: number;
}

/** The real `<video>`: the media itself when it is one, else the one inside the skin's container (hls.js wraps the element). */
function videoOf(target: { media: unknown; container: { querySelector?(selector: string): Element | null } | null }): (NativeVideo & EventTarget) | null {
  const media = target.media as NativeVideo | null;
  if (media && typeof media.webkitEnterFullscreen === 'function') return media as NativeVideo & EventTarget;
  return (target.container?.querySelector?.('video') as (NativeVideo & EventTarget) | null | undefined) ?? null;
}

const orientation = () => (typeof screen === 'undefined' ? null : (screen.orientation as unknown as Parameters<typeof lockLandscape>[0]));

/**
 * Video.js's fullscreen feature with the device policy of the host (plan `player-mobile-native`): `native` (iPhone) opens iOS's system
 * player with `webkitEnterFullscreen`; `container` (Android phone) is the library's element fullscreen plus a landscape lock; `default`
 * keeps the old behaviour, including pseudo-fullscreen where element fullscreen is missing. The button, the double tap and the `f` key
 * all go through the store's `requestFullscreen`, `exitFullscreen` and `isFullscreen`, so they follow without a change of their own.
 */
export const pseudoFullscreenFeature = definePlayerFeature<BaseState & PseudoFullscreenState & FullscreenPolicyState>({
  name: 'fullscreen',
  state: (ctx) => {
    const base = fullscreenFeature.state(ctx);
    const policy = () => (ctx.get() as Partial<FullscreenPolicyState>).fullscreenPolicy ?? 'default';
    const plan = () => fullscreenPlan(fullscreenCapabilities(document, videoOf(ctx.target()) ?? document.createElement('video')), policy());
    return {
      ...base,
      fullscreenMode: 'element',
      isPseudoFullscreen: false,
      fullscreenPolicy: 'default',
      isNativeFullscreen: false,
      landscapeLocked: false,
      setFullscreenPolicy(policy: FullscreenPolicy) {
        if (ctx.get().fullscreenPolicy !== policy) ctx.set({ fullscreenPolicy: policy });
      },
      async requestFullscreen() {
        const next = plan();
        if (next === 'native') {
          // Synchronously, inside the viewer's gesture: iOS refuses it without one (InvalidStateError, measured), and the caller learns it.
          videoOf(ctx.target())?.webkitEnterFullscreen?.();
          return;
        }
        if (next === 'pseudo') {
          ctx.set({ isPseudoFullscreen: true, isFullscreen: true });
          return;
        }
        await base.requestFullscreen();
        if (wantsLandscape(policy(), next, videoOf(ctx.target()))) {
          lockLandscape(orientation());
          ctx.set({ landscapeLocked: true });
        }
      },
      async exitFullscreen() {
        if (ctx.get().isNativeFullscreen) {
          videoOf(ctx.target())?.webkitExitFullscreen?.();
          return;
        }
        if (ctx.get().isPseudoFullscreen) {
          ctx.set({ isPseudoFullscreen: false, isFullscreen: false });
          return;
        }
        return base.exitFullscreen();
      },
    };
  },
  attach(ctx) {
    const { signal } = ctx;
    // iOS's system player: its begin and end events do not bubble, so listen in the capture phase and keep only our own video's.
    const ours = (event: Event) => event.target === videoOf(ctx.target);
    document.addEventListener('webkitbeginfullscreen', (event) => ours(event) && ctx.set({ isNativeFullscreen: true, isFullscreen: true }), { capture: true, signal });
    document.addEventListener('webkitendfullscreen', (event) => ours(event) && ctx.set({ isNativeFullscreen: false, isFullscreen: false }), { capture: true, signal });
    // Element fullscreen ended (Back, the system gesture, our button): release the landscape lock we took.
    const release = () => {
      if (!ctx.get().landscapeLocked || document.fullscreenElement) return;
      unlockOrientation(orientation());
      ctx.set({ landscapeLocked: false });
    };
    document.addEventListener('fullscreenchange', release, { signal });
    signal.addEventListener('abort', () => ctx.get().landscapeLocked && unlockOrientation(orientation()), { once: true });

    if (!needsPseudoFullscreen(document, document.createElement('video'))) {
      ctx.set({ fullscreenMode: 'element' });
      fullscreenFeature.attach?.(ctx);
      return;
    }
    // iPhone: no element fullscreen; pseudo and native state are set by our own actions and the listeners above.
    ctx.set({ fullscreenMode: 'pseudo', fullscreenAvailability: 'available', isFullscreen: ctx.get().isPseudoFullscreen || ctx.get().isNativeFullscreen });
  },
});

/** The library's video features with ours in the fullscreen slot (same position, same keys, so every selector keeps working). */
export const videoPlayerFeatures = videoFeatures.map((feature) => (feature === fullscreenFeature ? pseudoFullscreenFeature : feature)) as VideoFeatures;
