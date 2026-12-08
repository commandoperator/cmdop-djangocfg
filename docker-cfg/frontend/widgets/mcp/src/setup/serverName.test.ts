import { describe, expect, it } from 'vitest';

import { readResourceName, resourceMetadataUrl } from './serverName';

describe('server name from RFC 9728 metadata', () => {
  it('builds the metadata address of the endpoint', () => {
    expect(resourceMetadataUrl('https://api.example.com/mcp/')).toBe('https://api.example.com/.well-known/oauth-protected-resource/mcp/');
    expect(resourceMetadataUrl('not a url')).toBeNull();
  });

  it('reads resource_name as one plain line', () => {
    expect(readResourceName({ resource_name: '  Car\nAPIs ' })).toBe('Car APIs');
    expect(readResourceName({ resource_name: '' })).toBeNull();
    expect(readResourceName({ resource: 'x' })).toBeNull();
    expect(readResourceName(null)).toBeNull();
    expect(readResourceName({ resource_name: 'x'.repeat(200) })).toHaveLength(80);
  });
});
