// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

/** What led to an error travels with it, and gives way to what the error itself says. */
async function sent(extra?: Record<string, unknown>, before?: () => string[], kind: 'error' | 'warn' = 'error') {
  vi.resetModules();
  const send = vi.fn(async (_url: string, _batch: Array<{ extra?: Record<string, unknown> }>) => {});
  vi.doMock('../ingest', () => ({ sendBatch: send }));
  const { devtools } = await import('../instance');
  const { devtoolsStore } = await import('../store');
  devtoolsStore.getState().setConfig({ baseUrl: 'https://api.example.com', before });
  devtools[kind]('broken', extra);
  await devtoolsStore.getState().flush();
  return send.mock.calls[0]?.[1][0]?.extra;
}

describe('the steps before an error', () => {
  beforeEach(() => vi.restoreAllMocks());

  it('are stored with it, beside what it says', async () => {
    expect(await sent({ code: 7 }, () => ['3 s before: press button "Send"'])).toEqual({ code: 7, before: ['3 s before: press button "Send"'] });
    expect(await sent(undefined, () => ['a'])).toEqual({ before: ['a'] });
  });

  it('are not there without a source, for a warning, or when there are none', async () => {
    expect(await sent({ code: 7 })).toEqual({ code: 7 });
    expect(await sent({ code: 7 }, () => ['a'], 'warn')).toEqual({ code: 7 });
    expect(await sent({ code: 7 }, () => [])).toEqual({ code: 7 });
  });

  it('give way, oldest first, when the backend would drop all of it', async () => {
    const many = Array.from({ length: 30 }, (_, i) => `${i} ${'ж'.repeat(150)}`);
    const extra = (await sent({ own: 'x'.repeat(2_000) }, () => many)) as { own: string; before: string[] };
    expect(extra.own).toHaveLength(2_000);
    expect(extra.before.at(-1)).toMatch(/^29 /);
    expect(new TextEncoder().encode(JSON.stringify(extra)).length).toBeLessThanOrEqual(3_500);
    expect(await sent({ own: 'x'.repeat(3_600) }, () => many)).toEqual({ own: 'x'.repeat(3_600) });
  });

  it('a fault of the source never costs the report', async () => {
    expect(await sent({ code: 7 }, () => { throw new Error('no'); })).toEqual({ code: 7 });
  });
});
