import { afterEach, expect, test, vi } from 'vitest';
import { auth } from '@djangocfg/api';
import { sessionStreamFetch } from './session-stream-fetch';

afterEach(() => vi.restoreAllMocks());

function session({ expired = false, access = 'old', refresh = 'refresh' }: { expired?: boolean; access?: string | null; refresh?: string | null } = {}) {
  let token = access;
  let refreshToken = refresh;
  let stale = expired;
  vi.spyOn(auth, 'getToken').mockImplementation(() => token);
  vi.spyOn(auth, 'getRefreshToken').mockImplementation(() => refreshToken);
  vi.spyOn(auth, 'needsRefresh').mockImplementation(() => stale);
  vi.spyOn(auth, 'getWithCredentials').mockReturnValue(true);
  const rotate = vi.spyOn(auth, 'refreshNow').mockImplementation(async () => { token = 'fresh'; stale = false; return token; });
  const clear = vi.spyOn(auth, 'clearSession').mockImplementation(() => { token = null; refreshToken = null; });
  const expiredNotice = vi.spyOn(auth, 'notifySessionExpired').mockImplementation(() => {});
  const unauthorized = vi.spyOn(auth, 'notifyUnauthorized').mockImplementation(() => {});
  return { rotate, clear, expiredNotice, unauthorized };
}

const sendInit = { method: 'POST', headers: { Authorization: 'Bearer old' }, body: '{"client_id":"same"}' };
const ok = () => new Response('data: {"type":"done"}\n\n', { headers: { 'content-type': 'text/event-stream' } });
const denied = () => new Response('{}', { status: 401 });

function transport(...responses: Response[]) {
  const seen: RequestInit[] = [];
  const call = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
    seen.push(init ?? {});
    return responses.shift() ?? ok();
  });
  return { call, seen, fetch: sessionStreamFetch(call as typeof fetch) };
}

test('refreshes expired access before sending the SSE request', async () => {
  const s = session({ expired: true });
  const t = transport(ok());
  const response = await t.fetch('https://api.test/chat', sendInit);
  expect(s.rotate).toHaveBeenCalledTimes(1);
  expect(t.call).toHaveBeenCalledTimes(1);
  expect(new Headers(t.seen[0]?.headers).get('authorization')).toBe('Bearer fresh');
  expect(t.seen[0]?.credentials).toBe('include');
  expect(await response.text()).toContain('done');
});

test('retries a pre-stream 401 once with a fresh bearer and identical message body', async () => {
  const s = session();
  const t = transport(denied(), ok());
  expect((await t.fetch('https://api.test/chat', sendInit)).status).toBe(200);
  expect(s.rotate).toHaveBeenCalledTimes(1);
  expect(t.seen.map(i => new Headers(i.headers).get('authorization'))).toEqual(['Bearer old', 'Bearer fresh']);
  expect(t.seen.map(i => i.body)).toEqual([sendInit.body, sendInit.body]);
  expect(s.clear).not.toHaveBeenCalled();
});

test('terminal 401 expires the shared session without an infinite retry', async () => {
  const s = session();
  const t = transport(denied(), denied());
  expect((await t.fetch('https://api.test/chat', sendInit)).status).toBe(401);
  expect(t.call).toHaveBeenCalledTimes(2);
  expect(s.clear).toHaveBeenCalledTimes(1);
  expect(s.expiredNotice).toHaveBeenCalledTimes(1);
  expect(s.unauthorized).toHaveBeenCalledTimes(1);
});

test('transient refresh failure preserves the authenticated session', async () => {
  const s = session({ expired: true });
  s.rotate.mockRejectedValueOnce(Object.assign(new Error('offline'), { name: 'NetworkError' }));
  const t = transport(ok());
  await expect(t.fetch('https://api.test/chat', sendInit)).rejects.toThrow('offline');
  expect(t.call).not.toHaveBeenCalled();
  expect(s.clear).not.toHaveBeenCalled();
});

test('custom host authorization is not replaced or refreshed', async () => {
  const s = session({ expired: true });
  const t = transport(denied());
  expect((await t.fetch('https://api.test/chat', { ...sendInit, headers: { Authorization: 'Bearer custom' } })).status).toBe(401);
  expect(s.rotate).not.toHaveBeenCalled();
  expect(s.clear).not.toHaveBeenCalled();
  expect(new Headers(t.seen[0]?.headers).get('authorization')).toBe('Bearer custom');
});

test('does not replay an accepted SSE or retry a network failure', async () => {
  const s = session();
  const t = transport(ok());
  expect((await t.fetch('https://api.test/chat', sendInit)).status).toBe(200);
  expect(s.rotate).not.toHaveBeenCalled();
  const failed = vi.fn(async () => { throw new TypeError('network'); });
  await expect(sessionStreamFetch(failed as typeof fetch)('https://api.test/chat', sendInit)).rejects.toThrow('network');
  expect(failed).toHaveBeenCalledTimes(1);
  expect(s.rotate).not.toHaveBeenCalled();
});

test('a network failure after a refreshed retry is not reported as the original 401', async () => {
  const s = session();
  const call = vi.fn<typeof fetch>().mockResolvedValueOnce(denied()).mockRejectedValueOnce(new TypeError('network'));
  await expect(sessionStreamFetch(call)('https://api.test/chat', sendInit)).rejects.toThrow('network');
  expect(s.clear).not.toHaveBeenCalled();
});

test('an aborted request is never sent after refresh', async () => {
  const s = session({ expired: true });
  const controller = new AbortController();
  s.rotate.mockImplementationOnce(async () => { controller.abort(); return 'fresh'; });
  const t = transport(ok());
  await expect(t.fetch('https://api.test/chat', { ...sendInit, signal: controller.signal })).rejects.toThrow();
  expect(t.call).not.toHaveBeenCalled();
});
