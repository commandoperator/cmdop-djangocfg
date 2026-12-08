import { internalDjangoOrigin, validatePublicOrigin } from './origin';
import { signProxyVisitor, type ProxyVisitor } from './visitor';
import { compileReviewedBrowserPolicy, type ReviewedOperation } from './reviewed-policy';

const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const;
type Method = typeof METHODS[number];
const PARAMETER = /^\{[A-Za-z_][A-Za-z0-9_]*\}$/;
const LITERAL = /^[A-Za-z0-9._~-]+$/;
const REQUEST_HEADERS = ['authorization', 'content-type', 'accept', 'accept-language', 'if-none-match'];
// A resumed event stream names the last event it saw. Only a `stream` instance forwards it.
const STREAM_REQUEST_HEADERS = ['last-event-id'];
const RESPONSE_HEADERS = ['content-type', 'content-language', 'etag', 'retry-after', 'vary'];
const PRIVATE = 'private, no-store';
// Only these existing ingestion endpoints need browser attribution headers.
// Never make this an arbitrary request-header forwarding mechanism.
const TELEMETRY_POST_PATHS = new Set(['/cfg/analytics/collect/', '/cfg/monitor/ingest/']);

export interface ApiProxyEntry {
  readonly method: Method;
  readonly path: string;
}

export interface ApiProxyOptions {
  internalOrigin?: string;
  allow: readonly ApiProxyEntry[];
  publicEntries?: readonly ApiProxyEntry[];
  maxBody?: number;
  /** The whole exchange, for JSON calls: 5 000 ms by default, at most 60 000. Not used when `stream` is set. */
  timeoutMs?: number;
  /**
   * An instance for a long response (the chat's SSE): no limit on the whole exchange. `headerTimeoutMs` bounds the wait
   * for the upstream's status and headers (default 10 000, at most 60 000); `idleTimeoutMs` bounds the silence between
   * two chunks of the body (default 45 000, at most 600 000; the server's keep-alive ping resets it). The browser
   * leaving aborts the upstream. The request forwards `last-event-id`; the response says `x-accel-buffering: no` and is
   * never cached.
   */
  stream?: { headerTimeoutMs?: number; idleTimeoutMs?: number };
  /** Server-owned public origin for this deployment's exact-host gateway.
   * Required for reviewed routes: Next's Request.url may use an internal host.
   * Never derive this from browser-controlled forwarding headers.
   */
  publicOrigin?: string;
  visitorHeader: {
    secret: string;
    resolve: (request: Request) => ProxyVisitor | null | Promise<ProxyVisitor | null>;
  };
}

/** Strict mode is opt-in and has no public caching or fallback to legacy allow. */
export interface ReviewedApiProxyOptions extends Omit<ApiProxyOptions, 'allow' | 'publicEntries'> {
  readonly allow?: never;
  readonly publicEntries?: never;
  readonly publicOrigin: string;
  readonly reviewed: {
    readonly operations: readonly ReviewedOperation[];
    readonly approvedSha256: string;
  };
}

function respond(status: number, message: string, headers: Record<string, string> = {}) {
  return new Response(message, { status, headers: { ...headers, 'cache-control': PRIVATE } });
}

function compilePath(path: string): RegExp {
  if (!path.startsWith('/') || path === '/') throw new TypeError('Proxy entries require a specific path');
  const segments = path.slice(1).replace(/\/$/, '').split('/');
  const parts = segments.map(segment => {
    if (PARAMETER.test(segment)) return '[^/]+';
    if (!LITERAL.test(segment) || segment === '.' || segment === '..') {
      throw new TypeError('Proxy entries require literal segments or one parameter per segment');
    }
    return segment.replaceAll('.', '\\.');
  });
  if (parts.every(part => part === '[^/]+')) throw new TypeError('Proxy entries require a literal segment');
  return new RegExp(`^/${parts.join('/')}${path.endsWith('/') ? '/' : ''}$`);
}

function decodedPath(path: string): string | null {
  try {
    const segments = path.split('/').map(part => decodeURIComponent(part));
    if (segments.some(part => /[/\\%\u0000-\u0020\u007F]/.test(part) || part === '.' || part === '..')) {
      return null;
    }
    return segments.join('/');
  } catch {
    return null;
  }
}

async function readBody(request: Request, limit: number, signal: AbortSignal) {
  const contentLength = request.headers.get('content-length');
  if (contentLength !== null && (!/^\d+$/.test(contentLength) || Number(contentLength) > limit)) return null;
  if (!request.body) return contentLength !== null && Number(contentLength) !== 0 ? null : undefined;
  const reader = request.body.getReader();
  const abort = () => { void reader.cancel().catch(() => undefined); };
  const chunks: Uint8Array[] = [];
  let length = 0;
  signal.addEventListener('abort', abort, { once: true });
  try {
    for (;;) {
      signal.throwIfAborted();
      const { value, done } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > limit) {
        abort();
        return null;
      }
      chunks.push(value);
    }
    signal.throwIfAborted();
    if (contentLength !== null && length !== Number(contentLength)) return null;
    return Buffer.concat(chunks, length);
  } finally {
    signal.removeEventListener('abort', abort);
    reader.releaseLock();
  }
}

/** Route handlers for app/api/[...path]/route.ts on the Node runtime. */
export function createApiProxyRoute(options: ApiProxyOptions | ReviewedApiProxyOptions): Record<Method | 'HEAD' | 'OPTIONS', (request: Request) => Promise<Response>> {
  const origin = internalDjangoOrigin(options.internalOrigin);
  const { maxBody = 256 * 1024, timeoutMs = 5000, visitorHeader } = options;
  if (!Number.isSafeInteger(maxBody) || maxBody < 0 || !Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 60_000) {
    throw new TypeError('Invalid API proxy bounds');
  }
  const stream = options.stream;
  const headerTimeoutMs = stream?.headerTimeoutMs ?? 10_000;
  const idleTimeoutMs = stream?.idleTimeoutMs ?? 45_000;
  if (stream && (!Number.isInteger(headerTimeoutMs) || headerTimeoutMs < 1 || headerTimeoutMs > 60_000
    || !Number.isInteger(idleTimeoutMs) || idleTimeoutMs < 1 || idleTimeoutMs > 600_000)) {
    throw new TypeError('Invalid API proxy stream bounds');
  }
  if (Buffer.byteLength(visitorHeader.secret) < 32) throw new TypeError('Visitor signing requires a 32-byte secret');
  const publicOrigin = options.publicOrigin;
  if (publicOrigin !== undefined) validatePublicOrigin(publicOrigin);
  const strict = 'reviewed' in options;
  if (strict && publicOrigin === undefined) throw new TypeError('Reviewed proxy requires a configured publicOrigin');
  if (strict && (options.allow !== undefined || options.publicEntries !== undefined)) {
    throw new TypeError('Reviewed proxy cannot also use legacy allow or public caching');
  }
  const reviewed = strict ? compileReviewedBrowserPolicy(options.reviewed.operations, options.reviewed.approvedSha256) : null;
  const publicEntries = new Set(options.publicEntries?.map(entry => `${entry.method} ${entry.path}`));
  const entries = (strict ? [] : options.allow).map(entry => {
    if (!METHODS.includes(entry.method)) throw new TypeError('Unsupported proxy method');
    return {
      method: entry.method,
      path: compilePath(entry.path),
      isPublic: publicEntries.delete(`${entry.method} ${entry.path}`),
    };
  });
  if (publicEntries.size) throw new TypeError('Every public entry must be in the API proxy allow-list');

  async function handle(request: Request): Promise<Response> {
    const browser = new URL(request.url);
    if (!browser.pathname.startsWith('/api/')) return respond(404, 'Not found');
    let upstreamPath = browser.pathname.slice(4);
    let admittedPath = upstreamPath;
    let upstreamSearch = browser.search;
    const method = request.method;
    let explicitlyPublic = false;
    if (reviewed) {
      // This is the actual target presented to the handler after the deployed
      // ingress/runtime's normalization. Never use caller-supplied raw-URI
      // headers or a second parser to select the upstream operation.
      if (browser.hash || browser.username || browser.password) return respond(404, 'Not found');
      const admission = reviewed.admit(method, browser.pathname + browser.search);
      if (!admission) return respond(404, 'Not found');
      upstreamPath = admission.upstreamPath;
      upstreamSearch = admission.search;
      admittedPath = upstreamPath;
    } else {
      const path = decodedPath(upstreamPath);
      if (!path) return respond(404, 'Not found');
      admittedPath = path;
      const matches = entries.filter(entry => entry.path.test(path));
      if (!matches.length) return respond(404, 'Not found');
      const admitted = matches.filter(entry => entry.method === method);
      if (!admitted.length) {
        return respond(405, 'Method not allowed', { allow: [...new Set(matches.map(entry => entry.method))].join(', ') });
      }
      explicitlyPublic = admitted.every(entry => entry.isPublic);
    }
    const expectedOrigin = publicOrigin ?? browser.origin;
    if (method !== 'GET' && request.headers.get('origin') !== expectedOrigin) return respond(403, 'Forbidden');
    const telemetry = publicOrigin !== undefined
      && method === 'POST' && TELEMETRY_POST_PATHS.has(admittedPath);
    if (telemetry && (upstreamPath !== admittedPath || browser.search)) return respond(404, 'Not found');

    // JSON: one bound on the whole exchange. Stream: a bound until the upstream's headers, then on each silence of the
    // body, and none on the whole; the browser leaving aborts the upstream either way.
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const arm = (ms: number) => {
      clearTimeout(timer);
      timer = setTimeout(() => controller.abort(new DOMException('The upstream went quiet', 'TimeoutError')), ms);
    };
    const leave = () => controller.abort(request.signal.reason);
    const release = () => {
      clearTimeout(timer);
      request.signal.removeEventListener('abort', leave);
    };
    const signal = stream ? controller.signal : AbortSignal.any([request.signal, AbortSignal.timeout(timeoutMs)]);
    if (stream) {
      if (request.signal.aborted) leave();
      else request.signal.addEventListener('abort', leave, { once: true });
      // However the exchange ends (client gone, idle bound, upstream error torn down by either), the timers go with it.
      controller.signal.addEventListener('abort', release, { once: true });
      arm(headerTimeoutMs);
    }
    let streaming = false;
    try {
      const body = method === 'GET' ? undefined : await readBody(request, maxBody, signal);
      if (body === null) return respond(413, 'Payload too large');
      const target = new URL(origin);
      target.pathname = upstreamPath;
      target.search = upstreamSearch;
      if (reviewed && (target.pathname !== upstreamPath || target.search !== upstreamSearch
        || target.origin !== origin.origin)) return respond(404, 'Not found');
      const headers = new Headers();
      for (const name of stream ? [...REQUEST_HEADERS, ...STREAM_REQUEST_HEADERS] : REQUEST_HEADERS) {
        const value = request.headers.get(name);
        if (value !== null) headers.set(name, value);
      }
      // A multi-brand backend picks the site from Origin. Only the configured, server-owned origin is sent, never the
      // browser's header, and only on a request whose browser Origin was checked against it above (unsafe methods).
      // A GET reads a stream of a thread that already belongs to its site.
      if (stream && publicOrigin !== undefined && method !== 'GET') headers.set('origin', publicOrigin);
      if (telemetry) {
        // The checked, explicitly configured site origin wins over body hints.
        // UA is only a classification signal, never proof of identity.
        headers.set('origin', expectedOrigin);
        const ua = request.headers.get('user-agent') ?? '';
        headers.set('user-agent', /^[\x20-\x7e]{0,1024}$/.test(ua) ? ua : '');
      }
      const visitor = await visitorHeader.resolve(request);
      if (visitor) headers.set('x-client-key', signProxyVisitor(visitor, visitorHeader.secret, publicOrigin));
      const upstream = await fetch(target, { method, headers, body, redirect: 'manual', cache: 'no-store', signal });
      if (upstream.status >= 300 && upstream.status < 400 && upstream.status !== 304) {
        void upstream.body?.cancel().catch(() => undefined);
        return respond(502, 'Bad gateway');
      }
      const result = new Headers();
      for (const name of RESPONSE_HEADERS) {
        const value = upstream.headers.get(name);
        if (value !== null) result.set(name, value);
      }
      const cache = upstream.headers.get('cache-control');
      const canCache = method === 'GET' && explicitlyPublic && upstream.ok
        && !headers.has('authorization') && !upstream.headers.has('set-cookie')
        && !!cache && /(?:^|,)\s*public\s*(?:,|$)/i.test(cache);
      // `no-transform`: a compressing layer (Next's own `compress`, a CDN) must not hold the event stream back to compress it.
      result.set('cache-control', stream ? `${PRIVATE}, no-transform` : canCache ? cache! : PRIVATE);
      if (!stream || !upstream.body) return new Response(upstream.body, { status: upstream.status, headers: result });
      result.set('x-accel-buffering', 'no');
      arm(idleTimeoutMs);
      // Each chunk re-arms the idle bound; the end, an error or the browser's cancel releases the timers.
      const reader = upstream.body.getReader();
      const piped = new ReadableStream<Uint8Array>({
        async pull(out) {
          try {
            const { value, done } = await reader.read();
            if (done) {
              release();
              out.close();
              return;
            }
            arm(idleTimeoutMs);
            out.enqueue(value);
          } catch (error) {
            release();
            out.error(error);
          }
        },
        cancel(reason) {
          controller.abort(reason);
          return reader.cancel(reason).catch(() => undefined);
        },
      });
      streaming = true;
      return new Response(piped, { status: upstream.status, headers: result });
    } catch {
      return respond(502, 'Bad gateway');
    } finally {
      // A streamed body keeps its timers until it ends, errors, is cancelled, or the abort tears it down.
      if (stream && !streaming) release();
    }
  }

  const deny = async () => respond(404, 'Not found');
  return { GET: handle, POST: handle, PUT: handle, PATCH: handle, DELETE: handle, HEAD: deny, OPTIONS: deny };
}
