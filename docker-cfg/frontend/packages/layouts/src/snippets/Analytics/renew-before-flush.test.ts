// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';

import { djangocfg } from '@djangocfg/analytics';

afterEach(() => vi.unstubAllGlobals());

it('renews a token that has run out before an ordinary flush, and never makes a leaving page wait', async () => {
  const sent: string[] = [];
  const keep = (body: unknown) => sent.push((JSON.parse(String(body)) as { auth?: string }).auth ?? '');
  vi.stubGlobal('fetch', vi.fn(async (_url: string, init: RequestInit) => { keep(init.body); return new Response(null, { status: 202 }); }));
  vi.stubGlobal('navigator', { sendBeacon: (_url: string, body: string) => { keep(body); return true; } });

  let token = 'dead';
  let renew: () => Promise<unknown> = async () => { token = 'fresh'; };
  const renewAuth = vi.fn(() => (token === 'dead' ? renew() : null));
  const transport = djangocfg({ getAuthToken: () => token, renewAuth });
  const hit = () => transport.event({ event_name: 'x' } as never);

  transport.flush?.(false);
  expect(renewAuth).not.toHaveBeenCalled();

  hit();
  transport.flush?.(false);
  expect(sent).toEqual([]);
  await vi.waitFor(() => expect(sent).toEqual(['fresh']));

  token = 'dead';
  hit();
  transport.flush?.(true);
  expect(sent).toEqual(['fresh', 'dead']);

  renew = () => Promise.reject(new Error('offline'));
  hit();
  transport.flush?.(false);
  await vi.waitFor(() => expect(sent).toEqual(['fresh', 'dead', 'dead']));
});
