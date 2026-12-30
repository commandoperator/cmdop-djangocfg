'use client';

import { useId, useState } from 'react';

import { Checkbox } from '@djangocfg/ui-core/components';

import { useDemoAssistant } from '../../../examples/demo/demo-assistant';
import { AssistantFrame } from '../assistant-frame';
import { AssistantHostProvider, AssistantPortal } from '../host';
import { AssistantNotice } from '../assistant-notice';
import type { PanelLook } from '../panel-look';

/** Three host shells the panel must fit without per-host CSS. */
export type ShellKind = 'light-app' | 'dark-app' | 'site';

/**
 * Each shell's header tokens, declared on `:root` as a host would (the phone sheet is portalled to `<body>`, so a token on
 * a wrapper would not reach it). The host's own header reads the same tokens, so the two bands cannot drift.
 */
const SHELL_TOKENS: Record<ShellKind, string> = {
  'light-app': ':root { --panel-header-h: 3rem; }',
  'dark-app': ':root { --panel-header-h: 4.5rem; --panel-header-bg: hsl(222 47% 11%); --panel-header-fg: hsl(210 40% 98%); --panel-header-border: hsl(217 33% 22%); }',
  site: ':root { --panel-header-h: 4rem; --panel-header-bg: var(--background); --panel-header-fg: var(--foreground); --panel-header-border: var(--border); }',
};

/** A host whose headings are a condensed uppercase display face, unlayered, so they beat every utility: the case that turned the title into a banner. */
export const HOSTILE_H2 =
  'h2 { font-family: Impact, "Arial Narrow", "Helvetica Neue Condensed", sans-serif; font-size: 2.5rem; font-weight: 800; line-height: 1; letter-spacing: 0.12em; text-transform: uppercase; }';

export interface HostShellProps extends PanelLook {
  shell?: ShellKind;
  /** `wide`: a 1440 px page with the column. `phone`: the full-screen sheet (390 px). */
  width?: 'wide' | 'phone';
  /** The host's notice in the frame's `notice` slot: `true`, an `AssistantNotice` (a demo disclaimer and a "share the current order" switch); `plain`, a bare string of about three lines at 400 px. */
  notice?: boolean | 'plain';
  /** The host's global `h2` rule is a display face (see `HOSTILE_H2`). */
  hostile?: boolean;
  /** A long stored thread (code, tables, media) instead of the empty greeting. */
  long?: boolean;
  /** The document scrolls, as on a public site, instead of a box that the frame fills. */
  scrolls?: boolean;
}

function HostHeader({ shell }: { shell: ShellKind }) {
  const band = shell === 'light-app' ? 'border-b bg-background text-foreground' : '';
  const style = shell === 'light-app' ? undefined : { background: 'var(--panel-header-bg)', color: 'var(--panel-header-fg)', borderBottom: '1px solid var(--panel-header-border)' };
  return (
    <header data-testid="host-header" className={`box-border flex h-(--panel-header-h) shrink-0 items-center gap-6 px-6 ${band}`} style={style}>
      <span className="text-sm font-semibold">{shell === 'site' ? 'Northwind Homes' : 'Fleet console'}</span>
      <nav aria-label="Main" className="flex gap-4 text-sm opacity-80">
        <a href="#catalogue">Catalogue</a>
        <a href="#orders">Orders</a>
        <a href="#help">Help</a>
      </nav>
    </header>
  );
}

function HostPage({ shell }: { shell: ShellKind }) {
  return (
    <div className="flex min-h-0 flex-1 flex-col bg-background text-foreground">
      <HostHeader shell={shell} />
      <main className="min-h-0 flex-1 overflow-y-auto p-6">
        <h1 className="text-2xl font-semibold">{shell === 'site' ? 'Homes for sale' : 'Order 1042'}</h1>
        <p className="mt-2 max-w-prose text-sm text-muted-foreground">The page keeps its own type and header; the assistant beside it follows them.</p>
        <div className="mt-6 grid grid-cols-3 gap-4">
          {['Delivery', 'Payment', 'Documents'].map((name) => (
            <section key={name} className="rounded-lg border p-4">
              <h2 className="text-base">{name}</h2>
              <p className="mt-1 text-sm text-muted-foreground">Ready</p>
            </section>
          ))}
        </div>
      </main>
    </div>
  );
}

function OrderNotice() {
  const id = useId();
  const [share, setShare] = useState(true);
  const [shown, setShown] = useState(true);
  if (!shown) return null;
  return (
    <AssistantNotice onDismiss={() => setShown(false)} dismissLabel="Hide notice">
      <span>Demo: answers use sample orders. </span>
      <span className="inline-flex items-center gap-1.5 align-middle">
        <Checkbox id={id} checked={share} onCheckedChange={(value) => setShare(value === true)} className="size-3.5" />
        <label htmlFor={id}>Share the current order</label>
      </span>
    </AssistantNotice>
  );
}

/** A plain notice, no `AssistantNotice`: longer than the slot's two lines at the default column width. */
export const PLAIN_NOTICE =
  'Demo: answers use sample orders and sample customers. Nothing you ask here reaches a real account, a real payment or a real delivery, and the conversation is deleted when the demo resets tonight.';

/** A host shell with the assistant docked as the host would wire it: `AssistantFrame` around the page, one chat through the portal. */
export function HostShell({ shell = 'light-app', width = 'wide', notice = false, hostile = false, long = false, scrolls = false, header, tone, density }: HostShellProps) {
  const demo = useDemoAssistant({ simple: !long, empty: !long });
  const [open, setOpen] = useState(true);
  const [columnWidth, setColumnWidth] = useState(400);
  if (demo === null) return null;
  const phone = width === 'phone';
  return (
    <AssistantHostProvider>
      <style>{SHELL_TOKENS[shell] + (hostile ? HOSTILE_H2 : '')}</style>
      <div data-testid="host-stage" style={{ width: phone ? 390 : 1440 }}>
        <AssistantFrame
          docked={open}
          // The wide stage is a column whatever the test window is; the phone is always the sheet.
          dockFrom={phone ? Number.MAX_SAFE_INTEGER : 0}
          tablet="sheet"
          fill={!scrolls}
          className={scrolls ? undefined : 'h-[720px]'}
          width={columnWidth}
          minWidth={320}
          maxWidth={560}
          defaultWidth={400}
          onWidthChange={setColumnWidth}
          onClose={() => setOpen(false)}
          onOpenChange={setOpen}
          labels={{ title: 'Order assistant' }}
          actions={demo.header}
          header={header}
          tone={tone}
          density={density}
          notice={notice === 'plain' ? PLAIN_NOTICE : notice ? <OrderNotice /> : undefined}
        >
          <HostPage shell={shell} />
          {scrolls ? <div className="h-[3000px]" /> : null}
        </AssistantFrame>
      </div>
      <AssistantPortal>{demo.chat}</AssistantPortal>
    </AssistantHostProvider>
  );
}
