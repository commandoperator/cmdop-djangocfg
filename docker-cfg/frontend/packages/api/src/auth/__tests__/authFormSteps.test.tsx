/**
 * The sign-in step machine (`useAuthForm`), against a scripted server (complex-components safety plan, step 5).
 *
 * Every transition a user can make on the sign-in screen: email to code to success, a refused or rate-limited
 * request, a wrong code, back, resend, a 2FA challenge, a magic link. And the two races the screen invites: the
 * code checked twice (the last digit auto-submits while Enter submits the form) and a late answer to an abandoned
 * email request rolling the screen back.
 */

// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import type React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const server = vi.hoisted(() => ({
  requestOTP: vi.fn(),
  verifyOTP: vi.fn(),
  login: vi.fn(),
  getSavedEmail: vi.fn((): string | null => null),
  saveEmail: vi.fn(),
}));
const twoFactor = vi.hoisted(() => ({ begin: vi.fn() }));
const autoAuth = vi.hoisted(() => ({ onOTPDetected: undefined as undefined | ((otp: string, email?: string) => void) }));

vi.mock('../context', () => ({ useAuth: () => server }));
vi.mock('../hooks/useTwoFactorChallenge', () => ({ beginTwoFactorChallenge: twoFactor.begin }));
vi.mock('../hooks/useAutoAuth', () => ({
  useAutoAuth: (options: { onOTPDetected?: (otp: string, email?: string) => void }) => {
    autoAuth.onOTPDetected = options.onOTPDetected;
  },
}));
vi.mock('../utils/logger', () => ({
  authLogger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import { useAuthForm } from '../hooks/useAuthForm';

const EVENT = { preventDefault: () => {} } as React.FormEvent;
const EMAIL = 'ada@example.com';

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

function setup(options: Parameters<typeof useAuthForm>[0] = {}) {
  return renderHook(() => useAuthForm(options));
}

async function toCodeStep(result: ReturnType<typeof setup>['result']) {
  act(() => result.current.setIdentifier(EMAIL));
  await act(() => result.current.handleIdentifierSubmit(EVENT));
}

beforeEach(() => {
  vi.clearAllMocks();
  server.getSavedEmail.mockReturnValue(null);
  server.requestOTP.mockResolvedValue({ success: true, message: 'sent', resendIn: 30 });
  server.verifyOTP.mockResolvedValue({ success: true, message: 'ok' });
  autoAuth.onOTPDetected = undefined;
});

afterEach(() => {
  vi.useRealTimers();
});

describe('useAuthForm: the happy path', () => {
  it('email, then code, then success', async () => {
    const onIdentifierSuccess = vi.fn();
    const onOTPSuccess = vi.fn();
    const { result } = setup({ onIdentifierSuccess, onOTPSuccess });
    expect(result.current.step).toBe('identifier');

    await toCodeStep(result);
    expect(result.current.step).toBe('otp');
    expect(server.requestOTP).toHaveBeenCalledWith(EMAIL, undefined, undefined);
    expect(server.saveEmail).toHaveBeenCalledWith(EMAIL);
    expect(onIdentifierSuccess).toHaveBeenCalledWith(EMAIL);
    expect(result.current.resendSeconds).toBe(30);

    act(() => result.current.setOtp('1234'));
    await act(() => result.current.handleOTPSubmit(EVENT));
    expect(server.verifyOTP).toHaveBeenCalledWith(EMAIL, '1234', undefined, undefined, true);
    expect(result.current.step).toBe('success');
    expect(result.current.error).toBe('');
    expect(onOTPSuccess).toHaveBeenCalledTimes(1);
  });

  it('takes the length of the code from the server, four without one', async () => {
    const { result } = setup();
    expect(result.current.otpLength).toBe(4);
    server.requestOTP.mockResolvedValue({ success: true, message: 'sent', resendIn: 30, codeLength: 6 });
    await toCodeStep(result);
    expect(result.current.otpLength).toBe(6);
    act(() => result.current.setOtp('123456'));
    await act(() => result.current.handleOTPSubmit(EVENT));
    expect(server.verifyOTP).toHaveBeenCalledWith(EMAIL, '123456', undefined, undefined, true);
  });

  it('starts from the email saved by an earlier sign-in', () => {
    server.getSavedEmail.mockReturnValue(EMAIL);
    const { result } = setup();
    expect(result.current.identifier).toBe(EMAIL);
  });
});

describe('useAuthForm: the email step', () => {
  it.each([
    ['empty', ''],
    ['not an email', 'ada@'],
  ])('%s: an error, no request', async (_name, value) => {
    const onError = vi.fn();
    const { result } = setup({ onError });
    act(() => result.current.setIdentifier(value));
    await act(() => result.current.handleIdentifierSubmit(EVENT));
    expect(server.requestOTP).not.toHaveBeenCalled();
    expect(result.current.step).toBe('identifier');
    expect(result.current.error).not.toBe('');
    expect(onError).toHaveBeenCalledTimes(1);
  });

  it('terms not accepted when the app requires them: an error, no request', async () => {
    const { result } = setup({ requireTermsAcceptance: true });
    act(() => {
      result.current.setIdentifier(EMAIL);
      result.current.setAcceptedTerms(false);
    });
    await act(() => result.current.handleIdentifierSubmit(EVENT));
    expect(server.requestOTP).not.toHaveBeenCalled();
    expect(result.current.error).toMatch(/Terms/);
  });

  it('a refused request rolls the screen back with the server message', async () => {
    server.requestOTP.mockResolvedValue({ success: false, message: 'Signups are closed' });
    const { result } = setup();
    await toCodeStep(result);
    expect(result.current.step).toBe('identifier');
    expect(result.current.error).toBe('Signups are closed');
  });

  it('the reason reaches the form, on the first request and on a resend, and the next one clears it', async () => {
    server.requestOTP.mockResolvedValue({ success: false, message: 'prose', errorCode: 'sign_in_unavailable' });
    const { result } = setup();
    await toCodeStep(result);
    expect([result.current.step, result.current.errorCode]).toEqual(['identifier', 'sign_in_unavailable']);

    server.requestOTP.mockResolvedValue({ success: true, message: 'sent', resendIn: 30 });
    await act(() => result.current.handleIdentifierSubmit(EVENT));
    expect([result.current.step, result.current.errorCode]).toEqual(['otp', null]);

    server.requestOTP.mockResolvedValue({ success: false, message: 'prose', errorCode: 'sign_in_unavailable' });
    await act(() => result.current.handleResendOTP());
    expect([result.current.step, result.current.errorCode]).toEqual(['otp', 'sign_in_unavailable']);
  });

  it('a network failure rolls back with a generic message', async () => {
    server.requestOTP.mockRejectedValue(new Error('offline'));
    const { result } = setup();
    await toCodeStep(result);
    expect(result.current.step).toBe('identifier');
    expect(result.current.error).toBe('An unexpected error occurred');
  });

  it('a rate limit rolls back to a countdown, not an error', async () => {
    server.requestOTP.mockResolvedValue({ success: false, message: 'Too many', retryAfter: 90 });
    const { result } = setup();
    await toCodeStep(result);
    expect(result.current.step).toBe('identifier');
    expect(result.current.isRateLimited).toBe(true);
    expect(result.current.rateLimitLabel).toBe('1:30');
    expect(result.current.error).toBe('');
  });

  it('a late answer to an abandoned request does not roll back the new one', async () => {
    const first = deferred<{ success: boolean; message: string }>();
    server.requestOTP.mockReturnValueOnce(first.promise);
    const { result } = setup();

    act(() => result.current.setIdentifier('old@example.com'));
    let abandoned!: Promise<void>;
    act(() => {
      abandoned = result.current.handleIdentifierSubmit(EVENT);
    });
    act(() => result.current.handleBackToIdentifier());
    await toCodeStep(result); // the corrected email; the request succeeds
    expect(result.current.step).toBe('otp');

    await act(async () => {
      first.resolve({ success: false, message: 'Unknown address' });
      await abandoned;
    });
    expect(result.current.step).toBe('otp');
    expect(result.current.error).toBe('');
  });
});

describe('useAuthForm: the code step', () => {
  it('a wrong code shows the error and stays on the code step', async () => {
    server.verifyOTP.mockResolvedValue({ success: false, message: 'Invalid verification code' });
    const onError = vi.fn();
    const { result } = setup({ onError });
    await toCodeStep(result);
    act(() => result.current.setOtp('0000'));
    await act(() => result.current.handleOTPSubmit(EVENT));
    expect(result.current.step).toBe('otp');
    expect(result.current.error).toBe('Invalid verification code');
    expect(result.current.isLoading).toBe(false);
    expect(onError).toHaveBeenCalledWith('Invalid verification code');
  });

  it('a rejected code is cleared and tagged, and the next keystroke clears nothing by itself', async () => {
    server.verifyOTP.mockResolvedValue({ success: false, message: 'Authentication failed', errorCode: 'invalid_otp' });
    const { result } = setup();
    await toCodeStep(result);
    act(() => result.current.setOtp('2047'));
    await act(() => result.current.handleOTPSubmit(EVENT));
    expect(result.current.otp).toBe('');
    expect(result.current.errorCode).toBe('invalid_otp');
    expect(result.current.step).toBe('otp');
    expect(result.current.isRateLimited).toBe(false);
    act(() => result.current.clearError());
    expect(result.current.error).toBe('');
    expect(result.current.errorCode).toBeNull();
  });

  it('a locked address starts the countdown and keeps the reason', async () => {
    server.verifyOTP.mockResolvedValue({
      success: false, message: 'Too many attempts', errorCode: 'otp_locked', retryAfter: 872,
    });
    const { result } = setup();
    await toCodeStep(result);
    act(() => result.current.setOtp('2047'));
    await act(() => result.current.handleOTPSubmit(EVENT));
    expect(result.current.errorCode).toBe('otp_locked');
    expect(result.current.isRateLimited).toBe(true);
    expect(result.current.rateLimitLabel).toBe('14:32');
    expect(result.current.otp).toBe('2047');
  });

  it('a short code is refused without a request', async () => {
    const { result } = setup();
    await toCodeStep(result);
    act(() => result.current.setOtp('12'));
    await act(() => result.current.handleOTPSubmit(EVENT));
    expect(server.verifyOTP).not.toHaveBeenCalled();
    expect(result.current.error).toMatch(/4-digit/);
  });

  it('the code is checked once when it is submitted twice (auto-submit and Enter)', async () => {
    const answer = deferred<{ success: boolean; message: string }>();
    server.verifyOTP.mockReturnValueOnce(answer.promise);
    server.verifyOTP.mockResolvedValue({ success: false, message: 'Code already used' });
    const onError = vi.fn();
    const onOTPSuccess = vi.fn();
    const { result } = setup({ onError, onOTPSuccess });
    await toCodeStep(result);
    act(() => result.current.setOtp('1234'));

    let one!: Promise<void>;
    let two!: Promise<void>;
    act(() => {
      one = result.current.handleOTPSubmit(EVENT);
      two = result.current.handleOTPSubmit(EVENT);
    });
    await act(async () => {
      answer.resolve({ success: true, message: 'ok' });
      await Promise.all([one, two]);
    });

    expect(server.verifyOTP).toHaveBeenCalledTimes(1);
    expect(result.current.step).toBe('success');
    expect(onOTPSuccess).toHaveBeenCalledTimes(1);
    expect(onError).not.toHaveBeenCalled();
  });

  it('a password is checked once when it is submitted twice', async () => {
    const answer = deferred<{ success: boolean; message: string }>();
    server.login.mockReturnValueOnce(answer.promise);
    const { result } = setup();
    act(() => {
      result.current.setIdentifier(EMAIL);
      result.current.setPassword('correct horse');
    });
    let one!: Promise<void>;
    let two!: Promise<void>;
    act(() => {
      one = result.current.handlePasswordSubmit(EVENT);
      two = result.current.handlePasswordSubmit(EVENT);
    });
    await act(async () => {
      answer.resolve({ success: true, message: 'ok' });
      await Promise.all([one, two]);
    });
    expect(server.login).toHaveBeenCalledTimes(1);
    expect(result.current.step).toBe('success');
  });

  it('back keeps the email and clears the error', async () => {
    server.verifyOTP.mockResolvedValue({ success: false, message: 'Invalid verification code' });
    const { result } = setup();
    await toCodeStep(result);
    act(() => result.current.setOtp('0000'));
    await act(() => result.current.handleOTPSubmit(EVENT));
    act(() => result.current.handleBackToIdentifier());
    expect(result.current.step).toBe('identifier');
    expect(result.current.identifier).toBe(EMAIL);
    expect(result.current.error).toBe('');
  });

  it('resend sends a new code, clears the typed one and restarts the countdown', async () => {
    const { result } = setup();
    await toCodeStep(result);
    act(() => result.current.setOtp('12'));
    server.requestOTP.mockResolvedValue({ success: true, message: 'sent', resendIn: 60 });
    await act(() => result.current.handleResendOTP());
    expect(server.requestOTP).toHaveBeenCalledTimes(2);
    expect(result.current.otp).toBe('');
    expect(result.current.resendSeconds).toBe(60);
    expect(result.current.step).toBe('otp');
  });

  it('a rate-limited resend shows a countdown, not an error, and stays on the code step', async () => {
    const { result } = setup();
    await toCodeStep(result);
    server.requestOTP.mockResolvedValue({ success: false, message: 'Too many', retryAfter: 20 });
    await act(() => result.current.handleResendOTP());
    expect(result.current.step).toBe('otp');
    expect(result.current.isRateLimited).toBe(true);
    expect(result.current.error).toBe('');
  });

  it('a 2FA challenge hands over the session and does not claim success', async () => {
    server.verifyOTP.mockResolvedValue({ success: false, requires_2fa: true, session_id: 's-1', message: '' });
    const onOTPSuccess = vi.fn();
    const { result } = setup({ onOTPSuccess });
    await toCodeStep(result);
    act(() => result.current.setOtp('1234'));
    await act(() => result.current.handleOTPSubmit(EVENT));
    expect(twoFactor.begin).toHaveBeenCalledWith({ sessionId: 's-1' });
    expect(result.current.step).not.toBe('success');
    expect(onOTPSuccess).not.toHaveBeenCalled();
    expect(result.current.error).toBe('');
  });
});

describe('useAuthForm: timers and the magic link', () => {
  it('the resend countdown runs down to zero and stops; unmount leaves no timer', async () => {
    vi.useFakeTimers();
    server.requestOTP.mockResolvedValue({ success: true, message: 'sent', resendIn: 3 });
    const { result, unmount } = setup();
    await toCodeStep(result);
    expect(result.current.resendLabel).toBe('3s');
    act(() => vi.advanceTimersByTime(3000));
    expect(result.current.resendSeconds).toBe(0);
    expect(result.current.resendLabel).toBe('');
    act(() => vi.advanceTimersByTime(5000));
    expect(result.current.resendSeconds).toBe(0);

    server.requestOTP.mockResolvedValue({ success: true, message: 'sent', resendIn: 30 });
    await act(() => result.current.handleResendOTP());
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('a magic link checks its code once, however often the page reports it', async () => {
    vi.useFakeTimers();
    server.verifyOTP.mockResolvedValue({ success: false, message: 'Expired' });
    const { result } = setup();
    act(() => autoAuth.onOTPDetected?.('5678', EMAIL));
    act(() => autoAuth.onOTPDetected?.('5678', EMAIL));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(200);
    });
    act(() => autoAuth.onOTPDetected?.('5678', EMAIL));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(200);
    });
    expect(server.verifyOTP).toHaveBeenCalledTimes(1);
    expect(server.verifyOTP).toHaveBeenCalledWith(EMAIL, '5678', undefined, undefined, true);
    expect(result.current.step).toBe('otp');
    expect(result.current.identifier).toBe(EMAIL);
    expect(result.current.error).toBe('Expired');
  });

  it('a magic link with no email anywhere does nothing', () => {
    vi.useFakeTimers();
    const { result } = setup();
    act(() => autoAuth.onOTPDetected?.('5678'));
    act(() => vi.advanceTimersByTime(500));
    expect(server.verifyOTP).not.toHaveBeenCalled();
    expect(result.current.step).toBe('identifier');
  });
});
