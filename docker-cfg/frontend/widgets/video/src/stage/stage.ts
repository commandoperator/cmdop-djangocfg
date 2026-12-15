/**
 * The stage: ONE arbiter for everything the player says in the middle of the picture (plan `player-stage-layout`). No React, no DOM.
 *
 * Before it, every surface (status line, reconnect ring, language chip, copy-switch chip, sound hotkey, buffering spinner) drew itself with its
 * own `absolute` box and `z-index`: they overlapped, sat at different heights (top-left, 4.5rem, 60 %) and nobody decided who speaks.
 * Now a surface only PUTS a message here; the layer draws the one that wins. Messages of lower rank wait (they stay registered and appear
 * when the higher one is gone), a notice with a `ttlMs` removes itself.
 *
 * Rank: `error` > `recover` > `busy` > `notice`. The same rank: the newest registered wins; updating a message keeps its place.
 */

export type StageTone = 'error' | 'recover' | 'busy' | 'notice';

export const RANK: Readonly<Record<StageTone, number>> = { error: 4, recover: 3, busy: 2, notice: 1 };

export interface StageAction {
  label: string;
  onClick: () => void;
}

export interface StageMessage {
  /** The surface's own id (`status`, `recover`, `language`, `copy`, `sound`): one message per id, a second `put` updates it. */
  id: string;
  tone: StageTone;
  /** One short line: a word or two where it can be ("Looking for Russian…"). */
  text: string;
  /** A spinner before the text (waiting for something). With `progress` it is a ring that fills. */
  spinner?: boolean;
  /** 0..1: the ring's arc (the reconnect's progress). */
  progress?: number;
  /** One pill button after the text (Retry, Cancel, Continue at 1:12:30). */
  action?: StageAction;
  /** The small close cross; the host decides what closing means (it stops its background ask). */
  onClose?: () => void;
  closeLabel?: string;
  /** The message removes itself after this many ms from the moment it was put (or its text changed). Absent: stays until removed. */
  ttlMs?: number;
}

export interface Entry extends StageMessage {
  /** Registration order (the newest of one rank wins). Kept when the message is updated. */
  seq: number;
}

/** The message to draw now: the highest rank, then the newest. Null for none. */
export function pickCenter(list: readonly Entry[]): Entry | null {
  let best: Entry | null = null;
  for (const e of list) if (!best || RANK[e.tone] > RANK[best.tone] || (RANK[e.tone] === RANK[best.tone] && e.seq > best.seq)) best = e;
  return best;
}

/** The part of a message that decides whether a timer restarts: a new text or tone is a new thing to read. */
const sameFace = (a: StageMessage, b: StageMessage) => a.text === b.text && a.tone === b.tone;

export interface Stage {
  /** Adds or updates the message of `msg.id`. */
  put(msg: StageMessage): void;
  remove(id: string): void;
  get(): readonly Entry[];
  subscribe(listener: () => void): () => void;
  /** Skin layers mounted (the provider's own fallback layer draws only while there is none: an iframe engine has no skin). */
  layers(): number;
  attach(): () => void;
}

export interface Timers {
  set(fn: () => void, ms: number): unknown;
  clear(handle: unknown): void;
}

const REAL: Timers = { set: (fn, ms) => setTimeout(fn, ms), clear: (h) => clearTimeout(h as ReturnType<typeof setTimeout>) };

export function createStage(timers: Timers = REAL): Stage {
  let list: readonly Entry[] = [];
  let seq = 0;
  let layers = 0;
  const listeners = new Set<() => void>();
  const clocks = new Map<string, unknown>();
  const emit = () => listeners.forEach((l) => l());
  const stop = (id: string) => {
    const h = clocks.get(id);
    if (h !== undefined) timers.clear(h);
    clocks.delete(id);
  };
  const remove = (id: string) => {
    stop(id);
    if (!list.some((e) => e.id === id)) return;
    list = list.filter((e) => e.id !== id);
    emit();
  };
  return {
    put(msg) {
      const old = list.find((e) => e.id === msg.id);
      const entry: Entry = { ...msg, seq: old ? old.seq : ++seq };
      list = old ? list.map((e) => (e.id === msg.id ? entry : e)) : [...list, entry];
      if (!old || !sameFace(old, msg) || old.ttlMs !== msg.ttlMs) {
        stop(msg.id);
        if (msg.ttlMs !== undefined) clocks.set(msg.id, timers.set(() => remove(msg.id), msg.ttlMs));
      }
      emit();
    },
    remove,
    get: () => list,
    subscribe(l) {
      listeners.add(l);
      return () => void listeners.delete(l);
    },
    layers: () => layers,
    attach() {
      layers += 1;
      emit();
      return () => {
        layers -= 1;
        emit();
      };
    },
  };
}
