import assert from 'node:assert/strict';
import { test } from 'node:test';

import { signedSSROriginHeaders } from './signed-origin';

// Join words so secret scanners do not mistake this public test vector for a live credential.
const secret = ['synthetic-private-ssr-signing', 'secret-at-least-32-bytes'].join('-');
const allowedOrigins = ['https://alpha.example', 'https://beta.example'] as const;

function signed(overrides: Record<string, unknown> = {}) {
  return signedSSROriginHeaders({
    publicOrigin: 'https://alpha.example',
    allowedOrigins,
    pathAndQuery: '/cfg/public/items/?q=1',
    secret,
    timestamp: 1765300000,
    ...overrides,
  });
}

test('Node signer matches the static Python HMAC wire vector byte-for-byte', () => {
  assert.equal(signed()['X-Django-Cfg-SSR'],
    'v1.1765300000.aHR0cHM6Ly9hbHBoYS5leGFtcGxl.3ed7da3376cacd34ee2dffa30cb175c35bd225351e21d941b47d2e8c19ce8080');
});

test('exact alternate brand is allowed but has a different signed origin', () => {
  const alpha = signed()['X-Django-Cfg-SSR'];
  const beta = signed({ publicOrigin: 'https://beta.example' })['X-Django-Cfg-SSR'];
  assert.notEqual(alpha, beta);
  assert.equal(beta.split('.')[2], Buffer.from('https://beta.example').toString('base64url'));
});

test('rejects browser-provided or unknown site origins and credentials', () => {
  for (const publicOrigin of [
    'https://evil.example', 'https://alpha.example.evil.example', 'http://alpha.example',
    'https://alpha.example/', 'https://alpha.example:443',
    'https://attacker@alpha.example', 'https://alpha.example?x=1',
    'https://beta.example:8443', 'https://localhost', 'https://127.0.0.1',
    'https://10.0.0.5', 'https://internal.svc', 'https://site.local',
  ]) {
    assert.throws(() => signed({ publicOrigin }), TypeError, publicOrigin);
  }
  assert.throws(() => signed({ allowedOrigins: [] }), /deployment-approved/);
  assert.throws(() => signed({ secret: 'short' }), /32-byte/);
  assert.throws(() => signed({ secret: 'NEXT_PUBLIC_NOT_PRIVATE_' + secret }), /private/);
});

test('only safe GET or HEAD with exact path+query can be signed', () => {
  assert.match(signed({ method: 'HEAD' })['X-Django-Cfg-SSR'], /^v1\./);
  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']) {
    assert.throws(() => signed({ method }), /GET or HEAD/);
  }
  for (const pathAndQuery of [
    '', '/', '//admin/', '/cfg/../admin/', '/cfg/./public/', '/cfg/%2fadmin',
    '/cfg/public/items/#fragment', '/cfg/public/items/\nInjected: yes', 'http://evil.example/',
    '/cfg/public//items', '/cfg/public\\items',
  ]) {
    // Root is intentionally not valid as a public rendering resource.
    assert.throws(() => signed({ pathAndQuery }), /exact safe path/);
  }
  for (const timestamp of [0, -1, 1.5, Number.MAX_SAFE_INTEGER]) {
    assert.throws(() => signed({ timestamp }), /Unix second/);
  }
});

test('path, query, method and timestamp are all part of the signature', () => {
  const a = signed()['X-Django-Cfg-SSR'];
  assert.notEqual(a, signed({ pathAndQuery: '/cfg/public/items/?q=2' })['X-Django-Cfg-SSR']);
  assert.notEqual(a, signed({ pathAndQuery: '/cfg/public/other/?q=1' })['X-Django-Cfg-SSR']);
  assert.notEqual(a, signed({ method: 'HEAD' })['X-Django-Cfg-SSR']);
  assert.notEqual(a, signed({ timestamp: 1765300001 })['X-Django-Cfg-SSR']);
});
