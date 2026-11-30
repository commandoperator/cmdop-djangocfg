import { auth, isTransientRefreshError } from '@djangocfg/api';

/** Keep the framework session's refresh policy without consuming an SSE response as JSON. */
export function sessionStreamFetch(call: typeof fetch = fetch): typeof fetch {
  return async (input, init) => {
    const baseHeaders = new Headers(init?.headers);
    const initial = auth.getToken();
    const supplied = baseHeaders.get('Authorization');
    // Explicit host credentials belong to that host, never to the shared refresh flow.
    if (supplied && supplied !== `Bearer ${initial}`) return call(input, init);

    const signal = init?.signal;
    const credentials = init?.credentials ?? (auth.getWithCredentials() ? 'include' : 'same-origin');
    const send = (token: string | null) => {
      signal?.throwIfAborted();
      const headers = new Headers(baseHeaders);
      if (token) headers.set('Authorization', `Bearer ${token}`);
      else headers.delete('Authorization');
      return call(input, { ...init, headers, credentials });
    };

    let refreshRejected = false;
    if (auth.needsRefresh()) {
      try {
        await auth.refreshNow();
      } catch (error) {
        if (isTransientRefreshError(error)) throw error;
        // The shared session runtime has already notified the auth gate.
        refreshRejected = true;
      }
    }
    let sent = auth.getToken();
    let response = await send(sent);
    // Only a pre-stream 401 is retried. Never replay an accepted run or a lost stream.
    if (response.status === 401 && !refreshRejected && auth.getRefreshToken()) {
      let fresh: string | null = null;
      try {
        const latest = auth.getToken();
        fresh = latest && latest !== sent && !auth.needsRefresh() ? latest : await auth.refreshNow();
      } catch (error) {
        if (signal?.aborted || isTransientRefreshError(error)) {
          await response.body?.cancel().catch(() => undefined);
          throw error;
        }
        refreshRejected = true;
      }
      if (fresh) {
        await response.body?.cancel().catch(() => undefined);
        sent = fresh;
        response = await send(fresh);
      }
    }
    if (response.status === 401 && !refreshRejected && auth.getToken() === sent) {
      if (sent || auth.getRefreshToken()) {
        auth.clearSession();
        auth.notifySessionExpired();
      }
      auth.notifyUnauthorized();
    }
    return response;
  };
}
