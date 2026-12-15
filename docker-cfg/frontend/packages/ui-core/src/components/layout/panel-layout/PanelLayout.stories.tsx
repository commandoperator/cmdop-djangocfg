import type { Meta, StoryObj } from '@storybook/react-vite';
import * as React from 'react';

import { Button, PanelLayoutProvider, usePanel, usePanelLayout, type PageKind, type PanelSpec } from '@djangocfg/ui-core/components';

const meta = {
  title: 'Packages/UI Core/Layout/Panel layout',
  tags: ['autodocs'],
} satisfies Meta;

export default meta;

type Story = StoryObj;

const PANELS: PanelSpec[] = [
  {
    id: 'menu',
    defaultOpen: { home: true },
    size: 240,
    railSize: 56,
    priority: 1,
    collapsedMode: 'rail',
    closedMode: { default: 'rail', phone: 'hidden' },
    yieldsTo: ['chat'],
    shortcut: 'b',
  },
  { id: 'map', defaultOpen: true, size: 360, priority: 2, collapsedMode: 'hidden' },
  { id: 'chat', size: 320, priority: 3, collapsedMode: { default: 'floating', phone: 'sheet' } },
];

function Panel({ id }: { id: string }) {
  const panel = usePanel(id);
  if (panel.mode === 'hidden') return null;
  const floating = panel.mode === 'floating' || panel.mode === 'sheet';
  return (
    <aside
      {...panel.panelProps}
      className={
        floating
          ? 'absolute bottom-3 right-3 z-10 h-48 w-72 rounded-lg border bg-popover p-3 shadow-lg'
          : 'shrink-0 overflow-hidden border-l bg-muted/40 p-3 first:border-l-0 first:border-r'
      }
      style={floating ? undefined : { width: `var(--panel-${id}-w)` }}
    >
      <div className="text-sm font-medium">{id}</div>
      <div className="text-xs text-muted-foreground">
        {panel.mode}
        {panel.pinned ? ' · pinned' : ''}
      </div>
    </aside>
  );
}

function Controls() {
  const layout = usePanelLayout();
  const menu = usePanel('menu');
  const map = usePanel('map');
  const chat = usePanel('chat');
  return (
    <div className="flex flex-wrap items-center gap-2 border-b p-2 text-sm">
      <Button size="sm" variant="outline" {...menu.toggleProps}>Menu</Button>
      <Button size="sm" variant="outline" onClick={menu.pinned ? menu.unpin : menu.pin}>
        {menu.pinned ? 'Unpin menu' : 'Pin menu'}
      </Button>
      <Button size="sm" variant="outline" {...chat.toggleProps}>Chat</Button>
      {map.yielded === 'space' || !map.wanted ? (
        <Button size="sm" onClick={map.open}>Show map</Button>
      ) : (
        <Button size="sm" variant="ghost" onClick={map.close}>Hide map</Button>
      )}
      <span className="text-muted-foreground">
        row {layout.width}px · page {layout.page}
      </span>
    </div>
  );
}

function Demo() {
  const [width, setWidth] = React.useState(1200);
  const [page, setPage] = React.useState<PageKind>('home');
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <label className="flex items-center gap-2">
          Row width
          <input type="range" min={700} max={1600} step={20} value={width} onChange={(e) => setWidth(Number(e.target.value))} />
        </label>
        <select className="rounded border px-2 py-1" value={page} onChange={(e) => setPage(e.target.value as PageKind)}>
          <option value="home">home</option>
          <option value="primary">primary</option>
          <option value="secondary">secondary</option>
        </select>
      </div>
      <PanelLayoutProvider
        panels={PANELS}
        page={page}
        width={width}
        contentMinWidth={480}
        cookieName="panel_layout_story"
        className="relative flex h-72 overflow-hidden rounded-lg border"
        style={{ width }}
      >
        <Panel id="menu" />
        <div className="flex min-w-0 flex-1 flex-col">
          <Controls />
          <div className="flex-1 p-3 text-sm text-muted-foreground">Results (two card columns need 480px)</div>
        </div>
        <Panel id="map" />
        <Panel id="chat" />
      </PanelLayoutProvider>
    </div>
  );
}

/** Menu, map and chat sharing one row: drag the width, open chat, pin the menu, use "Show map". */
export const MenuMapChat: Story = { render: () => <Demo /> };
