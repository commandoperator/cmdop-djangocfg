/**
 * Node-only server-to-server SSR identity for internal Django fetches.
 * A signed read MAY rebind public Host in Django's opt-in bridge but never
 * authenticates a user, trusts browser headers or bypasses throttles.
 */
import { createHmac } from 'node:crypto';
import { isIP } from 'node:net';

import { validatePublicOrigin } from '../api-proxy/origin';

export type SignedSSRMethod = 'GET' | 'HEAD';

export interface SignedSSROriginArgs {
  /** Exact deployment-owned public site origin, not Request.url or Host. */
  publicOrigin: string;
  /** Strict list of public site origins approved for this deployment. */
  allowedOrigins: readonly string[];
  /** The exact path + query sent to internal Django (no fragment). */
  pathAndQuery: string;
  method?: SignedSSRMethod;
  /** Private server-only secret, never a NEXT_PUBLIC value. */
  secret: string;
  /** Injectable Unix second for deterministic no-network tests. */
  timestamp?: number;
}

function safePath(pathAndQuery: string): boolean {
  if (!pathAndQuery.startsWith('/') || pathAndQuery.includes('#')
    || /[\u0000-\u001f\u007f\\]/.test(pathAndQuery) || pathAndQuery.length > 4096) return false;
  const path = pathAndQuery.split('?', 1)[0]!;
  if (!path || path === '/' || path.includes('//') || path.includes('%')
    || path.split('/').some(part => part === '.' || part === '..')) return false;
  return true;
}

/** Sign only an explicitly allowed site and the route of one GET/HEAD.
 *
 * Do not pass browser Host, X-Forwarded-Host, Origin or Referer on the
 * internal fetch. Its URL must be an owned/pinned Django service address.
 */
export function signedSSROriginHeaders({
  publicOrigin, allowedOrigins, pathAndQuery, method = 'GET', secret,
  timestamp = Math.floor(Date.now() / 1000),
}: SignedSSROriginArgs): { 'X-Django-Cfg-SSR': string } {
  if (!Array.isArray(allowedOrigins) || !allowedOrigins.includes(publicOrigin)) {
    throw new TypeError('SSR origin is not an exact deployment-approved site');
  }
  if (validatePublicOrigin(publicOrigin) !== publicOrigin || !publicOrigin.startsWith('https://')) {
    throw new TypeError('SSR public origin must be canonical HTTPS');
  }
  const host = new URL(publicOrigin).hostname;
  const literalHost = host.replace(/^\[|\]$/g, '');
  if (isIP(literalHost) || host === 'localhost' || !host.includes('.')
    || ['.localhost', '.local', '.internal', '.svc', '.cluster.local']
      .some(suffix => host.endsWith(suffix))) {
    throw new TypeError('SSR public origin cannot be a local or internal hostname');
  }
  if (method !== 'GET' && method !== 'HEAD') {
    throw new TypeError('Signed SSR only supports GET or HEAD');
  }
  if (!safePath(pathAndQuery)) {
    throw new TypeError('Signed SSR requires one exact safe path and query');
  }
  if (Buffer.byteLength(secret, 'utf8') < 32 || secret.startsWith('NEXT_PUBLIC_')) {
    throw new TypeError('SSR signing requires a private 32-byte server secret');
  }
  if (!Number.isSafeInteger(timestamp) || timestamp < 1 || timestamp > 99_999_999_999) {
    throw new TypeError('SSR timestamp is not a Unix second');
  }
  const stamp = String(timestamp);
  const canonical = ['v1', stamp, method, pathAndQuery, publicOrigin].join('\n');
  const digest = createHmac('sha256', secret).update(canonical, 'utf8').digest('hex');
  const origin = Buffer.from(publicOrigin, 'ascii').toString('base64url');
  return { 'X-Django-Cfg-SSR': 'v1.' + stamp + '.' + origin + '.' + digest };
}
