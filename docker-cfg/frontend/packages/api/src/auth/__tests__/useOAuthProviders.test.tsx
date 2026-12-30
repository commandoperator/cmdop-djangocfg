// @vitest-environment jsdom
/** The email form never breaks because of this list, whatever the server answers. */
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const retrieve = vi.hoisted(() => vi.fn());
vi.mock('../../_api/endpoints', () => ({ cfgAccountsOauthProvidersRetrieve: retrieve }));
vi.mock('../hooks/useOAuthLogin', () => ({ OAUTH_PROVIDER_IDS: ['google', 'github'] }));

import { useOAuthProviders } from '../hooks/useOAuthProviders';

beforeEach(() => { vi.useFakeTimers(); sessionStorage.clear(); retrieve.mockReset(); });
afterEach(() => vi.useRealTimers());

it.each([[{ wrong: 1 }], [{ providers: 'google' }], [{ providers: [null] }], [undefined], ['text']])('takes the answer %j for a failed request', async (answer) => {
  retrieve.mockResolvedValue(answer);
  const { result } = renderHook(() => useOAuthProviders());
  await act(() => vi.advanceTimersByTimeAsync(3500));
  expect(retrieve).toHaveBeenCalledTimes(3);
  expect(result.current).toEqual({ providers: [], isReady: true });
});

it('shows the list once a later answer holds one, and drops a provider it does not know', async () => {
  retrieve.mockResolvedValueOnce({ wrong: 1 }).mockResolvedValue({ providers: [{ id: 'google' }, { id: 'new' }] });
  const { result } = renderHook(() => useOAuthProviders());
  await act(() => vi.advanceTimersByTimeAsync(1100));
  expect(result.current).toEqual({ providers: [{ id: 'google' }], isReady: true });
});
