import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import { Button } from '@djangocfg/ui-core/components';

import '../../../styles/index.css';

import { AssistantFrame } from './assistant-frame';
import { AssistantHostProvider } from './host';
import { createAssistantUi } from './panel-state';

function Page({ ui, onReload }: { ui: ReturnType<typeof createAssistantUi>; onReload?: () => void }) {
  const { open, width, setOpen, setWidth } = ui.useUi();
  ui.useRestore();
  return (
    <AssistantHostProvider>
      <AssistantFrame
        docked={open}
        width={width}
        {...ui.limits}
        onWidthChange={setWidth}
        onClose={ui.close}
        onOpenChange={setOpen}
        labels={{ title: 'Order assistant' }}
        content={<p className="p-4 text-sm">The chat</p>}
      >
        <main className="flex min-h-dvh flex-col items-start gap-3 p-6">
          <h1 className="text-2xl font-semibold">Order 1042</h1>
          <Button onClick={() => setOpen(!open)}>{open ? 'Close the assistant' : 'Open the assistant'}</Button>
          {onReload ? <Button variant="outline" onClick={onReload}>Load the page again</Button> : null}
        </main>
      </AssistantFrame>
    </AssistantHostProvider>
  );
}

const live = createAssistantUi({ name: 'story_live' });
function RememberedPanel() {
  return <Page ui={live} />;
}

/**
 * `createAssistantUi()` with no `storage`: the panel is still open after a reload of the page (try the browser's own reload), closed in a new tab, and keeps its width.
 * A phone's full-screen sheet starts closed.
 */
const meta = {
  title: 'Widgets/Chat/Assistant/Remembered panel',
  component: RememberedPanel,
  parameters: { layout: 'fullscreen', a11y: { test: 'error' } },
} satisfies Meta<typeof RememberedPanel>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Open it and reload the browser. */
export const ReloadMe: Story = { parameters: { djangocfg: { storage: 'preserve' } } };

/** Every "load" is a new store that knows only what the browser kept, as after a reload. */
function Reloads() {
  const [page, setPage] = useState(() => ({ id: 0, ui: createAssistantUi({ name: 'story_reload', restoreFrom: 0 }) }));
  return <Page key={page.id} ui={page.ui} onReload={() => setPage({ id: page.id + 1, ui: createAssistantUi({ name: 'story_reload', restoreFrom: 0 }) })} />;
}
export const OpenAfterAReload: Story = {
  render: () => <Reloads />,
  beforeEach: () => {
    sessionStorage.removeItem('cfg.chat.story_reload.open');
  },
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(page.getByRole('button', { name: 'Open the assistant' }));
    await waitFor(() => expect(body.getByText('The chat')).toBeVisible());
    await userEvent.click(page.getByRole('button', { name: 'Load the page again' }));
    await waitFor(() => expect(body.getByText('The chat')).toBeVisible());
    await userEvent.click(page.getByRole('button', { name: 'Close the assistant' }));
    await userEvent.click(page.getByRole('button', { name: 'Load the page again' }));
    await expect(page.getByRole('button', { name: 'Open the assistant' })).toBeVisible();
  },
};
