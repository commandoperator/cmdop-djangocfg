export const KEY = '__layer';
export const DEPTH = '__depth';
export const BASE = '__djcChatPage';

interface NativeEntry { key: string; id: string; url: string | null; index: number }
interface BrowserNavigation extends EventTarget {
  currentEntry?: NativeEntry | null;
  entries(): NativeEntry[];
}
export const navigation = () => (window as Window & { navigation?: BrowserNavigation }).navigation;

/** Legacy history lacks revision IDs. Compare only bounded JSON-compatible host
 * state; exotic values or unexpectedly large trees are not proof of a duplicate. */
function legacySnapshot(state: unknown): string | undefined {
  let remaining = 4096;
  try {
    const json = JSON.stringify(state, function (key, value: unknown) {
      const input: unknown = this[key];
      if (--remaining < 0) throw new Error();
      if (input === null || typeof input === 'boolean') return value;
      if (typeof input === 'string' && input.length <= 65536) return value;
      if (typeof input === 'number' && Number.isFinite(input) && !Object.is(input, -0)) return value;
      if (Array.isArray(input)) return value;
      if (typeof input === 'object' && input && Object.getPrototypeOf(input) === Object.prototype) return value;
      throw new Error();
    });
    return json && json.length <= 131072 ? json : undefined;
  } catch {
    return undefined;
  }
}

export function position() {
  const state = window.history.state as Record<string, unknown> | null;
  const entry = navigation()?.currentEntry;
  return { key: entry?.key, revision: entry?.id, index: entry?.index, href: window.location.href,
    layer: state?.[KEY], depth: state?.[DEPTH], base: state?.[BASE],
    snapshot: entry?.id ? undefined : legacySnapshot(state) };
}
export type Position = ReturnType<typeof position>;
export interface Slot { before: Position; current: Position }

export function same(a: Position, b: Position) {
  return a.key === b.key && a.href === b.href && a.layer === b.layer && a.depth === b.depth && a.base === b.base;
}

export function unchanged(a: Position, b: Position) {
  if (!same(a, b)) return false;
  return a.revision ? a.revision === b.revision : a.snapshot !== undefined && a.snapshot === b.snapshot;
}

export function nativeMatches(entry: NativeEntry | undefined, saved: Position) {
  return !!entry && entry.id === saved.revision && entry.key === saved.key && entry.url === saved.href;
}
