import { auth, isTransientRefreshError } from '@djangocfg/api';

/** Keep the framework session's refresh policy without consuming an SSE response as JSON. */
export function sessionStreamFetch(call: typeof fetch = fetch): typeof fetch {
  return async (input, init) => {
    const baseHeaders = new Headers(init?.headers);
    const admitted = auth.getSnapshot();
    const initial = admitted.accessToken;
    const supplied = baseHeaders.get('Authorization');
    // Explicit host credentials belong to that host, never to the shared refresh flow.
    if (supplied && supplied !== `Bearer ${initial}`) return call(input, init);

    const signal = init?.signal;
    const assertSessionOwner = (response?: Response) => {
      if (auth.getSnapshot().sessionVersion === admitted.sessionVersion) return;
      void response?.body?.cancel().catch(() => undefined);
      throw new DOMException('Session changed while the stream request was in progress', 'AbortError');
    };
    const credentials = init?.credentials ?? (auth.getWithCredentials() ? 'include' : 'same-origin');
    const send = (token: string | null) => {
      assertSessionOwner();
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
        assertSessionOwner();
        if (isTransientRefreshError(error)) throw error;
        // The shared session runtime has already notified the auth gate.
        refreshRejected = true;
      }
    }
    assertSessionOwner();
    let sent = auth.getToken();
    let response = await send(sent);
    assertSessionOwner(response);
    // Only a pre-stream 401 is retried. Never replay an accepted run or a lost stream.
    if (response.status === 401 && !refreshRejected && auth.getRefreshToken()) {
      let fresh: string | null = null;
      try {
        const latest = auth.getToken();
        fresh = latest && latest !== sent && !auth.needsRefresh() ? latest : await auth.refreshNow();
      } catch (error) {
        if (signal?.aborted || isTransientRefreshError(error)) {
          await response.body?.cancel().catch(() => undefined);
          assertSessionOwner();
          throw error;
        }
        refreshRejected = true;
      }
      assertSessionOwner(response);
      if (fresh) {
        await response.body?.cancel().catch(() => undefined);
        assertSessionOwner();
        sent = fresh;
        response = await send(fresh);
        assertSessionOwner(response);
      }
    }
    if (response.status === 401 && !refreshRejected && auth.getToken() === sent) {
      assertSessionOwner(response);
      if (sent || auth.getRefreshToken()) {
        auth.clearSession();
        auth.notifySessionExpired();
      }
      auth.notifyUnauthorized();
    }
    return response;
  };
}
