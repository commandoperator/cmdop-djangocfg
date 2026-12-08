import { describe, expect, it } from 'vitest';

import { isSidebarGroupVisible, sidebarItemKey, visibleSidebarItems } from './sidebarItems';
import type { SidebarGroupConfig, SidebarItem, SidebarSettingsItem } from './types';

const link: SidebarItem = { label: 'Home', href: '/' };
const billing: SidebarSettingsItem = { label: 'Billing', icon: 'CreditCard', settingsSection: 'billing' };
const none: ReadonlySet<string> = new Set();
const withBilling: ReadonlySet<string> = new Set(['account', 'billing']);

describe('visibleSidebarItems', () => {
  it('keeps links whatever is registered', () => {
    expect(visibleSidebarItems([link], none)).toEqual([link]);
  });

  it('drops a launcher for a section that is not registered (no dead door)', () => {
    expect(visibleSidebarItems([link, billing], none)).toEqual([link]);
    expect(visibleSidebarItems([link, billing], withBilling)).toEqual([link, billing]);
  });
});

describe('isSidebarGroupVisible', () => {
  it('hides a group whose launchers are all unregistered, label and divider with it', () => {
    const group = { label: 'Plan', separated: true, items: [billing] };
    expect(isSidebarGroupVisible(group, none)).toBe(false);
    expect(isSidebarGroupVisible(group, withBilling)).toBe(true);
  });

  it('keeps a mixed group while one row survives', () => {
    const group: SidebarGroupConfig = { label: 'Tools', items: [link, billing] };
    expect(isSidebarGroupVisible(group, none)).toBe(true);
  });

  it('keeps the old rules for href-only groups', () => {
    expect(isSidebarGroupVisible({ label: 'A', items: [link] }, none)).toBe(true);
    expect(isSidebarGroupVisible({ label: 'A', items: [], dynamic: true }, none)).toBe(false);
    expect(isSidebarGroupVisible({ label: 'A', items: [] }, none)).toBe(true);
  });
});

describe('keys', () => {
  it('keys a link by href and a launcher by section', () => {
    expect(sidebarItemKey(link)).toBe('/');
    expect(sidebarItemKey(billing)).toBe('settings:billing');
  });


});
