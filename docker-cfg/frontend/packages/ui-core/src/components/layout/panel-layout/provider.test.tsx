import * as React from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { PanelLayoutProvider, usePanel, type PanelSpec } from '.';

const PANELS: PanelSpec[] = [
  { id: 'menu', defaultOpen: { home: true }, size: 256, railSize: 56, priority: 1, collapsedMode: 'rail', closedMode: 'rail' },
  { id: 'map', defaultOpen: true, size: 420, priority: 2, collapsedMode: 'hidden' },
];

function Probe({ id }: { id: string }) {
  const panel = usePanel(id);
  return (
    <>
      <button type="button" {...panel.toggleProps}>{id}</button>
      <aside {...panel.panelProps}>{panel.mode}</aside>
    </>
  );
}

describe('PanelLayoutProvider (server render)', () => {
  it('renders the resolved modes, widths and toggle wiring without a browser', () => {
    const html = renderToString(
      <PanelLayoutProvider panels={PANELS} page="home" ssrWidth={1440} contentMinWidth={600}>
        <Probe id="menu" />
        <Probe id="map" />
      </PanelLayoutProvider>,
    );
    expect(html).toContain('data-panel-menu="open"');
    expect(html).toContain('data-panel-map="open"');
    expect(html).toContain('--panel-menu-w:256px');
    expect(html).toMatch(/<button[^>]*aria-expanded="true"[^>]*aria-controls="[^"]+-panel-menu"/);
    expect(html).toMatch(/<aside[^>]*data-panel-mode="open"/);
  });

  it('starts from server-read choices and hides a panel that does not fit', () => {
    const html = renderToString(
      <PanelLayoutProvider
        panels={PANELS}
        page="primary"
        ssrWidth={900}
        contentMinWidth={600}
        initialChoices={{ menu: { open: true, at: 1 } }}
      >
        <Probe id="map" />
      </PanelLayoutProvider>,
    );
    // menu (the user's latest open) 256 + map 420 + 600 > 900: the map gives way
    expect(html).toContain('data-panel-menu="open"');
    expect(html).toContain('data-panel-map="hidden"');
    expect(html).toMatch(/<aside[^>]*hidden=""/);
  });

  it('usePanel outside a provider says so', () => {
    expect(() => renderToString(<Probe id="menu" />)).toThrow(/within a PanelLayoutProvider/);
  });
});
