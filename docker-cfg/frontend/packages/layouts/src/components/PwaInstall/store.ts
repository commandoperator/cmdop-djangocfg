import { CFG_KEYS, cfgStorage } from '@djangocfg/api/storage';

import { EMPTY_MEMORY, parseMemory, VISIT_GAP_MS, type InstallMemory } from './decide';

/** Chromium's install event; the DOM types do not declare it. */
interface InstallEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export type InstallOutcome = 'accepted' | 'dismissed' | 'unavailable';

/** One state for the page, so the offer, a menu button and a host's own look never disagree. */
export interface InstallState {
  native: boolean;
  installed: boolean;
  memory: InstallMemory | null;
  /** Somebody asked for quiet: a call, a checkout, the language card. */
  paused: boolean;
}

const EARLY = '__cfgInstallEvent';
type EarlyWindow = Window & { [EARLY]?: InstallEvent | null };

/**
 * Inline, in the server HTML: the browser fires the event once per page load, often before React starts, and never
 * repeats it. `BaseApp` renders this only for a project with `pwaInstall`.
 */
export const PWA_CAPTURE_SCRIPT =
  `addEventListener('beforeinstallprompt',function(e){e.preventDefault();window.${EARLY}=e});`;

const SERVER_STATE: InstallState = { native: false, installed: false, memory: null, paused: false };
let state: InstallState = SERVER_STATE;
let event: InstallEvent | null = null;
let started = false;
let pauses = 0;
let countedHere = false;
const listeners = new Set<() => void>();

const set = (patch: Partial<InstallState>): void => {
  state = { ...state, ...patch };
  for (const listener of [...listeners]) listener();
};

export const getInstallState = (): InstallState => state;
export const getServerInstallState = (): InstallState => SERVER_STATE;

/** A browser that blocks storage still works for this page: the answers live in `state` and are forgotten on reload. */
export function remember(patch: Partial<InstallMemory>): void {
  const memory = { ...(state.memory ?? EMPTY_MEMORY), ...patch };
  cfgStorage.writeJSON(CFG_KEYS.uiPwaInstall.key, memory, CFG_KEYS.uiPwaInstall.store);
  set({ memory });
}

function countVisit(now: number): void {
  const memory = parseMemory(cfgStorage.readJSON<unknown>(CFG_KEYS.uiPwaInstall.key, CFG_KEYS.uiPwaInstall.store));
  const counted = countedHere || cfgStorage.read(CFG_KEYS.uiPwaVisit.key, CFG_KEYS.uiPwaVisit.store) === '1';
  countedHere = true;
  set({ memory });
  if (counted && memory.visitedAt !== undefined && now - memory.visitedAt < VISIT_GAP_MS) return;
  cfgStorage.write(CFG_KEYS.uiPwaVisit.key, '1', CFG_KEYS.uiPwaVisit.store);
  remember({ visits: memory.visits + 1, visitedAt: now });
}

function keep(next: InstallEvent): void {
  event = next;
  // The browser offers an install only when the app is not there: a mark from an earlier install is out of date.
  if (state.memory?.installedAt !== undefined) remember({ installedAt: undefined });
  set({ native: true });
}

function start(): void {
  if (started || typeof window === 'undefined') return;
  started = true;
  countVisit(Date.now());
  window.addEventListener('beforeinstallprompt', (raw) => {
    raw.preventDefault();
    keep(raw as InstallEvent);
  });
  window.addEventListener('appinstalled', () => {
    event = null;
    remember({ installedAt: Date.now() });
    set({ native: false, installed: true });
  });
  const early = (window as EarlyWindow)[EARLY];
  if (early) keep(early);
}

export function subscribeInstall(listener: () => void): () => void {
  listeners.add(listener);
  start();
  return () => {
    listeners.delete(listener);
  };
}

/** Opens the browser's dialog. The event works once, so it is dropped whatever the answer. */
export async function openNativeInstall(): Promise<InstallOutcome> {
  const current = event;
  if (!current) return 'unavailable';
  event = null;
  (window as EarlyWindow)[EARLY] = null;
  set({ native: false });
  try {
    await current.prompt();
    return (await current.userChoice).outcome;
  } catch {
    return 'unavailable';
  }
}

/**
 * Holds the offer back until the returned function is called; it appears afterwards, it is not lost.
 *
 * ```ts
 * useEffect(() => (inCall ? pausePwaInstall() : undefined), [inCall]);
 * ```
 */
export function pausePwaInstall(): () => void {
  pauses += 1;
  if (pauses === 1) set({ paused: true });
  let held = true;
  return () => {
    if (!held) return;
    held = false;
    pauses -= 1;
    if (pauses === 0) set({ paused: false });
  };
}
