import type { Meta, StoryObj } from '@storybook/react-vite';
import { useMemo } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import '../styles/index.css';

import { KB_RENDERERS } from './examples/kb-assistant';
import { AssistantChat } from './shell';
import type { GuestInviteOptions } from './shell';
import { scriptedTransport, type ScriptStep } from './session';
import type { ThreadApi } from './session';
import { useSession, type SessionCopy } from './session';
import type { Frame } from './wire';
import type { StoredConversation, StoredMessage } from './wire';
import { ChatHttpError, ChatNetworkError, type ChatTransport } from './wire';

/**
 * The chat's failure and edge states, each driven through the production adapter and session with a scripted transport (the real code path). The full, everything-on assistant is `Widgets/Chat/Assistant/Complete`;
 * this file holds only what that one cannot show: a refusal, a lost stream, an offline reader, a restored thread.
 */

const ITEMS = [{ n: 1, title: 'Refund policy', heading_path: ['Refund policy', 'Eligibility'] }, { n: 2, title: 'Onboarding a new client' }];
const dataRenderers = KB_RENDERERS;
const SUGGESTIONS = ['What is our refund policy?', 'How do we onboard a new client?', 'Where is the holiday calendar?'];

const copy: SessionCopy = {
  messages: {
    rejected: (e) => ({ unauthorized: 'Sign in to ask the assistant.', forbidden: 'This account can’t use this chat.', busy: 'Finish in the other tab first.', invalid: e.field === 'text' && e.detail === 'too_long' ? 'That message is too long.' : 'That message can’t be sent.', rate_limited: `Too many messages. Try again in ${e.retryAfter ?? 30} s.`, unavailable: 'The assistant is resting. Try again later.', failed: 'Something went wrong.', not_found: 'That conversation is gone.', already_given: 'Already sent.', too_large: 'That file is too large.', unsupported_type: 'That file type is not supported.', sign_in_required: 'Sign in to keep chatting.' })[e.code],
    streamError: () => 'Something went wrong. Try again.',
    failed: 'Something went wrong. Try again.',
  },
  status: { thinking: 'Thinking…', searching: 'Searching…', answering: 'Writing the answer…' },
  failedText: 'Something went wrong. Try again.',
};

const run: ScriptStep = { frame: { type: 'run', version: 1, thread_id: 't1', message_id: 'a1', client_id: 'c1', seq: 2 } satisfies Frame };
const words = (text: string): ScriptStep[] => text.split(/(?<=\s)/).map((delta) => ({ frame: { type: 'text_delta', delta }, after: 45 }));
const status = (phase: 'thinking' | 'searching' | 'answering', after = 500): ScriptStep => ({ frame: { type: 'status', phase }, after });
const done: ScriptStep = { frame: { type: 'done', finish_reason: 'stop', tokens_in: null, tokens_out: null, cost_usd: null, replayed: false } };
const TEXT = 'A client can ask for a refund within 14 days of paying [1]. Onboarding follows the checklist [2]. ';

const stored = (over: Partial<StoredMessage>): StoredMessage => ({ id: 'm1', seq: 1, role: 'user', text: '', parts: [], status: 'done', error_code: null, created_at: '2026-10-24T10:00:00Z', ...over });
const HISTORY: StoredConversation = {
  id: 'c1',
  messages: [
    stored({ id: 'm1', seq: 1, text: 'What is our refund policy?' }),
    stored({ id: 'm2', seq: 2, role: 'assistant', text: TEXT, parts: [{ kind: 'citations', data: { items: ITEMS } }] }),
  ],
};

interface HarnessProps {
  script: ScriptStep[];
  thread?: StoredConversation;
  /** What the server says when the client reconciles after a lost stream. */
  reconciled?: StoredConversation;
  loadDelay?: number;
  contact?: { href: string };
  guestInvite?: boolean | GuestInviteOptions;
  sitePages?: readonly string[];
  /** What the server still sends for an answer that was being written when the page opened (`transport.attach`). */
  rest?: ScriptStep[];
  /** What the server says at the door (`GET status/`). */
  available?: boolean;
  /** The conversation cannot be read. */
  lost?: boolean;
}

function Harness({ script, thread = { id: null, messages: [] }, reconciled, loadDelay = 300, rest, contact, guestInvite, sitePages, available = true, lost = false }: HarnessProps) {
  const transport = useMemo<ChatTransport>(
    () => ({ ...scriptedTransport(script), ...(rest ? { attach: (input) => scriptedTransport(rest).open({ text: '', clientId: '', signal: input.signal }) } : {}) }),
    [script, rest],
  );
  const api = useMemo<ThreadApi>(() => {
    let calls = 0;
    return {
      list: async () => (thread.id ? [{ id: thread.id, title: 'Earlier', last_message_at: '2026-10-24T10:00:00Z', message_count: thread.messages.length }] : []),
      create: async () => ({ id: 'new-session', title: '', last_message_at: '2026-10-24T10:00:00Z', message_count: 0 }),
      available: async () => available,
      load: () => lost ? Promise.reject(new Error('down')) : new Promise((resolve) => setTimeout(() => resolve(calls++ > 0 && reconciled ? reconciled : thread), loadDelay)),
    };
  }, [thread, reconciled, loadDelay, available, lost]);
  const session = useSession({ transport, api, getContext: () => undefined, copy, sitePages, loadRetryDelaysMs: [50] });
  if (session.thread.kind !== 'ready') return <p className="p-4 text-sm text-muted-foreground">{session.thread.kind === 'error' ? 'Could not load the conversation.' : 'Loading…'}</p>;
  return (
    <div className="mx-auto flex h-[640px] max-w-md flex-col rounded-xl border">
      <AssistantChat adapter={session.adapter} dataRenderers={dataRenderers} suggestions={SUGGESTIONS} conversation={{ id: session.thread.id, history: session.thread.history }} draftRoom={session.thread.session ?? 'new'} notice={session.notice} onRetry={session.reload} contact={contact} guestInvite={guestInvite} className="h-full min-h-0" />
    </div>
  );
}

const meta = {
  title: 'Widgets/Chat/Assistant/States',
  component: Harness,
  parameters: { layout: 'padded' },
} satisfies Meta<typeof Harness>;
export default meta;
type Story = StoryObj<typeof meta>;

/** A stored thread restored on load (no empty-state flash). */
export const RestoredThread: Story = { args: { script: [run, ...words('Sure. '), done], thread: HISTORY } };
/** Text arrives in small steps and stops partway: the stream fails after some text, which is kept. */
export const ErrorAfterPartial: Story = { args: { script: [run, status('searching'), ...words('Let me look at the refund'), { frame: { type: 'error', code: 'failed', message: 'x', retryable: true } }] } };
export const RateLimited: Story = { args: { script: [{ throw: new ChatHttpError(429, 'rate_limited', 12) }] } };
export const BusyInAnotherTab: Story = { args: { script: [{ throw: new ChatHttpError(409, 'busy') }] } };
export const SignedOut: Story = { args: { script: [{ throw: new ChatHttpError(401, 'unauthorized') }] } };
/** Signed in, and the project does not let this account write here. */
export const NoAccess: Story = { args: { script: [{ throw: new ChatHttpError(403, 'forbidden') }] } };
export const Unavailable: Story = { args: { script: [{ throw: new ChatHttpError(503, 'unavailable') }] } };
/** The day's budget is spent: the site's contact page is offered above the field, and goes when the next answer comes. */
export const UnavailableWithContact: Story = {
  tags: ['contract'],
  args: { script: [run, status('thinking'), { frame: { type: 'error', code: 'unavailable', message: 'x', retryable: false } }], contact: { href: '#contact' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: /refund policy/i }));
    await expect(await canvas.findByRole('link', { name: 'Contact us' }, { timeout: 5000 })).toHaveAttribute('href', '#contact');
  },
};
/** No money at the provider, known before anybody asks: the line stands there when the chat opens. The field stays open, and an answer takes the line away. */
export const ClosedAtTheDoor: Story = {
  tags: ['contract'],
  args: { script: [run, ...words('We are back. '), done], available: false, contact: { href: '/contact' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole('link', { name: 'Contact us' }, { timeout: 5000 })).toHaveAttribute('href', '/contact');
    await expect(canvas.getByText(/Sorry, the chat is unavailable right now/)).toBeVisible();
    await userEvent.type(canvas.getByRole('textbox'), 'Anybody there?{Enter}');
    await canvas.findByText(/We are back/, undefined, { timeout: 5000 });
    await expect(canvas.queryByRole('link', { name: 'Contact us' })).toBeNull();
  },
};
/** The same on a site without a contact page. */
export const ClosedWithoutContact: Story = { tags: ['contract'], args: { script: [run, done], available: false }, play: async ({ canvasElement }) => { await expect(await within(canvasElement).findByText(/technical reasons/, undefined, { timeout: 5000 })).toBeVisible(); } };
/** The conversation from before cannot be read: an empty chat that works, never a dead end. */
export const NotLoaded: Story = {
  tags: ['contract'],
  args: { script: [run, ...words('Sure. '), done], thread: HISTORY, lost: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText('The earlier conversation did not load.', undefined, { timeout: 5000 })).toBeVisible();
    await expect(canvas.getByRole('button', { name: 'Retry' })).toBeVisible();
    await userEvent.type(canvas.getByRole('textbox'), 'Hello{Enter}');
    await canvas.findByText(/Sure\./, undefined, { timeout: 5000 });
    await expect(canvas.queryByText('The earlier conversation did not load.')).toBeNull();
  },
};
/** The same without a contact page: only the sentence. A failure that may pass offers no page either. */
export const TemporaryFailureOffersNoContact: Story = {
  tags: ['contract'],
  args: { script: [run, { frame: { type: 'error', code: 'unavailable', message: 'x', retryable: true } }], contact: { href: '#contact' } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: /refund policy/i }));
    await canvas.findByText('Something went wrong. Try again.', undefined, { timeout: 5000 });
    await expect(canvas.queryByRole('link', { name: 'Contact us' })).toBeNull();
  },
};
const actions = (links: unknown, note?: string): ScriptStep => ({ frame: { type: 'ui_payload', kind: 'actions', data: { links, ...(note ? { note } : {}) } } });
const HELP = { href: '/en/request/7?goal=help', label: 'Ask for help with the purchase' };
/** Buttons to pages: they come when the answer is complete, under its text, though the tools ran before it; of two sets the last one stays. */
export const ActionsUnderTheAnswer: Story = {
  tags: ['contract'],
  args: { script: [run, actions([{ href: '/en/old', label: 'Old button' }]), actions([HELP, { href: '/en/cars/7', label: 'Open the car' }], 'A person answers within a day.'), ...words('The price is fair for this year. Shall we help you buy it?'), done] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: /refund policy/i }));
    await canvas.findByText(/The price is/, undefined, { timeout: 5000 });
    await expect(canvas.queryByRole('link', { name: HELP.label })).toBeNull();
    const help = await canvas.findByRole('link', { name: HELP.label }, { timeout: 8000 });
    await expect(help).toHaveAttribute('href', '/en/request/7?goal=help');
    await expect(canvas.getByRole('link', { name: 'Open the car' })).toBeVisible();
    await expect(canvas.queryByRole('link', { name: 'Old button' })).toBeNull();
    const text = canvas.getByText(/Shall we help you buy it/);
    await expect(text.compareDocumentPosition(help) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // The reader sees them without scrolling: the transcript stays at its end.
    await waitFor(() => expect(help.getBoundingClientRect().bottom).toBeLessThan(canvas.getByRole('textbox').getBoundingClientRect().top));
  },
};
/** After a reload a card stands where its tool ran, between the words before it and after it, not below them all. */
export const CardsKeepTheirPlace: Story = {
  tags: ['contract'],
  args: { script: [run, done], thread: { id: 'c1', messages: [
    stored({ id: 'm1', seq: 1, text: 'What does it cost?' }),
    stored({ id: 'm2', seq: 2, role: 'assistant', text: 'Here is the order. Delivery takes three days.', parts: [
      { kind: 'breakdown', data: { title: 'Order 1042', currency: 'USD', total: 725, lines: [{ label: 'Desk', amount: 640 }, { label: 'Delivery', amount: 85 }] }, text_offset: 18 },
      { ...{ kind: 'actions', data: { links: [HELP] } }, text_offset: 18 },
    ] }),
  ] } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const below = (a: Element, b: Element) => expect(a.getBoundingClientRect().bottom).toBeLessThanOrEqual(b.getBoundingClientRect().top);
    const card = await canvas.findByText('Order 1042');
    await below(canvas.getByText(/Here is the order/), card);
    await below(card, canvas.getByText(/Delivery takes three days/));
    await below(canvas.getByText(/Delivery takes three days/), canvas.getByRole('link', { name: HELP.label }));
  },
};
/** The same after a reload, for each answer of the thread. A link that is no address draws no button. */
export const ActionsOfAStoredThread: Story = {
  tags: ['contract'],
  args: { script: [run, done], thread: { id: 'c1', messages: [
    stored({ id: 'm1', seq: 1, text: 'Is the price fair?' }),
    stored({ id: 'm2', seq: 2, role: 'assistant', text: 'Yes.', parts: [{ kind: 'actions', data: { links: [HELP, { href: 'javascript:alert(1)', label: 'Bad' }] } }] }),
  ] } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('link', { name: HELP.label });
    await expect(canvas.queryByText('Bad')).toBeNull();
  },
};
/** The action failed and the model wrote "sent" all the same: the chat's own line stands under the answer. The host declares nothing for it. */
export const FailedActionIsSaid: Story = {
  tags: ['contract'],
  args: { script: [run, ...words('Done, your request is sent!'), { frame: { type: 'ui_payload', kind: 'not_done', data: { actions: ['Viewing request', ''], uncertain: ['Letter to the owner'] } } }, done] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: /refund policy/i }));
    await expect(await canvas.findByText('Not done: Viewing request', undefined, { timeout: 5000 })).toBeVisible();
    await expect(canvas.getByText('Not certain whether it was done: Letter to the owner')).toBeVisible();
    await expect(canvas.getByText('Done, your request is sent!')).toBeVisible();
  },
};
const talkOf = (answers: number): StoredConversation => ({
  id: 'c1',
  messages: Array.from({ length: answers }, (_, i) => i + 1).flatMap((n) => [stored({ id: `old-q${n}`, seq: n * 2 - 1, text: `Question ${n}` }), stored({ id: `old-a${n}`, seq: n * 2, role: 'assistant', text: `Answer ${n}` })]),
});
const forgetInvite = () => {
  const clear = () => window.localStorage.removeItem('cfg.chat.invite.dismissed');
  clear();
  return clear;
};
/** A guest's third answer brings the line, never before it; "Not now" puts it away, for a month in this browser. */
export const GuestIsInvitedToSignIn: Story = {
  tags: ['contract'],
  args: { script: [run, ...words('The third answer.'), done], thread: talkOf(2), guestInvite: true },
  beforeEach: forgetInvite,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByText('Answer 2');
    await expect(canvas.queryByText('Sign in to keep this conversation.')).toBeNull();
    await userEvent.type(canvas.getByRole('textbox'), 'And this?{Enter}');
    await expect(await canvas.findByText('Sign in to keep this conversation.', undefined, { timeout: 5000 })).toBeVisible();
    await expect(canvas.getByRole('button', { name: 'Sign in' })).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Not now' }));
    await expect(canvas.queryByText('Sign in to keep this conversation.')).toBeNull();
    await expect(Number(window.localStorage.getItem('cfg.chat.invite.dismissed'))).toBeGreaterThan(0);
  },
};
/** What signing in gives here, in the site's own words; a guest who comes back to a longer conversation sees it at once. */
export const GuestInviteInOwnWords: Story = {
  args: { script: [run, done], thread: talkOf(3), guestInvite: { text: 'Sign in to save cars and get price alerts.' } },
  beforeEach: forgetInvite,
};
export const Offline: Story = { args: { script: [{ throw: new ChatNetworkError() }] } };
/** The stream is cut mid-answer; the client asks the server and the stored answer replaces the partial one. */
export const InterruptedThenReconciled: Story = {
  args: {
    script: [run, ...words('A client can ask for a ref'), { throw: new Error('lost'), after: 200 }].map((s) => ('throw' in s ? { throw: new (class extends Error {})('lost') } : s)),
    reconciled: { id: 'c1', messages: [stored({ id: 'u1', seq: 1, text: 'What is our refund policy?' }), stored({ id: 'a1', seq: 2, role: 'assistant', text: TEXT, parts: [{ kind: 'citations', data: { items: ITEMS } }] })] },
  },
};

/** The page was opened again in the middle of an answer: the text goes on from where it was, and the composer offers Stop until it ends. */
export const ReloadedMidAnswer: Story = {
  args: {
    script: [run, ...words('Sure. '), done],
    thread: { id: 'c1', messages: [stored({ id: 'u1', seq: 1, text: 'What is our refund policy?' }), stored({ id: 'a1', seq: 2, role: 'assistant', text: 'A client can ask for a refund ', status: 'running' })] },
    rest: [run, ...words('within 14 days of paying, and the money comes back in five working days.'), done],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByRole('button', { name: /stop/i }, { timeout: 4000 });
    await canvas.findByText('A client can ask for a refund within 14 days of paying, and the money comes back in five working days.', {}, { timeout: 6000 });
    await waitFor(() => expect(canvas.queryByRole('button', { name: /stop/i })).toBeNull());
  },
};

/** Sends one question and waits for the failed turn's error line. */
async function askAndFail(canvasElement: HTMLElement): Promise<HTMLElement> {
  const canvas = within(canvasElement);
  await userEvent.type(await canvas.findByRole('textbox'), 'What is our refund policy?{Enter}');
  return canvas.findByRole('alert', {}, { timeout: 4000 });
}

/**
 * The error line in the LIGHT theme, under the blocking axe gate: a refusal and a stream that fails after some text. The line sits on
 * the failed turn's destructive tint, where plain `--destructive` text fell under 4.5:1 (axe `color-contrast`, serious). The ink is
 * `--chat-error` (see `styles/surface.css`); the presets below are the light themes whose `--destructive` is lightest.
 */
export const LightThemeRefusal: Story = {
  args: { script: [{ throw: new ChatHttpError(400, 'invalid') }] },
  globals: { theme: 'light' },
  parameters: { a11y: { test: 'error' } },
  play: async ({ canvasElement }) => {
    await expect(await askAndFail(canvasElement)).toBeVisible();
  },
};
export const LightThemeStreamError: Story = {
  args: { script: [run, ...words('Let me look at the refund'), { frame: { type: 'error', code: 'failed', message: 'x', retryable: true } }] },
  globals: { theme: 'light' },
  parameters: { a11y: { test: 'error' } },
  play: async ({ canvasElement }) => {
    await expect(await askAndFail(canvasElement)).toBeVisible();
  },
};
export const LightThemeRefusalIos: Story = { ...LightThemeRefusal, globals: { theme: 'light', preset: 'ios' } };
export const LightThemeRefusalWindows: Story = { ...LightThemeRefusal, globals: { theme: 'light', preset: 'windows' } };
export const LightThemeRefusalMacos: Story = { ...LightThemeRefusal, globals: { theme: 'light', preset: 'macos' } };
/** The same ink in the dark theme: mixed toward a light `--foreground`, it lightens instead. */
export const DarkThemeRefusal: Story = { ...LightThemeRefusal, globals: { theme: 'dark' } };

/** The host lists its pages: a link to one of them is a link, an invented path is only its words, another site is as before. */
export const LinksOnlyToPagesOfTheSite: Story = {
  args: { sitePages: ['/pricing', '/catalog/*'], script: [run, ...words('See [our prices](/en/pricing), [the Meriva](/en/catalog/opel-meriva) or [special offers](/en/offers), and [the maker](https://example.com/opel).'), done] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(await canvas.findByRole('textbox'), 'Where do I look?{Enter}');
    await expect(await canvas.findByRole('link', { name: 'the maker' }, { timeout: 6000 })).toBeVisible();
    await expect(canvas.getByRole('link', { name: 'our prices' })).toHaveAttribute('href', '/en/pricing');
    await expect(canvas.getByRole('link', { name: 'the Meriva' })).toBeVisible();
    await expect(canvas.getByText('special offers')).toBeVisible();
    await expect(canvas.queryByRole('link', { name: 'special offers' })).toBeNull();
  },
};
