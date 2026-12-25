import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { readRequestHuman } from '../../../chat/blocks';
import { sendRequest, submitLead } from './lead';
import { createVisitorStore } from './visitor';

const FORM = { email: 'ann@example.com', consent: true as const, consent_version: '2026-12' };

function memory() {
  const data = new Map<string, string>();
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k) };
}

describe('request_human payload', () => {
  it('reads the server consent and keeps only known fields', () => {
    const data = readRequestHuman({ summary: 'S', consent: { text: 'We pass it on.', version: '2026-12' }, fields: ['email', 'fax', 'name'], state: 'sent' });
    expect(data).toEqual({ summary: 'S', consent: { text: 'We pass it on.', version: '2026-12' }, fields: ['name', 'email'], state: 'sent' });
  });
  it('draws nothing without consent text or a way to reach the visitor', () => {
    expect(readRequestHuman({ summary: 'S', fields: ['email'] })).toBeNull();
    expect(readRequestHuman({ consent: { text: 'T', version: '1' }, fields: ['name', 'note'] })).toBeNull();
  });
});

describe('submitLead', () => {
  it('posts the form with the visitor token, never a cookie', async () => {
    const call = vi.fn<typeof globalThis.fetch>(async () => new Response(JSON.stringify({ id: 'h1', state: 'requested' }), { status: 201 }));
    const store = createVisitorStore('k', memory());
    store.setToken('signed');
    expect(await submitLead({ baseUrl: 'https://api.test', mount: '/cfg/chat', threadId: 't1', form: FORM, store, fetch: call })).toEqual({ id: 'h1', state: 'requested' });
    const [url, init] = call.mock.calls[0]!;
    expect(url).toBe('https://api.test/cfg/chat/threads/t1/handoff/');
    expect(init).toMatchObject({ method: 'POST', credentials: 'omit', headers: { 'X-Visitor-Token': 'signed' } });
    expect(JSON.parse(init!.body as string)).toEqual(FORM);
  });
  it('a signed-in user sends the bearer instead', async () => {
    const call = vi.fn<typeof globalThis.fetch>(async () => new Response('{"id":"h1","state":"requested"}', { status: 200 }));
    await submitLead({ baseUrl: '', mount: '/cfg/chat', threadId: 't1', form: FORM, getToken: () => 'jwt', fetch: call });
    expect(call.mock.calls[0]![1]!.headers).toMatchObject({ Authorization: 'Bearer jwt' });
  });
  it('a refusal rejects with its code', async () => {
    const call = vi.fn<typeof globalThis.fetch>(async () => new Response('{"code":"rate_limited"}', { status: 429 }));
    await expect(submitLead({ baseUrl: '', mount: '/cfg/chat', threadId: 't1', form: FORM, fetch: call })).rejects.toMatchObject({ code: 'rate_limited' });
  });
});

describe('what the site hears', () => {
  const heard: unknown[][] = [];
  const answer = (status: number, body: object) => vi.fn<typeof globalThis.fetch>(async () => new Response(JSON.stringify(body), { status }));
  const api = { baseUrl: '', mount: '/cfg/chat', threadId: 't1' };

  beforeEach(() => {
    heard.length = 0;
    vi.stubGlobal('window', { analytics: { event: (...args: unknown[]) => heard.push(args) } });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('a new contact is a lead; the one stored before and a refusal are not; no contact travels', async () => {
    await submitLead({ ...api, form: FORM, fetch: answer(201, { id: 'h1', state: 'requested' }) });
    await submitLead({ ...api, form: FORM, fetch: answer(200, { id: 'h1', state: 'requested' }) });
    await submitLead({ ...api, form: FORM, fetch: answer(429, { code: 'rate_limited' }) }).catch(() => undefined);
    expect(heard).toEqual([['generate_lead', { source: 'assistant' }]]);
  });

  it('a request counts once however often it is pressed, and not when it was refused', async () => {
    const send = (requestId: string, state: string) => sendRequest({ ...api, requestId, body: {}, fetch: answer(200, { state }) });
    await send('r1', 'refused');
    await send('r2', 'sent');
    await send('r2', 'sent');
    expect(heard).toEqual([['assistant_request_sent', { source: 'assistant' }]]);
  });

  it('analytics that fails or is absent does not touch the form', async () => {
    vi.stubGlobal('window', { analytics: { event: () => { throw new Error('x'); } } });
    await expect(submitLead({ ...api, form: FORM, fetch: answer(201, { id: 'h1', state: 'requested' }) })).resolves.toMatchObject({ id: 'h1' });
    vi.stubGlobal('window', {});
    await expect(submitLead({ ...api, form: FORM, fetch: answer(201, { id: 'h2', state: 'requested' }) })).resolves.toMatchObject({ id: 'h2' });
  });
});
