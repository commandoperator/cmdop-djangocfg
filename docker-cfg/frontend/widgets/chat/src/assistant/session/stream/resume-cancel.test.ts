import assert from 'node:assert/strict';
import { test } from 'vitest';

import { stoppedByUser, type SendRequest, type StreamChunk } from '../../../chat/core';

import type { Frame } from '../../wire/frames';
import { StreamLostError } from '../../wire/parse-sse';
import { ChatHttpError, type AttachInput, type CancelInput, type ChatTransport, type SendInput } from '../../wire/transport';
import { createStreamAdapter } from './adapter';

const request = (signal: AbortSignal): SendRequest => ({ text: 'hi', history: [], recipient: 'all', mentions: [], messageId: 'u1', attachments: [], signal });
const RUN: Frame = { type: 'run', version: 1, thread_id: 't1', message_id: 'a1', client_id: 'cid', seq: 2 };
const delta = (d: string): Frame => ({ type: 'text_delta', delta: d });
const DONE: Frame = { type: 'done', finish_reason: 'stop', tokens_in: null, tokens_out: null, cost_usd: null, replayed: false };
const MESSAGES = { rejected: (e: ChatHttpError) => `rejected:${e.code}`, streamError: (code: string) => `error:${code}`, failed: 'failed' };

/** A step is a frame (with the run position the server stamped, when given) or an error thrown at that point. */
type Step = Frame | Error | [Frame, number];

async function* play(steps: readonly Step[], onEventId?: (id: number) => void): AsyncGenerator<Frame> {
  for (const step of steps) {
    if (step instanceof Error) throw step;
    if (Array.isArray(step)) {
      onEventId?.(step[1]);
      yield step[0];
    } else yield step;
  }
}

function transport(open: Step[], attaches: Step[][], log: { attach: AttachInput[]; cancel: CancelInput[] }): ChatTransport {
  return {
    open: (input: SendInput) => play(open, input.onEventId),
    attach(input) {
      log.attach.push({ ...input });
      return play(attaches.shift() ?? [new StreamLostError('network')], input.onEventId);
    },
    async cancel(input) {
      log.cancel.push(input);
    },
  };
}

async function run(t: ChatTransport, options: { signal?: AbortSignal; resumeDelaysMs?: number[]; onInterrupted?: () => void } = {}) {
  const adapter = createStreamAdapter({
    transport: t, threadFor: async () => 't1', getContext: () => undefined, onStatus: () => undefined, messages: MESSAGES,
    newId: () => 'cid', coalesceMs: 0, resumeDelaysMs: options.resumeDelaysMs ?? [0, 0, 0], onInterrupted: options.onInterrupted,
  });
  const stream = await adapter.sendMessage(request(options.signal ?? new AbortController().signal));
  const chunks: StreamChunk[] = [];
  const reader = stream.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
  }
  return chunks;
}

const text = (chunks: StreamChunk[]) => chunks.map((c) => (c.type === 'text-delta' ? c.delta : '')).join('');
const types = (chunks: StreamChunk[]) => chunks.map((c) => c.type);

test('a lost stream resumes after the last id seen and the text held, and finishes the same message', async () => {
  const log = { attach: [] as AttachInput[], cancel: [] as CancelInput[] };
  const chunks = await run(transport(
    [RUN, [delta('Hel'), 3], [delta('lo 👋'), 4], new StreamLostError('network')],
    [[{ ...RUN, seq: null }, delta(' world'), DONE]],
    log,
  ));
  assert.equal(log.attach.length, 1);
  assert.deepEqual({ ...log.attach[0], signal: undefined, onEventId: undefined }, { threadId: 't1', messageId: 'a1', after: 4, textOffset: 'Hello 👋'.length, signal: undefined, onEventId: undefined });
  assert.equal(text(chunks), 'Hello 👋 world');
  assert.equal(types(chunks).filter((t) => t === 'message-start').length, 1, 'the resumed run opens no second message');
  assert.equal(chunks.at(-1)?.type, 'finish');
});

test('a stream that ends with no closing frame also resumes', async () => {
  const log = { attach: [] as AttachInput[], cancel: [] as CancelInput[] };
  const chunks = await run(transport([RUN, delta('Cut')], [[RUN, delta(' off'), DONE]], log));
  assert.equal(text(chunks), 'Cut off');
  assert.equal(chunks.at(-1)?.type, 'finish');
});

test('each lost reconnect tries again, carrying what it gained; after the last try the turn is interrupted and the host reconciles', async () => {
  const log = { attach: [] as AttachInput[], cancel: [] as CancelInput[] };
  let reconciled = 0;
  const chunks = await run(transport(
    [RUN, [delta('A'), 1], new StreamLostError('idle')],
    [[RUN, [delta('B'), 2], new StreamLostError('network')], [new StreamLostError('network')]],
    log,
  ), { resumeDelaysMs: [0, 0, 0], onInterrupted: () => reconciled++ });
  assert.deepEqual(log.attach.map((a) => [a.after, a.textOffset]), [[1, 1], [2, 2], [2, 2]]);
  assert.equal(text(chunks), 'AB');
  assert.equal(chunks.at(-1)?.type, 'interrupted');
  assert.equal(reconciled, 1);
});

test('a refused reconnect (the answer is gone) stops trying and reconciles; a cancelled answer ends with no closing frame and does the same', async () => {
  for (const attach of [[new ChatHttpError(404, 'not_found')], [RUN]] as Step[][]) {
    const log = { attach: [] as AttachInput[], cancel: [] as CancelInput[] };
    const chunks = await run(transport([RUN, delta('x'), new StreamLostError('idle')], [attach, [DONE]], log));
    assert.equal(log.attach.length, 1);
    assert.equal(chunks.at(-1)?.type, 'interrupted');
  }
});

test('no resume before the answer began, without attach, or with no delays', async () => {
  const log = { attach: [] as AttachInput[], cancel: [] as CancelInput[] };
  assert.equal((await run(transport([new StreamLostError('idle')], [[DONE]], log))).at(-1)?.type, 'interrupted');
  assert.equal((await run(transport([RUN, new StreamLostError('idle')], [[DONE]], log), { resumeDelaysMs: [] })).at(-1)?.type, 'interrupted');
  assert.equal(log.attach.length, 0);
  const plain: ChatTransport = { open: () => play([RUN, new StreamLostError('idle')]) };
  assert.equal((await run(plain)).at(-1)?.type, 'interrupted');
});

function gated(): { t: ChatTransport; log: { attach: AttachInput[]; cancel: CancelInput[] }; started: Promise<void> } {
  const log = { attach: [] as AttachInput[], cancel: [] as CancelInput[] };
  let began!: () => void;
  const started = new Promise<void>((resolve) => { began = resolve; });
  const t: ChatTransport = {
    async *open(input) {
      yield RUN;
      yield delta('partial');
      began();
      await new Promise((resolve) => input.signal.addEventListener('abort', resolve, { once: true }));
    },
    async cancel(input) {
      log.cancel.push(input);
    },
  };
  return { t, log, started };
}

test('Stop asks the server to cancel the answer it started', async () => {
  const { t, log, started } = gated();
  const controller = new AbortController();
  const done = run(t, { signal: controller.signal });
  await started;
  controller.abort(stoppedByUser());
  await done.catch(() => undefined);
  assert.deepEqual(log.cancel, [{ threadId: 't1', messageId: 'a1' }]);
});

test('any other abort (leaving, unmounting) closes the connection and lets the answer finish on the server', async () => {
  const { t, log, started } = gated();
  const controller = new AbortController();
  const done = run(t, { signal: controller.signal });
  await started;
  controller.abort();
  await done.catch(() => undefined);
  assert.deepEqual(log.cancel, []);
});

test('Stop before the run began cancels nothing (nothing is stored to cancel)', async () => {
  const log = { attach: [] as AttachInput[], cancel: [] as CancelInput[] };
  const controller = new AbortController();
  const t: ChatTransport = {
    async *open(input) {
      await new Promise((resolve) => input.signal.addEventListener('abort', resolve, { once: true }));
      if (!input.signal.aborted) yield RUN;
    },
    async cancel(input) {
      log.cancel.push(input);
    },
  };
  const done = run(t, { signal: controller.signal });
  await new Promise((resolve) => setTimeout(resolve, 5));
  controller.abort(stoppedByUser());
  await done.catch(() => undefined);
  assert.deepEqual(log.cancel, []);
});
