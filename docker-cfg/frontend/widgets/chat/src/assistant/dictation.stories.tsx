import type { Meta, StoryObj } from '@storybook/react-vite';
import { useMemo } from 'react';
import { expect, fireEvent, userEvent, waitFor, within } from 'storybook/test';

import '../styles/index.css';

import type { DictationAnswer } from '../chat/core';
import { mockMicrophone, mockServerDictation } from '../chat/testing';
import { scriptedTransport, useSession } from './session';
import { AssistantChat } from './shell';
import type { ChatTransport } from './wire';

/**
 * Dictation that finds the language by itself. The microphone and the server are stand-ins (`mockMicrophone`, `mockServerDictation`), so no story asks for
 * permission; everything between them is the production code. The server hears a person until the same language is confirmed three times, then the browser listens.
 */
const KEY = 'cfg.chat.speech_language';
const RU: DictationAnswer = { ok: true, text: 'Сколько стоит доставка в Казань?', language: 'ru', sure: true };
const UK: DictationAnswer = { ok: true, text: 'Скільки коштує доставка в Казань?', language: 'uk', sure: true };

interface HarnessProps {
  answers: DictationAnswer[];
  /** How long the server takes. */
  delayMs?: number;
  width?: number;
  dir?: 'ltr' | 'rtl';
  /** The host stores files, so there is an attach button. */
  files?: boolean;
}

const upload = async (file: File) => ({ url: URL.createObjectURL(file) });

function Harness({ answers, delayMs = 400, width = 448, dir = 'ltr', files = false }: HarnessProps) {
  const transport = useMemo<ChatTransport>(() => ({ ...scriptedTransport([]), dictation: mockServerDictation(answers, { delayMs }) }), [answers, delayMs]);
  const session = useSession({ transport, getContext: () => undefined });
  if (session.thread.kind !== 'ready') return null;
  return (
    <div dir={dir} style={{ width }} className="mx-auto flex h-[560px] max-w-full flex-col rounded-xl border">
      <AssistantChat adapter={session.adapter} conversation={{ id: session.thread.id, history: session.thread.history }} sounds={false} attachments={files ? { upload } : undefined} className="h-full min-h-0" />
    </div>
  );
}

/** Before the chat mounts: the stand-in microphone, and what this browser remembers. */
const start = (kept?: string) => () => {
  if (kept) window.localStorage.setItem(KEY, kept);
  else window.localStorage.removeItem(KEY);
  window.sessionStorage.clear();
  const mic = mockMicrophone();
  return () => {
    mic.restore();
    window.localStorage.removeItem(KEY);
  };
};

const meta = {
  title: 'Widgets/Chat/Assistant/Dictation',
  component: Harness,
  parameters: { layout: 'padded' },
  args: { answers: [RU] },
  beforeEach: start(),
} satisfies Meta<typeof Harness>;
export default meta;
type Story = StoryObj<typeof meta>;

/** What can be reached in the composer's row, in order. */
const controls = (canvasElement: HTMLElement) =>
  [...canvasElement.querySelectorAll<HTMLElement>('.composer-box button')].filter((node) => node.getClientRects().length > 0).map((node) => node.getAttribute('aria-label') ?? node.textContent);
const main = (canvasElement: HTMLElement) => [...canvasElement.querySelectorAll<HTMLElement>('.composer-main')].find((node) => node.getClientRects().length > 0)!;
/** The main button's place and the composer's height: neither may move. */
const place = (canvasElement: HTMLElement) => {
  const { left, top, width, height } = main(canvasElement).getBoundingClientRect();
  return { left, top, width, height, box: canvasElement.querySelector('.composer-box')!.getBoundingClientRect().height };
};
const fits = async (canvasElement: HTMLElement) => {
  const frame = canvasElement.querySelector('.assistant-chat')!;
  await expect(frame.scrollWidth).toBeLessThanOrEqual(frame.clientWidth);
};

async function dictate(canvasElement: HTMLElement, done = true) {
  const canvas = within(canvasElement);
  await userEvent.click(await canvas.findByRole('button', { name: 'Dictate' }));
  const button = await canvas.findByRole('button', { name: 'Done' });
  await waitFor(() => expect(button).not.toHaveAttribute('aria-disabled'));
  if (done) await userEvent.click(button);
  return canvas;
}
const written = (canvasElement: HTMLElement, language = 'Русский') => within(canvasElement).findByRole('button', { name: `Dictation language: ${language}` }, { timeout: 4000 });
const textOf = (answer: DictationAnswer) => (answer.ok ? answer.text : '');

export const Idle: Story = {
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByRole('button', { name: 'Dictate' });
    await expect(controls(canvasElement)).toEqual(['Dictation language', 'Dictate', 'Send']);
  },
};
/** The server is to hear this one: Cancel, the level and the time, and Done where Send stood. */
export const Recording: Story = {
  tags: ['contract'],
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByRole('button', { name: 'Dictate' });
    const before = place(canvasElement);
    const canvas = await dictate(canvasElement, false);
    await expect(controls(canvasElement)).toEqual(['Cancel', 'Done']);
    await expect(canvas.getByRole('timer')).toHaveTextContent('/ 1:00');
    await expect(place(canvasElement)).toEqual(before);
    await expect(main(canvasElement)).toHaveFocus();
  },
};
/** With an attach button: off while listening, and gone where the row is narrow. */
export const RecordingWithFiles: Story = { args: { files: true, width: 560 }, play: async ({ canvasElement }) => { await dictate(canvasElement, false); await expect(controls(canvasElement)).toHaveLength(3); } };
/** A known language: the browser listens, words appear as they are said, in the same row. Cancel takes them back. */
export const LiveWords: Story = {
  tags: ['contract'],
  beforeEach: () => {
    const restore = start('ru-RU-x-found-3')();
    const before = Object.getOwnPropertyDescriptor(window, 'webkitSpeechRecognition');
    const plain = Object.getOwnPropertyDescriptor(window, 'SpeechRecognition');
    class Scripted {
      onresult: ((event: unknown) => void) | null = null;
      timer = 0;
      start() { this.timer = window.setTimeout(() => this.onresult?.({ results: [[{ transcript: 'Сколько стоит' }]] }), 100); }
      stop() { /* what was said is there already */ }
      abort() { window.clearTimeout(this.timer); }
    }
    Object.defineProperty(window, 'webkitSpeechRecognition', { configurable: true, value: Scripted });
    Object.defineProperty(window, 'SpeechRecognition', { configurable: true, value: undefined });
    return () => {
      if (before) Object.defineProperty(window, 'webkitSpeechRecognition', before);
      else Reflect.deleteProperty(window, 'webkitSpeechRecognition');
      if (plain) Object.defineProperty(window, 'SpeechRecognition', plain);
      else Reflect.deleteProperty(window, 'SpeechRecognition');
      restore();
    };
  },
  play: async ({ canvasElement }) => {
    const canvas = await dictate(canvasElement, false);
    await waitFor(() => expect(canvas.getByRole('textbox')).toHaveValue('Сколько стоит'));
    await expect(controls(canvasElement)).toEqual(['Cancel', 'Done']);
    await userEvent.click(canvas.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(canvas.getByRole('textbox')).toHaveValue(''));
    await dictate(canvasElement, false);
    await waitFor(() => expect(canvas.getByRole('textbox')).toHaveValue('Сколько стоит'));
  },
};
/** The server is writing it down: the main button waits in its place. */
export const WritingDown: Story = {
  args: { delayMs: 600_000 },
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByRole('button', { name: 'Dictate' });
    const before = place(canvasElement);
    await dictate(canvasElement);
    await waitFor(() => expect(controls(canvasElement)).toEqual(['Cancel', 'Writing it down…']));
    await expect(place(canvasElement)).toEqual(before);
  },
};
/** The text is in the field and the language on the button. A second tap of a double tap sends nothing. */
export const Written: Story = {
  tags: ['contract'],
  play: async ({ canvasElement }) => {
    const canvas = await dictate(canvasElement);
    const send = await canvas.findByRole('button', { name: 'Send' }, { timeout: 4000 });
    fireEvent.click(send);
    await expect(canvas.getByRole('textbox')).toHaveValue(textOf(RU));
    await expect(await written(canvasElement)).toBeVisible();
  },
};
/** Another language: the recording is written down again in it. */
export const WrongLanguage: Story = {
  tags: ['contract'],
  args: { answers: [RU, UK] },
  play: async ({ canvasElement }) => {
    const canvas = await dictate(canvasElement);
    await userEvent.click(await written(canvasElement));
    await expect(canvas.getByRole('button', { name: 'Find the language again' })).toBeVisible();
    await userEvent.click(canvas.getByRole('option', { name: /Українська/ }));
    await waitFor(() => expect(canvas.getByRole('textbox')).toHaveValue(textOf(UK)), { timeout: 4000 });
  },
};
/** The menu behind the language button, left open. */
export const WrongLanguageOpen: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await dictate(canvasElement);
    await userEvent.click(await written(canvasElement));
    await expect(canvas.getByRole('dialog', { name: 'Dictation language' })).toBeVisible();
  },
};
/** Two texts in a row were thrown away: the language button is lit. */
export const TwoThrownAway: Story = {
  play: async ({ canvasElement }) => {
    for (let n = 0; n < 2; n += 1) {
      const canvas = await dictate(canvasElement);
      await written(canvasElement);
      await userEvent.clear(canvas.getByRole('textbox'));
    }
    await expect(await written(canvasElement)).toHaveAttribute('data-attention');
  },
};
/** Only a failure has a line above the field. The recording is kept, and Retry sends it again. */
export const FailedWithRetry: Story = {
  tags: ['contract'],
  args: { answers: [{ ok: false, why: 'network' }, RU] },
  play: async ({ canvasElement }) => {
    const canvas = await dictate(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: 'Retry' }, { timeout: 4000 }));
    await waitFor(() => expect(canvas.getByRole('textbox')).toHaveValue(textOf(RU)), { timeout: 4000 });
  },
};
/** The same line, left standing. */
export const Failed: Story = {
  args: { answers: [{ ok: false, why: 'network' }] },
  play: async ({ canvasElement }) => {
    const canvas = await dictate(canvasElement);
    await expect(await canvas.findByRole('button', { name: 'Retry' }, { timeout: 4000 })).toBeVisible();
    await expect(controls(canvasElement)).toEqual(['Dictation language', 'Dictate', 'Send']);
  },
};

async function openMenu(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await userEvent.click(await canvas.findByRole('button', { name: 'Dictation language' }));
  return within(canvas.getByRole('dialog', { name: 'Dictation language' }));
}
/** Two confirmations of three: the menu says "Auto". */
export const MenuWhileCounting: Story = {
  beforeEach: start('ru-RU-x-found-2'),
  play: async ({ canvasElement }) => {
    const menu = await openMenu(canvasElement);
    await userEvent.click(menu.getByRole('button', { name: /Auto$/ }));
    await expect(menu.getByRole('option', { name: 'Auto' })).toHaveAttribute('aria-selected', 'true');
  },
};
/** Confirmed: "Auto" with the language. */
export const MenuWithLanguageFound: Story = {
  tags: ['contract'],
  beforeEach: start('ru-RU-x-found-3'),
  play: async ({ canvasElement }) => {
    const menu = await openMenu(canvasElement);
    await expect(menu.getByText('Auto: Русский')).toBeVisible();
  },
};

/** The narrowest phone, with every control the assistant has: nothing is wider than the screen, in no state. */
export const PhoneRecording: Story = {
  tags: ['contract'],
  args: { width: 320, files: true },
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByRole('button', { name: 'Dictate' });
    const before = place(canvasElement);
    await dictate(canvasElement, false);
    await fits(canvasElement);
    await expect(controls(canvasElement)).toEqual(['Cancel', 'Done']);
    await expect(place(canvasElement)).toEqual(before);
  },
};
export const PhoneWriting: Story = { ...WritingDown, args: { ...WritingDown.args, width: 320, files: true } };
export const PhoneWritten: Story = {
  tags: ['contract'],
  args: { width: 320, files: true },
  play: async ({ canvasElement }) => {
    await dictate(canvasElement);
    await written(canvasElement);
    await fits(canvasElement);
  },
};
export const PhoneFailed: Story = { ...Failed, args: { ...Failed.args, width: 320 } };
export const PhoneLiveWords: Story = { ...LiveWords, tags: [], args: { width: 320 } };
/** Right to left. */
export const RightToLeft: Story = { ...PhoneRecording, args: { width: 320, dir: 'rtl', files: true } };
export const RightToLeftWritten: Story = { ...PhoneWritten, tags: [], args: { width: 320, dir: 'rtl' } };
