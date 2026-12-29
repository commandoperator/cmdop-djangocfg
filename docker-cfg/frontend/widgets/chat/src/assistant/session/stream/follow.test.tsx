// @vitest-environment jsdom
/** A page opened again in the middle of an answer: the answer grows to its end, Stop works, and nobody meets "busy". */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { selectMessages } from '../../../chat/core';
import { createChatStore } from '../../../chat/store';
import type { Frame } from '../../wire/frames';
import type { AttachInput, ChatTransport } from '../../wire/transport';
import type { StoredConversation, StoredMessage } from '../../wire/stored';
import { createStreamAdapter } from './adapter';
import { fromStoredThread } from './from-stored';
import { useSession, type Session } from './use-session';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const step = (id: string, seq: number, status = 'ok') => ({ v: 1, step_id: id, seq, kind: 'tool', name: 'lookup', meta: { status, label: id } });
const message = (over: Partial<StoredMessage>): StoredMessage => ({
  id: 'a1', seq: 2, role: 'assistant', text: 'The villa has', parts: [{ kind: 'card', data: { n: 0 } }], trace: null, status: 'running', error_code: null,
  created_at: '2026-12-22T10:00:00Z', ...over,
});
const question = message({ id: 'u1', seq: 1, role: 'user', text: 'Tell me', parts: [], status: 'done' });
const RUN = { type: 'run', thread_id: 't1', message_id: 'a1', client_id: null, seq: 2, resume: true } as unknown as Frame;
const text = (delta: string) => ({ type: 'text_delta', delta }) as Frame;
const card = (n: number) => ({ type: 'ui_payload', kind: 'card', data: { n } }) as Frame;
const DONE = { type: 'done' } as unknown as Frame;

/** A transport whose follow is fed by the test. */
function fed() {
  const asked: AttachInput[] = [];
  const cancelled: object[] = [];
  let push: (frame: Frame | null) => void = () => undefined;
  const transport: ChatTransport = {
    open: vi.fn(async function* (): AsyncGenerator<Frame> {}),
    async *attach(input) {
      asked.push(input);
      const queue: (Frame | null)[] = [];
      let wake: () => void = () => undefined;
      push = (frame) => { queue.push(frame); wake(); };
      input.signal.addEventListener('abort', () => push(null));
      for (;;) {
        while (queue.length === 0) await new Promise<void>((resolve) => { wake = resolve; });
        const frame = queue.shift()!;
        if (frame === null) return;
        yield frame;
      }
    },
    cancel: async (input) => void cancelled.push(input),
  };
  return { transport, asked, cancelled, push: async (...frames: (Frame | null)[]) => { for (const f of frames) push(f); await tick(); } };
}
const tick = () => new Promise((resolve) => setTimeout(resolve, 5));
const messages = { rejected: () => 'rejected', streamError: () => 'broken', failed: 'failed' };

describe('the store goes on with a stored answer', () => {
  const open = (stored: StoredMessage[], onInterrupted = vi.fn()) => {
    const wire = fed();
    const adapter = createStreamAdapter({ transport: wire.transport, threadFor: async () => 't1', getContext: () => undefined, onStatus: () => undefined, onInterrupted, messages, coalesceMs: 0, resumeDelaysMs: [] });
    let n = 0;
    const store = createChatStore({ adapter, makeId: () => `m${n++}`, now: () => 0 });
    store.load(fromStoredThread(stored, 'failed', true));
    const last = () => selectMessages(store.getState().transcript).at(-1)!;
    const words = () => last().parts.map((p) => (p.type === 'text' ? p.text : p.type)).join('|');
    return { wire, store, last, words, onInterrupted };
  };

  it('asks for what it does not hold, grows the same text, and redraws the stored cards in place', async () => {
    const { wire, store, last, words } = open([question, message({ trace: { steps: [step('s1', 1)] } })]);
    await tick();
    expect(wire.asked).toHaveLength(1);
    expect(wire.asked[0]).toMatchObject({ threadId: 't1', messageId: 'a1', after: 0, textOffset: 'The villa has'.length });
    expect(store.getState().inFlight).not.toBeNull();
    await wire.push(RUN, text(' three'), { type: 'trace_step', step: { stepId: 's1', seq: 1, kind: 'tool', name: 'lookup', meta: { status: 'ok', label: 's1' } } } as unknown as Frame, card(0), text(' bedrooms.'));
    expect(words()).toBe('tool|The villa has three bedrooms.|data');
    await wire.push(card(1), DONE);
    expect(words()).toBe('tool|The villa has three bedrooms.|data|data');
    expect(last().status.state).toBe('complete');
    expect(store.getState().inFlight).toBeNull();
    expect(wire.transport.open).not.toHaveBeenCalled();
  });

  it('goes on behind a card that stood in the text, and in the last piece after it', async () => {
    const at = (n: number, text_offset: number) => ({ kind: 'card', data: { n }, text_offset });
    const behind = open([question, message({ parts: [at(0, 0), at(1, 'The villa has'.length)] })]);
    await tick();
    expect(behind.wire.asked[0]).toMatchObject({ textOffset: 'The villa has'.length });
    await behind.wire.push(RUN, card(0), card(1), text(' three'), text(' bedrooms.'), card(2), text(' Call us.'), DONE);
    expect(behind.words()).toBe('data|The villa has|data| three bedrooms.|data| Call us.');
    const inside = open([question, message({ parts: [at(0, 3)] })]);
    await tick();
    await inside.wire.push(RUN, card(0), text(' three.'), DONE);
    expect(inside.words()).toBe('The|data| villa has three.');
  });

  it('a prompt written meanwhile waits for the end, instead of meeting 409', async () => {
    const { wire, store } = open([question, message({})]);
    await tick();
    void store.send({ text: 'And the price?' });
    expect(store.getState().queue.items).toHaveLength(1);
    expect(wire.transport.open).not.toHaveBeenCalled();
    await wire.push(RUN, DONE);
    expect(wire.transport.open).toHaveBeenCalledTimes(1);
  });

  it('Stop asks the server to stop this answer; leaving the room does not', async () => {
    const first = open([question, message({})]);
    await tick();
    first.store.stop();
    await tick();
    expect(first.wire.cancelled).toEqual([{ threadId: 't1', messageId: 'a1' }]);
    expect(first.last().status.state).toBe('interrupted');
    const second = open([question, message({})]);
    await tick();
    second.store.leaveRoom();
    await tick();
    expect(second.wire.cancelled).toEqual([]);
  });

  it('a load during a follow replaces it: the old one touches nothing (StrictMode, a reseed)', async () => {
    const { wire, store, words, last } = open([question, message({})]);
    await tick();
    store.leaveRoom();
    store.load(fromStoredThread([question, message({ text: 'The villa has three' })], 'failed', true));
    await tick();
    expect(last().status.state).toBe('streaming');
    expect(wire.asked).toHaveLength(2);
    await wire.push(RUN, text(' bedrooms.'), DONE);
    expect(words()).toContain('The villa has three bedrooms.');
    expect(store.getState().inFlight).toBeNull();
  });

  it('a follow that ends without a closing frame is handed to the host', async () => {
    const { wire, last, onInterrupted } = open([question, message({})]);
    await tick();
    await wire.push(RUN, null);
    expect(last().status.state).toBe('interrupted');
    expect(onInterrupted).toHaveBeenCalledTimes(1);
  });

  it('a finished answer, or a running one that is not the last, is not followed', async () => {
    const done = open([question, message({ status: 'done' })]);
    const older = open([question, message({}), message({ id: 'u2', role: 'user', status: 'done', parts: [] })]);
    await tick();
    expect(done.wire.asked).toHaveLength(0);
    expect(older.wire.asked).toHaveLength(0);
  });
});

describe('useSession', () => {
  let host: HTMLDivElement;
  let root: Root;
  beforeEach(() => { host = document.createElement('div'); root = createRoot(host); });
  afterEach(() => act(() => root.unmount()));

  const mount = async (transport: ChatTransport, answers: StoredConversation[]) => {
    let session!: Session;
    const load = vi.fn(async () => answers.length > 1 ? answers.shift()! : answers[0]!);
    const api = { load, create: vi.fn(), list: async () => [{ id: 't1', title: '', last_message_at: '', message_count: 2 }] } as never;
    const storage = { read: () => 't1', write: () => undefined } as never;
    const Probe = () => { session = useSession({ transport, api, storage, getContext: () => undefined }); return null; };
    await act(async () => { root.render(<Probe />); await tick(); });
    return { get: () => session, load };
  };
  const state = (session: Session) => session.thread.kind === 'ready' ? session.thread.history.at(-1)!.status.state : session.thread.kind;

  it('marks the running last answer for the store when the transport can follow', async () => {
    const { get } = await mount(fed().transport, [{ id: 't1', messages: [question, message({})] }]);
    expect(state(get())).toBe('streaming');
    expect(get().notice).toBeNull();
  });

  it('without `attach` it reads the thread until the answer is there', async () => {
    const { transport } = fed();
    delete transport.attach;
    const { get } = await mount(transport, [
      { id: 't1', messages: [question, message({})] },
      { id: 't1', messages: [question, message({ text: 'The villa has three bedrooms.', status: 'done' })] },
    ]);
    expect(state(get())).toBe('complete');
    expect(get().notice).toBeNull();
  });
});

