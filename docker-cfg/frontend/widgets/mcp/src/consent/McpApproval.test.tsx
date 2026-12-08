import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { ConsentView } from './useConsent';

const state = vi.hoisted(() => ({
  value: { view: { kind: 'ready' } as ConsentView, client: 'Claude', host: 'claude.ai' as string | undefined, loopback: false, decide: vi.fn() },
}));
vi.mock('./useConsent', () => ({ useConsent: () => state.value }));

import { McpApproval } from './McpApproval';

const render = (patch: Partial<typeof state.value>) => {
  state.value = { ...state.value, ...patch };
  return renderToStaticMarkup(<McpApproval request="signed" server={{ url: 'https://api.example.com/mcp/' }} />);
};

describe('McpApproval', () => {
  beforeEach(() => {
    state.value = { view: { kind: 'ready' }, client: 'Claude', host: 'claude.ai', loopback: false, decide: vi.fn() };
  });

  it('asks: destination host first, the claimed name, Allow and Cancel, and sends nothing by rendering', () => {
    const html = render({});
    expect(html).toContain('<bdi dir="ltr">claude.ai</bdi>');
    expect(html).toContain('“Claude”');
    expect(html).toContain('>Allow<');
    expect(html).toContain('>Cancel<');
    expect(html).not.toContain('disabled=""');
    expect(html).not.toContain('own computer');
    expect(state.value.decide).not.toHaveBeenCalled();
  });

  it('warns for a destination on the person’s own machine', () => {
    expect(render({ host: '127.0.0.1:3118', loopback: true })).toContain('on your own computer');
  });

  it('says so when the destination cannot be shown, and still asks', () => {
    const html = render({ host: undefined });
    expect(html).toContain('cannot be shown');
    expect(html).toContain('>Allow<');
  });

  it('keeps the buttons after a retryable failure and drops them for a dead request', () => {
    const retry = render({ view: { kind: 'rejected', message: 'Could not reach the server.', retry: true } });
    expect(retry).toContain('Could not reach the server.');
    expect(retry).toContain('>Allow<');
    const dead = render({ view: { kind: 'rejected', message: 'This request has expired.', retry: false } });
    expect(dead).toContain('This request has expired.');
    expect(dead).not.toContain('>Allow<');
  });

  it('disables both buttons while a decision is in flight or the session is loading', () => {
    for (const kind of ['sending', 'checking'] as const) {
      expect(render({ view: { kind } }).match(/disabled=""/g)).toHaveLength(2);
    }
  });

  it('shows where the browser goes after Allow and after Cancel', () => {
    expect(render({ view: { kind: 'approved' } })).toContain('Claude is connected');
    expect(render({ view: { kind: 'denied' } })).toContain('Cancelled');
    expect(render({ view: { kind: 'invalid' } })).toBe('');
  });
});
