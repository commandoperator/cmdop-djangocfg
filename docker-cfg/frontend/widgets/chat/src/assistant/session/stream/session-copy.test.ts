import { describe, expect, it } from 'vitest';

import { ChatHttpError } from '../../wire/transport';
import { ASSISTANT_DICTIONARIES } from '../../../i18n/assistant';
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

  it('does not send a signed-in person to sign in again when the account has no access, in any language', () => {
    for (const copy of Object.values(ASSISTANT_DICTIONARIES)) {
      const said = sessionCopyFor(copy).messages.rejected(new ChatHttpError(403, 'forbidden'));
      expect(said).toBe(copy.errForbidden);
      expect([copy.errAuth, copy.failed]).not.toContain(said);
    }
  });

  it('a failed answer says the answer failed, not a search', () => {
    expect(sessionCopyFor(en).messages.failed).toBe(en.failed);
    expect(en.failed).not.toMatch(/search/i);
  });
});

describe('a stream that ends in an error', () => {
  it('does not ask to try again where the same question gets the same refusal, in any language', () => {
    for (const copy of Object.values(ASSISTANT_DICTIONARIES)) {
      const { streamError } = sessionCopyFor(copy).messages;
      expect(streamError('unavailable', '', false)).toBe(copy.errUnavailable);
      expect(streamError('unavailable', '', true)).toBe(copy.failed);
      expect(streamError('failed', '', false)).toBe(copy.failed);
      expect(copy.errUnavailable).not.toBe(copy.failed);
    }
  });
});
