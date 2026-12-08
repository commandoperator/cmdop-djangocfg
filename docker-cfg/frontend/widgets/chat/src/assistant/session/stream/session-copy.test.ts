import { describe, expect, it } from 'vitest';

import { ChatHttpError } from '../../wire/transport';
import { en } from '../../../i18n/assistant/locales/en';
import { sessionCopyFor } from './session-copy';

const rejected = (error: ChatHttpError) => sessionCopyFor(en).messages.rejected(error);

describe('the words for a refusal', () => {
  it('says "too long" only when the server says the text is too long', () => {
    expect(rejected(new ChatHttpError(400, 'invalid', undefined, { field: 'text', detail: 'too_long' }))).toBe(en.errTooLong);
  });

  it('is neutral for every other `invalid`: an empty text, a context refusal, a host check, a body with no reason', () => {
    for (const problem of [{ field: 'text', detail: 'too_short' }, { field: 'context', detail: 'The context is not valid for this chat.' }, { field: 'page', detail: 'not_allowed' }, {}, undefined]) {
      expect(rejected(new ChatHttpError(400, 'invalid', undefined, problem))).toBe(en.errInvalid);
    }
    expect(en.errInvalid).not.toMatch(/long/i);
  });

  it('a failed answer says the answer failed, not a search', () => {
    expect(sessionCopyFor(en).messages.failed).toBe(en.failed);
    expect(en.failed).not.toMatch(/search/i);
  });
});
