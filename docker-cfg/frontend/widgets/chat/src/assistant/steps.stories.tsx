import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import '../styles/index.css';

import { StepRoom, StepWall, type StepState } from './stories/step-room';
import { answered, DONE, live, model, REST, RUN, standing, stored, usage, words, type Work } from './stories/step-script';

/**
 * The line that shows what the agent does and where it goes, in a visitor's chat with every default. Each frame is what a server sends (`trace_step`), through the
 * shipped decoder, adapter, store and renderers. `Whole turn` plays in real time; the walls hold every state at once, at the widths of a panel and of a small phone.
 */

const site = (name: string, over: Work = {}): Work => ({ role: 'read', place: { kind: 'site', name }, ms: 2000, ...over });
const search: Work = { role: 'retriever', place: { kind: 'search' }, ms: 1300 };
const THREE = [search, site('example.com'), site('docs.example.org', { ms: 2600 }), site('blog.example.net', { ms: 1100 })];
const REFUSED = site('shop.example', { refused: true, ms: 900 });
const TEXT = 'The delivery takes three days. Orders placed before noon leave the same day.';
const LONG = 'support.eu-west.customers.example.org';

const STATES: readonly StepState[] = [
  { caption: 'Waiting', script: [RUN, model(1, 0), REST] },
  { caption: 'Searching', script: standing([search]) },
  { caption: 'A site', script: standing([search, site('example.com')]) },
  { caption: 'Several sites', script: standing([...THREE.slice(1), site('help.example.com')]) },
  { caption: 'A long name', script: standing([site('example.com'), site(LONG)]) },
  { caption: 'A document', script: standing([{ role: 'retriever', place: { kind: 'document', name: 'Delivery and returns, 2026 edition' } }]) },
  { caption: 'A record', script: standing([{ role: 'read', place: { kind: 'record', name: 'Order 1042' } }]) },
  { caption: 'A letter', script: standing([{ role: 'propose', place: { kind: 'letter', name: 'the offer for Ann' } }]) },
  { caption: 'A tool nobody described', script: standing([{}]) },
  { caption: 'Answered', answer: answered(THREE, TEXT) },
  { caption: 'Read in part', answer: answered([site('example.com', { place: { kind: 'site', name: 'example.com', partial: true } })], TEXT) },
  { caption: 'One did not open', answer: answered([site('example.com'), REFUSED], TEXT) },
  { caption: 'Nothing opened', answer: answered([REFUSED], TEXT) },
  { caption: 'Stopped', answer: answered([search, site('example.com', { status: 'cancelled' })], '', { status: 'cancelled' }) },
  { caption: 'The answer failed', answer: answered([site('example.com')], '', { status: 'error', error_code: 'failed' }) },
  { caption: 'No tool used', answer: stored({ text: TEXT }) },
  { caption: 'Opened', answer: answered([...THREE, REFUSED], TEXT), steps: { defaultOpen: true }, height: 430 },
  { caption: 'A change failed', answer: answered([site('example.com'), { role: 'write', place: { kind: 'letter', name: 'the offer for Ann' }, status: 'error' }], 'I could not prepare the offer.'), height: 430 },
];

const meta = {
  title: 'Widgets/Chat/Assistant/Steps',
  component: StepRoom,
  parameters: { layout: 'padded', a11y: { test: 'error' } },
} satisfies Meta<typeof StepRoom>;
export default meta;
type Story = StoryObj<typeof meta>;

/** What the eye sees of the line: without what is only spoken, and without spaces (the gaps are the layout's). */
const lineOf = (root: HTMLElement): string => {
  const line = root.querySelector('.chat-line')?.cloneNode(true) as HTMLElement | undefined;
  for (const spoken of line?.querySelectorAll('.sr-only') ?? []) spoken.remove();
  return (line?.textContent ?? '').replace(/\s/g, '');
};
/** The line says this, maybe with the seconds that come after five. */
const lineIs = (root: HTMLElement, text: string, timeout = 6000) =>
  waitFor(() => expect(lineOf(root).replace(/(?<=Thinking|…)\d+s$/, '')).toBe(text.replace(/\s/g, '')), { timeout });

const TURN = [
  RUN,
  model(1, 0),
  ...live(2, { ...search, ms: 1500 }, 700, 700),
  ...live(3, site('example.com', { ms: 1900 }), 2300),
  ...live(4, site('docs.example.org', { ms: 1700 }), 4300),
  ...live(5, site('shop.example', { refused: true, ms: 1000 }), 6100),
  model(6, 7200, 900),
  ...words(`${TEXT} The shop itself did not open, so its prices are not checked here.`),
  usage(7, 11_000),
  DONE,
];

/** One turn in real time: a search, a site, a second one, one that does not open, the answer. The line changes in its place and folds when the words begin. */
export const WholeTurn: Story = {
  tags: ['contract'],
  args: { script: TURN, height: 420, composer: true },
  play: async ({ canvasElement }) => {
    await lineIs(canvasElement, 'Thinking');
    await lineIs(canvasElement, 'Searching…');
    await lineIs(canvasElement, 'Reading example.com…');
    await lineIs(canvasElement, 'Reading docs.example.org +1…');
    await lineIs(canvasElement, 'Reading shop.example +2…');
    await lineIs(canvasElement, 'Read example.com +1 · 7s not read: shop.example');
    // The usage line that closes the turn opens no second block under the answer.
    await waitFor(() => expect(within(canvasElement).queryByRole('button', { name: /stop/i })).toBeNull(), { timeout: 6000 });
    await lineIs(canvasElement, 'Read example.com +1 · 7s not read: shop.example');
    await expect(canvasElement.querySelectorAll('.chat-run')).toHaveLength(1);
  },
};

/** The answer's first line does not move when the line folds, and "Thinking" gives its place to the first step to the pixel. */
export const NothingJumps: Story = {
  tags: ['contract'],
  args: { script: [{ ...RUN, after: 500 }, model(1, 0), ...live(2, site('example.com', { ms: 900 }), 500, 500), model(3, 1500, 400), ...words(TEXT, 60), usage(4, 4000), DONE], height: 300 },
  play: async ({ canvasElement }) => {
    const tops = { line: new Set<number>(), icon: new Set<number>(), height: new Set<number>(), answer: new Set<number>() };
    let on = true;
    const watch = () => {
      const lines = [...canvasElement.querySelectorAll('.chat-line')];
      for (const line of lines) {
        tops.line.add(Math.round(line.getBoundingClientRect().top));
        tops.height.add(Math.round(line.getBoundingClientRect().height));
        tops.icon.add(Math.round(line.querySelector('.chat-run-line, .chat-line-icon + span')?.getBoundingClientRect().left ?? 0));
      }
      const answer = [...canvasElement.querySelectorAll('.is-assistant p')].find((p) => p.textContent?.startsWith('The'));
      if (answer) tops.answer.add(Math.round(answer.getBoundingClientRect().top));
      if (on) requestAnimationFrame(watch);
    };
    watch();
    await within(canvasElement).findByText(/leave the same day/, undefined, { timeout: 8000 });
    on = false;
    await expect([...tops.line]).toHaveLength(1);
    await expect([...tops.icon]).toHaveLength(1);
    await expect([...tops.height]).toHaveLength(1);
    await expect([...tops.answer]).toHaveLength(1);
  },
};

/** A press opens the list: each step in its order, the one that did not open among them, and nothing that only a developer reads. */
export const OpensIntoTheList: Story = {
  tags: ['contract'],
  args: { answer: answered([...THREE, REFUSED], TEXT), height: 340 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const line = await canvas.findByRole('button', { name: /^Read example\.com[\s\S]*and 2 more[\s\S]*9s[\s\S]*not read:[\s\S]*shop\.example[\s\S]*Show steps$/ });
    await expect(line).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(line);
    await canvas.findAllByRole('listitem');
    // The list names what was not read; the head no longer says it a second time.
    await lineIs(canvasElement, 'Read example.com +2 · 9s');
    const rows = canvas.getAllByRole('listitem').map((row) => (row as HTMLElement).innerText.replace(/\s+/g, ' ').trim());
    await expect(rows).toEqual(['Searched 1s', 'Read example.com 2s', 'Read docs.example.org 3s', 'Read blog.example.net 1s', 'Not read: shop.example']);
    await expect(canvas.queryByRole('button', { name: 'Copy trace' })).toBeNull();
  },
};

/** The page did not open and the answer sounds sure all the same: the chat says it, in the line and under the answer. */
export const NothingOpened: Story = {
  tags: ['contract'],
  args: { answer: answered([REFUSED], TEXT) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole('note')).toHaveTextContent('This answer was written without opening shop.example.');
    await lineIs(canvasElement, 'Not read: shop.example · 1s');
    await expect(canvasElement.querySelector('[aria-expanded="true"]')).toBeNull();
  },
};

/** The server lost the end of a step, and the answer came all the same: nobody stopped anything, and the line claims nothing of that step. */
export const LostEndOfAStep: Story = {
  tags: ['contract'],
  args: { answer: answered([site('example.com'), site('docs.example.org', { status: 'running' })], TEXT) },
  play: async ({ canvasElement }) => lineIs(canvasElement, 'Read example.com · 2s'),
};

/** Stop while a site is being read. */
export const StoppedByThePerson: Story = {
  tags: ['contract'],
  args: { script: standing([site('example.com')]), composer: true, height: 340 },
  play: async ({ canvasElement }) => {
    await lineIs(canvasElement, 'Reading example.com…');
    await userEvent.click(within(canvasElement).getByRole('button', { name: /stop/i }));
    await lineIs(canvasElement, 'Stopped · example.com');
  },
};

/** A host with its own tool cards keeps them, unless it asks for the line. */
export const OwnToolCards: Story = {
  tags: ['contract'],
  args: { answer: answered([{ ...site('example.com'), name: 'open_page' }], TEXT), renderers: { tool: ({ part }) => (part.type === 'tool' ? <p>My card: {part.toolName}</p> : null) } },
  play: async ({ canvasElement }) => {
    await expect(await within(canvasElement).findByText('My card: open_page')).toBeVisible();
    await expect(canvasElement.querySelector('.chat-run')).toBeNull();
  },
};

/** The host's own words for its tool, ahead of everything the server says. */
export const OwnWords: Story = { args: { script: standing([{ name: 'find_order', label: 'Find order' }]), steps: { labels: { find_order: 'Looking up your order' } } } };

type Wall = Omit<Story, 'args'>;
/** Waits until the live states stand, and for the seconds that come after five. */
const wall = (over: Parameters<typeof StepRoom>[0] = {}): Wall => ({
  render: () => <StepWall states={STATES} {...over} />,
  play: async ({ canvasElement }) => {
    const state = (caption: string) => canvasElement.querySelector<HTMLElement>(`[data-state="${caption}"]`)!;
    await lineIs(state('Waiting'), 'Thinking');
    await lineIs(state('Several sites'), 'Reading help.example.com +3…');
    await lineIs(state('A letter'), 'Preparing the offer for Ann…');
    await lineIs(state('A tool nobody described'), 'Working…');
    await waitFor(() => expect(lineOf(state('A site'))).toMatch(/^Readingexample\.com…\d+s$/), { timeout: 9000 });
    await expect(state('No tool used').querySelector('.chat-run')).toBeNull();
    for (const box of canvasElement.querySelectorAll('[role="log"]')) await expect(box.scrollWidth).toBeLessThanOrEqual(box.clientWidth);
    // A long host gives up its beginning: its end stays inside the room.
    const host = state('A long name').querySelector('.chat-run-host')!;
    const [name, room] = [host.querySelector('bdi')!.getBoundingClientRect(), host.getBoundingClientRect()];
    await expect(Math.abs(name.right - room.right)).toBeLessThan(1.5);
  },
});

export const EveryState: Story = { ...wall(), globals: { theme: 'light' } };
export const EveryStateDark: Story = { ...wall(), globals: { theme: 'dark' } };
export const EveryStateOnAPhone: Story = { ...wall({ width: 320 }), globals: { theme: 'light' } };
export const EveryStateOnAPhoneDark: Story = { ...wall({ width: 320 }), globals: { theme: 'dark' } };
/** A page that runs right to left. Its words are English (no such language is among ours): each sentence and each host keeps its own order. */
export const EveryStateRightToLeft: Story = { ...wall({ dir: 'rtl' }), globals: { theme: 'light' } };

const LANGUAGES = ['de', 'fr', 'ru', 'ja', 'tr', 'pl'];
/** The words of other languages, where the object stands first or the sentence is long. */
export const OtherLanguages: Story = {
  render: () => (
    <div className="flex flex-col gap-6">
      {LANGUAGES.map((locale) => (
        <StepWall key={locale} width={320} height={240} locale={locale} question={locale} states={[
          { caption: `${locale}: live`, script: standing([site('example.com'), site('docs.example.org')]) },
          { caption: `${locale}: one did not open`, answer: answered([site('example.com'), REFUSED], TEXT) },
          { caption: `${locale}: nothing opened`, answer: answered([REFUSED], TEXT) },
        ]} />
      ))}
    </div>
  ),
};
