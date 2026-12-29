import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

const auth = vi.hoisted(() => ({ isAuthenticated: false }));
vi.mock('@djangocfg/api/auth', () => ({ useAuth: () => ({ isAuthenticated: auth.isAuthenticated, freshToken: async () => 'jwt' }) }));

import { McpSetupButton } from './McpSetupButton';

describe('McpSetupButton', () => {
  it('is one pill with the project name and client marks, and no key', () => {
    const html = renderToStaticMarkup(<McpSetupButton server={{ url: 'https://api.example.com/mcp/', name: 'Atlas' }} />);
    expect(html).toContain('>Connect your agent<');
    expect(html).toContain('aria-label="Connect your agent to Atlas"');
    expect(html).toContain('data-brand-icon="claude');
    expect(html).not.toContain('<dialog');
    expect(html).not.toMatch(/X-MCP|api key/i);
    expect(html).not.toContain('aria-label="Hide"');
  });

  it('shows the close button only when the host can hide it', () => {
    const html = renderToStaticMarkup(<McpSetupButton server={{ url: 'https://api.example.com/mcp/' }} onDismiss={() => {}} />);
    expect(html).toContain('aria-label="Hide"');
  });

  it('follows the locale', () => {
    const html = renderToStaticMarkup(<McpSetupButton locale="ru" server={{ url: 'https://api.example.com/mcp/', name: 'Atlas' }} />);
    expect(html).toContain('Подключить агента к Atlas');
  });

  it('is the same button at any `size`, and carries every mark for its width to choose from', () => {
    const [one, other] = (['default', 'compact'] as const).map((size) => renderToStaticMarkup(<McpSetupButton size={size} server={{ url: 'https://api.example.com/mcp/', name: 'Atlas' }} />));
    expect(one).toBe(other);
    expect(one!.match(/<svg/g)).toHaveLength(4);
    expect(one).toContain('@min-[260px]:block');
  });

  it('asks for nothing before a press, signed in or not', () => {
    const call = vi.spyOn(globalThis, 'fetch');
    auth.isAuthenticated = true;
    renderToStaticMarkup(<McpSetupButton server={{ url: 'https://api.example.com/mcp/', name: 'Atlas' }} />);
    auth.isAuthenticated = false;
    expect(call).not.toHaveBeenCalled();
    call.mockRestore();
  });
});
