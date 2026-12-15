import { describe, expect, it } from 'vitest';

import { isNoise } from '../capture';

/** Google One Tap: only its own handled cancel is noise. */
describe('isNoise: Google One Tap (GSI_LOGGER)', () => {
  it('drops the FedCM AbortError from One Tap cancel()', () => {
    expect(
      isNoise('[GSI_LOGGER]: FedCM get() rejects with AbortError: signal is aborted without reason'),
    ).toBe(true);
  });

  it('keeps a FedCM NetworkError', () => {
    expect(isNoise('[GSI_LOGGER]: FedCM get() rejects with NetworkError: Error retrieving a token.')).toBe(
      false,
    );
  });

  it('keeps a FedCM NotAllowedError', () => {
    expect(isNoise('[GSI_LOGGER]: FedCM get() rejects with NotAllowedError')).toBe(false);
  });

  it('keeps a client_id error', () => {
    expect(isNoise('[GSI_LOGGER]: The given client ID is not found.')).toBe(false);
  });
});
