import { describe, expect, it } from 'vitest';

import { APIError } from '../errors';

describe('APIError.code', () => {
  it('reads the top-level code', () => {
    expect(new APIError(429, { code: 'quota_exceeded', detail: 'Too many' }, '/x').code).toBe('quota_exceeded');
  });
  it('reads the DRF detail.code form', () => {
    expect(new APIError(403, { detail: { code: 'plan_required', message: 'Upgrade' } }, '/x').code).toBe('plan_required');
  });
  it('reads error.code', () => {
    expect(new APIError(400, { error: { code: 'bad_input' } }, '/x').code).toBe('bad_input');
  });
  it('is null without a code, for a non-object body, or for a blank one', () => {
    expect(new APIError(400, { detail: 'Nope' }, '/x').code).toBeNull();
    expect(new APIError(500, 'oops', '/x').code).toBeNull();
    expect(new APIError(400, ['a'], '/x').code).toBeNull();
    expect(new APIError(400, { code: '  ' }, '/x').code).toBeNull();
  });
  it('keeps errorMessage unchanged', () => {
    expect(new APIError(429, { code: 'quota_exceeded', detail: 'Too many' }, '/x').errorMessage).toBe('Too many');
  });
});
