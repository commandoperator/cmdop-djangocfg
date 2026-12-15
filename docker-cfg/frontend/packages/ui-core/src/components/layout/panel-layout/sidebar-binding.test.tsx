import * as React from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { SIDEBAR_KEYBOARD_SHORTCUT, SidebarProvider, useSidebar } from '../../navigation/sidebar';
import { PanelLayoutProvider, type PageKind, type PanelSpec } from '.';

const PANELS: PanelSpec[] = [
  {
    id: 'menu',
    defaultOpen: { home: true },
    size: 256,
    railSize: 48,
    priority: 1,
    collapsedMode: 'rail',
    closedMode: 'rail',
    shortcut: SIDEBAR_KEYBOARD_SHORTCUT,
  },
];

function State() {
  return <span>{useSidebar().state}</span>;
}

function render(page: PageKind, extra: Partial<React.ComponentProps<typeof SidebarProvider>> = {}) {
  return renderToString(
    <PanelLayoutProvider panels={PANELS} page={page} ssrWidth={1440}>
      <SidebarProvider panel="menu" {...extra}>
        <State />
      </SidebarProvider>
    </PanelLayoutProvider>,
  );
}

describe('SidebarProvider bound to an arbiter panel', () => {
  it('takes its desktop open state from the arbiter, not from defaultOpen', () => {
    expect(render('home', { defaultOpen: false })).toContain('>expanded<');
    expect(render('primary', { defaultOpen: true })).toContain('>collapsed<');
  });

  it('works alone exactly as before', () => {
    const html = renderToString(
      <SidebarProvider defaultOpen={false}>
        <State />
      </SidebarProvider>,
    );
    expect(html).toContain('>collapsed<');
  });

  it('an unknown panel id falls back to its own state', () => {
    expect(render('home', { panel: 'nope', defaultOpen: false })).toContain('>collapsed<');
  });
});
