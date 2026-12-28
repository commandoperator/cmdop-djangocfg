import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { settleDecision } from './outcome';
import { isLoopbackHost } from './signedRequest';

describe('settleDecision', () => {
  it('follows the redirect after Allow and after Cancel, as different outcomes', () => {
    const to = 'https://claude.ai/api/mcp/auth_callback?code=c&state=s';
    expect(settleDecision(true, 200, { redirect_to: to })).toEqual({ kind: 'approved', to });
    const back = 'https://claude.ai/api/mcp/auth_callback?error=access_denied&state=s';
    expect(settleDecision(false, 200, { redirect_to: back })).toEqual({ kind: 'denied', to: back });
  });

  it('never moves the browser to an unsafe or missing target', () => {
    expect(settleDecision(true, 200, { redirect_to: 'javascript:alert(1)' }).kind).toBe('rejected');
    expect(settleDecision(true, 200, {}).kind).toBe('rejected');
    expect(settleDecision(true, 200, null).kind).toBe('rejected');
  });

  it('treats 400 as a dead request and other failures as retryable', () => {
    expect(settleDecision(true, 400, { error: 'invalid_request' })).toEqual({ kind: 'rejected', reason: 'expired', retry: false });
    expect(settleDecision(true, 401, {})).toEqual({ kind: 'rejected', reason: 'failed', retry: true });
    expect(settleDecision(true, 503, { redirect_to: 'https://claude.ai/x' })).toEqual({ kind: 'rejected', reason: 'failed', retry: true });
  });
});

describe('isLoopbackHost', () => {
  it('flags addresses on the person’s own machine', () => {
    for (const host of ['localhost:3118', '127.0.0.1:52987', '127.0.0.1', '[::1]:8080', 'LOCALHOST:1']) {
      expect(isLoopbackHost(host)).toBe(true);
    }
  });

  it('does not flag hosted clients or desktop schemes', () => {
    for (const host of ['claude.ai', 'chatgpt.com', 'cursor://anysphere.cursor-mcp', 'localhost.evil.example', undefined, '']) {
      expect(isLoopbackHost(host)).toBe(false);
    }
  });
});

describe('McpApproval', () => {
  /*
   * The component cannot be mounted here (no DOM in this package's tests), so this guards the one property that
   * matters structurally: no effect, hence nothing can be posted when the page opens; only a click decides.
   */
  it('decides only from a click, never from an effect (component and hook)', () => {
    const source = readFileSync(join(import.meta.dirname, 'McpApproval.tsx'), 'utf8');
    expect(source).not.toMatch(/useEffect|useLayoutEffect/);
    expect(readFileSync(join(import.meta.dirname, 'useConsent.ts'), 'utf8')).not.toMatch(/useEffect|useLayoutEffect/);
    expect(source).toMatch(/onClick=\{\(\) => onDecide\(true\)\}/);
    expect(source).toMatch(/onClick=\{\(\) => onDecide\(false\)\}/);
  });

  it('tells the project’s own no in its words, and another choice may be sent', () => {
    expect(settleDecision(true, 403, { error: 'refused', error_description: 'Choose a project.' })).toEqual({ kind: 'rejected', reason: 'refused', message: 'Choose a project.', retry: true });
    expect(settleDecision(true, 403, { detail: 'CSRF' })).toEqual({ kind: 'rejected', reason: 'failed', retry: true });
  });
});
