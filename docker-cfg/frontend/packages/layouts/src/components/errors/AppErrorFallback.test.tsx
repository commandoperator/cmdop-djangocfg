// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';

import { AppErrorFallback } from './AppErrorFallback';

vi.mock('@djangocfg/i18n', () => ({
  getT: (key: string) => key,
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function render(props = {}) {
  const host = document.createElement('div');
  act(() => createRoot(host).render(<AppErrorFallback {...props} />));
  return host;
}

describe('AppErrorFallback', () => {
  it('renders exactly one action button', () => {
    const host = render();
    const buttons = host.querySelectorAll('button');
    expect(buttons).toHaveLength(1);
    expect(buttons[0]!.textContent).toBe('layouts.errors.refreshPage');
  });

  it('keeps one button when a support email is shown', () => {
    const host = render({ supportEmail: 'help@example.com' });
    expect(host.querySelectorAll('button')).toHaveLength(1);
    expect(host.querySelector('a[href="mailto:help@example.com"]')).not.toBeNull();
  });

  it('does not invent a home link when no destination is configured', () => {
    const host = render();
    expect(host.querySelector('a')).toBeNull();
    expect(host.querySelectorAll('button')).toHaveLength(1);
  });

  it('adds a native same-origin anchor while keeping hard Refresh primary', () => {
    const host = render({ recoveryHref: '/en/catalog/' });
    expect(host.querySelectorAll('button')).toHaveLength(1);
    const anchor = host.querySelector('a[href="/en/catalog/"]');
    expect(anchor).not.toBeNull();
    expect(anchor?.tagName).toBe('A');
    expect(anchor?.textContent).toBe('layouts.errors.goHome');
    expect(anchor?.getAttribute('target')).toBeNull();
    expect(anchor?.getAttribute('rel')).toBeNull();
    expect(anchor?.getAttribute('tabindex')).toBeNull();
  });

  it('accepts a product-supplied plain text recovery label and the existing support email', () => {
    const host = render({
      recoveryHref: '/en/catalog/',
      recoveryLabel: 'Browse cars',
      supportEmail: 'help@example.com',
    });
    expect(host.querySelector('a[href="/en/catalog/"]')?.textContent).toBe('Browse cars');
    expect(host.querySelector('a[href="mailto:help@example.com"]')).not.toBeNull();
    expect(host.querySelectorAll('button')).toHaveLength(1);
  });

  it.each([
    'https://evil.example', 'http://evil.example', 'javascript:alert(1)',
    '//evil.example', '/\\\\evil.example', '/en/../private', '/./catalog',
    '/en//catalog', '/%2f%2fevil.example', '/en/catalog?next=//evil.example',
    '/en/catalog#user', ' /en/catalog', '/en/catalog\\nSet-Cookie:bad', '',
  ])('rejects unsafe recovery href %j without losing the reload button', recoveryHref => {
    const host = render({ recoveryHref });
    expect(host.querySelectorAll('button')).toHaveLength(1);
    expect(host.querySelector('a')).toBeNull();
  });

  it('keeps a root and a Unicode site-relative route inside the app origin', () => {
    expect(render({ recoveryHref: '/' }).querySelector('a[href="/"]')).not.toBeNull();
    expect(render({ recoveryHref: '/ja/車/' }).querySelector('a[href="/ja/車/"]')).not.toBeNull();
  });
});
