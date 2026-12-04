import { NAVIGATE_EVENT, watchPathname } from '@djangocfg/ui-core/hooks';
import { BASE, DEPTH, KEY, nativeMatches, navigation, position, same, unchanged, type Position, type Slot } from './layer-position';

/** A sheet adds one same-URL Back stop. Closing from the UI only retires
 * that stop. Traversal belongs to the reader, never to effect cleanup. */
const scope = Math.random().toString(36).slice(2);
let sequence = 0;
const marker = () => `${scope}-${++sequence}`;

interface Active { slot: Slot; close: () => void }
const active: Active[] = [];
const retired = new Map<unknown, Slot>();
let last: Position | undefined;
let departing: Position | undefined;
let listening = false;
let compacting: { from: string; to: string } | undefined;

function retire(slot: Slot) {
  retired.set(slot.current.layer, slot);
  const nav = navigation();
  if (nav) {
    // A push can discard the forward history; release those snapshots as well.
    const available = new Set(nav.entries().map(entry => entry.key));
    for (const [id, old] of retired) {
      if (old.current.key && !available.has(old.current.key)) retired.delete(id);
    }
  } else if (retired.size > 100) {
    // Legacy browsers do not expose their history entries. Keep recent stops only.
    retired.delete(retired.keys().next().value);
  }
}

function skipClosedStop(from: Position, to: Position) {
  const settled = compacting;
  compacting = undefined;
  if (settled && from.revision === settled.from && to.revision === settled.to) return;
  const direction = from.index !== undefined && to.index !== undefined ? to.index - from.index : undefined;
  if (direction !== undefined && Math.abs(direction) !== 1) return;
  const backward = retired.get(from.layer);
  const forward = retired.get(to.layer);
  try {
    if (backward && unchanged(backward.current, from) && unchanged(backward.before, to)) {
      window.history.back();
      return;
    }
    if (forward && unchanged(forward.before, from) && unchanged(forward.current, to)) {
      window.history.forward();
      return;
    }
    // At a tab boundary the browser must not advertise a Back or Forward
    // that only reaches another copy of this page. Native entry revisions
    // prove the entire adjacent run still belongs to us.
    if (!direction || !to.revision) return;
    const entries = navigation()?.entries();
    if (!entries || to.index === undefined) return;
    let target = to.index;
    for (;;) {
      const neighbour = target + direction;
      const duplicates = [...retired.values()].some(slot => {
        const [origin, next] = direction < 0 ? [slot.current, slot.before] : [slot.before, slot.current];
        return nativeMatches(entries[target], origin) && nativeMatches(entries[neighbour], next);
      });
      if (!duplicates) break;
      target = neighbour;
    }
    if (target !== to.index && (target === 0 || target === entries.length - 1)) {
      compacting = { from: to.revision, to: entries[target]!.id };
      window.history.go(target - to.index);
    }
  } catch {
    compacting = undefined;
    // A restricted browser can leave the duplicate stop in place.
  }
}

function onPop(event: PopStateEvent) {
  const from = departing ?? last;
  const target = position();
  last = target;
  departing = undefined;
  let keep = active.length;
  while (keep > 0 && !same(active[keep - 1]!.slot.current, target)) {
    const layer = active[--keep]!;
    if (same(layer.slot.before, target)) break;
  }
  const closed = active.splice(keep).reverse();
  // A genuine Back from an open sheet consumes exactly that sheet's stop.
  // Handle this before retiring it so it cannot skip its parent.
  if (event.isTrusted && !closed.length && from) skipClosedStop(from, target);
  for (const layer of closed) {
    retire(layer.slot);
    layer.close();
  }
}

function listen() {
  if (listening) return;
  listening = true;
  window.addEventListener('popstate', onPop);
  const nav = navigation();
  if (nav) {
    nav.addEventListener('navigate', event => {
      departing = (event as Event & { navigationType?: string }).navigationType === 'traverse' ? position() : undefined;
    });
  } else {
    // The existing router adapter reports ordinary history writes, including
    // same-path changes, on browsers without native traversal events.
    const remember = () => { last = position(); };
    watchPathname(remember);
    window.addEventListener(NAVIGATE_EVENT, remember);
    window.addEventListener('hashchange', remember);
  }
}

function takeSlot(): Slot | null {
  let before = position();
  const old = retired.get(before.layer);
  if (old && unchanged(old.current, before)) {
    retired.delete(before.layer);
    return old;
  }
  let state = window.history.state as Record<string, unknown> | null;
  if (state !== null && Object.getPrototypeOf(state) !== Object.prototype && Object.getPrototypeOf(state) !== null) return null;
  if (!before.key && !before.base) {
    // A legacy browser needs an identity for the base, too.
    state = { ...state, [BASE]: marker() };
    window.history.replaceState(state, '');
    before = position();
  }
  window.history.pushState({ ...state, [KEY]: marker(), [DEPTH]: active.length + 1 }, '');
  return { before, current: position() };
}

/** Returns a passive release. A caller may close its own sheet or unmount on
 * navigation without cancelling a route request that has not committed yet. */
export function registerLayer(close: () => void): () => void {
  let slot: Slot | null;
  try {
    listen();
    slot = takeSlot();
  } catch {
    // A sandbox can deny a history read or write. The caller still unlocks the page.
    return () => {};
  }
  if (!slot) return () => {};
  last = slot.current;
  const layer = { slot, close };
  active.push(layer);
  return () => {
    const index = active.indexOf(layer);
    if (index === -1) return;
    active.splice(index, 1);
    retire(slot);
  };
}
