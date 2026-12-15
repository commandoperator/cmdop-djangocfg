import assert from 'node:assert/strict';
import { test } from 'vitest';

import { leaveNativeFullscreen } from './fullscreen';

test('an element in Safari native fullscreen goes back to inline', () => {
  const modes: string[] = [];
  const el = { webkitPresentationMode: 'fullscreen', webkitSetPresentationMode: (m: string) => void modes.push(m) };
  assert.equal(leaveNativeFullscreen(el), true);
  assert.deepEqual(modes, ['inline']);
});

test('an inline element, a plain element and nothing are left alone', () => {
  const modes: string[] = [];
  assert.equal(leaveNativeFullscreen({ webkitPresentationMode: 'inline', webkitSetPresentationMode: (m: string) => void modes.push(m) }), false);
  assert.equal(leaveNativeFullscreen({}), false);
  assert.equal(leaveNativeFullscreen({ webkitPresentationMode: 'fullscreen' }), false);
  assert.equal(leaveNativeFullscreen(null), false);
  assert.deepEqual(modes, []);
});

test('an element in the system player opened by webkitEnterFullscreen exits it', () => {
  let exits = 0;
  assert.equal(leaveNativeFullscreen({ webkitDisplayingFullscreen: true, webkitExitFullscreen: () => void (exits += 1) }), true);
  assert.equal(leaveNativeFullscreen({ webkitDisplayingFullscreen: false, webkitExitFullscreen: () => void (exits += 1) }), false);
  assert.equal(exits, 1);
});
