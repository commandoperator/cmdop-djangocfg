import { describe, expect, it, vi } from 'vitest';

import { copyWhenReady, fetchSetupCode, setupCodeUrl, withSetupCode } from './setupCode';

describe('setup code', () => {
  it('lives on the MCP origin', () => {
    expect(setupCodeUrl({ url: 'https://api.example.com/mcp/' })).toBe('https://api.example.com/agent-setup/code');
    expect(setupCodeUrl({ url: 'not a url' })).toBeNull();
  });

  it('is appended in the words the prompt looks for', () => {
    expect(withSetupCode('Fetch … prompt.md', 'ABCD-EFGH-JKLM')).toBe('Fetch … prompt.md — setup code: ABCD-EFGH-JKLM');
  });

  it('is asked for with the bearer and no cookies, only on request', async () => {
    const call = vi.fn<typeof globalThis.fetch>(async () => new Response('{"code":"ABCD-EFGH-JKLM","expires_in":600}'));
    expect(await fetchSetupCode('https://api.example.com/agent-setup/code', 'jwt', call)).toBe('ABCD-EFGH-JKLM');
    expect(call.mock.calls[0]![1]).toMatchObject({ method: 'POST', credentials: 'omit', headers: { Authorization: 'Bearer jwt' } });
  });

  it('signed out, refused or odd answers mean the plain line', async () => {
    const call = vi.fn<typeof globalThis.fetch>(async () => new Response('{"code":"<script>"}'));
    expect(await fetchSetupCode('https://x/agent-setup/code', null, call)).toBeNull();
    expect(call).not.toHaveBeenCalled();
    expect(await fetchSetupCode('https://x/agent-setup/code', 'jwt', call)).toBeNull();
    const refused = vi.fn<typeof globalThis.fetch>(async () => new Response('{}', { status: 429 }));
    expect(await fetchSetupCode('https://x/agent-setup/code', 'jwt', refused)).toBeNull();
  });

  it('copies the finished line when the clipboard cannot take a promise', async () => {
    const write = vi.fn(async () => true);
    expect(await copyWhenReady(Promise.resolve('line'), write)).toEqual({ text: 'line', copied: true });
    expect(write).toHaveBeenCalledWith('line');
  });
});
