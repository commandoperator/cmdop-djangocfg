// @vitest-environment jsdom
/** A schema named by a function: in a browser the answer goes ahead of its check; on the server and in `strict` it waits. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

import { resetRuntimeSlots } from './reset-runtime';

const URL_ = '/apix/catalog/v1/titles/';
const Title = z.object({ ok: z.boolean(), count: z.number().default(7) });
const gone = () => Promise.reject(new Error('Loading chunk 12 failed'));
const events: unknown[] = [];
let stop = () => {};

function answers(body: unknown, type = 'application/json') {
  const fetch = vi.fn(async () => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status: 200, headers: { 'content-type': type } }));
  vi.stubGlobal('fetch', fetch);
  return fetch;
}
const mutator = async () => (await import('../orval-mutator')).djangoFetch;
const settled = () => new Promise((resolve) => setTimeout(resolve, 20));

beforeEach(async () => {
  vi.unstubAllGlobals();
  resetRuntimeSlots();
  vi.resetModules();
  events.length = 0;
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.stubGlobal('requestIdleCallback', (run: () => void) => setTimeout(run, 0));
  (await import('../api-origin')).configureApi({ apiUrl: 'https://api.example.test', allowRelative: false });
  stop = (await import('../validation-events')).onValidationError((detail) => events.push(detail));
});
afterEach(() => {
  stop();
  vi.restoreAllMocks();
});

describe('in a browser, by default', () => {
  it('gives the answer as it was sent, before the schema is even asked for', async () => {
    answers({ ok: true, extra: 1 });
    const schema = vi.fn(async () => Title);
    const fetchIt = await mutator();
    await expect(fetchIt(URL_, { schema })).resolves.toEqual({ ok: true, extra: 1 });
    expect(schema).not.toHaveBeenCalled();
    await settled();
    expect(schema).toHaveBeenCalledTimes(1);
    expect(events).toEqual([]);
  });

  it('tells the monitor of an answer that misses the contract', async () => {
    answers({ ok: 'no' });
    await expect((await mutator())(URL_, { schema: async () => Title })).resolves.toEqual({ ok: 'no' });
    await vi.waitFor(() => expect(events).toHaveLength(1));
    expect(events[0]).toMatchObject({ operation: `GET ${URL_}`, response: { ok: 'no' } });
  });

  it('loses nothing when the schema cannot load, and says so once', async () => {
    answers({ ok: true });
    const unhandled = vi.fn();
    process.on('unhandledRejection', unhandled);
    const fetchIt = await mutator();
    await expect(fetchIt(URL_, { schema: gone })).resolves.toEqual({ ok: true });
    await expect(fetchIt(URL_, { schema: gone })).resolves.toEqual({ ok: true });
    await settled();
    expect(console.error).toHaveBeenCalledTimes(1);
    expect(unhandled).not.toHaveBeenCalled();
    process.off('unhandledRejection', unhandled);
  });

  it('still refuses a page of HTML in place of JSON', async () => {
    answers('<html></html>', 'text/html');
    await expect((await mutator())(URL_, { schema: async () => Title })).rejects.toMatchObject({ name: 'APIError' });
  });

  it('checks before it answers when the schema is given directly, as clients generated earlier do', async () => {
    answers({ ok: true, extra: 1 });
    await expect((await mutator())(URL_, { schema: Title })).resolves.toEqual({ ok: true, count: 7 });
  });
});

describe('strict', () => {
  const strict = { validation: 'strict' } as const;

  it('waits, cleans and refuses', async () => {
    const fetchIt = await mutator();
    answers({ ok: true, extra: 1 });
    await expect(fetchIt(URL_, { ...strict, schema: async () => Title })).resolves.toEqual({ ok: true, count: 7 });
    answers({ ok: 'no' });
    await expect(fetchIt(URL_, { ...strict, schema: async () => Title })).rejects.toMatchObject({ name: 'ZodError' });
  });

  it('does not send a write whose schema cannot load', async () => {
    const fetch = answers({ ok: true });
    await expect((await mutator())(URL_, { ...strict, method: 'POST', body: '{}', schema: gone })).rejects.toMatchObject({ name: 'SchemaUnavailableError', sent: false });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('sends a write once its schema is there', async () => {
    const order: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async () => { order.push('fetch'); return new Response('{"ok":true}', { headers: { 'content-type': 'application/json' } }); }));
    await (await mutator())(URL_, { ...strict, method: 'POST', body: '{}', schema: async () => { order.push('schema'); return Title; } });
    expect(order).toEqual(['schema', 'fetch']);
  });

  it('asks for the schema of a read once more, then says that it is the schema', async () => {
    answers({ ok: true });
    const fetchIt = await mutator();
    const second = vi.fn().mockRejectedValueOnce(new Error('line')).mockResolvedValue(Title);
    await expect(fetchIt(URL_, { ...strict, schema: second })).resolves.toEqual({ ok: true, count: 7 });
    await expect(fetchIt(URL_, { ...strict, schema: gone })).rejects.toMatchObject({ name: 'SchemaUnavailableError', sent: true });
  });
});
