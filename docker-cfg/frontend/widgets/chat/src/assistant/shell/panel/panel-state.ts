import { useEffect, useSyncExternalStore } from 'react';
import { create } from 'zustand';

import { cfgStorage } from '@djangocfg/api/storage';

import { tellAnalytics } from '../../../chat/utils/site-analytics';

/** A host's own place for the open flag and the width; reads and writes must never throw. */
export interface UiStorage {
  read: (field: 'open' | 'width') => string | null;
  write: (field: 'open' | 'width', value: string) => void;
}

export interface UiOptions {
  /**
   * Absent: the browser remembers. `open` in sessionStorage (a reload and other pages of this tab keep it, a new tab starts closed), `width` in localStorage.
   * An object: the host's own store. `false`: nothing is remembered.
   */
  storage?: UiStorage | false;
  /** Tells two assistants of one origin apart in the browser's storage (`cfg.chat.<name>.open`). Default `assistant`. Not used with a host's own `storage`. */
  name?: string;
  minWidth?: number;
  maxWidth?: number;
  defaultWidth?: number;
  /** Whether the column starts open for a viewer who has never chosen. A choice, once made, is remembered. */
  defaultOpen?: boolean;
  /**
   * The narrowest window (px) where a remembered "open" is restored at page load when `restore` gets no `canOpen` of its own. Default 768: the column and the floating window come back,
   * the full-screen sheet of a phone does not, nor the sheet of a frame with `tablet="sheet"`.
   * `defaultOpen` still waits for a column (1280) unless this is set. A choice made in a narrower window is remembered all the same.
   */
  restoreFrom?: number;
}

export interface UiState {
  open: boolean;
  width: number;
  setOpen: (open: boolean) => void;
  setWidth: (width: number) => void;
  /** Read the remembered state once (`canOpen` decides whether a remembered "open" applies on this screen: a column does, a full-screen sheet must not reopen by itself), once the browser is up (the server render and the first client render both show it closed). */
  restore: (canOpen?: () => boolean) => void;
}

/** A panel restored at page load is already there: only an opening later than this after the frame mounted is animated. */
export const RESTORE_GRACE_MS = 800;

let restoredAt = Number.NEGATIVE_INFINITY;
/** The panel came back by itself a moment ago: nobody asked for it, so the caret stays where the page has it. */
export const justRestored = (): boolean => performance.now() - restoredAt < 1000;

/** The browser as `UiStorage`. `cfgStorage` never throws: with storage blocked the choice lives until the page goes. */
function browserStorage(name: string): UiStorage {
  const key = (field: 'open' | 'width') => cfgStorage.key('chat', name, field);
  const store = (field: 'open' | 'width') => (field === 'open' ? 'session' : 'local');
  return {
    read: (field) => cfgStorage.read(key(field), store(field)),
    write: (field, value) => void cfgStorage.write(key(field), value, store(field)),
  };
}

/** The narrowest window with a floating window instead of a phone's sheet, and the narrowest with a column (`DOCK_FROM`). */
const WINDOW_FROM = 768;
const COLUMN_FROM = 1280;

/** Open/closed and column width of the assistant, remembered across reloads. One store per host app, created at module level. */
export function createAssistantUi({ storage: given, name = 'assistant', minWidth = 320, maxWidth = 560, defaultWidth = 400, defaultOpen = false, restoreFrom }: UiOptions = {}) {
  const storage = given === false ? undefined : (given ?? browserStorage(name));
  const fits = (from: number) => typeof window === 'undefined' || window.innerWidth >= from;
  const clamp = (width: number) => Math.min(maxWidth, Math.max(minWidth, Math.round(width)));
  const useUi = create<UiState>((set, get) => ({
    open: false,
    width: defaultWidth,
    setOpen: (open) => {
      if (open && !get().open) tellAnalytics('assistant_opened'); // `restore` does not come through here: nobody asked for it
      storage?.write('open', open ? '1' : '0');
      set({ open });
    },
    setWidth: (next) => {
      const width = clamp(next);
      storage?.write('width', String(width));
      set({ width });
    },
    restore: (canOpen) => {
      const width = Number(storage?.read('width'));
      const stored = storage?.read('open');
      const wanted = stored == null ? defaultOpen : stored === '1';
      const open = wanted && (canOpen ? canOpen() : fits(restoreFrom ?? (stored == null ? COLUMN_FROM : WINDOW_FROM)));
      if (open) restoredAt = performance.now();
      set({ open, width: Number.isFinite(width) && width > 0 ? clamp(width) : defaultWidth });
    },
  }));
  return {
    useUi,
    open: () => useUi.getState().setOpen(true),
    close: () => useUi.getState().setOpen(false),
    limits: { minWidth, maxWidth, defaultWidth },
    /** Mount once in the shell. */
    useRestore: (canOpen?: () => boolean) => {
      const restore = useUi((s) => s.restore);
      useEffect(() => restore(canOpen), []); // eslint-disable-line react-hooks/exhaustive-deps
    },
  };
}

/** A media query as state: `false` on the server and during hydration, so server and first client render agree. */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const list = window.matchMedia(query);
      list.addEventListener('change', onChange);
      return () => list.removeEventListener('change', onChange);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

/** The window's inner width in px as state: `0` on the server and during hydration, so server and first client render agree. */
export function useViewportWidth(): number {
  return useSyncExternalStore(
    (onChange) => {
      window.addEventListener('resize', onChange);
      return () => window.removeEventListener('resize', onChange);
    },
    () => window.innerWidth,
    () => 0,
  );
}

/**
 * The widest the column may be in a window `viewport` px wide: the host's cap, or less when the page must keep `stageMin` px (never below `minWidth`).
 * Without `stageMin`, or before the window width is known (`0`), the cap alone.
 */
export function columnLimit({ minWidth, maxWidth, viewport, stageMin }: { minWidth: number; maxWidth: number; viewport: number; stageMin?: number }): number {
  if (!stageMin || !viewport) return maxWidth;
  return Math.max(minWidth, Math.min(maxWidth, viewport - stageMin));
}

/** Where the open assistant lives: a column beside the page, a floating window over it, or a full-screen sheet. */
export type AssistantPlacement = 'column' | 'window' | 'sheet';

/**
 * The surface for an open assistant. A host-given `placement` wins (a layout arbiter decided); without one the
 * window's width decides: a column from `dockFrom` up, below it the dock with the host's `tablet` choice.
 */
export function frameSurface({ placement, wide, tablet }: { placement?: AssistantPlacement; wide: boolean; tablet?: 'window' | 'sheet' }): { column: boolean; tablet?: 'window' | 'sheet' } {
  if (placement === 'column') return { column: true, tablet };
  if (placement === 'window' || placement === 'sheet') return { column: false, tablet: placement };
  return { column: wide, tablet };
}

/**
 * The placement for a `PanelLayoutProvider` panel's mode (`usePanel('chat').mode` from `@djangocfg/ui-core`): `open`
 * is a column, `floating` a window, `sheet` a sheet. A collapsed or closed mode keeps the window (the frame is then
 * normally closed anyway).
 */
export function placementForPanelMode(mode: string): AssistantPlacement {
  return mode === 'open' ? 'column' : mode === 'sheet' ? 'sheet' : 'window';
}
