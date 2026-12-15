'use client';

import { createContext, useContext, useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { selectFullscreen, selectPlayback, usePlayer } from '@videojs/react';

import { enabledAudioLanguage, offerTapFullscreen, type FullscreenPolicy } from '../../core/nativeFullscreen';
import { DEFAULT_LABELS } from '../../labels';
import type { FullscreenPolicyState } from '../videojs/fullscreen/feature';

/**
 * The host's device policy for fullscreen (plan `player-mobile-native`): the web decides it with ui-core's device hooks and passes one
 * value; this package never reads the user agent. Every player under the provider follows it (`FullscreenBridge`, mounted by the skin's
 * container). Absent: `default`, the old behaviour.
 */
export interface FullscreenPolicyValue {
  fullscreen: FullscreenPolicy;
  /** The pill's words ("Tap for full screen"); absent: English. */
  tapLabel?: string;
  /** The viewer picked another sound in the system player (native HLS only): the language now enabled, reported like a menu pick. */
  onAudioTrack?: (lang: string | null) => void;
}

const DEFAULT_VALUE: FullscreenPolicyValue = { fullscreen: 'default' };
const PolicyContext = createContext<FullscreenPolicyValue>(DEFAULT_VALUE);

export function FullscreenPolicyProvider({ value, children }: { value: FullscreenPolicyValue; children: ReactNode }) {
  return <PolicyContext.Provider value={value}>{children}</PolicyContext.Provider>;
}

export function useFullscreenPolicy(): FullscreenPolicyValue {
  return useContext(PolicyContext);
}

type VideoWithTracks = HTMLVideoElement & { audioTracks?: ArrayLike<{ enabled: boolean; language?: string }> };

/** Writes the context's policy into the player store, where the fullscreen feature reads it at each request. */
function usePolicySync(policy: FullscreenPolicy): void {
  const set = usePlayer((state) => (state as Partial<FullscreenPolicyState>).setFullscreenPolicy);
  useEffect(() => set?.(policy), [set, policy]);
}

/**
 * Back from iOS's system player or Android's fullscreen: the element's own state wins. Position, paused and volume changes made there
 * already fired on the element; one `timeupdate` and one `volumechange` pass make the store and the volume memory (`volumeSync.ts`) read
 * them again. A sound picked in the system menu is reported through `onAudioTrack`.
 */
function useHandBack(anchor: RefObject<HTMLElement | null>, onAudioTrack: FullscreenPolicyValue['onAudioTrack']): void {
  const report = useRef(onAudioTrack);
  report.current = onAudioTrack;
  useEffect(() => {
    const video = () => anchor.current?.closest('.media-skin')?.querySelector('video') as VideoWithTracks | null | undefined;
    let before: string | null = null;
    const resync = (el: HTMLVideoElement) => {
      el.dispatchEvent(new Event('timeupdate'));
      el.dispatchEvent(new Event('volumechange'));
    };
    const onBegin = (event: Event) => {
      const el = video();
      if (!el || event.target !== el) return;
      before = enabledAudioLanguage(el.audioTracks);
    };
    const onEnd = (event: Event) => {
      const el = video();
      if (!el || event.target !== el) return;
      resync(el);
      const now = enabledAudioLanguage(el.audioTracks);
      if (now !== before) report.current?.(now);
    };
    const onElementChange = () => {
      const el = video();
      if (el && !document.fullscreenElement) resync(el);
    };
    document.addEventListener('webkitbeginfullscreen', onBegin, true);
    document.addEventListener('webkitendfullscreen', onEnd, true);
    document.addEventListener('fullscreenchange', onElementChange);
    return () => {
      document.removeEventListener('webkitbeginfullscreen', onBegin, true);
      document.removeEventListener('webkitendfullscreen', onEnd, true);
      document.removeEventListener('fullscreenchange', onElementChange);
    };
  }, [anchor]);
}

const LANDSCAPE = '(orientation: landscape)';

/**
 * Turning the phone to landscape while the film plays asks for fullscreen. Without a gesture both iOS (measured: `InvalidStateError`) and
 * Chrome (no transient activation) refuse, so a refusal offers the pill: one tap, a real gesture, does it. Returns whether to show it.
 */
function useRotateToFullscreen(policy: FullscreenPolicy): boolean {
  const request = usePlayer((state) => selectFullscreen(state)?.requestFullscreen);
  const fullscreen = usePlayer((state) => selectFullscreen(state)?.isFullscreen ?? false);
  const playing = usePlayer((state) => selectPlayback(state)?.paused === false);
  const [landscape, setLandscape] = useState(false);
  const [refused, setRefused] = useState(false);
  const live = useRef({ request, fullscreen, playing });
  live.current = { request, fullscreen, playing };

  useEffect(() => {
    if (policy === 'default' || typeof window.matchMedia !== 'function') return;
    const query = window.matchMedia(LANDSCAPE);
    const onChange = () => {
      setLandscape(query.matches);
      setRefused(false);
      const now = live.current;
      if (!offerTapFullscreen(policy, { landscape: query.matches, playing: now.playing, fullscreen: now.fullscreen })) return;
      Promise.resolve()
        .then(() => now.request?.())
        .catch(() => setRefused(true));
    };
    setLandscape(query.matches);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, [policy]);

  return refused && offerTapFullscreen(policy, { landscape, playing, fullscreen });
}

/**
 * Mounted once inside the skin's container: syncs the policy into the store, hands state back after the system player, and draws the
 * "tap for full screen" pill when a turn to landscape was refused. Renders nothing else.
 */
export function FullscreenBridge() {
  const { fullscreen: policy, tapLabel, onAudioTrack } = useFullscreenPolicy();
  const anchor = useRef<HTMLDivElement>(null);
  const request = usePlayer((state) => selectFullscreen(state)?.requestFullscreen);
  usePolicySync(policy);
  useHandBack(anchor, onAudioTrack);
  const pill = useRotateToFullscreen(policy);
  const label = tapLabel ?? DEFAULT_LABELS.tapFullscreen ?? 'Tap for full screen';
  return (
    <div ref={anchor} className="pointer-events-none absolute inset-0 z-40 flex items-center justify-center">
      {pill ? (
        <button
          type="button"
          onClick={() => {
            // `requestFullscreen` calls `webkitEnterFullscreen` before its first await, so this tap is still the gesture iOS needs.
            request?.().catch(() => undefined);
          }}
          className="pointer-events-auto rounded-full bg-black/70 px-5 py-2.5 text-base font-medium text-white backdrop-blur focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
        >
          {label}
        </button>
      ) : null}
    </div>
  );
}
