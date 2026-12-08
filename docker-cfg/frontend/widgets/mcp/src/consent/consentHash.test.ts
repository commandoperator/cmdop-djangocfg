import { describe, expect, it } from 'vitest';

import { readConsentRequest } from './consentHash';

describe('readConsentRequest', () => {
  it('reads the signed request from the fragment', () => {
    expect(readConsentRequest('#request=abc.1:sig&client=Claude')).toBe('abc.1:sig');
    expect(readConsentRequest('request=x')).toBe('x');
    expect(readConsentRequest('#custom?request=y&client=Codex')).toBe('y');
  });

  it('is null without one, or when it is oversized', () => {
    expect(readConsentRequest('')).toBeNull();
    expect(readConsentRequest('#client=Claude')).toBeNull();
    expect(readConsentRequest(`#request=${'a'.repeat(9000)}`)).toBeNull();
  });
});
