'use client';

import { useEffect, useMemo, useRef, useState, type SyntheticEvent } from 'react';

import { hasPosition, positionOf } from '../../core/position';
import { createRecovery, needsRefresh, STALL_MS, type Recovery, type RecoverEvent, type RecoverInfo, type RecoverReason } from '../../core/recover';

/** The slice of the element the recovery drives. */
export interface RecoverMedia {
  readonly paused: boolean;
  readonly ended?: boolean;
  readonly readyState?: number;
  currentTime: number;
  pause(): void;
}

export type DiagReport = (name: RecoverEvent | 'pause_long' | 'stall' | 'play_rejected' | 'play_muted' | 'token_expired', props: Record<string, number | string>) => void;

export interface UseRecoveryOptions {
  media: () => RecoverMedia | null;
  /** A frame was shown at least once: before it the start has its own watchdog and the host's fail path. */
  started: () => boolean;
  /** Take a fresh source into the element, resume at `at`, start playing when `wasPlaying`; true when applied. */
  refresh: (at: number, tryNo: number, wasPlaying: boolean) => Promise<boolean>;
  /** No way back after the bounded tries: the host moves to another copy. */
  onGiveUp: (at: number) => void;
  report?: DiagReport;
  /** When the current source expires (epoch ms); null when it does not. */
  expiresAt?: () => number | null;
}

const IDLE: RecoverInfo = { state: 'idle', tryNo: 0, tries: 4, silent: false, at: 0, wasPlaying: true };

/**
 * Wires the recovery machine (`core/recover.ts`) to one media element: element events as props (`bind`), the page's `visibilitychange`,
 * `pageshow`, `online` and `offline`. Both players use it, so a long pause, an error after the start, a stall, a refused `play()` and the
 * network coming back are healed the same way.
 */
export function useRecovery(o: UseRecoveryOptions) {
  const live = useRef(o);
  live.current = o;
  const [info, setInfo] = useState<RecoverInfo>(IDLE);
  const pausedAt = useRef<number | null>(null);
  const stallTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const stallFrom = useRef(0);
  const stalled = useRef(false);
  // The last second the element really stood at: a reloaded element says 0 until its metadata is in (`core/position.ts`).
  const lastAt = useRef(0);

  const recovery: Recovery = useMemo(
    () =>
      createRecovery({
        refresh: async (at, tryNo, wasPlaying) => {
          const ok = await live.current.refresh(at, tryNo, wasPlaying);
          if (ok) pausedAt.current = wasPlaying ? null : Date.now();
          // A quiet check starts nothing, so no frame follows: a source that was taken is the whole success.
          if (ok && !wasPlaying) setTimeout(() => recovery.resumed(), 0);
          return ok;
        },
        onChange: setInfo,
        onGiveUp: (at) => live.current.onGiveUp(at),
        report: (name, props) => live.current.report?.(name, props),
        online: () => typeof navigator === 'undefined' || navigator.onLine !== false,
      }),
    [],
  );
  useEffect(() => () => recovery.destroy(), [recovery]);

  const idle = () => recovery.info.state === 'idle';
  const clearStall = () => {
    clearTimeout(stallTimer.current);
    stallTimer.current = undefined;
  };
  useEffect(() => clearStall, []);

  const trigger = (reason: RecoverReason, o2: { silent?: boolean; wasPlaying?: boolean } = {}) => {
    const el = live.current.media();
    // Before the first frame only a failed start (`start`) is the ladder's; nothing else can be wrong with a title that never began.
    if (!el || (!live.current.started() && reason !== 'start')) return false;
    clearStall();
    recovery.trigger(reason, positionOf(el, lastAt.current), { wasPlaying: o2.wasPlaying ?? !el.paused, silent: o2.silent });
    return true;
  };

  useEffect(() => {
    const quiet = () => {
      const el = live.current.media();
      if (!el || !live.current.started() || !idle() || !el.paused || el.ended) return;
      if (needsRefresh({ pausedAt: pausedAt.current, now: Date.now(), expiresAt: live.current.expiresAt?.() })) {
        live.current.report?.('pause_long', { ms: pausedAt.current ? Date.now() - pausedAt.current : 0, code: 'visible' });
        trigger('visible', { silent: true, wasPlaying: false });
      }
    };
    const onVisible = () => document.visibilityState === 'visible' && quiet();
    const onShow = (e: Event) => (e as PageTransitionEvent).persisted && quiet();
    const onOnline = () => {
      recovery.online();
      const el = live.current.media();
      // The network came back while the picture hangs: take the source again.
      if (el && !el.paused && stalled.current && idle()) trigger('online');
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('pageshow', onShow);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', recovery.offline);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('pageshow', onShow);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', recovery.offline);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recovery]);

  /** Element events as props for the `<video>`. */
  const bind0 = {
    onPause: (e: SyntheticEvent<HTMLVideoElement>) => {
      if (!idle() || e.currentTarget.ended) return;
      clearStall();
      pausedAt.current = Date.now();
    },
    onPlay: (e: SyntheticEvent<HTMLVideoElement>) => {
      const el = e.currentTarget;
      if (!idle() || !live.current.started()) return;
      const was = pausedAt.current;
      pausedAt.current = null;
      if (needsRefresh({ pausedAt: was, now: Date.now(), expiresAt: live.current.expiresAt?.() })) {
        live.current.report?.('pause_long', { ms: was ? Date.now() - was : 0, code: 'play' });
        // Before `pause()`: the machine is busy by then, so the pause event is not taken for a new pause.
        trigger('long_pause', { wasPlaying: true });
        el.pause();
      }
    },
    onWaiting: () => {
      if (!idle() || !live.current.started() || stallTimer.current) return;
      stallFrom.current = Date.now();
      stallTimer.current = setTimeout(() => {
        stallTimer.current = undefined;
        const el = live.current.media();
        if (!el || el.paused) return;
        stalled.current = true;
        live.current.report?.('stall', { phase: 'start', at_s: Math.round(positionOf(el, lastAt.current)) });
        trigger('stall');
      }, STALL_MS);
    },
    onPlaying: () => {
      clearStall();
      if (stalled.current) {
        live.current.report?.('stall', { phase: 'end', ms: Date.now() - stallFrom.current });
        stalled.current = false;
      }
      recovery.resumed();
    },
    onTimeUpdate: (e: SyntheticEvent<HTMLVideoElement>) => {
      clearStall();
      if (hasPosition(e.currentTarget)) lastAt.current = e.currentTarget.currentTime;
    },
  };
  const bind = { ...bind0, onStalled: bind0.onWaiting };

  return {
    info,
    bind,
    /** A media error after the start: true when the recovery took it (the host must not fail the copy). */
    onError: () => trigger('error'),
    /** The first load failed (the master, or no frame in time): the same bounded ladder as after a break. True when it took it. */
    onStartTrouble: () => trigger('start', { wasPlaying: true }),
    /** `play()` was refused for a reason other than the browser's sound rule: take the source again. */
    onPlayRejected: (name: string) => {
      if (name === 'NotAllowedError' || name === 'AbortError') return;
      live.current.report?.('play_rejected', { code: name.slice(0, 32) });
      trigger('play_rejected');
    },
    /** Ends the episode bookkeeping for a new title. */
    reset: () => {
      clearStall();
      pausedAt.current = null;
      stalled.current = false;
      lastAt.current = 0;
    },
    recovery,
  };
}
