// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { confirmLanguage, VoiceSession, type DictationAnswer, type KeptLanguage, type VoiceCapability } from '../../../../chat/core';
import { mockMicrophone, mockServerDictation } from '../../../../chat/testing';
import { Dictation } from './dictation';
import { isoOf, tagOf } from './language-tags';
import { LONGEST_MS } from './recorder';

const RU: DictationAnswer = { ok: true, text: 'сколько стоит доставка', language: 'ru', sure: true };
let mic: ReturnType<typeof mockMicrophone>;
beforeEach(() => {
  vi.useFakeTimers();
  mic = mockMicrophone();
});
afterEach(() => {
  mic.restore();
  vi.useRealTimers();
});
const pass = (ms = 1) => vi.advanceTimersByTimeAsync(ms);

/** The controller with the real `VoiceSession` over it, a draft and a kept language. */
function setup(answers: DictationAnswer[], { browser = true, offered = true, kept, owned = false, delayMs = 0 }: { browser?: boolean; offered?: boolean; kept?: KeptLanguage; owned?: boolean; delayMs?: number } = {}) {
  const server = mockServerDictation(answers, { offered, delayMs });
  const state = { kept, text: '', listenedIn: [] as string[], say: (_: string) => undefined as void };
  const recogniser = (language: () => string): VoiceCapability | undefined => browser ? {
    start: (onText, signal) => new Promise((resolve) => {
      state.listenedIn.push(language());
      state.say = (text) => { onText(text, false); write(text); };
      signal.addEventListener('abort', () => resolve());
    }),
    stop: () => undefined,
  } : undefined;
  const dictation = new Dictation(recogniser, server);
  const write = (text: string) => { state.text = text; dictation.draftChanged(text); };
  dictation.settings = {
    facts: () => ({ kept: state.kept, guessed: 'en-US' }),
    isoOf,
    tagOf: (iso) => tagOf(iso, []),
    onPick: (tag) => { state.kept = { tag, by: 'picked' }; },
    onHeard: (iso, seconds) => { state.kept = confirmLanguage(state.kept, `${iso}-RU`, seconds); },
    onForget: () => { state.kept = undefined; },
    owned,
  };
  dictation.draft = { insert: (text, instead) => write(instead ? state.text.replace(instead, text) : `${state.text}${text}`) };
  const tones: string[] = [];
  const session = new VoiceSession({ capability: dictation.capability, onChange: () => undefined, playEarcon: (kind) => tones.push(kind) });
  return { dictation, session, server, state, write, tones };
}

describe('a person whose language is not known', () => {
  it('is recorded, written down, and its language counted once', async () => {
    const { dictation, session, server, state, tones } = setup([RU], { delayMs: 50 });
    session.start();
    expect(dictation.view()).toEqual({ kind: 'listening', since: null, live: false });
    await pass();
    expect(dictation.view()).toMatchObject({ kind: 'listening', since: expect.any(Number) });
    expect(mic.open()).toBe(1);
    session.stop();
    await pass();
    expect(mic.open()).toBe(0);
    expect(session.state.recording).toBe(false);
    expect(tones).toEqual(['start', 'stop']);
    expect(dictation.view().kind).toBe('writing');
    await pass(60);
    expect(state.text).toBe('сколько стоит доставка');
    expect(state.kept).toEqual({ tag: 'ru-RU', by: 'found', count: 1 });
    expect(server.heard[0]).not.toHaveProperty('language');
    expect(dictation.written()).toMatchObject({ attention: false });
  });

  it('is heard by the server three times, then by the browser', async () => {
    const { session, server, state } = setup([RU]);
    for (let n = 0; n < 3; n += 1) { session.start(); await pass(); session.stop(); await pass(5); }
    session.start();
    expect(server.heard).toHaveLength(3);
    expect(state.listenedIn).toEqual(['ru-RU']);
  });

  it('one long dictation and a typed message are enough; the typed message alone is not', async () => {
    const { dictation, session, server, state } = setup([RU]);
    dictation.setTyped('ru-RU');
    session.start(); await pass(10_500); session.stop(); await pass(5);
    expect(server.heard).toHaveLength(1);
    expect(state.kept).toMatchObject({ count: 2 });
    session.start();
    expect(state.listenedIn).toEqual(['ru-RU']);
  });

  it('an unsure answer adds nothing', async () => {
    const { session, server, state } = setup([{ ...RU, sure: false } as DictationAnswer]);
    session.start(); await pass(); session.stop(); await pass(5);
    expect(state.text).toBe('сколько стоит доставка');
    expect(state.kept).toBeUndefined();
    session.start(); await pass(); session.stop(); await pass(5);
    expect(server.heard).toHaveLength(2);
  });

  it('ends by itself before the server’s limit', async () => {
    const { dictation, session, server } = setup([RU]);
    session.start();
    await pass(LONGEST_MS - 100);
    expect(dictation.view().kind).toBe('listening');
    await pass(200);
    expect(mic.open()).toBe(0);
    expect(server.heard).toHaveLength(1);
    expect(session.state.recording).toBe(false);
  });
});

describe('the microphone is closed in every ending', () => {
  it('Cancel drops the recording', async () => {
    const { dictation, session, server } = setup([RU]);
    session.start(); await pass();
    dictation.cancel();
    await pass(5);
    expect([mic.open(), server.heard.length, dictation.view().kind, session.state.recording]).toEqual([0, 0, 'idle', false]);
  });

  it('the chat goes away in the middle: nothing is sent', async () => {
    const { dictation, session, server } = setup([RU]);
    session.start(); await pass();
    session.dispose();
    dictation.dispose();
    await pass(5);
    expect([mic.open(), server.heard.length]).toEqual([0, 0]);
  });

  it('stopped while the browser still asks for permission, and allowed afterwards', async () => {
    mic.restore();
    mic = mockMicrophone({ waitMs: 100 });
    const { dictation, session, server } = setup([RU]);
    session.start(); await pass(10);
    session.stop();
    await pass(200);
    expect([mic.open(), server.heard.length, dictation.view().kind]).toEqual([0, 0, 'idle']);
  });

  it('a second start while one is open changes nothing, and one after it opens one microphone', async () => {
    const { session } = setup([RU]);
    session.start(); await pass();
    session.start(); await pass();
    expect(mic.open()).toBe(1);
    session.stop(); await pass(5);
    expect(mic.open()).toBe(0);
  });

  it('refused by the person: said, without Retry', async () => {
    mic.restore();
    mic = mockMicrophone({ refuse: true });
    const { dictation, session } = setup([RU]);
    session.start(); await pass(5);
    expect(dictation.view()).toEqual({ kind: 'failed', why: 'microphone', retry: false });
    expect(session.state.recording).toBe(false);
  });
});

describe('a failure', () => {
  it('keeps the sound, and Retry sends the same one', async () => {
    const { dictation, session, server, state } = setup([{ ok: false, why: 'network' }, RU]);
    session.start(); await pass(); session.stop(); await pass(5);
    expect(dictation.view()).toEqual({ kind: 'failed', why: 'network', retry: true });
    dictation.retry();
    await pass(5);
    expect(server.heard[1]!.audio).toBe(server.heard[0]!.audio);
    expect(state.text).toBe('сколько стоит доставка');
  });

  it('silence offers no Retry', async () => {
    const { dictation, session } = setup([{ ok: false, why: 'no_speech' }]);
    session.start(); await pass(); session.stop(); await pass(5);
    expect(dictation.view()).toEqual({ kind: 'failed', why: 'no_speech', retry: false });
  });

  it('the share is used up: the browser listens until the wait is over', async () => {
    const { dictation, session, state, server } = setup([{ ok: false, why: 'rate_limited', retryAfter: 40 }]);
    session.start(); await pass(); session.stop(); await pass(5);
    expect(dictation.view()).toEqual({ kind: 'failed', why: 'say_again', retry: false });
    dictation.setTyped('ko-KR');
    session.start(); session.stop(); await pass();
    expect(dictation.view().kind).toBe('idle');
    expect(state.listenedIn).toEqual(['ko-KR']);
    await pass(41_000);
    session.start(); await pass();
    expect(state.listenedIn).toHaveLength(1);
    expect(mic.open()).toBe(1);
    session.stop(); await pass(5);
    expect(server.heard).toHaveLength(2);
  });

  it('a cancelled upload writes nothing', async () => {
    const { dictation, session, state } = setup([RU], { delayMs: 50 });
    session.start(); await pass(); session.stop(); await pass(5);
    dictation.cancel();
    await pass(100);
    expect(state.text).toBe('');
    expect(dictation.view().kind).toBe('idle');
  });
});

describe('live words', () => {
  it('Cancel takes back all of them, also what the engine called final', async () => {
    const heard: string[] = [];
    let say: (text: string, final: boolean) => void = () => undefined;
    const dictation = new Dictation(() => ({ start: (onText, signal) => new Promise((resolve) => { say = onText; signal.addEventListener('abort', () => resolve()); }), stop: () => undefined }));
    dictation.settings = { facts: () => ({ guessed: 'en-US' }), isoOf, tagOf: () => undefined, onPick: () => undefined, onHeard: () => undefined, onForget: () => undefined, owned: false };
    const session = new VoiceSession({ capability: dictation.capability, onChange: ({ text }) => heard.push(text) });
    session.start();
    say('one two', true);
    say('three', false);
    expect(heard.at(-1)).toBe('one two three');
    expect(dictation.view()).toMatchObject({ kind: 'listening', live: true });
    dictation.cancel();
    say('four', false);
    await pass(200);
    expect(heard.at(-1)).toBe('');
    expect([session.state.recording, dictation.view().kind]).toEqual([false, 'idle']);
  });

  it('a refused microphone is said', async () => {
    const dictation = new Dictation(() => ({ start: () => Promise.reject(new Error('not-allowed')), stop: () => undefined }));
    dictation.settings = { facts: () => ({ guessed: 'en-US' }), isoOf, tagOf: () => undefined, onPick: () => undefined, onHeard: () => undefined, onForget: () => undefined, owned: false };
    new VoiceSession({ capability: dictation.capability, onChange: () => undefined }).start();
    await pass();
    expect(dictation.view()).toEqual({ kind: 'failed', why: 'microphone', retry: false });
  });
});

describe('without the server’s dictation', () => {
  it('is the browser in the guessed language, with nothing offered', async () => {
    const { dictation, session, state } = setup([RU], { offered: false });
    dictation.setTyped('ko-KR');
    session.start();
    state.say('hello');
    session.stop();
    await pass(200);
    expect(state.listenedIn).toEqual(['en-US']);
    expect(dictation.view().kind).toBe('idle');
  });

  it('a browser without a recogniser sends every dictation, a picked language as an order', async () => {
    const { session, server } = setup([RU], { browser: false, kept: { tag: 'cmn-Hans-CN', by: 'picked' } });
    session.start(); await pass(); session.stop(); await pass(5);
    session.start(); await pass(); session.stop(); await pass(5);
    expect(server.heard.map((one) => one.language)).toEqual(['zh', 'zh']);
  });
});

describe('after a dictation, the language button', () => {
  it('says what the text was written in, by the server or the browser, until it is sent', async () => {
    const { dictation, session, state } = setup([{ ...RU, sure: false } as DictationAnswer]);
    session.start(); await pass(); session.stop(); await pass(5);
    expect(dictation.written()).toEqual({ tag: 'ru-RU', attention: false });
    dictation.sent();
    expect(dictation.written()).toBeNull();
    state.kept = { tag: 'de-DE', by: 'picked' };
    session.start(); state.say('Hallo zusammen'); session.stop();
    await pass(200);
    expect(dictation.written()).toEqual({ tag: 'de-DE', attention: false });
  });

  it('writes the recording down again in the picked language, in the place of the first text', async () => {
    const { dictation, session, server, state } = setup([RU, { ok: true, text: 'скільки коштує доставка', language: 'uk', sure: true }]);
    session.start(); await pass(); session.stop(); await pass(5);
    dictation.pick('uk-UA');
    await pass(5);
    expect(server.heard[1]).toMatchObject({ language: 'uk' });
    expect(server.heard[1]!.audio).toBe(server.heard[0]!.audio);
    expect(state.text).toBe('скільки коштує доставка');
    expect(state.kept).toEqual({ tag: 'uk-UA', by: 'picked' });
  });

  it('finds the language again: the count is zero, and what was typed does not begin it', async () => {
    const { dictation, session, server, state } = setup([RU], { kept: { tag: 'de-DE', by: 'found', count: 3 } });
    dictation.setTyped('ko-KR');
    session.start(); state.say('Hallo zusammen'); session.stop();
    await pass(200);
    expect(dictation.written()).toMatchObject({ attention: false });
    dictation.findAgain();
    expect([state.kept, dictation.typed()]).toEqual([undefined, undefined]);
    session.start(); await pass(); session.stop(); await pass(5);
    expect(server.heard).toHaveLength(1);
  });

  it('goes with one thrown-away text and draws attention after two in a row; a sent one starts the count again', async () => {
    const { dictation, session, state, write } = setup([RU], { kept: { tag: 'de-DE', by: 'found', count: 3 } });
    const dictateAnd = async (then: () => void) => {
      session.start(); state.say('Hallo zusammen'); session.stop();
      await pass(200);
      then();
    };
    await dictateAnd(() => write(''));
    expect(dictation.written()).toBeNull();
    await dictateAnd(() => { dictation.sent(); write(''); });
    await dictateAnd(() => write(''));
    expect(dictation.written()).toBeNull();
    expect(state.kept).toBeDefined();
    await dictateAnd(() => write(''));
    expect(dictation.written()).toMatchObject({ attention: true });
    expect(state.kept).toBeUndefined();
  });

  it('a send in the middle of the browser’s dictation leaves nothing behind, and the text counts as dictated', async () => {
    const { dictation, session, state, write } = setup([RU], { kept: { tag: 'de-DE', by: 'found', count: 3 } });
    session.start(); state.say('Hallo zusammen');
    dictation.sent(); session.cancel(); write('');
    await pass(200);
    expect(dictation.written()).toBeNull();
    expect(dictation.wasDictated('Hallo zusammen')).toBe(true);
    expect(dictation.wasDictated('Guten Tag')).toBe(false);
  });

  it('is not offered where the host owns the language', async () => {
    const { dictation, session, state } = setup([RU], { kept: { tag: 'de-DE', by: 'picked' }, owned: true });
    session.start(); state.say('Hallo'); session.stop();
    await pass(200);
    expect(dictation.written()).toBeNull();
  });
});
