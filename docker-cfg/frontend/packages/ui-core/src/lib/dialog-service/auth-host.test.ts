import { afterEach, describe, expect, it, vi } from 'vitest';

import { dialogStore, hasAuthDialog, openAuthOr } from './store';

afterEach(() => dialogStore.setState({ authHosts: 0, authOpen: false, authOptions: null, authResolve: null }));

describe('auth dialog host', () => {
  it('counts mounted auth dialogs and forgets each once', () => {
    expect(hasAuthDialog()).toBe(false);
    const a = dialogStore.getState().registerAuthDialog();
    const b = dialogStore.getState().registerAuthDialog();
    a();
    a();
    expect(hasAuthDialog()).toBe(true);
    b();
    expect(hasAuthDialog()).toBe(false);
  });

  it('openAuthOr opens the dialog when one is mounted, else runs the fallback', () => {
    const fallback = vi.fn();
    openAuthOr(fallback, { message: 'm' });
    expect(fallback).toHaveBeenCalledTimes(1);
    expect(dialogStore.getState().authOpen).toBe(false);
    const off = dialogStore.getState().registerAuthDialog();
    openAuthOr(fallback, { message: 'm' });
    expect(fallback).toHaveBeenCalledTimes(1);
    expect(dialogStore.getState().authOptions).toEqual({ message: 'm' });
    off();
  });
});
