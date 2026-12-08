import { describe, expect, it } from 'vitest';

import { normalizeMcpEndpoint } from './install';

describe('normalizeMcpEndpoint', () => {
  it('ends in exactly one slash', () => {
    expect(normalizeMcpEndpoint(' https://api.example.com/mcp ')).toBe('https://api.example.com/mcp/');
    expect(normalizeMcpEndpoint('https://api.example.com/mcp///')).toBe('https://api.example.com/mcp/');
  });
});
