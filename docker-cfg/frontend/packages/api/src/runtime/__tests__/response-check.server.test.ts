// @vitest-environment node
/** On the server a lazy schema is waited for, and the answer cleaned: what a server component hands on stands in the page's HTML. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

import { resetRuntimeSlots } from './reset-runtime';

const URL_ = '/apix/catalog/v1/titles/';
const Title = z.object({ ok: z.boolean(), count: z.number().default(7) });
const gone = () => Promise.reject(new Error('gone'));
const mutator = async () => (await import('../orval-mutator')).djangoFetch;
const settled = () => new Promise((resolve) => setTimeout(resolve, 20));
const answers = (body: unknown) => vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } })));

beforeEach(async () => {
  vi.unstubAllGlobals();
  resetRuntimeSlots();
  vi.resetModules();
  (await import('../api-origin')).configureApi({ apiUrl: 'https://api.example.test', allowRelative: false });
});

describe('on the server', () => {
  it('waits and cleans by default, so that a field outside the contract reaches no page', async () => {
    answers({ ok: true, secret: 'x' });
    const fetchIt = await mutator();
    await expect(fetchIt(URL_, { schema: async () => Title })).resolves.toEqual({ ok: true, count: 7 });
  });

  it('a refused request leaves no unhandled rejection of its schema', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{"detail":"no"}', { status: 404, headers: { 'content-type': 'application/json' } })));
    const unhandled = vi.fn();
    process.on('unhandledRejection', unhandled);
    const fetchIt = await mutator();
    await expect(fetchIt(URL_, { schema: gone })).rejects.toMatchObject({ statusCode: 404 });
    await settled();
    expect(unhandled).not.toHaveBeenCalled();
    process.off('unhandledRejection', unhandled);
  });

  it('gives the answer all the same when the schema cannot load, unless certainty is asked for', async () => {
    answers({ ok: true });
    await expect((await mutator())(URL_, { schema: gone })).resolves.toEqual({ ok: true });
    await expect((await mutator())(URL_, { schema: gone, validation: 'strict' })).rejects.toMatchObject({ name: 'SchemaUnavailableError' });
  });
});
