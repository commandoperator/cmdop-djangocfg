import type { ObjectCard, ObjectKind, ObjectsCapability } from "./card";
import { sharedSlot } from "../conversation/shared-state";

type Resolve = NonNullable<ObjectsCapability["resolve"]>;
type Entry = { readonly at: number; readonly cards: Promise<readonly ObjectCard[]> };

/** How long a resolved list is reused by default: long enough for a reopened panel, short enough for a sold object to show. */
export const OBJECTS_CACHE_MS = 5 * 60_000;
const MAX_ENTRIES = 100;

// Keyed by the host's function: a new function (another user, another thread) starts empty, and a dropped one is collected.
const caches = sharedSlot("resolve-caches", () => new WeakMap<Resolve, Map<string, Entry>>());

/**
 * `resolve(ids, kind)`, reused for `cacheMs`. The same request in flight is shared, so two blocks with the same ids ask once.
 * A rejected request is not kept: the next draw asks again.
 */
export function resolveCached(resolve: Resolve, ids: readonly string[], kind: ObjectKind, cacheMs: number = OBJECTS_CACHE_MS, now: number = Date.now()): Promise<readonly ObjectCard[]> {
  const ask = (): Promise<readonly ObjectCard[]> => {
    try {
      return resolve(ids, kind);
    } catch (error) {
      return Promise.reject(error);
    }
  };
  if (!(cacheMs > 0)) return ask();
  let cache = caches.get(resolve);
  if (!cache) {
    cache = new Map();
    caches.set(resolve, cache);
  }
  const key = `${kind}\n${ids.join("\n")}`;
  const hit = cache.get(key);
  if (hit && now - hit.at < cacheMs) {
    // Newest last, so the oldest entry is the one dropped.
    cache.delete(key);
    cache.set(key, hit);
    return hit.cards;
  }
  const entry: Entry = { at: now, cards: ask() };
  cache.set(key, entry);
  const own = cache;
  entry.cards.catch(() => {
    if (own.get(key) === entry) own.delete(key);
  });
  while (cache.size > MAX_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest === undefined) break;
    cache.delete(oldest);
  }
  return entry.cards;
}
