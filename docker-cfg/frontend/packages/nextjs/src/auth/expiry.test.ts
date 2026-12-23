import assert from 'node:assert/strict';
import { test } from 'node:test';

import { hasRunOut } from './expiry';

const jwt = (payload: object) => `x.${Buffer.from(JSON.stringify(payload)).toString('base64url')}.y`;
const now = Math.floor(Date.now() / 1000);

test('a token is out only when its own exp says so', () => {
  assert.equal(hasRunOut(jwt({ exp: now - 1 })), true);
  assert.equal(hasRunOut(jwt({ exp: now + 60 })), false);
  assert.equal(hasRunOut(jwt({ user_id: 1 })), false);
  assert.equal(hasRunOut('opaque'), false);
  assert.equal(hasRunOut(''), false);
});
