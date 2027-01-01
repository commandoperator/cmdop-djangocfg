// @vitest-environment jsdom
import assert from 'node:assert/strict';
import { act, createElement, StrictMode, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterAll, afterEach, beforeAll, expect, test, vi } from 'vitest';

import { ChatProvider } from '../../../chat/store/provider';
import { useChatStore } from '../../../chat/store/hooks';
import { useDraft, type DraftApi } from '../../../chat/store/composing/use-draft';
import { createChatStore, type ChatStore } from '../../../chat/store/store';
import type { ChatAdapter, StreamChunk } from '../../../chat/core';
import type { Frame } from '../../wire/frames';
import type { StoredConversation, StoredThread } from '../../wire/stored';
import { createTransport, ThreadNotFoundError, type ChatTransport } from '../../wire/transport';
import type { SessionStorage, ThreadApi } from '../threads/sessions';
import { useSession, type Session, type SessionDeps } from './use-session';

const roots: Root[] = [];
beforeAll(() => { vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); });
afterAll(() => { vi.unstubAllGlobals(); });
afterEach(async () => {
  await act(async () => { for (const root of roots.splice(0)) root.unmount(); });
  document.body.replaceChildren();
});

const row = (id: string): StoredThread => ({ id, title: id, last_message_at: '2026-12-04T00:00:00Z', message_count: 1 });
const history = (id: string): StoredConversation => ({ id, messages: [{
  id: id + '-answer', seq: 1, role: 'assistant', text: id, status: 'done',
  parts: [], error_code: null, created_at: '2026-12-04T00:00:00Z',
}] });
const done: Frame = { type: 'done', finish_reason: 'stop', tokens_in: null, tokens_out: null, cost_usd: null, replayed: false };
const run: Frame = { type: 'run', version: 1, thread_id: 'A-old', message_id: 'stream-answer', client_id: 'client', seq: 2 };

function deferred<T>() {
  let resolve: (value: T) => void = () => { throw new Error('Deferred not initialized'); };
  let reject: (error: unknown) => void = () => { throw new Error('Deferred not initialized'); };
  const promise = new Promise<T>((finish, fail) => { resolve = finish; reject = fail; });
  return { promise, resolve, reject };
}

function memory(initial: string | null) {
  const writes: (string | null)[] = [];
  let value = initial;
  const storage: SessionStorage = {
    read: () => value,
    write: id => { value = id; writes.push(id); },
  };
  return { storage, writes, value: () => value };
}

/** Real wire decoder and response body; the fixture has no network or provider. */
function heldSse() {
  const opened = deferred<void>();
  const signals: AbortSignal[] = [];
  let controller: ReadableStreamDefaultController<Uint8Array> | null = null;
  let cancelled = false;
  let closed = false;
  const encode = (frame: Frame) => new TextEncoder().encode('data: ' + JSON.stringify(frame) + '\n\n');
  const transport = createTransport({
    baseUrl: 'https://synthetic.invalid',
    streamFetch: async (_input, init) => {
      assert.ok(init?.signal);
      signals.push(init.signal);
      const body = signals.length === 1
        ? new ReadableStream<Uint8Array>({
          start(value) { controller = value; value.enqueue(encode(run)); opened.resolve(undefined); },
          cancel() { cancelled = true; },
        })
        : new ReadableStream<Uint8Array>({
          start(value) { value.enqueue(encode(run)); value.enqueue(encode(done)); value.close(); },
        });
      return new Response(body, { headers: { 'content-type': 'text/event-stream' } });
    },
  });
  return {
    transport, signals, opened: opened.promise, cancelled: () => cancelled,
    finish() {
      if (!cancelled && !closed && controller) { closed = true; controller.close(); }
    },
  };
}

type Mounted = { session: Session; store: ChatStore; draft: DraftApi };
async function host(depsFor: (account: string) => SessionDeps) {
  const node = document.createElement('div');
  document.body.append(node);
  const root = createRoot(node);
  roots.push(root);
  let latest: Mounted | null = null;
  function Probe({ session, open }: { session: Session; open: boolean }) {
    const store = useChatStore();
    const draft = useDraft();
    const thread = session.thread;
    useEffect(() => {
      if (thread.kind === 'ready') store.load(thread.history);
    }, [store, thread]);
    latest = { session, store, draft };
    return createElement('output', { hidden: !open }, thread.kind === 'ready' ? thread.session : thread.kind);
  }
  function Lifetime({ account, open }: { account: string; open: boolean }) {
    const session = useSession(depsFor(account));
    return <ChatProvider adapter={session.adapter}><Probe session={session} open={open} /></ChatProvider>;
  }
  return {
    async render(account: string | null, version = 1, open = true) {
      await act(async () => {
        root.render(account === null ? null : createElement(Lifetime, { key: JSON.stringify([account, version]), account, open }));
      });
    },
    read() { assert.ok(latest); return latest; },
  };
}

test.each(['A-to-B-to-A', 'logout'])('disposing an accepted SSE stops its transport and callbacks: %s', async replacement => {
  const wire = heldSse();
  const a = memory('A-old'), b = memory('B-old');
  const loads: string[] = [];
  const api: ThreadApi = {
    async list() { return []; },
    async create() { return row('created'); },
    async load(id) { loads.push(id); return history(id); },
  };
  const view = await host(account => ({
    transport: wire.transport, api, storage: account === 'A' ? a.storage : b.storage, getContext: () => undefined,
  }));
  await view.render('A');
  const old = view.read();
  let sending: Promise<void> | null = null;
  await act(async () => {
    sending = old.store.send({ text: 'First A prompt' });
    await wire.opened;
    await old.store.send({ text: 'Queued A prompt' });
  });
  assert.equal(old.store.getState().queue.items.length, 1);

  if (replacement === 'A-to-B-to-A') {
    await view.render('B', 2);
    await view.render('A', 3);
    await act(async () => { await view.read().session.switchTo('A-current'); });
  } else {
    await view.render(null);
  }
  const releasedAtUnmount = wire.cancelled();
  const loadsBeforeLate = loads.length;
  const writesBeforeLate = a.writes.length;
  const expectedRemembered = a.value();
  await act(async () => { wire.finish(); await sending; });

  expect({
    aborted: wire.signals[0]?.aborted,
    releasedAtUnmount,
    dispatched: wire.signals.length,
    queued: old.store.getState().queue.items.length,
    lateLoads: loads.slice(loadsBeforeLate),
    lateWrites: a.writes.slice(writesBeforeLate),
    remembered: a.value(),
  }).toEqual({
    aborted: true, releasedAtUnmount: true, dispatched: 1, queued: 0,
    lateLoads: [], lateWrites: [], remembered: expectedRemembered,
  });
});

test('same lifetime rerenders and close/reopen preserve store, history and draft', async () => {
  const stored = memory('A-history');
  let loads = 0;
  const transport: ChatTransport = { async *open() { yield done; } };
  const api: ThreadApi = {
    async list() { return []; }, async create() { return row('new'); },
    async load(id) { loads += 1; return history(id); },
  };
  const view = await host(() => ({ transport, api, storage: stored.storage, getContext: () => undefined }));
  await view.render('A', 7);
  const initial = view.read();
  await act(async () => { initial.draft.setText('Keep this draft'); });
  await view.render('A', 7, false);
  await view.render('A', 7, true);
  assert.equal(view.read().store, initial.store);
  assert.equal(view.read().draft.draft.text, 'Keep this draft');
  assert.equal(loads, 1);
  assert.equal(stored.value(), 'A-history');
  assert.deepEqual(view.read().store.getState().transcript.ids, ['A-history-answer']);
});

test('a late first-send creation and retained actions cannot act for a disposed lifetime', async () => {
  const created = deferred<StoredThread>();
  const creating = deferred<void>();
  const remembered = memory(null);
  const calls: string[] = [];
  const transport: ChatTransport = { async *open() { calls.push('stream'); yield done; } };
  const api: ThreadApi = {
    async list() { calls.push('list'); return []; },
    async create() { calls.push('create'); creating.resolve(undefined); return created.promise; },
    async load(id) { calls.push('load:' + id); return history(id); },
  };
  const view = await host(() => ({ transport, api, storage: remembered.storage, getContext: () => undefined }));
  await view.render('A');
  const old = view.read();
  let sending: Promise<void> | null = null;
  await act(async () => { sending = old.store.send({ text: 'Old question' }); await creating.promise; });
  const signal = old.store.getState().inFlight?.signal;
  assert.ok(signal);
  await view.render(null);
  await view.render('A', 3);
  await act(async () => { await view.read().session.switchTo('A-current'); });
  const before = calls.length, writes = remembered.writes.length;
  await act(async () => {
    old.session.reload();
    old.session.refreshSessions();
    assert.equal(await old.session.startNew(), false);
    assert.equal(await old.session.switchTo('A-other'), false);
    await assert.rejects(old.session.sendFeedback('old-answer', {}), { name: 'AbortError' });
    created.resolve(row('A-created-too-late'));
    await sending;
  });
  assert.equal(signal.aborted, true);
  assert.deepEqual(calls.slice(before), []);
  assert.deepEqual(remembered.writes.slice(writes), []);
  assert.equal(remembered.value(), 'A-current');
});

test('an aborted missing-thread restore cannot clear replacement history or start a fallback list', async () => {
  const missing = deferred<StoredConversation>();
  const remembered = memory('A-missing');
  const signals: AbortSignal[] = [];
  let lists = 0;
  const api: ThreadApi = {
    async list() { lists += 1; return []; },
    async create() { return row('unused'); },
    async load(id, signal) {
      signals.push(signal);
      return id === 'A-missing' ? missing.promise : history(id);
    },
  };
  const transport: ChatTransport = { async *open() { yield done; } };
  const view = await host(() => ({ transport, api, storage: remembered.storage, getContext: () => undefined }));
  await view.render('A');
  await view.render(null);
  remembered.storage.write('A-current');
  await view.render('A', 3);
  const writes = remembered.writes.length;
  await act(async () => { missing.reject(new ThreadNotFoundError()); });
  assert.equal(signals[0]?.aborted, true);
  assert.equal(lists, 0);
  assert.deepEqual(remembered.writes.slice(writes), []);
  assert.equal(remembered.value(), 'A-current');
});

test('pending reconciliation and history-list reads are aborted and cannot overwrite a new lifetime', async () => {
  const wire = heldSse();
  const reconciliation = deferred<StoredConversation>(), listing = deferred<StoredThread[]>();
  const reconciling = deferred<void>();
  const remembered = memory('A-old');
  const signals: AbortSignal[] = [];
  let loads = 0;
  const api: ThreadApi = {
    async list(signal) { signals.push(signal); return listing.promise; },
    async create() { return row('unused'); },
    async load(id, signal) {
      loads += 1;
      if (loads === 2) {
        signals.push(signal);
        reconciling.resolve(undefined);
        return reconciliation.promise;
      }
      return history(id);
    },
  };
  const view = await host(() => ({ transport: wire.transport, api, storage: remembered.storage, getContext: () => undefined }));
  await view.render('A');
  const old = view.read();
  let sending: Promise<void> | null = null;
  await act(async () => { sending = old.store.send({ text: 'Old turn' }); await wire.opened; });
  await act(async () => { wire.finish(); await sending; await reconciling.promise; old.session.refreshSessions(); });
  await view.render(null);
  remembered.storage.write('A-current');
  await view.render('A', 3);
  const before = loads, writes = remembered.writes.length;
  await act(async () => {
    reconciliation.resolve(history('A-old'));
    listing.resolve([row('old-only')]);
  });
  assert.equal(signals.length, 2);
  assert.ok(signals.every(signal => signal.aborted));
  assert.equal(loads, before);
  assert.deepEqual(remembered.writes.slice(writes), []);
  assert.equal(remembered.value(), 'A-current');
});

test('StrictMode effect replay cannot revive a prior feedback creation callback', async () => {
  const created = deferred<StoredThread>();
  const remembered = memory(null);
  let streamOpens = 0;
  const transport: ChatTransport = { async *open() { streamOpens += 1; yield done; } };
  const api: ThreadApi = {
    async list() { return []; }, async create() { return created.promise; },
    async load(id) { return history(id); },
  };
  let latest: Session | null = null;
  let sending: Promise<unknown> | null = null;
  function Replay() {
    const session = useSession({ transport, api, storage: remembered.storage, getContext: () => undefined });
    latest = session;
    const { sendFeedback } = session;
    useEffect(() => {
      sending ??= sendFeedback('first-setup', {}).catch((error: unknown) => error);
    }, [sendFeedback]);
    return null;
  }
  const node = document.createElement('div');
  document.body.append(node);
  const root = createRoot(node);
  roots.push(root);
  await act(async () => { root.render(createElement(StrictMode, null, createElement(Replay))); });
  await act(async () => {
    assert.ok(latest);
    assert.equal(await latest.switchTo('A-current'), true);
  });
  const writes = remembered.writes.length;
  await act(async () => {
    created.resolve(row('A-first-setup'));
    const error: unknown = await sending;
    expect(error).toMatchObject({ name: 'AbortError' });
  });
  assert.equal(streamOpens, 0);
  assert.deepEqual(remembered.writes.slice(writes), []);
  assert.equal(remembered.value(), 'A-current');
});

test('unmounting a provider does not dispose a caller-owned shared store', async () => {
  const opened = deferred<AbortSignal>();
  const adapter: ChatAdapter = {
    async sendMessage(input) {
      opened.resolve(input.signal);
      return new ReadableStream<StreamChunk>();
    },
  };
  const store = createChatStore({ adapter, makeId: () => 'external-turn', now: () => 0 });
  const node = document.createElement('div');
  document.body.append(node);
  const root = createRoot(node);
  roots.push(root);
  await act(async () => { root.render(<ChatProvider adapter={adapter} store={store}>{null}</ChatProvider>); });
  const sending = store.send({ text: 'Owned by the caller' });
  const signal = await opened.promise;
  await act(async () => { root.render(null); });
  assert.equal(signal.aborted, false);
  store.stop();
  await sending;
});

test('ordinary Stop releases busy and permits New chat within the same lifetime', async () => {
  const wire = heldSse();
  const remembered = memory('A-history');
  let loads = 0;
  const api: ThreadApi = {
    async list() { return []; }, async create() { return row('A-after-stop'); },
    async load(id) { loads += 1; return history(id); },
  };
  const view = await host(() => ({ transport: wire.transport, api, storage: remembered.storage, getContext: () => undefined }));
  await view.render('A');
  let sending: Promise<void> | null = null;
  await act(async () => { sending = view.read().store.send({ text: 'Stop this turn' }); await wire.opened; });
  assert.equal(view.read().session.busy, true);
  await act(async () => { view.read().store.stop(); await sending; });
  assert.equal(view.read().session.busy, false);
  assert.equal(wire.cancelled(), true);
  assert.equal(loads, 1);
  await act(async () => { assert.equal(await view.read().session.startNew(), true); });
  assert.equal(remembered.value(), 'A-after-stop');
});
