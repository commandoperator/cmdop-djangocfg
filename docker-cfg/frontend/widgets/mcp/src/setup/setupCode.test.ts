import { describe, expect, it, vi } from 'vitest';

import { copyWhenReady, fetchSetupCode, SetupRefused, setupCodeUrl, withSetupCode } from './setupCode';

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

  it('passes on the project’s own no, and takes any other 403 for no code', async () => {
    const answer = (body: string) => vi.fn<typeof globalThis.fetch>(async () => new Response(body, { status: 403 }));
    await expect(fetchSetupCode('https://x/c', 'jwt', answer('{"error":"refused","error_description":"Choose a project."}'))).rejects.toThrow(new SetupRefused('Choose a project.'));
    expect(await fetchSetupCode('https://x/c', 'jwt', answer('<html>'))).toBeNull();
  });

  it('hands over what the connection is for, only when there is something', async () => {
    const call = vi.fn<typeof globalThis.fetch>(async () => new Response('{"code":"ABCD-EFGH-JKLM"}'));
    await fetchSetupCode('https://x/agent-setup/code', 'jwt', call, { project: 7 });
    expect(call.mock.calls[0]![1]).toMatchObject({ body: '{"choice":{"project":7}}', headers: { 'Content-Type': 'application/json' } });
    await fetchSetupCode('https://x/agent-setup/code', 'jwt', call);
    expect(call.mock.calls[1]![1]).not.toHaveProperty('body');
  });

  it('copies the finished line when the clipboard cannot take a promise', async () => {
    const write = vi.fn(async () => true);
    expect(await copyWhenReady(Promise.resolve('line'), write)).toEqual({ text: 'line', copied: true });
    expect(write).toHaveBeenCalledWith('line');
  });
});
