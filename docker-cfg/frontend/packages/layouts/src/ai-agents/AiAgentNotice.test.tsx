// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';

import { AiAgentNotice } from './AiAgentNotice';
import { AiAgentPolicyProvider } from './context';
import type { AiAgentPolicy } from './types';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLElement | null = null;
let root: Root | null = null;

async function render(policy?: AiAgentPolicy) {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  await act(async () =>
    root!.render(
      <AiAgentPolicyProvider value={policy}>
        <AiAgentNotice />
      </AiAgentPolicyProvider>,
    ),
  );
  return host;
}

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  host = null;
  root = null;
});

describe('AiAgentNotice', () => {
  it('renders nothing without a policy or in allow mode', async () => {
    expect((await render()).innerHTML).toBe('');
  });

  it('shows the visible sentence and the policy link in deny mode', async () => {
    const el = await render({ mode: 'deny', policyUrl: 'https://example.com/ai-policy' });
    const notice = el.querySelector('[data-ai-agent-notice]')!;
    expect(notice.textContent).toContain('is not permitted on this site.');
    const link = notice.querySelector('a')!;
    expect(link.getAttribute('href')).toBe('https://example.com/ai-policy');
    expect(link.getAttribute('rel')).toBe('terms-of-service');
  });

  it('links a site path (the documented default) with the same rel', async () => {
    const link = (await render({ mode: 'deny', policyUrl: '/ai-policy' })).querySelector('[data-ai-agent-notice] a')!;
    expect(link.getAttribute('href')).toBe('/ai-policy');
    expect(link.getAttribute('rel')).toBe('terms-of-service');
  });

  it('uses the override text as is', async () => {
    const el = await render({ mode: 'deny', notice: 'No automated access.' });
    expect(el.textContent).toBe('No automated access.');
  });
});
