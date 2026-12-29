// @vitest-environment jsdom
import { act, createElement, type ComponentProps } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { attachServerDictation, type ChatAdapter, type DictationAnswer } from '../../../../chat/core';
import { mockMicrophone, mockServerDictation, type MockServerDictation } from '../../../../chat/testing';
import { AssistantChat } from '../../conversation/assistant-chat';
import { READ_FIRST_MS } from '../focus/use-main-button';
import { detectLanguage } from './use-dictation-draft';

vi.mock('@djangocfg/api/auth', () => ({ useAuth: () => ({ isAuthenticated: true, status: 'ready' }), useCfgRouter: () => ({ push: () => undefined }) }));

/** The browser's recogniser, as far as the widget knows it. */
class FakeRecognition {
  static last: FakeRecognition | null = null;
  lang = '';
  onresult: ((event: unknown) => void) | null = null;
  onend: (() => void) | null = null;
  constructor() { FakeRecognition.last = this; }
  start() { /* listens */ }
  stop() { /* the session has what it needs */ }
  abort() { /* as above */ }
  say(transcript: string) { this.onresult?.({ results: [[{ transcript }]] }); }
}

const KEY = 'cfg.chat.speech_language';
const RU: DictationAnswer = { ok: true, text: 'сколько стоит доставка', language: 'ru', sure: true };
let container: HTMLDivElement;
let root: Root;
let mic: ReturnType<typeof mockMicrophone>;

beforeEach(() => {
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
  vi.stubGlobal('ResizeObserver', class { observe() { /* no layout here */ } unobserve() { /* no layout here */ } disconnect() { /* no layout here */ } });
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: false, media: query, addEventListener: () => undefined, removeEventListener: () => undefined, addListener: () => undefined, removeListener: () => undefined }));
  Element.prototype.scrollIntoView ??= () => undefined;
  window.localStorage.clear();
  window.sessionStorage.clear();
  mic = mockMicrophone();
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  mic.restore();
  FakeRecognition.last = null;
  vi.unstubAllGlobals();
});

const wait = (ms = 20) => act(async () => { await new Promise((resolve) => setTimeout(resolve, ms)); });
/** What a person can reach: the row hides the usual controls while it stands in their place. */
const buttons = () => [...document.querySelectorAll('button')].filter((node) => !node.closest('[hidden]'));
const nameOf = (node: Element) => node.getAttribute('aria-label') ?? node.textContent ?? '';
const names = () => buttons().map(nameOf);
const button = (name: string) => buttons().find((node) => nameOf(node) === name);
const press = async (name: string, ms?: number) => {
  const node = button(name);
  if (!node) throw new Error(`no button "${name}" among: ${names().join(', ')}`);
  await act(async () => node.click());
  await wait(ms);
};
const key = (target: EventTarget, name: string) => act(async () => { target.dispatchEvent(new KeyboardEvent('keydown', { key: name, code: name, bubbles: true, cancelable: true })); });
const type = (text: string) => act(async () => {
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(field(), text);
  field().dispatchEvent(new Event('input', { bubbles: true }));
});
const field = () => container.querySelector('textarea')!;
const line = () => container.querySelector('[data-dictation="failed"]');
const row = () => container.querySelector('[data-dictation="listening"], [data-dictation="writing"]');
const IDLE = ['Dictation language', 'Dictate', 'Send'];
const TEXT = 'сколько стоит доставка';

async function show(server: MockServerDictation | undefined, props: Partial<ComponentProps<typeof AssistantChat>> = {}) {
  const sent: string[] = [];
  const adapter = attachServerDictation<ChatAdapter>({
    sendMessage: async (request) => {
      sent.push(JSON.stringify(request));
      return new ReadableStream({ start: (controller) => controller.close() });
    },
  }, server);
  await act(async () => root.render(createElement(AssistantChat, { adapter, sounds: false, messageSounds: false, ...props })));
  await wait();
  return sent;
}

describe('the assistant’s dictation on the screen', () => {
  it('has one control for each job in every state', async () => {
    const server = mockServerDictation([RU], { delayMs: 60 });
    await show(server);
    expect(names()).toEqual(IDLE);
    await press('Dictate');
    expect(names()).toEqual(['Cancel', 'Done']);
    expect(row()?.querySelector('[role="timer"]')?.textContent).toBe('0:00 / 1:00');
    expect(mic.open()).toBe(1);
    await press('Done');
    expect(names()).toEqual(['Cancel', 'Writing it down…']);
    expect(button('Writing it down…')?.getAttribute('aria-disabled')).toBe('true');
    expect(mic.open()).toBe(0);
    await wait(80);
    expect(names()).toEqual(['Dictation language: Русский', 'Dictate', 'Send']);
    expect(line()).toBeNull();
    expect(field().value).toBe(TEXT);
    expect(window.localStorage.getItem(KEY)).toBe('ru-RU-x-found-1');
  });

  it('live words get the same row, and Cancel puts the field back', async () => {
    vi.stubGlobal('webkitSpeechRecognition', FakeRecognition);
    window.localStorage.setItem(KEY, 'ru-RU-x-found-3');
    const server = mockServerDictation([RU]);
    await show(server, { draftRoom: 'r' });
    await press('Dictation language');
    expect(document.body.textContent).toContain('Auto: Русский');
    await press('Dictation language');
    await type('Dear all,');
    await press('Dictate');
    expect(names()).toEqual(['Cancel', 'Done']);
    expect(row()?.textContent).toContain('Listening…');
    expect(FakeRecognition.last?.lang).toBe('ru-RU');
    await act(async () => FakeRecognition.last!.say('привет'));
    expect(field().value).toBe('Dear all, привет');
    await press('Cancel');
    expect(field().value).toBe('Dear all,');
    expect(names()).toEqual(IDLE);

    await press('Dictate');
    await act(async () => FakeRecognition.last!.say('привет'));
    await press('Done', 900);
    expect(field().value).toBe('Dear all, привет');
    expect(names()).toEqual(['Dictation language: Русский', 'Dictate', 'Send']);
    expect(server.heard).toHaveLength(0);
  });

  it('Cancel while the last live words are awaited does not start another dictation', async () => {
    vi.stubGlobal('webkitSpeechRecognition', FakeRecognition);
    window.localStorage.setItem(KEY, 'ru-RU-x-found-3');
    await show(mockServerDictation([RU]));
    await press('Dictate');
    await press('Done');
    await press('Cancel', 700);
    expect(names()).toEqual(IDLE);
  });

  it('a double tap on Done does not send the text; a press after a moment does', async () => {
    const sent = await show(mockServerDictation([RU]));
    await press('Dictate');
    await press('Done', 40);
    expect(field().value).toBe(TEXT);
    await press('Send');
    await key(field(), 'Enter');
    expect(sent).toHaveLength(0);
    await wait(READ_FIRST_MS);
    await press('Send');
    expect(sent).toHaveLength(1);
  });

  it('Enter in the field is Done, then nothing until the text is there, and never Send', async () => {
    const sent = await show(mockServerDictation([RU], { delayMs: 60 }));
    await act(async () => field().focus());
    await press('Dictate');
    await key(field(), 'Enter');
    await wait();
    expect(row()?.getAttribute('data-dictation')).toBe('writing');
    await key(field(), 'Enter');
    await wait(100);
    expect(field().value).toBe(TEXT);
    expect(sent).toHaveLength(0);
    expect(document.activeElement).toBe(field());
  });

  it('the focus goes from the microphone to the main button and stays there', async () => {
    await show(mockServerDictation([RU], { delayMs: 60 }));
    await act(async () => button('Dictate')!.focus());
    await press('Dictate');
    expect(nameOf(document.activeElement!)).toBe('Done');
    await press('Done');
    expect(nameOf(document.activeElement!)).toBe('Writing it down…');
    await wait(100);
    expect(nameOf(document.activeElement!)).toBe('Send');
  });

  it('after Cancel over an empty draft the focus is in the field', async () => {
    const server = mockServerDictation([RU]);
    await show(server);
    await press('Dictate');
    await press('Cancel');
    expect([mic.open(), server.heard.length, line(), field().value]).toEqual([0, 0, null, '']);
    expect(document.activeElement).toBe(field());
  });

  it('Escape is Cancel', async () => {
    const server = mockServerDictation([RU]);
    await show(server);
    await press('Dictate');
    await key(document.body, 'Escape');
    await wait();
    expect([mic.open(), server.heard.length, names()]).toEqual([0, 0, IDLE]);
  });

  it('only a failure takes the line above the field: Retry with the same sound, or close', async () => {
    const server = mockServerDictation([{ ok: false, why: 'network' }, { ok: false, why: 'network' }, RU]);
    await show(server);
    await press('Dictate');
    await press('Done', 40);
    expect(line()?.textContent).toContain('Your recording is still here.');
    expect(names()).toEqual(['Retry', 'Close', ...IDLE]);
    await press('Retry', 40);
    await press('Retry', 40);
    expect(field().value).toBe(TEXT);
    expect(line()).toBeNull();
  });

  it('the language button puts a wrong language right: likely ones first, and the recording is written down again', async () => {
    const server = mockServerDictation([RU, { ok: true, text: 'скільки коштує', language: 'uk', sure: true }]);
    await show(server);
    await press('Dictate');
    await press('Done', 40);
    await press('Dictation language: Русский');
    expect(button('Find the language again')).toBeDefined();
    const options = [...document.querySelectorAll<HTMLElement>('[role="option"]')];
    expect(options.slice(0, 2).map((node) => node.textContent)).toEqual(['РусскийRussia', 'EnglishUnited States']);
    expect(options.filter((node) => node.textContent === 'РусскийRussia')).toHaveLength(1);
    await act(async () => options.find((node) => node.textContent?.startsWith('Українська'))!.click());
    await wait(40);
    expect(server.heard[1]?.language).toBe('uk');
    expect(field().value).toBe('скільки коштує');
    expect(names()[0]).toBe('Dictation language: Українська');
  });

  it('unmounting closes the microphone', async () => {
    const server = mockServerDictation([RU]);
    await show(server);
    await press('Dictate');
    await act(async () => root.render(null));
    await wait();
    expect([mic.open(), server.heard.length]).toEqual([0, 0]);
  });

  it('while it counts the menu says "Auto", and picking a language ends it', async () => {
    window.localStorage.setItem(KEY, 'ru-RU-x-found-2');
    await show(mockServerDictation([RU]));
    await press('Dictation language');
    const entry = [...document.querySelectorAll('[role="dialog"] button')].at(-1)!;
    expect(entry.textContent).toBe('Dictation languageAuto');
    await act(async () => (entry as HTMLElement).click());
    expect(document.querySelector('[role="option"][aria-selected="true"]')?.textContent).toBe('Auto');
    const german = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find((node) => node.textContent?.startsWith('Deutsch'))!;
    await act(async () => german.click());
    await wait();
    expect(window.localStorage.getItem(KEY)).toBe('de-DE');
  });

  it('without the server’s dictation nothing is new: no recogniser, no microphone; with one, the guess and no "Auto"', async () => {
    await show(mockServerDictation([RU], { offered: false }));
    expect(button('Dictate')).toBeUndefined();
    await act(async () => root.render(null));
    vi.stubGlobal('webkitSpeechRecognition', FakeRecognition);
    await show(mockServerDictation([RU], { offered: false }));
    await press('Dictation language');
    expect(document.querySelector('[role="dialog"]')?.textContent).not.toContain('Auto');
    await press('Dictate');
    expect(FakeRecognition.last?.lang).toBe('en-US');
    expect(line()).toBeNull();
  });

  it('appears when status/ answers later, and goes when the server takes it back', async () => {
    const server = mockServerDictation([RU], { offered: false });
    await show(server);
    await act(async () => server.setOffered(true));
    // The button came later than the composer, and Enter still finds it.
    await press('Dictate');
    await key(document.body, 'Enter');
    await wait(60);
    expect(field().value).toBe('сколько стоит доставка');
    await act(async () => server.setOffered(false));
    expect(button('Dictate')).toBeUndefined();
  });

  it('the host may say what the empty field is for', async () => {
    await show(undefined, { composer: { placeholder: 'Ask about this order' } });
    expect(field().placeholder).toBe('Ask about this order');
    await show(undefined);
    expect(field().placeholder).toBe('Ask anything');
  });

  it('`voice: true` is the dictation that is there anyway, not an engine of the host\'s', async () => {
    await show(mockServerDictation([RU]), { capabilities: { voice: true } });
    await press('Dictate');
    expect(names()).toEqual(['Cancel', 'Done']);
    expect(mic.open()).toBe(1);
  });

  it('`voice: false` and `speech` of the host keep their meaning', async () => {
    await show(mockServerDictation([RU]), { capabilities: { voice: false } });
    expect(button('Dictate')).toBeUndefined();
    await act(async () => root.render(null));
    const server = mockServerDictation([RU]);
    await show(server, { speech: { value: 'de-DE', onChange: () => undefined } });
    await press('Dictate');
    await press('Done', 40);
    expect(server.heard[0]?.language).toBe('de');
    expect(window.localStorage.getItem(KEY)).toBeNull();
    expect(names()).toEqual(IDLE);
  });
});

describe('an engine of the host’s own', () => {
  it('gets the same row, and nothing of the server', async () => {
    const server = mockServerDictation([RU]);
    let say: (text: string, final: boolean) => void = () => undefined;
    await show(server, { capabilities: { voice: { start: (onText, signal) => new Promise((resolve) => { say = onText; signal.addEventListener('abort', () => resolve()); }), stop: () => undefined } } });
    await press('Dictate');
    expect(names()).toEqual(['Cancel', 'Done']);
    await act(async () => say('hello', true));
    await press('Done', 900);
    expect(field().value).toBe('hello');
    expect(names()).toEqual(IDLE);
    expect(server.heard).toHaveLength(0);
  });
});

describe('the browser’s own detector of a text’s language', () => {
  const maker = (availability: string, confidence = 0.98) => ({ availability: async () => availability, create: vi.fn(async () => ({ detect: async () => [{ detectedLanguage: 'de', confidence }] })) });
  const TEXT = 'Wie lange dauert die Lieferung nach Berlin?';

  it('is asked only when it is downloaded already', async () => {
    expect(await detectLanguage(TEXT)).toBeUndefined();
    const away = maker('downloadable');
    vi.stubGlobal('LanguageDetector', away);
    expect(await detectLanguage(TEXT)).toBeUndefined();
    expect(away.create).not.toHaveBeenCalled();
    vi.stubGlobal('LanguageDetector', maker('available'));
    expect(await detectLanguage(TEXT)).toBe('de');
    expect(await detectLanguage('ok')).toBeUndefined();
    vi.stubGlobal('LanguageDetector', maker('available', 0.6));
    expect(await detectLanguage(TEXT)).toBeUndefined();
  });
});
