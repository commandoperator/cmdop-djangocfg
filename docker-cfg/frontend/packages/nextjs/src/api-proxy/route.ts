import { internalDjangoOrigin } from './origin';
import { signProxyVisitor, type ProxyVisitor } from './visitor';

const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const;
type Method = typeof METHODS[number];
const PARAMETER = /^\{[A-Za-z_][A-Za-z0-9_]*\}$/;
const LITERAL = /^[A-Za-z0-9._~-]+$/;
const REQUEST_HEADERS = ['authorization', 'content-type', 'accept', 'accept-language', 'if-none-match'];
const RESPONSE_HEADERS = ['content-type', 'content-language', 'etag', 'retry-after', 'vary'];
const PRIVATE = 'private, no-store';

export interface ApiProxyEntry {
  readonly method: Method;
  readonly path: string;
}

export interface ApiProxyOptions {
  internalOrigin?: string;
  allow: readonly ApiProxyEntry[];
  publicEntries?: readonly ApiProxyEntry[];
  maxBody?: number;
  timeoutMs?: number;
  visitorHeader: {
    secret: string;
    resolve: (request: Request) => ProxyVisitor | null | Promise<ProxyVisitor | null>;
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
  if (!request.body) return undefined;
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
    return Buffer.concat(chunks, length);
  } finally {
    signal.removeEventListener('abort', abort);
    reader.releaseLock();
  }
}

/** Route handlers for app/api/[...path]/route.ts on the Node runtime. */
export function createApiProxyRoute(options: ApiProxyOptions): Record<Method, (request: Request) => Promise<Response>> {
  const origin = internalDjangoOrigin(options.internalOrigin);
  const { maxBody = 256 * 1024, timeoutMs = 5000, visitorHeader } = options;
  if (!Number.isSafeInteger(maxBody) || maxBody < 0 || !Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 60_000) {
    throw new TypeError('Invalid API proxy bounds');
  }
  if (Buffer.byteLength(visitorHeader.secret) < 32) throw new TypeError('Visitor signing requires a 32-byte secret');
  const publicEntries = new Set(options.publicEntries?.map(entry => `${entry.method} ${entry.path}`));
  const entries = options.allow.map(entry => {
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
    const upstreamPath = browser.pathname.slice(4);
    const path = decodedPath(upstreamPath);
    if (!path) return respond(404, 'Not found');
    const matches = entries.filter(entry => entry.path.test(path));
    if (!matches.length) return respond(404, 'Not found');
    const method = request.method;
    const admitted = matches.filter(entry => entry.method === method);
    if (!admitted.length) {
      return respond(405, 'Method not allowed', { allow: [...new Set(matches.map(entry => entry.method))].join(', ') });
    }
    if (method !== 'GET' && request.headers.get('origin') !== browser.origin) return respond(403, 'Forbidden');

    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(timeoutMs)]);
    try {
      const body = method === 'GET' ? undefined : await readBody(request, maxBody, signal);
      if (body === null) return respond(413, 'Payload too large');
      const target = new URL(origin);
      target.pathname = upstreamPath;
      target.search = browser.search;
      const headers = new Headers();
      for (const name of REQUEST_HEADERS) {
        const value = request.headers.get(name);
        if (value !== null) headers.set(name, value);
      }
      const visitor = await visitorHeader.resolve(request);
      if (visitor) headers.set('x-client-key', signProxyVisitor(visitor, visitorHeader.secret));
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
      const canCache = method === 'GET' && admitted.every(entry => entry.isPublic) && upstream.ok
        && !headers.has('authorization') && !upstream.headers.has('set-cookie')
        && !!cache && /(?:^|,)\s*public\s*(?:,|$)/i.test(cache);
      result.set('cache-control', canCache ? cache! : PRIVATE);
      return new Response(upstream.body, { status: upstream.status, headers: result });
    } catch {
      return respond(502, 'Bad gateway');
    }
  }

  return { GET: handle, POST: handle, PUT: handle, PATCH: handle, DELETE: handle };
}
