import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { useEffect, useState } from 'react';

import '../../../styles/index.css';

import { clearAskedSubject, takePendingAsk } from '../../../chat/core';
import { useDemoAssistant } from '../../examples/demo/demo-assistant';
import { AssistantFrame } from '../panel/assistant-frame';
import { AssistantHostProvider, AssistantPortal } from '../panel/host';
import { AskAssistantButton } from './ask-button';

const CARS = [
  { id: 'meriva', name: 'Opel Meriva 2003', price: '2,400 EUR' },
  { id: 'octavia', name: 'Skoda Octavia 2016', price: '9,900 EUR' },
  { id: 'yaris', name: 'Toyota Yaris 2019', price: '11,200 EUR' },
];

interface Args {
  /** The question of the button. Absent: the chat opens on the car and the person writes. */
  prompt?: string;
  send?: boolean;
  width: 'wide' | 'phone';
}

function Catalogue({ prompt, send, width }: Args) {
  const demo = useDemoAssistant({ simple: true });
  const [open, setOpen] = useState(false);
  const [column, setColumn] = useState(400);
  useEffect(() => () => { clearAskedSubject(); takePendingAsk(); }, []);
  if (demo === null) return null;
  const phone = width === 'phone';
  return (
    <AssistantHostProvider>
      <div style={{ width: phone ? 390 : 1280 }}>
        <AssistantFrame docked={open} dockFrom={phone ? Number.MAX_SAFE_INTEGER : 0} tablet="sheet" fill className="h-[720px]" width={column} minWidth={320} maxWidth={560} defaultWidth={400}
          onWidthChange={setColumn} onClose={() => setOpen(false)} onOpenChange={setOpen} labels={{ title: 'Assistant' }} actions={demo.header}>
          <main className="min-h-0 flex-1 overflow-y-auto bg-background p-6 text-foreground">
            <h1 className="text-2xl font-semibold">Cars for sale</h1>
            <ul className={`mt-6 grid gap-4 ${phone ? '' : 'grid-cols-2'}`}>
              {CARS.map((car) => (
                <li key={car.id} className="flex flex-col gap-3 rounded-lg border p-4">
                  <div><h2 className="text-base font-medium">{car.name}</h2><p className="text-sm text-muted-foreground">{car.price}</p></div>
                  <AskAssistantButton className="self-start" subject={{ kind: 'vehicle', label: car.name, context: { car: car.id } }} {...(prompt === undefined ? {} : { prompt })} {...(send === undefined ? {} : { send })} />
                </li>
              ))}
            </ul>
          </main>
        </AssistantFrame>
      </div>
      <AssistantPortal>{demo.chat}</AssistantPortal>
    </AssistantHostProvider>
  );
}

/**
 * "Ask about this" on a card or a product page. It opens the assistant (the frame's `onOpenChange`), shows the thing above the
 * field and sends it with every turn, until the person presses ×, asks about something else or goes to another page.
 */
const meta = {
  title: 'Widgets/Chat/Ask about this',
  component: Catalogue,
  parameters: { layout: 'fullscreen' },
  args: { width: 'wide' },
} satisfies Meta<typeof Catalogue>;

export default meta;
type Story = StoryObj<typeof meta>;

const page = (canvasElement: HTMLElement) => within(canvasElement.ownerDocument.body);
const ask = async (canvasElement: HTMLElement, car: string) => userEvent.click(await within(canvasElement).findByRole('button', { name: `Ask about this: ${car}` }));
const field = async (canvasElement: HTMLElement) => (await page(canvasElement).findByRole('textbox')) as HTMLTextAreaElement;
const words = (node: HTMLElement) => (node as HTMLTextAreaElement).value ?? node.textContent ?? '';

/** The chat opens on the car, the person writes. Another car takes its place; × ends it. */
export const OpensOnTheCar: Story = {
  tags: ['contract'],
  play: async ({ canvasElement }) => {
    await ask(canvasElement, 'Opel Meriva 2003');
    await field(canvasElement);
    const chip = () => canvasElement.ownerDocument.querySelector('.assistant-page-chip');
    await waitFor(() => expect(chip()).toHaveTextContent('Opel Meriva 2003'));
    await ask(canvasElement, 'Toyota Yaris 2019');
    await waitFor(() => expect(chip()).toHaveTextContent('Toyota Yaris 2019'));
    await userEvent.click(page(canvasElement).getByRole('button', { name: 'Stop asking about this' }));
    await waitFor(() => expect(canvasElement.ownerDocument.body).not.toHaveTextContent(/Ask about this: Toyota Yaris 2019/));
  },
};

/** A question of the host's, sent at once. What the person had written and not sent is still in the field afterwards. */
export const SendsAQuestion: Story = {
  tags: ['contract'],
  args: { prompt: 'Is this car still available?' },
  play: async ({ canvasElement }) => {
    await ask(canvasElement, 'Skoda Octavia 2016');
    await waitFor(() => expect(page(canvasElement).getByText('Is this car still available?')).toBeVisible(), { timeout: 5000 });
    await waitFor(async () => expect(words(await field(canvasElement))).toBe(''));
    await userEvent.type(await field(canvasElement), 'Not finished');
    await ask(canvasElement, 'Toyota Yaris 2019');
    await waitFor(() => expect(page(canvasElement).getAllByText('Is this car still available?')).toHaveLength(2), { timeout: 15_000 });
    await waitFor(async () => expect(words(await field(canvasElement))).toBe('Not finished'));
  },
};

/** A question only offered: it stands in the field, and never replaces the person's own words. */
export const OffersAQuestion: Story = {
  tags: ['contract'],
  args: { prompt: 'What does delivery cost?', send: false },
  play: async ({ canvasElement }) => {
    await ask(canvasElement, 'Opel Meriva 2003');
    await waitFor(async () => expect(words(await field(canvasElement))).toBe('What does delivery cost?'));
    const box = await field(canvasElement);
    await userEvent.clear(box);
    await userEvent.type(box, 'My own words');
    await ask(canvasElement, 'Toyota Yaris 2019');
    await waitFor(() => expect(canvasElement.ownerDocument.querySelector('.assistant-page-chip')).toHaveTextContent('Toyota Yaris 2019'));
    await expect(words(await field(canvasElement))).toBe('My own words');
  },
};

/** On a phone the sheet opens over the page, the car above the field. */
export const Phone: Story = {
  args: { width: 'phone' },
  parameters: { viewport: { defaultViewport: 'mobile1' } },
  play: async ({ canvasElement }) => {
    await ask(canvasElement, 'Opel Meriva 2003');
    await waitFor(() => expect(canvasElement.ownerDocument.querySelector('.assistant-page-chip')).toHaveTextContent('Opel Meriva 2003'));
  },
};
