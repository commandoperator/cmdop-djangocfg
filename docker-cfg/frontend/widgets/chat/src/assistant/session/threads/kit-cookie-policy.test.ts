// @vitest-environment jsdom
// @vitest-environment-options {"url":"https://rc.example.test/"}
import { expect, test, vi } from 'vitest';
import { auth, configureAuthCookies } from '@djangocfg/api';
import { createChatTransport, type ChatThreadCalls } from './kit';

test('a custom token still omits ambient cookies on a same-origin framework SSE request without shared refresh', async () => {
  configureAuthCookies({ mode: 'isolated', namespace: 'kit_test' });
  const fetchMock = vi.fn(async () => new Response('data: {"type":"done"}\n\n', {
    status: 200, headers: { 'content-type': 'text/event-stream' },
  }));
  const refresh = vi.spyOn(auth, 'refreshNow');
  vi.stubGlobal('fetch', fetchMock);
  try {
    const never = async () => { throw new Error('unused thread API'); };
    const client: ChatThreadCalls = { list: never, create: never, retrieve: never };
    const { transport } = createChatTransport({
      client, baseUrl: location.origin, mount: '/chat', getToken: () => 'fixture-token',
    });
    for await (const _ of transport.open({ threadId: 't', text: 'q', clientId: 'c', signal: new AbortController().signal })) void _;
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = vi.mocked(fetch).mock.calls[0]!;
    expect(String(url)).toBe('https://rc.example.test/chat/threads/t/messages/');
    expect(init?.credentials).toBe('omit');
    expect(new Headers(init?.headers).get('authorization')).toBe('Bearer fixture-token');
    expect(refresh).not.toHaveBeenCalled();
  } finally {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  }
});
