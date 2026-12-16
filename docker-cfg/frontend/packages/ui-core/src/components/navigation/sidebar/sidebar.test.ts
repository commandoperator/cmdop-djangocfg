import { describe, expect, it } from 'vitest';

import { sidebarMobileQuery } from './sidebar';

describe('sidebarMobileQuery', () => {
  it('defaults to the same query as useIsMobile, so existing sidebars do not change', () => {
    expect(sidebarMobileQuery()).toBe('(max-width: 767px)');
    expect(sidebarMobileQuery('md')).toBe('(max-width: 767px)');
  });

  it('keeps tablets on the drawer up to the chosen breakpoint', () => {
    expect(sidebarMobileQuery('lg')).toBe('(max-width: 1023px)');
    expect(sidebarMobileQuery('xl')).toBe('(max-width: 1279px)');
  });
});
