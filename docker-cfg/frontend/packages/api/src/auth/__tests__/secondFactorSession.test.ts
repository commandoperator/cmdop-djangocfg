// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { admitOAuthResponse } from '../hooks/oauthAdmission';
import {
  beginTwoFactorChallenge,
  endTwoFactorChallenge,
  secondFactorSession,
  useTwoFactorChallenge,
} from '../hooks/useTwoFactorChallenge';

afterEach(() => endTwoFactorChallenge());

const pending = () => renderHook(() => useTwoFactorChallenge()).result.current;

describe('the step a sign-in still needs', () => {
  it('knows a setup from a challenge by the session id alone', () => {
    // A form passes on only the id, and code outside this package calls `beginTwoFactorChallenge` with it.
    const setup = secondFactorSession({ requires_2fa_setup: true, setup_session_id: 'setup' });
    const challenge = secondFactorSession({ requires_2fa: true, session_id: 'challenge' });
    beginTwoFactorChallenge({ sessionId: setup! });
    expect(pending()).toEqual({ sessionId: 'setup', setup: true });
    beginTwoFactorChallenge({ sessionId: challenge! });
    expect(pending()).toEqual({ sessionId: 'challenge' });
  });

  it('is null for a finished sign-in and for a server without the field', () => {
    expect(secondFactorSession({ requires_2fa: false, session_id: null })).toBeNull();
  });

  it('never admits a provider sign-in that waits for the setup', () => {
    const answer = { requires_2fa: false, requires_2fa_setup: true, access: 'a', refresh: 'r' };
    expect(admitOAuthResponse({ ...answer, setup_session_id: 'setup-2' } as never)).toBe('setup-2');
    expect(() => admitOAuthResponse(answer as never)).toThrow('Missing second-factor challenge');
  });
});
