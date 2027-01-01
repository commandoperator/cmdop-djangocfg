'use client';

import { createStore, useStore } from 'zustand';
import type { DialogRequest, DialogType, DialogOptions, AuthDialogOptions } from './types';

// ---------- store shape ----------

interface DialogState {
  /** Queue of pending dialogs */
  queue: DialogRequest[];
  /** Currently displayed dialog */
  current: DialogRequest | null;

  /** Auth dialog state (separate — rendered by layouts, not dialog-service) */
  authOpen: boolean;
  authOptions: AuthDialogOptions | null;
  authResolve: ((value: boolean) => void) | null;
  /** How many `AuthDialog`s are mounted (layouts' `BaseApp` mounts one when auth is on). 0: `openAuth` would draw nothing. */
  authHosts: number;
}

interface DialogActions {
  /** Push a standard dialog (alert/confirm/prompt) into the queue */
  enqueue: (request: DialogRequest) => void;
  /** Pass the rendered request id from UI callbacks so a late close cannot answer its successor. */
  resolve: (result: boolean | string | null, requestId?: string) => void;

  /** Open auth dialog, returns promise resolved on close */
  openAuth: (options?: AuthDialogOptions) => Promise<boolean>;
  /** Resolve auth dialog (called by AuthDialog component) */
  resolveAuth: (result: boolean) => void;
  /** Called by the component that draws the auth dialog, on mount; returns the unmount cleanup. */
  registerAuthDialog: () => () => void;
}

type DialogStore = DialogState & DialogActions;

// ---------- singleton store ----------

let idCounter = 0;
function generateId(): string {
  return `dialog-${Date.now()}-${++idCounter}`;
}

export const dialogStore = createStore<DialogStore>((set, get) => ({
  // state
  queue: [],
  current: null,
  authOpen: false,
  authOptions: null,
  authResolve: null,
  authHosts: 0,

  // actions
  enqueue: (request) => {
    set((s) => {
      if (!s.current) {
        return { current: request };
      }
      return { queue: [...s.queue, request] };
    });
  },

  resolve: (result, requestId) => {
    const { current, queue } = get();
    if (!current || (requestId !== undefined && current.id !== requestId)) return;
    current.resolve(result);
    const [next, ...rest] = queue;
    set({ current: next ?? null, queue: rest });
  },

  openAuth: (options) => {
    return new Promise<boolean>((resolve) => {
      set({ authOpen: true, authOptions: options ?? null, authResolve: resolve });
    });
  },

  resolveAuth: (result) => {
    const { authResolve } = get();
    authResolve?.(result);
    set({ authOpen: false, authOptions: null, authResolve: null });
  },

  registerAuthDialog: () => {
    set((s) => ({ authHosts: s.authHosts + 1 }));
    let done = false;
    return () => {
      if (done) return;
      done = true;
      set((s) => ({ authHosts: Math.max(0, s.authHosts - 1) }));
    };
  },
}));

/** Whether an auth dialog is mounted to answer `openAuth`. */
export function hasAuthDialog(): boolean {
  return dialogStore.getState().authHosts > 0;
}

/**
 * Ask the reader to sign in: the mounted auth dialog when there is one, else `fallback` (e.g. a push to the sign-in page).
 * `openAuth` alone draws nothing when no `AuthDialog` is mounted, and its promise never settles.
 */
export function openAuthOr(fallback: () => void, options?: AuthDialogOptions): void {
  if (hasAuthDialog()) void dialogStore.getState().openAuth(options);
  else fallback();
}

// ---------- helpers ----------

/**
 * Show a standard dialog (alert/confirm/prompt) via the store.
 * Returns a promise that resolves when the user responds.
 */
export function showDialog(
  type: DialogType,
  messageOrOptions: string | DialogOptions,
): Promise<boolean | string | null> {
  if (type === 'auth') {
    return dialogStore.getState().openAuth(
      typeof messageOrOptions === 'string'
        ? { message: messageOrOptions }
        : { message: messageOrOptions.message },
    );
  }

  return new Promise((resolve) => {
    const options: DialogOptions =
      typeof messageOrOptions === 'string'
        ? { message: messageOrOptions }
        : messageOrOptions;

    const request: DialogRequest = {
      id: generateId(),
      type,
      options,
      resolve,
    };

    dialogStore.getState().enqueue(request);
  });
}

// ---------- window.dialog init ----------

export function initDialogAPI(): void {
  if (typeof window === 'undefined') return;
  if (window.dialog) return;

  window.dialog = {
    alert: (message) => showDialog('alert', message).then(() => undefined),
    confirm: (message) => showDialog('confirm', message) as Promise<boolean>,
    prompt: (message) => showDialog('prompt', message) as Promise<string | null>,
    auth: (options) => dialogStore.getState().openAuth(options),
  };
}

// ---------- react hooks ----------

export function useDialogStore<T>(selector: (state: DialogStore) => T): T {
  return useStore(dialogStore, selector);
}
