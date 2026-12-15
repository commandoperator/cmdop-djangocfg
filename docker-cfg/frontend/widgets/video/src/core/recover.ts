/**
 * Self-healing of a playing film: one pure state machine, no React, no DOM, no network. A bad path
 * (a long pause, an element error after the start, a stall, a refused `play()`, the network back) calls `trigger(reason, at)`; the machine
 * asks the host for a fresh source (`refresh`), waits for the first frame (`resumed`) and retries with a backoff, bounded.
 *
 *   idle -> reloading -> resuming -> idle        (the picture is back; the episode stays open until `STABLE_MS` of playing)
 *                     \-> giving_up              (`TRIES` spent: the host falls to another copy or shows its failure cover)
 *
 * The same ladder covers a title that never showed its first frame (reason `start`: the master failed, or no frame within `START_MS`): without it a failed
 * first load stayed on "Loading" for ever (2026-11-18).
 *
 * An episode ends after `STABLE_MS` of playing in a row (`recover_done`); a new trouble before that continues the same episode and its
 * tries, so a source that dies every few seconds cannot loop for ever. While the browser is offline no try is spent: the machine waits
 * for `online()`. Telemetry goes through `report` as numbers and short words only (never a URL or an id).
 */

export type RecoverState = 'idle' | 'reloading' | 'resuming' | 'giving_up';
export type RecoverEvent = 'recover_start' | 'recover_try' | 'recover_done' | 'recover_giveup';
export type RecoverReason = 'long_pause' | 'visible' | 'error' | 'stall' | 'play_rejected' | 'online' | 'expiring' | 'start';

/** Longest pause (ms) after which the source is asked for again before Play. */
export const LONG_PAUSE_MS = 5 * 60_000;
/** A source that expires sooner than this (ms) is refreshed before Play. */
export const EXPIRY_MARGIN_MS = 60_000;
/** `waiting`/`stalled` without any progress for this long (ms) is a stall worth a refresh. */
export const STALL_MS = 8_000;
/** Playing this long (ms) in a row ends the episode. */
export const STABLE_MS = 10_000;
/** A refreshed source that shows no frame within this long (ms) counts as a failed try. */
export const RESUME_MS = 12_000;
export const TRIES = 4;
/** A title that was asked to play and shows no frame within this long (ms) goes into the recovery (reason `start`). Slower than a dead file's 12 s: a master plus the first segment on a poor line. */
export const START_MS = 20_000;
/** Pause (ms) before try 1..4; a jitter of up to a fifth is added. */
export const DELAYS_MS: readonly number[] = [0, 2_000, 5_000, 10_000];

/** Whether Play after a pause must take a fresh source first. `expiresAt`: epoch ms, or null/undefined when the source does not expire. */
export function needsRefresh(o: { pausedAt: number | null; now: number; expiresAt?: number | null; longMs?: number }): boolean {
  if (o.pausedAt !== null && o.now - o.pausedAt >= (o.longMs ?? LONG_PAUSE_MS)) return true;
  return o.expiresAt != null && o.expiresAt - o.now < EXPIRY_MARGIN_MS;
}

/** The pause (ms) before the given try (1-based), jitter included. */
export function delayFor(tryNo: number, random: () => number = Math.random): number {
  const base = DELAYS_MS[Math.min(Math.max(tryNo, 1), DELAYS_MS.length) - 1] ?? 0;
  return Math.round(base + base * 0.2 * random());
}

/** Whether the viewer sees the recovery overlay for this info (a quiet check draws nothing). The native buffering spinner is hidden exactly then: one indicator at a time. */
export function recoverShown(info: RecoverInfo): boolean {
  return (info.state === 'reloading' || info.state === 'resuming') && !info.silent;
}

/**
 * How far the episode has come, 0.08..0.98, for the one ring (no words): each try is a quarter of it; waiting for the try fills the first
 * half of its share, a fresh source waiting for its frame the rest. Only grows within an episode, so the ring never runs backwards.
 */
export function recoverProgress(info: RecoverInfo): number {
  const tries = Math.max(info.tries, 1);
  const done = Math.max(info.tryNo - 1, 0);
  const part = info.state === 'resuming' ? 0.75 : 0.25;
  return Math.min(Math.max((done + part) / tries, 0.08), 0.98);
}

export interface RecoverInfo {
  state: RecoverState;
  /** The try in flight, 1-based (0 while idle). */
  tryNo: number;
  tries: number;
  /** No overlay is drawn for a quiet check (the viewer is not waiting for anything). */
  silent: boolean;
  /** Where the film is being taken back to (seconds). */
  at: number;
  /** The film was playing when the trouble came: it is started again once the source is in. */
  wasPlaying: boolean;
}

export interface RecoverOptions {
  /** Takes a fresh source and puts it in the element; true when it was applied (the first frame then calls `resumed`), false or a throw is a failed try. */
  refresh(at: number, tryNo: number, wasPlaying: boolean): Promise<boolean>;
  onChange(info: RecoverInfo): void;
  /** The episode ended without a picture: the host moves on. */
  onGiveUp(at: number): void;
  report?(name: RecoverEvent, props: Record<string, number | string>): void;
  online?(): boolean;
  random?(): number;
}

export interface Recovery {
  readonly info: RecoverInfo;
  /** Starts an episode (or continues the open one). Ignored while a try runs. */
  trigger(reason: RecoverReason, at: number, o?: { silent?: boolean; wasPlaying?: boolean }): void;
  /** The element shows a frame of the refreshed source (its `playing`). */
  resumed(): void;
  /** The browser went offline / came back. */
  offline(): void;
  online(): void;
  destroy(): void;
}

export function createRecovery(o: RecoverOptions): Recovery {
  const random = o.random ?? Math.random;
  const isOnline = o.online ?? (() => true);
  let info: RecoverInfo = { state: 'idle', tryNo: 0, tries: TRIES, silent: false, at: 0, wasPlaying: true };
  let used = 0; // tries spent in the open episode
  let open = false;
  let startedAt = 0;
  let reason: RecoverReason = 'error';
  let timer: ReturnType<typeof setTimeout> | undefined;
  let watchdog: ReturnType<typeof setTimeout> | undefined;
  let stable: ReturnType<typeof setTimeout> | undefined;
  let waitingOnline = false;
  let destroyed = false;
  let run = 0; // invalidates a refresh that returned after the episode moved on

  const set = (patch: Partial<RecoverInfo>) => {
    info = { ...info, ...patch };
    if (!destroyed) o.onChange(info);
  };
  const clear = () => {
    clearTimeout(timer);
    clearTimeout(watchdog);
    timer = watchdog = undefined;
  };

  function giveUp() {
    clear();
    const spent = used;
    const at = info.at;
    open = false;
    used = 0;
    set({ state: 'giving_up', tryNo: 0 });
    o.report?.('recover_giveup', { code: reason, tries: spent, ms: Date.now() - startedAt });
    o.onGiveUp(at);
    set({ state: 'idle' });
  }

  function failTry() {
    clear();
    if (used >= TRIES) return giveUp();
    next();
  }

  function next() {
    if (destroyed) return;
    if (!isOnline()) {
      waitingOnline = true; // no try is spent offline
      set({ state: 'reloading', tryNo: Math.max(used, 1) });
      return;
    }
    const tryNo = used + 1;
    set({ state: 'reloading', tryNo });
    timer = setTimeout(() => void attempt(tryNo), delayFor(tryNo, random));
  }

  async function attempt(tryNo: number) {
    if (destroyed) return;
    used = tryNo;
    const mine = ++run;
    o.report?.('recover_try', { code: reason, n: tryNo });
    let ok: boolean;
    try {
      ok = await o.refresh(info.at, tryNo, info.wasPlaying);
    } catch {
      ok = false;
    }
    if (destroyed || mine !== run) return;
    if (!ok) return failTry();
    set({ state: 'resuming' });
    watchdog = setTimeout(() => {
      if (mine === run && info.state === 'resuming') failTry();
    }, RESUME_MS);
  }

  return {
    get info() {
      return info;
    },
    trigger(why, at, extra = {}) {
      if (destroyed || info.state === 'reloading' || info.state === 'resuming' || info.state === 'giving_up') return;
      clearTimeout(stable);
      if (!open) {
        open = true;
        used = 0;
        startedAt = Date.now();
        reason = why;
        o.report?.('recover_start', { code: why });
      }
      set({ at, silent: extra.silent ?? false, wasPlaying: extra.wasPlaying ?? true });
      if (used >= TRIES) return giveUp();
      next();
    },
    resumed() {
      if (destroyed || info.state !== 'resuming') return;
      clear();
      run++;
      set({ state: 'idle', tryNo: 0 });
      clearTimeout(stable);
      stable = setTimeout(() => {
        if (!open) return;
        open = false;
        o.report?.('recover_done', { code: reason, tries: used, ms: Date.now() - startedAt });
        used = 0;
      }, STABLE_MS);
    },
    offline() {
      /* Tries in flight finish by themselves; `next` checks the line before it spends one. */
    },
    online() {
      if (!waitingOnline) return;
      waitingOnline = false;
      next();
    },
    destroy() {
      destroyed = true;
      clear();
      clearTimeout(stable);
    },
  };
}
