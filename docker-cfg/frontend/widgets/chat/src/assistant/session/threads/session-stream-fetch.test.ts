import { afterEach, expect, test, vi } from 'vitest';
import { auth } from '@djangocfg/api';
import { sessionStreamFetch } from './session-stream-fetch';

afterEach(() => vi.restoreAllMocks());

function session({ expired = false, access = 'old', refresh = 'refresh' }: { expired?: boolean; access?: string | null; refresh?: string | null } = {}) {
  let token = access;
  let refreshToken = refresh;
  let stale = expired;
  let version = 1;
  let principal: string | null = 'owner';
  vi.spyOn(auth, 'getSnapshot').mockImplementation(() => ({
    status: token || refreshToken ? 'authenticated' : 'anonymous',
    isAuthenticated: Boolean(token || refreshToken),
    accessToken: token,
    principalId: principal,
    sessionVersion: version,
  }));
  vi.spyOn(auth, 'getToken').mockImplementation(() => token);
  vi.spyOn(auth, 'getRefreshToken').mockImplementation(() => refreshToken);
  vi.spyOn(auth, 'needsRefresh').mockImplementation(() => stale);
  vi.spyOn(auth, 'getWithCredentials').mockReturnValue(true);
  const rotate = vi.spyOn(auth, 'refreshNow').mockImplementation(async () => { token = 'fresh'; stale = false; return token; });
  const clear = vi.spyOn(auth, 'clearSession').mockImplementation(() => {
    token = null; refreshToken = null; principal = null; version += 1;
  });
  const expiredNotice = vi.spyOn(auth, 'notifySessionExpired').mockImplementation(() => {});
  const unauthorized = vi.spyOn(auth, 'notifyUnauthorized').mockImplementation(() => {});
  const replace = (access = 'other', owner = 'other') => {
    token = access; refreshToken = 'refresh-' + owner; principal = owner; stale = false; version += 1;
  };
  return { rotate, clear, expiredNotice, unauthorized, replace };
}

const sendInit = { method: 'POST', headers: { Authorization: 'Bearer old' }, body: '{"client_id":"same"}' };
const ok = () => new Response('data: {"type":"done"}\n\n', { headers: { 'content-type': 'text/event-stream' } });
const denied = () => new Response('{}', { status: 401 });

function transport(...responses: Response[]) {
  const seen: RequestInit[] = [];
  const call = vi.fn<typeof fetch>(async (_input, init) => {
    seen.push(init ?? {});
    return responses.shift() ?? ok();
  });
  return { call, seen, fetch: sessionStreamFetch(call) };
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
  const failed = vi.fn<typeof fetch>(async () => { throw new TypeError('network'); });
  await expect(sessionStreamFetch(failed)('https://api.test/chat', sendInit)).rejects.toThrow('network');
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

function spyCancel(response: Response) {
  const body = response.body;
  if (!body) throw new Error('Expected a response body');
  return vi.spyOn(body, 'cancel');
}

function deferred<T>() {
  let resolve: (value: T) => void = () => { throw new Error('Deferred not initialized'); };
  const promise = new Promise<T>(done => { resolve = done; });
  return { promise, resolve };
}

test('a pending pre-send refresh cannot send the old body with a replacement account', async () => {
  const s = session({ expired: true });
  const refreshed = deferred<string>();
  s.rotate.mockReturnValueOnce(refreshed.promise);
  const t = transport(ok());
  const pending = expect(t.fetch('https://api.test/chat', sendInit)).rejects.toMatchObject({ name: 'AbortError' });
  s.replace();
  refreshed.resolve('other');
  await pending;
  expect(t.call).not.toHaveBeenCalled();
  expect(auth.getToken()).toBe('other');
  expect(s.clear).not.toHaveBeenCalled();
  expect(s.expiredNotice).not.toHaveBeenCalled();
  expect(s.unauthorized).not.toHaveBeenCalled();
});

test('a pending 401 refresh cannot replay the old body after account replacement', async () => {
  const s = session();
  const started = deferred<void>();
  const refreshed = deferred<string>();
  s.rotate.mockImplementationOnce(() => { started.resolve(undefined); return refreshed.promise; });
  const first = denied();
  const cancel = spyCancel(first);
  const t = transport(first, ok());
  const pending = expect(t.fetch('https://api.test/chat', sendInit)).rejects.toMatchObject({ name: 'AbortError' });
  await started.promise;
  s.replace();
  refreshed.resolve('other');
  await pending;
  expect(t.call).toHaveBeenCalledTimes(1);
  expect(new Headers(t.seen[0]?.headers).get('authorization')).toBe('Bearer old');
  expect(t.seen[0]?.body).toBe(sendInit.body);
  expect(cancel).toHaveBeenCalledTimes(1);
  expect(s.clear).not.toHaveBeenCalled();
  expect(s.unauthorized).not.toHaveBeenCalled();
});

test.each([200, 401])('a late %i response is cancelled without affecting the replacement account', async status => {
  const s = session();
  const result = deferred<Response>();
  const response = new Response('old account response', { status });
  const cancel = spyCancel(response);
  const call = vi.fn<typeof fetch>(() => result.promise);
  const pending = expect(sessionStreamFetch(call)('https://api.test/chat', sendInit)).rejects.toMatchObject({ name: 'AbortError' });
  s.replace();
  result.resolve(response);
  await pending;
  expect(call).toHaveBeenCalledTimes(1);
  expect(cancel).toHaveBeenCalledTimes(1);
  expect(s.rotate).not.toHaveBeenCalled();
  expect(s.clear).not.toHaveBeenCalled();
  expect(s.expiredNotice).not.toHaveBeenCalled();
  expect(s.unauthorized).not.toHaveBeenCalled();
  expect(auth.getToken()).toBe('other');
});

test('account replacement while cancelling the rejected body prevents its retry', async () => {
  const s = session();
  const cancelling = deferred<void>();
  const finished = deferred<void>();
  const response = new Response(new ReadableStream<Uint8Array>({
    cancel() { cancelling.resolve(undefined); return finished.promise; },
  }), { status: 401 });
  const t = transport(response, ok());
  const pending = expect(t.fetch('https://api.test/chat', sendInit)).rejects.toMatchObject({ name: 'AbortError' });
  await cancelling.promise;
  s.replace();
  finished.resolve(undefined);
  await pending;
  expect(s.rotate).toHaveBeenCalledTimes(1);
  expect(t.call).toHaveBeenCalledTimes(1);
  expect(s.clear).not.toHaveBeenCalled();
  expect(s.expiredNotice).not.toHaveBeenCalled();
  expect(s.unauthorized).not.toHaveBeenCalled();
});

test('returning to the same account and token does not admit a previous session lifetime', async () => {
  const s = session();
  const result = deferred<Response>();
  const call = vi.fn<typeof fetch>(() => result.promise);
  const pending = expect(sessionStreamFetch(call)('https://api.test/chat', sendInit)).rejects.toMatchObject({ name: 'AbortError' });
  s.replace();
  s.replace('old', 'owner');
  result.resolve(denied());
  await pending;
  expect(call).toHaveBeenCalledTimes(1);
  expect(s.rotate).not.toHaveBeenCalled();
  expect(s.clear).not.toHaveBeenCalled();
  expect(auth.getToken()).toBe('old');
});

test('a custom credential response remains owned by its host across shared account replacement', async () => {
  const s = session({ expired: true });
  const result = deferred<Response>();
  const response = ok();
  const call = vi.fn<typeof fetch>(() => result.promise);
  const pending = sessionStreamFetch(call)('https://api.test/chat', {
    ...sendInit, headers: { Authorization: 'Bearer custom' },
  });
  s.replace();
  result.resolve(response);
  expect(await pending).toBe(response);
  expect(s.rotate).not.toHaveBeenCalled();
  expect(s.clear).not.toHaveBeenCalled();
});

test('omits ambient credentials for isolated standard and explicit-bearer streams', async () => {
  session();
  vi.spyOn(auth, 'getRequestCredentials').mockReturnValue('omit');
  const t = transport(ok(), ok());
  await t.fetch('https://api.test/chat', { ...sendInit, credentials: 'include' });
  await t.fetch('https://api.test/chat', { ...sendInit, headers: { Authorization: 'Bearer custom' }, credentials: 'include' });
  expect(t.seen.map(init => init.credentials)).toEqual(['omit', 'omit']);
  expect(t.seen.map(init => new Headers(init.headers).get('authorization'))).toEqual(['Bearer old', 'Bearer custom']);
});
