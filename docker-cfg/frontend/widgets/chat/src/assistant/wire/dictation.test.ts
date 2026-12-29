import { describe, expect, it, vi } from 'vitest';

import { createTransport } from './transport';

const json = (status: number, body: unknown, headers: Record<string, string> = {}) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });
const recording = (over: object = {}) => ({ audio: new Blob(['x'], { type: 'audio/webm;codecs=opus' }), signal: new AbortController().signal, ...over });

function connect(answer: () => Response | Promise<Response>, status: unknown = { available: true, dictation: true }) {
  const call = vi.fn<typeof fetch>(async (url) => (String(url).includes('/status/') ? json(200, status) : answer()));
  const before = vi.fn(async () => undefined);
  const transport = createTransport({ baseUrl: 'https://api.test', statusUrl: '/chat/status/', dictationUrl: '/chat/dictation/', getToken: () => 'jwt', visitorToken: () => 'v', beforeDictation: before, streamFetch: call });
  return { call, before, transport, dictation: transport.dictation! };
}

describe('the server half of dictation', () => {
  it('is offered only when status/ says so, and an older server says nothing', async () => {
    const yes = connect(() => json(200, {}));
    const heard = vi.fn();
    expect(yes.dictation.offered()).toBe(false);
    yes.dictation.subscribe(heard);
    await vi.waitFor(() => expect(yes.dictation.offered()).toBe(true));
    expect(heard).toHaveBeenCalledOnce();

    const old = connect(() => json(200, {}), { available: true });
    expect(await old.transport.available!({})).toBe(true);
    expect(old.dictation.offered()).toBe(false);
  });

  it('does not ask status/ a second time when the session has asked', async () => {
    const { transport, dictation, call } = connect(() => json(200, {}));
    await transport.available!({ kind: 'docs' });
    dictation.subscribe(() => undefined);
    expect(call).toHaveBeenCalledOnce();
  });

  it('sends the form of the contract, with the headers of every other call', async () => {
    const { call, before, dictation } = connect(() => json(200, { text: ' Привет ', language: 'RU', sure: true }));
    expect(await dictation.write(recording({ language: 'ru' }))).toEqual({ ok: true, text: 'Привет', language: 'ru', sure: true });
    expect(before).toHaveBeenCalledOnce();
    const [url, init] = call.mock.calls[0]!;
    expect(url).toBe('https://api.test/chat/dictation/');
    const form = init!.body as FormData;
    expect([...form.keys()].sort()).toEqual(['audio', 'language']);
    expect(form.get('language')).toBe('ru');
    expect((form.get('audio') as File).name).toBe('dictation.webm');
    const headers = init!.headers as Headers;
    expect(headers.get('authorization')).toBe('Bearer jwt');
    expect(headers.get('x-visitor-token')).toBe('v');
    // The browser writes it, with the boundary.
    expect(headers.get('content-type')).toBeNull();
  });

  it.each([
    [400, { code: 'no_speech' }, 'no_speech'],
    [400, { code: 'unreadable' }, 'unreadable'],
    [413, null, 'too_large'],
    [500, null, 'failed'],
  ])('%i %o is %s', async (status, body, why) => {
    expect(await connect(() => json(status, body)).dictation.write(recording())).toEqual({ ok: false, why });
  });

  it('429 carries the wait', async () => {
    expect(await connect(() => json(429, { code: 'rate_limited' }, { 'retry-after': '40' })).dictation.write(recording())).toEqual({ ok: false, why: 'rate_limited', retryAfter: 40 });
  });

  it.each([[404, 'absent'], [503, 'unavailable']])('%i takes the offer back', async (status, why) => {
    const { transport, dictation } = connect(() => json(status, null));
    await transport.available!({});
    expect(dictation.offered()).toBe(true);
    expect(await dictation.write(recording())).toEqual({ ok: false, why });
    expect(dictation.offered()).toBe(false);
  });

  it('no network is an answer, not an exception; an empty text is silence', async () => {
    expect(await connect(() => Promise.reject(new TypeError('offline'))).dictation.write(recording())).toEqual({ ok: false, why: 'network' });
    expect(await connect(() => json(200, { text: ' ', language: null, sure: false })).dictation.write(recording())).toEqual({ ok: false, why: 'no_speech' });
  });

  it('a transport without the route has none', () => {
    expect(createTransport({ baseUrl: '', statusUrl: '/status/' }).dictation).toBeUndefined();
  });
});
