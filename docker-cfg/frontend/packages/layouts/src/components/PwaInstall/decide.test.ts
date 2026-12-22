import { describe, expect, it } from 'vitest';

import { classifyInstallRoute, EMPTY_MEMORY, isHiddenOn, mayShow, parseMemory, type InstallFacts, type InstallMemory } from './decide';

const DAY = 24 * 60 * 60 * 1000;
const phone: InstallFacts = { installed: false, touch: true, desktop: true, inApp: false, ios: false, native: false };
const route = (facts: Partial<InstallFacts>) => classifyInstallRoute({ ...phone, ...facts });

describe('classifyInstallRoute', () => {
  it.each([
    ['the browser handed over its dialog', { native: true }, 'native'],
    ['an iPhone, in any browser', { ios: true }, 'ios-steps'],
    ['inside an app on an iPhone', { ios: true, inApp: true }, 'open-in-safari'],
    ['inside an app elsewhere, even with a dialog', { inApp: true, native: true }, 'open-in-chrome'],
    ['a phone browser that offers nothing', {}, 'none'],
    ['installed, whatever else is true', { installed: true, native: true, ios: true, inApp: true }, 'none'],
    ['a computer', { touch: false, native: true }, 'native'],
    ['a computer the project left out', { touch: false, native: true, desktop: false }, 'none'],
  ] as const)('%s', (_name, facts, expected) => {
    expect(route(facts)).toBe(expected);
  });
});

describe('mayShow', () => {
  const policy = { minVisits: 2, cooldownDays: 14 };
  const now = 1_000 * DAY;
  const may = (memory: Partial<InstallMemory>) => mayShow({ ...EMPTY_MEMORY, visits: 2, ...memory }, policy, now);

  it('waits for the second visit', () => {
    expect(may({ visits: 1 })).toBe(false);
    expect(may({})).toBe(true);
  });

  it('is silent for the cooldown, and not because of a clock that was moved back', () => {
    expect(may({ dismissedAt: now - 13 * DAY, dismissals: 1 })).toBe(false);
    expect(may({ dismissedAt: now - 14 * DAY, dismissals: 1 })).toBe(true);
    expect(may({ dismissedAt: now + DAY, dismissals: 1 })).toBe(true);
  });

  it('takes "never", an install and the third no for good', () => {
    expect(may({ never: true })).toBe(false);
    expect(may({ installedAt: 1 })).toBe(false);
    expect(may({ dismissedAt: 1, dismissals: 3 })).toBe(false);
  });
});

describe('parseMemory', () => {
  it('reads what is well formed and drops the rest', () => {
    expect(parseMemory(null)).toEqual(EMPTY_MEMORY);
    expect(parseMemory({ visits: '3', dismissedAt: 'x', never: 'yes' })).toMatchObject({ visits: 0, dismissals: 0 });
    expect(parseMemory({ visits: 3.7, dismissals: 1, never: true })).toMatchObject({ visits: 3, dismissals: 1, never: true });
  });
});

describe('isHiddenOn', () => {
  it('covers a path and what is below it, with or without a locale, and nothing that only starts alike', () => {
    const rules = ['/checkout', '/call/*'];
    for (const path of ['/checkout', '/checkout/pay', '/de/checkout', '/pt-BR/call/7', '/call']) expect(isHiddenOn(path, rules)).toBe(true);
    for (const path of ['/', '/checkouts', '/de', '/recall/7']) expect(isHiddenOn(path, rules)).toBe(false);
    expect(isHiddenOn('/de/a/b', [/\/b$/])).toBe(true);
    expect(isHiddenOn('/x', undefined)).toBe(false);
  });

  it('means only the home page with "/"', () => {
    expect(isHiddenOn('/de', ['/'])).toBe(true);
    expect(isHiddenOn('/de/x', ['/'])).toBe(false);
  });
});
