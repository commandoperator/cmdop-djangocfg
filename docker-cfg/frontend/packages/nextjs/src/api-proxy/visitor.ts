import { createHmac } from 'node:crypto';
import { isIP } from 'node:net';
import { validatePublicOrigin } from './origin';

export interface ProxyVisitor {
  ip: string;
  sessionId?: string;
  verifiedBot?: boolean;
}

export function signProxyVisitor(visitor: ProxyVisitor, secret: string, publicOrigin?: string): string {
  if (Buffer.byteLength(secret) < 32) throw new TypeError('Visitor signing requires a 32-byte secret');
  if (!isIP(visitor.ip) || (visitor.sessionId !== undefined && !/^[\x21-\x7e]{1,128}$/.test(visitor.sessionId))) {
    throw new TypeError('Invalid visitor identity');
  }
  if (publicOrigin !== undefined) validatePublicOrigin(publicOrigin);
  const claims = {
    v: 1,
    iat: Math.floor(Date.now() / 1000),
    ip: visitor.ip,
    sid: visitor.sessionId ?? '',
    bot: visitor.verifiedBot === true,
    ...(publicOrigin === undefined ? {} : { origin: publicOrigin }),
  };
  const payload = Buffer.from(JSON.stringify(claims)).toString('base64url');
  const signature = createHmac('sha256', secret).update(payload).digest('base64url');
  const token = `${payload}.${signature}`;
  if (token.length > 1024) throw new TypeError('Visitor claim exceeds receiver bound');
  return token;
}
