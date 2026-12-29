// @vitest-environment jsdom
import assert from 'node:assert/strict';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterAll, afterEach, beforeAll, test, vi } from 'vitest';

import type { SendRequest, StreamChunk } from '../../../chat/core';
import type { Frame } from '../../wire/frames';
import type { StoredConversation, StoredMessage, StoredThread } from '../../wire/stored';
import { ThreadNotFoundError, type ChatTransport } from '../../wire/transport';
import type { SessionStorage, ThreadApi } from '../threads/sessions';
import { useSession, type Session, type SessionDeps } from './use-session';

const roots: Root[] = [];
beforeAll(() => { vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); });
afterAll(() => { vi.unstubAllGlobals(); });
afterEach(async () => {
  await act(async () => { for (const root of roots.splice(0)) root.unmount(); });
  document.body.replaceChildren();
});

async function mount(deps: SessionDeps): Promise<() => Session> {
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  roots.push(root);
  let latest: Session | null = null;
  function Probe() {
    latest = useSession(deps);
    return null;
  }
  await act(async () => { root.render(createElement(Probe)); });
  return () => {
    if (!latest) throw new Error('Session did not mount');
    return latest;
  };
}

function ready(session: Session) {
  if (session.thread.kind !== 'ready') throw new Error('Session is not ready');
  return session.thread;
}

const row = (id: string): StoredThread => ({ id, title: id, last_message_at: '2026-12-04T00:00:00Z', message_count: 0 });
const message = (id: string): StoredMessage => ({
  id, seq: 1, role: 'assistant', text: id, status: 'done', parts: [],
  error_code: null, created_at: '2026-12-04T00:00:00Z',
});

function memory(initial: string | null = null): SessionStorage & { value: string | null } {
  const storage = {
    value: initial,
    read: () => storage.value,
    write: (id: string | null) => { storage.value = id; },
  };
  return storage;
}

function fakeApi(read: ThreadApi['load'] = async id => ({ id, messages: [] })) {
  const created: string[] = [];
  const loads: string[] = [];
  const api: ThreadApi = {
    async list() { return []; },
    async create() {
      const id = 'thread-' + (created.length + 1);
      created.push(id);
      return row(id);
    },
    async load(id, signal) {
      loads.push(id);
      return read(id, signal);
    },
  };
  return { api, created, loads };
}

function deferred<T>() {
  let resolve: (value: T) => void = () => { throw new Error('Deferred not initialized'); };
  const promise = new Promise<T>(done => { resolve = done; });
  return { promise, resolve };
}

const done: Frame = {
  type: 'done', finish_reason: 'stop', tokens_in: null, tokens_out: null, cost_usd: null, replayed: false,
};
const run = (threadId: string): Frame => ({
  type: 'run', version: 1, thread_id: threadId, message_id: 'answer', client_id: 'client', seq: 2,
});
const request = (): SendRequest => ({
  text: 'Question', history: [], recipient: 'all', mentions: [], messageId: 'user',
  attachments: [], signal: new AbortController().signal,
});
const transport: ChatTransport = {
  async *open(input) {
    yield run(input.threadId ?? 'anonymous');
    yield { type: 'text_delta', delta: 'Live answer' };
    yield done;
  },
};

async function drain(stream: ReadableStream<StreamChunk>): Promise<StreamChunk[]> {
  const chunks: StreamChunk[] = [];
  const reader = stream.getReader();
  for (;;) {
    const next = await reader.read();
    if (next.done) return chunks;
    chunks.push(next.value);
  }
}

async function send(read: () => Session): Promise<StreamChunk[]> {
  let chunks: StreamChunk[] = [];
  await act(async () => { chunks = await drain(await read().adapter.sendMessage(request())); });
  return chunks;
}

test('a blank session creates nothing on load or repeated New chat', async () => {
  const server = fakeApi();
  const read = await mount({ transport, api: server.api, getContext: () => undefined });
  const before = ready(read());
  await act(async () => {
    assert.equal(await read().startNew(), true);
    assert.equal(await read().startNew(), true);
  });
  assert.deepEqual(server.created, []);
  assert.equal(ready(read()).id, before.id);
});

test('a first live turn keeps its transcript seed, then New chat creates one distinct blank session', async () => {
  const server = fakeApi();
  const storage = memory();
  const read = await mount({ transport, api: server.api, storage, getContext: () => undefined });
  const before = ready(read());
  const chunks = await send(read);
  assert.ok(chunks.some(chunk => chunk.type === 'text-delta' && chunk.delta === 'Live answer'));
  assert.equal(ready(read()).id, before.id);
  assert.equal(ready(read()).history, before.history);
  assert.equal(read().conversationId, 'thread-1'); // the host needs it for a card, before anything is loaded again
  assert.deepEqual(server.created, ['thread-1']);
  assert.equal(storage.value, 'thread-1');
  await act(async () => { assert.equal(await read().startNew(), true); });
  const fresh = ready(read());
  assert.notEqual(fresh.id, before.id);
  assert.equal(fresh.session, 'thread-2');
  assert.deepEqual(fresh.history, []);
  assert.equal(storage.value, 'thread-2');
  await act(async () => { assert.equal(await read().startNew(), true); });
  assert.deepEqual(server.created, ['thread-1', 'thread-2']);
});

test('an already stored empty session becomes nonempty after a live turn', async () => {
  const server = fakeApi();
  const read = await mount({ transport, api: server.api, storage: memory('empty'), getContext: () => undefined });
  assert.equal(ready(read()).session, 'empty');
  await send(read);
  await act(async () => { assert.equal(await read().startNew(), true); });
  assert.equal(ready(read()).session, 'thread-1');
  assert.deepEqual(server.created, ['thread-1']);
});

test('New chat clears an anonymous live session without a server API', async () => {
  const read = await mount({ transport, getContext: () => undefined });
  const before = ready(read()).id;
  await send(read);
  await act(async () => { assert.equal(await read().startNew(), true); });
  assert.notEqual(ready(read()).id, before);
  assert.equal(ready(read()).session, null);
  assert.deepEqual(ready(read()).history, []);
});

test('retained callbacks cannot switch the transcript during a response, and switch succeeds after it ends', async () => {
  const finish = deferred<void>();
  const server = fakeApi(async id => ({ id, messages: [message('selected-only')] }));
  const waiting: ChatTransport = {
    async *open(input) {
      yield run(input.threadId ?? 'anonymous');
      yield { type: 'text_delta', delta: 'Old response' };
      await finish.promise;
      yield done;
    },
  };
  const read = await mount({ transport: waiting, api: server.api, getContext: () => undefined });
  const retained = read();
  const before = ready(retained).id;
  let draining: Promise<StreamChunk[]> | null = null;
  await act(async () => {
    const stream = await retained.adapter.sendMessage(request());
    draining = drain(stream);
    assert.equal(retained.busy, false);
    assert.equal(await retained.startNew(), false);
    assert.equal(await retained.switchTo('selected'), false);
  });
  assert.equal(read().busy, true);
  assert.equal(ready(read()).id, before);
  assert.deepEqual(server.loads, []);
  assert.deepEqual(server.created, ['thread-1']);
  await act(async () => {
    finish.resolve(undefined);
    await draining;
  });
  assert.equal(read().busy, false);
  await act(async () => { assert.equal(await read().switchTo('selected'), true); });
  assert.equal(ready(read()).session, 'selected');
  assert.deepEqual(ready(read()).history.map(item => item.id), ['selected-only']);
});

test('a failed New chat creation preserves the current transcript and remembered session', async () => {
  const server = fakeApi();
  const storage = memory();
  const read = await mount({ transport, api: server.api, storage, getContext: () => undefined });
  await send(read);
  const before = ready(read());
  server.api.create = async () => { throw new Error('Unavailable'); };
  await act(async () => { assert.equal(await read().startNew(), false); });
  assert.equal(ready(read()).id, before.id);
  assert.equal(ready(read()).history, before.history);
  assert.equal(storage.value, 'thread-1');
});

test('a read started before a live turn cannot replace its transcript after the turn finishes', async () => {
  const slow = deferred<StoredConversation>();
  const server = fakeApi(async () => slow.promise);
  const storage = memory();
  const read = await mount({ transport, api: server.api, storage, getContext: () => undefined });
  const before = ready(read());
  let switching: Promise<boolean> | null = null;
  await act(async () => { switching = read().switchTo('slow'); });
  await send(read);
  await act(async () => {
    slow.resolve({ id: 'slow', messages: [message('old-only')] });
    assert.equal(await switching, false);
  });
  assert.equal(ready(read()).id, before.id);
  assert.equal(ready(read()).history, before.history);
  assert.equal(storage.value, 'thread-1');
});

test('a superseded session read cannot replace the selected conversation with old messages', async () => {
  const slow = deferred<StoredConversation>();
  const server = fakeApi(async id => id === 'slow' ? slow.promise : { id, messages: [message('selected-only')] });
  const read = await mount({ transport, api: server.api, getContext: () => undefined });
  let superseded: Promise<boolean> | null = null;
  await act(async () => {
    superseded = read().switchTo('slow');
    assert.equal(await read().switchTo('selected'), true);
  });
  await act(async () => {
    slow.resolve({ id: 'slow', messages: [message('old-only')] });
    assert.equal(await superseded, false);
  });
  assert.equal(ready(read()).session, 'selected');
  assert.deepEqual(ready(read()).history.map(item => item.id), ['selected-only']);
});

test('the site hears of a conversation once, at its first message, and not when an old one goes on', async () => {
  const heard: string[] = [];
  const page = window as Window & { analytics?: unknown };
  page.analytics = { event: (name: string) => heard.push(name) };
  try {
    const server = fakeApi(async id => ({ id, messages: id === 'old' ? [message('before')] : [] }));
    const read = await mount({ transport, api: server.api, getContext: () => undefined });
    assert.deepEqual(heard, []);
    await send(read);
    await send(read);
    assert.deepEqual(heard, ['assistant_started']);
    await act(async () => { await read().startNew(); });
    await send(read);
    assert.deepEqual(heard, ['assistant_started', 'assistant_started']);
    const old = await mount({ transport, api: server.api, storage: memory('old'), getContext: () => undefined });
    await send(old);
    assert.equal(heard.length, 2);
  } finally {
    delete page.analytics;
  }
});

const answers: ChatTransport = { async *open() { yield { type: 'done' } as unknown as Frame; } };
const settled = (ms = 30) => act(async () => { await new Promise((resolve) => setTimeout(resolve, ms)); });

test('a conversation that does not load is read again quietly', async () => {
  let times = 0;
  const { api } = fakeApi(async (id) => { times += 1; if (times < 3) throw new Error('down'); return { id, messages: [message('old')] }; });
  const session = await mount({ transport: answers, api, storage: memory('kept'), getContext: () => undefined, loadRetryDelaysMs: [1, 1] });
  await settled();
  assert.equal(times, 3);
  assert.equal(ready(session()).session, 'kept');
  assert.equal(session().notice, null);
});

test('it never ends in an error: an empty chat with a line, the id is kept, and Retry finds the conversation', async () => {
  let up = false;
  const { api } = fakeApi(async (id) => { if (!up) throw new Error('down'); return { id, messages: [message('old')] }; });
  const storage = memory('kept');
  const session = await mount({ transport: answers, api, storage, getContext: () => undefined, loadRetryDelaysMs: [1] });
  await settled();
  assert.deepEqual([ready(session()).session, ready(session()).history.length, session().notice], [null, 0, 'notLoaded']);
  assert.equal(storage.value, 'kept');
  up = true;
  await act(async () => { session().reload(); });
  await settled();
  assert.deepEqual([ready(session()).session, session().notice], ['kept', null]);
});

test('a refusal is not asked again; a conversation that is gone opens an empty chat with no line', async () => {
  const refused = fakeApi(async () => { throw Object.assign(new Error('no'), { statusCode: 403 }); });
  const first = await mount({ transport: answers, api: refused.api, storage: memory('kept'), getContext: () => undefined, loadRetryDelaysMs: [1, 1] });
  await settled();
  assert.equal(refused.loads.length, 1);
  assert.equal(first().notice, 'notLoaded');
  const gone = fakeApi(async () => { throw new ThreadNotFoundError(); });
  const storage = memory('of-another-account');
  const second = await mount({ transport: answers, api: gone.api, storage, getContext: () => undefined });
  await settled();
  assert.deepEqual([ready(second()).session, second().notice, storage.value], [null, null, null]);
});

test('a chat that cannot answer says so when it opens, and is not closed by it', async () => {
  const { api } = fakeApi();
  const session = await mount({ transport: answers, api: { ...api, available: async () => false }, getContext: () => undefined });
  await settled();
  assert.equal(session().notice, 'closed');
  assert.equal(ready(session()).kind, 'ready');
  const silent = await mount({ transport: answers, api: { ...api, available: async () => { throw new Error('x'); } }, getContext: () => undefined });
  await settled();
  assert.equal(silent().notice, null);
  // The list fails too: the way to a person wins, whichever answer is first.
  for (const wait of [0, 15]) {
    const both = await mount({ transport: answers, loadRetryDelaysMs: [5], getContext: () => undefined, api: {
      ...api, list: async () => { throw new Error('503'); }, available: async () => { await new Promise((done) => setTimeout(done, wait)); return false; },
    } });
    await act(async () => { await new Promise((done) => setTimeout(done, 40)); });
    assert.equal(both().notice, 'closed');
  }
});
