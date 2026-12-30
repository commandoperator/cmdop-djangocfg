import type * as zod from 'zod';

import '../auth/trace';
import { resolveApiUrl, type ResolveApiOptions } from './api-origin';
import { auth, getRealtimeCid, endRefusedSession, sessionAccepted } from './auth';
import { APIConfigurationError, APIError, NetworkError, isTransientRefreshError } from './errors';
import { mayAskAgain, ownSignal, shortPause } from './dropped-connection';
import { storeTrace, tracePath } from './store-trace';
import { checkBeside, isLazySchema, loadSchema, type SchemaSource } from './response-check';
import { dispatchValidationError } from './validation-events';
import { recordResponseShape, reportRequestFailure } from './request-diagnostics';

export type BodyType<BodyData> = BodyData;
export type ErrorType<Error> = Error;

/**
 * `RequestInit` plus the per-operation flags the generator emits through Orval `requestOptions` (H2.4). Callers
 * can pass them too; a caller's value wins over the generated one.
 */
export type DjangoRequestInit = RequestInit & {
  /**
   * Response schema, or a function that imports it. A miss is reported, and the data returned, unless `validation` is `'strict'`.
   *
   * With a function a browser waits for nothing in the default mode: the caller gets the answer as the server sent it, and the check runs
   * beside the page. On the server, with `'strict'` and with a schema given directly, the answer comes back checked, without keys that the
   * contract does not name.
   */
  schema?: SchemaSource;
  /**
   * A sign-in step (the generator sets it on the 7 of them). No refresh first, no refresh on a 401, and a 401 never
   * expires the session: it is a credential refusal, returned to the caller as an `APIError`.
   */
  skipAuthRefresh?: boolean;
  /**
   * `'none'`: a public operation. No `Authorization` header from the store, no refresh on a 401, and a 401 never
   * expires the session. An `Authorization` header passed in `headers` is still sent.
   */
  auth?: 'none';
  /** Send only generated and caller-supplied headers. Skip session handling and default credentials to `omit`. */
  headerPolicy?: 'explicit';
  /** A successful response must have this exact status. The operation still resolves to its typed body. */
  expectedStatus?: number;
  /** Override the configured base for this operation only. */
  origin?: ResolveApiOptions['origin'];
  /**
   * `'report'` (default): a schema miss dispatches `zod-validation-error` and returns the data as the server sent
   * it. `'strict'`: the miss rejects with the `ZodError`.
   */
  validation?: 'strict' | 'report';
};

const parseBody = async (response: Response): Promise<{ body: unknown; json: boolean; text: string }> => {
  if ([204, 205, 304].includes(response.status)) return { body: undefined, json: false, text: '' };
  const text = await response.text();
  if (!text) return { body: undefined, json: false, text };
  const type = response.headers.get('content-type') ?? '';
  if (type.includes('json')) {
    try { return { body: JSON.parse(text), json: true, text }; } catch { return { body: text, json: false, text }; }
  }
  return { body: text, json: false, text };
};

const isAbortError = (error: unknown): boolean =>
  Boolean(error && typeof error === 'object' && (error as { name?: unknown }).name === 'AbortError');

const pathOf = (url: string): string => {
  try { return new URL(url).pathname; } catch { return url.split(/[?#]/, 1)[0] ?? url; }
};

/**
 * The error the original request rejects with when its refresh failed but the session stays (H0.7). Rebuilt as
 * this copy's class, because the shared in-flight refresh may have been started by another copy.
 */
const transientRefreshFailure = (error: unknown, requestUrl: string): Error => {
  const { name, message, statusCode, response, url, statusText } = error as {
    name?: string; message?: string; statusCode?: number; response?: unknown; url?: string; statusText?: string;
  };
  if (name === 'APIConfigurationError') return new APIConfigurationError(message);
  if (name === 'APIError' && typeof statusCode === 'number') {
    return new APIError(statusCode, response, url ?? requestUrl, message, statusText ?? '');
  }
  if (name === 'AbortError') return error as Error;
  return new NetworkError('Session refresh could not reach the API', { cause: error }, requestUrl);
};

const executeRequest = async <T>(url: string, options: DjangoRequestInit): Promise<T> => {
  const {
    schema,
    skipAuthRefresh,
    auth: authMode,
    headerPolicy,
    expectedStatus,
    origin,
    validation,
    ...requestInit
  } = options;
  // The operation's own flags decide first (H1.3): a public operation or a sign-in step neither refreshes nor
  // expires the session. The URL is not read for this; the generator marks the operations.
  const isPublic = authMode === 'none';
  const explicitHeaders = headerPolicy === 'explicit';
  const sessionNeutral = explicitHeaders || isPublic || skipAuthRefresh === true;
  const requestUrl = resolveApiUrl(url, { origin });
  const headers = new Headers(requestInit.headers);
  const callerAuthorization = headers.has('Authorization');
  // A caller-owned credential must never be retried as the ambient user.
  const mayRefresh = !sessionNeutral && !callerAuthorization && !requestUrl.includes('/token/refresh/');
  const admittedVersion = sessionNeutral ? null : auth.getSnapshot().sessionVersion;
  const assertSessionOwner = () => {
    if (admittedVersion !== null && auth.getSnapshot().sessionVersion !== admittedVersion) {
      throw new DOMException('Session changed while the request was in progress', 'AbortError');
    }
  };

  // Refresh first (H1.1): an access token the store knows has expired would only earn a 401, so a live refresh
  // token mints a new one before the request goes out. Not for a sign-in step (`mayRefresh` is false there): a
  // refused refresh would expire the session (and redirect) while the user is signing in.
  let refreshFailed = false;
  if (mayRefresh && auth.needsRefresh()) {
    try {
      await auth.refreshNow();
    } catch (error) {
      if (isTransientRefreshError(error)) throw transientRefreshFailure(error, requestUrl);
      // The session is gone and its listeners were told; the request goes out without a token.
      refreshFailed = true;
    }
  }

  const method = (requestInit.method ?? 'GET').toUpperCase();
  if (!explicitHeaders) {
    for (const [key, value] of Object.entries(auth.clientHeaders())) {
      if (isPublic && key === 'Authorization') continue;
      if (!headers.has(key)) headers.set(key, value);
    }
    if (!['GET', 'HEAD', 'OPTIONS'].includes(method) && !headers.has('X-Realtime-Cid')) {
      const cid = getRealtimeCid();
      if (cid) headers.set('X-Realtime-Cid', cid);
    }
  }

  // A write that asks for certainty has its schema before it leaves: once the server has taken it, "try again" would be wrong.
  const read = ['GET', 'HEAD', 'OPTIONS'].includes(method);
  const lazy = schema !== undefined && isLazySchema(schema);
  const beside = lazy && validation !== 'strict' && typeof window !== 'undefined';
  let ready: Promise<zod.ZodTypeAny> | undefined;
  if (lazy && !beside) {
    ready = loadSchema(schema, method, requestUrl);
    if (validation === 'strict' && !read) await ready;
    else ready.catch(() => {}); // it comes beside the request, and is looked at below if the answer is one to check
  }

  const perform = async (again = false): Promise<{ response: Response; body: unknown; json: boolean; text: string }> => {
    // An awaited refresh must never dispatch this payload under a replacement account.
    assertSessionOwner();
    requestInit.signal?.throwIfAborted();
    let response: Response | undefined;
    try {
      response = await fetch(requestUrl, {
        ...requestInit,
        ...(again ? { signal: ownSignal(requestInit.signal) } : {}),
        headers,
        credentials: auth.getRequestCredentials(requestInit.credentials ?? (explicitHeaders ? 'omit' : undefined)),
      });
      const { body, json, text } = await parseBody(response);
      return { response, body, json, text };
    } catch (error) {
      // Body-stream failures matter too. Preserve the caller's original
      // abort reason, including an explicit AbortSignal.timeout().
      if (requestInit.signal?.aborted || isAbortError(error)) throw error;
      if (!again && !response && mayAskAgain(method, error)) { // no answer has begun
        await shortPause();
        return perform(true);
      }
      throw new NetworkError('Network request failed', { cause: error }, requestUrl);
    }
  };

  let result = await perform();
  assertSessionOwner();
  if (result.response.status === 401 && mayRefresh && !refreshFailed) {
    let refreshed: string | null = null;
    try {
      refreshed = await auth.refreshNow();
    } catch (error) {
      // The refresh could not say whether the token is dead (network, configuration, a 5xx): the session stays
      // and the request fails with that cause, not with a 401 that reads as "signed out".
      if (isTransientRefreshError(error)) throw transientRefreshFailure(error, requestUrl);
      // refreshNow() has already cleared the session and notified listeners;
      // preserve the original 401 as the endpoint error for the caller.
      refreshFailed = true;
    }
    if (refreshed) {
      headers.set('Authorization', `Bearer ${refreshed}`);
      result = await perform();
      assertSessionOwner();
    }
  }

  if (result.response.status === 401 && !refreshFailed) {
    assertSessionOwner();
    if (sessionNeutral || callerAuthorization) {
      // A refusal from a sign-in step or a public operation is a credential error, not a dead session.
      storeTrace('401.passthrough', { path: tracePath(requestUrl) });
    } else {
      // Any stored token counts here, live or not: the server has just refused it.
      const hadSession = Boolean(auth.getToken() || auth.getRefreshToken());
      if (hadSession) {
        storeTrace('store.expire', { why: '401', path: tracePath(requestUrl) });
        endRefusedSession();
      }
      auth.notifyUnauthorized();
    }
  }

  if (result.response.ok && !sessionNeutral && !callerAuthorization && headers.has('Authorization')) sessionAccepted();

  if (!result.response.ok) {
    throw new APIError(result.response.status, result.body, requestUrl, undefined, result.response.statusText);
  }

  if (expectedStatus !== undefined && result.response.status !== expectedStatus) {
    throw new APIError(
      result.response.status, result.body, requestUrl,
      `Expected HTTP ${expectedStatus} from ${method} ${pathOf(requestUrl)}, received ${result.response.status}`,
      result.response.statusText,
    );
  }

  const checkEmptyBody = expectedStatus !== undefined && validation === 'strict';
  if (schema && (result.body !== undefined || checkEmptyBody)) {
    const path = pathOf(requestUrl);
    const report = (error: zod.ZodError) => dispatchValidationError({
      operation: `${method} ${path}`,
      path,
      method,
      error,
      response: result.body,
      timestamp: new Date(),
    });
    // A page of HTML in place of JSON is still told apart below, so only JSON goes ahead of its check.
    if (beside && lazy && result.json) {
      checkBeside(schema, method, path, (loaded) => {
        const checked = loaded.safeParse(result.body);
        if (!checked.success) report(checked.error);
      });
      return result.body as T;
    }

    let loaded: zod.ZodTypeAny;
    try {
      loaded = await (ready ?? loadSchema(schema, method, requestUrl));
    } catch (error) {
      if (validation === 'strict' || !result.json) throw error;
      return result.body as T;
    }
    const parsed = loaded.safeParse(result.body);
    if (parsed.success) return parsed.data as T;

    // A 2xx page that is not JSON (an SPA fallback, a WAF or CDN page) is a transport problem, not schema drift
    // (audit E7): report it as the response it was.
    if (!result.json) {
      const type = result.response.headers.get('content-type') || 'no content type';
      const error = new APIError(
        result.response.status,
        result.body,
        requestUrl,
        `Expected a JSON response from ${method} ${path}, received ${type}`,
        result.response.statusText,
      );
      // Tell an HTML/WAF page from a truncated JSON body (2026-12-15). The body start only for a
      // response that does not claim JSON and only on a request sent without credentials of its own.
      recordResponseShape(error, result.response, result.text, !headers.has('Authorization'));
      throw error;
    }

    report(parsed.error);
    if (validation === 'strict') throw parsed.error;
    // Soft Zod (H0.6, owner decision 2026-11-23): the page keeps the data the server sent.
    return result.body as T;
  }
  return result.body as T;
};

/** Report final failures once; a successfully recovered 401 is not an error. */
export const djangoFetch = async <T>(url: string, options: DjangoRequestInit = {}): Promise<T> => {
  try {
    return await executeRequest<T>(url, options);
  } catch (error) {
    const isTimeout = Boolean(error && typeof error === 'object' &&
      (error as { name?: unknown }).name === 'TimeoutError');
    if (isTimeout || (!options.signal?.aborted && !isAbortError(error))) {
      reportRequestFailure(error, (options.method ?? 'GET').toUpperCase(), url);
    }
    throw error;
  }
};
