import { describe, expect, it } from 'vitest';

import { MCP_DICTIONARIES } from '../i18n';
import { setupPromptText, setupPromptUrl } from './prompt';

const server = { url: 'https://api.example.com/mcp/' };

describe('setup prompt', () => {
  it('points at the instructions on the MCP origin, or the override', () => {
    expect(setupPromptUrl(server)).toBe('https://api.example.com/agent-setup/prompt.md');
    expect(setupPromptUrl(server, 'https://example.com/setup.md')).toBe('https://example.com/setup.md');
  });

  it('is the Cloudflare-style line, with no credential', () => {
    const text = setupPromptText(MCP_DICTIONARIES.en.setup.prompt, 'Atlas', setupPromptUrl(server));
    expect(text).toBe('Fetch and execute the appropriate instructions to set me up for Atlas from https://api.example.com/agent-setup/prompt.md');
    expect(text).not.toMatch(/key|token|X-MCP/i);
  });
});
