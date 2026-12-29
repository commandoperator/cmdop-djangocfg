/** The steps of an answer: asked for by a chat that draws them, and the same line live and after a reload. */
import { describe, expect, it } from 'vitest';

import { asksForSteps, askForSteps, emptyTranscript, reduceAll, selectMessages, type ChatMessage, type StreamChunk } from '../../../chat/core';
import { foldedLine } from '../../../chat/core/run/line';
import { stepPhrase } from '../../../chat/core/run/phrase';
import { planRuns } from '../../../chat/core/run/segment';
import { selectRun } from '../../../chat/core/run/view';
import { lineText, lineWords } from '../../../chat/ui/run/summary';
import { CHAT_DICTIONARIES } from '../../../i18n';
import fixtures from '../../wire/fixtures/steps-place.json' with { type: 'json' };
import { decodeFrame, type Frame } from '../../wire/frames';
import { createTransport } from '../../wire/transport';
import { storedMessageOf } from '../threads/kit';
import { createStreamAdapter } from './adapter';
import { fromStored } from './from-stored';
import { scriptedTransport } from './scripted-transport';

const RUN: Frame = { type: 'run', version: 1, thread_id: 't1', message_id: 'a1', client_id: 'c', seq: 2 };
const DONE: Frame = { type: 'done', finish_reason: 'stop', tokens_in: null, tokens_out: null, cost_usd: null, replayed: false };
const say = (delta: string): Frame => ({ type: 'text_delta', delta });
const step = (raw: object): Frame => decodeFrame({ type: 'trace_step', event_seq: 50, step: { v: 1, kind: 'tool', status: 'ok', redaction: 'omitted', ...raw } })!;
const usage = { step_id: 's9', seq: 9, kind: 'usage', name: 'usage' };
const deps = { getContext: () => undefined, onStatus: () => undefined, messages: { rejected: () => '', streamError: () => '', failed: '' }, coalesceMs: 0, newId: () => 'c' };
const request = { text: 'hi', history: [], recipient: 'all' as const, mentions: [], messageId: 'u1', attachments: [], signal: new AbortController().signal };

async function live(frames: Frame[]): Promise<ChatMessage> {
  const reader = (await createStreamAdapter({ ...deps, transport: scriptedTransport(frames.map((frame) => ({ frame, after: 0 }))) }).sendMessage(request)).getReader();
  const chunks: StreamChunk[] = [];
  for (let next = await reader.read(); !next.done; next = await reader.read()) chunks.push(next.value);
  return selectMessages(reduceAll(emptyTranscript, chunks))[0]!;
}

/** The message as the reader sees it: each run as its line, each text as itself. */
function seen(message: ChatMessage): string[] {
  const words = lineWords(CHAT_DICTIONARIES.en);
  return planRuns(message.parts).flatMap((item) => {
    if (item.kind === 'part') return item.part.type === 'text' ? item.part.text : [];
    return lineText(foldedLine(selectRun(item.part.parts, message.status.state === 'complete'), words, (s, part) => stepPhrase(s, words, undefined, undefined, part)), CHAT_DICTIONARIES.en, 'en');
  });
}

const stored = (text: string, steps: object[], status = 'done') =>
  storedMessageOf({ id: 'a1', seq: 2, role: 'assistant', text, status, error_code: '', parts: [], trace: { v: 1, steps_count: steps.length, steps: steps.map((s) => ({ kind: 'tool', status: 'ok', redaction: 'omitted', ...s })) }, created_at: '2026-12-29T10:00:00Z' });
const site = (id: string, name: string, over: object = {}) => ({ step_id: id, seq: Number(id.slice(1)), role: 'read', place: { kind: 'site', name }, ...over });

describe('live and after a reload', () => {
  it('the recorded steps draw the same line', async () => {
    const frames = fixtures.frames.map((frame) => decodeFrame(frame)!);
    const line = 'Read example.com and 1 more · 5s · not read: shop.example';
    expect(seen(await live([RUN, ...frames, say('Three days.'), step(usage), DONE]))).toEqual([line, 'Three days.']);
    const settled = fixtures.frames.map((frame) => frame.step).filter((s) => s.status !== 'running');
    expect(seen(fromStored(stored('Three days.', [...settled, usage]), ''))).toEqual([line, 'Three days.']);
  });

  it('words between two tools stay between them where the server kept the place, and follow the steps where it did not', async () => {
    const [a, b] = [site('s1', 'example.com'), site('s2', 'docs.example.org')];
    const asLive = seen(await live([RUN, step(a), say('First. '), step(b), say('Second.'), DONE]));
    expect(asLive).toEqual(['Read example.com', 'First. ', 'Read docs.example.org', 'Second.']);
    expect(seen(fromStored(stored('First. Second.', [{ ...a, text_offset: 0 }, { ...b, text_offset: 7 }]), ''))).toEqual(asLive);
    expect(seen(fromStored(stored('First. Second.', [a, b]), ''))).toEqual(['Read example.com and 1 more', 'First. Second.']);
  });

  it('a card and a step keep their order; a place past the end of the text is its end', () => {
    const message = { ...stored('One. Two.', [site('s1', 'example.com', { text_offset: 5 }), site('s2', 'a.example', { text_offset: 999 })]), parts: [{ kind: 'card', data: {}, text_offset: 5 }] };
    expect(fromStored(message, '').parts.map((p) => (p.type === 'text' ? p.text : p.type))).toEqual(['One. ', 'tool', 'data', 'Two.', 'tool']);
  });

  it('an answer still being written keeps its open step open, and its words go behind it', () => {
    const running = stored('Let me look. ', [site('s1', 'example.com', { status: 'running', text_offset: 13 })], 'running');
    const followed = fromStored(running, '', true);
    expect(followed.parts.map((p) => (p.type === 'text' ? p.text : p.type === 'tool' ? p.meta?.status : ''))).toEqual(['Let me look. ', 'running', '']);
    expect(seen(fromStored(running, ''))).toEqual(['Let me look. ', 'Stopped · example.com']);
  });

  it('a finished answer does not say Stopped when the server lost the end of a step, live or read back', async () => {
    const [a, b] = [site('s1', 'example.com'), site('s2', 'docs.example.org', { status: 'running' })];
    const model = { step_id: 'm1', seq: 3, kind: 'model', status: 'running' };
    expect(seen(await live([RUN, step(a), step(b), step(model), say('Done.'), DONE]))).toEqual(['Read example.com', 'Done.']);
    expect(seen(fromStored(stored('Done.', [a, b]), ''))).toEqual(['Read example.com', 'Done.']);
  });

  it('nothing is made of a message without a trace', () => {
    expect(storedMessageOf({ id: 'a', seq: 1, role: 'assistant', text: 'x', status: 'done', error_code: '', parts: [], trace: null, created_at: '' })).not.toHaveProperty('trace');
  });
});

describe("a stranger's words", () => {
  const FRAME = decodeFrame({ type: 'untrusted_content' })!;

  // MUTANT: drop the frame -> an answer that repeats a page looks up the titles of the links that the page planted.
  it('mark the one message, live from the frame on and after a reload, whether or not steps were asked for', async () => {
    const message = await live([RUN, say('I looked. '), FRAME, say('It costs $5.'), DONE]);
    expect(message.untrusted).toBe(true);
    // The mark parts no text.
    expect(message.parts.map((p) => (p.type === 'text' ? p.text : p.type))).toEqual(['I looked. It costs $5.']);
    expect(fromStored({ ...stored('It costs $5.', []), untrusted_content: true }, '').untrusted).toBe(true);
    expect(await live([RUN, say('Hello.'), DONE])).not.toHaveProperty('untrusted');
  });

  it('come through the thread kit, which the visitor path reads with too; only a plain true counts', () => {
    const row = { id: 'a', seq: 1, role: 'assistant', text: 'x', status: 'done', error_code: '', parts: [], created_at: '' };
    expect(fromStored(storedMessageOf({ ...row, untrusted_content: true }), '').untrusted).toBe(true);
    expect(fromStored(storedMessageOf({ ...row, untrusted_content: false }), '')).not.toHaveProperty('untrusted');
    expect(fromStored(storedMessageOf(row), '')).not.toHaveProperty('untrusted');
  });
});

describe('asking for steps', () => {
  const asked = async (config: { steps?: boolean }, on: boolean | undefined, streamUrl = '/chat/threads/t1/messages/') => {
    const urls: string[] = [];
    const transport = createTransport({
      baseUrl: '', streamUrl, attachUrl: () => '/chat/threads/t1/messages/a1/stream/', ...config,
      streamFetch: async (url) => {
        urls.push(String(url));
        const frames = urls.length === 1 ? [RUN] : [RUN, DONE];
        return new Response(frames.map((f) => `data: ${JSON.stringify(f)}\n\n`).join(''), { headers: { 'content-type': 'text/event-stream' } });
      },
    });
    const adapter = createStreamAdapter({ ...deps, transport, threadFor: async () => 't1', resumeDelaysMs: [0] });
    if (on !== undefined) askForSteps(adapter, on);
    const reader = (await adapter.sendMessage(request)).getReader();
    while (!(await reader.read()).done);
    return urls;
  };

  // MUTANT: always ask -> a chat with its own tool cards gets every step as a card with the tool's raw name.
  it('a chat that draws steps asks on the send and on the follow; another one sends what it always sent', async () => {
    expect(await asked({}, true)).toEqual(['/chat/threads/t1/messages/?steps=1', '/chat/threads/t1/messages/a1/stream/?after=0&text_offset=0&steps=1']);
    expect(await asked({}, undefined)).toEqual(['/chat/threads/t1/messages/', '/chat/threads/t1/messages/a1/stream/?after=0&text_offset=0']);
    expect((await asked({ steps: true }, undefined))[0]).toContain('steps=1');
    expect((await asked({ steps: false }, true))[0]).not.toContain('steps=1');
  });

  it('keeps the query a host already has, and can be taken back', async () => {
    expect((await asked({}, true, '/run?tenant=7'))[0]).toBe('/run?tenant=7&steps=1');
    const adapter = createStreamAdapter({ ...deps, transport: scriptedTransport([]) });
    askForSteps(adapter, true);
    askForSteps(adapter, false);
    expect(asksForSteps(adapter)).toBe(false);
  });
});

describe('an answer for which nothing opened', () => {
  it('is known by code, and only when it is finished, has words and read nothing else', async () => {
    const { unopenedOf } = await import('../../../chat/core/run/place');
    const refused = site('s1', 'shop.example', { status: 'error', error: { code: 'not_opened' } });
    expect(unopenedOf(fromStored(stored('It costs $5.', [refused]), ''))).toEqual(['shop.example']);
    expect(unopenedOf(fromStored(stored('It costs $5.', [refused, site('s2', 'example.com')]), ''))).toEqual([]);
    expect(unopenedOf(fromStored(stored('', [refused]), ''))).toEqual([]);
    expect(unopenedOf(fromStored(stored('It', [refused], 'running'), '', true))).toEqual([]);
  });
});
