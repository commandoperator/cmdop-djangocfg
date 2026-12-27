import assert from 'node:assert/strict';
import { test } from 'vitest';

import {
  PSEUDO_FULLSCREEN_ATTR,
  PSEUDO_FULLSCREEN_HISTORY_KEY,
  isMarkedHistoryState,
  markedHistoryState,
  needsPseudoFullscreen,
  pinPage,
} from './pseudoFullscreen';

const presentable = { webkitSetPresentationMode: () => {} };

test('iPhone: no element fullscreen, the video has the system player', () => {
  assert.equal(needsPseudoFullscreen({ fullscreenEnabled: false, webkitFullscreenEnabled: false }, presentable), true);
  assert.equal(needsPseudoFullscreen({}, presentable), true);
});

test('element fullscreen anywhere keeps the real API (desktop, Android, iPad, macOS Safari)', () => {
  assert.equal(needsPseudoFullscreen({ fullscreenEnabled: true }, {}), false);
  assert.equal(needsPseudoFullscreen({ fullscreenEnabled: true }, presentable), false);
  assert.equal(needsPseudoFullscreen({ fullscreenEnabled: false, webkitFullscreenEnabled: true }, presentable), false);
});

test('no fullscreen of any kind, or no document, is not this case', () => {
  assert.equal(needsPseudoFullscreen({ fullscreenEnabled: false }, {}), false);
  assert.equal(needsPseudoFullscreen({ fullscreenEnabled: false }, { webkitSetPresentationMode: 'fullscreen' }), false);
  assert.equal(needsPseudoFullscreen({ fullscreenEnabled: false }, null), false);
  assert.equal(needsPseudoFullscreen(null, presentable), false);
});

function fakeDocument(root = '', body = '') {
  const attrs = new Map<string, string>();
  return {
    attrs,
    documentElement: {
      style: { overflow: root },
      setAttribute: (name: string, value: string) => void attrs.set(name, value),
      removeAttribute: (name: string) => void attrs.delete(name),
    },
    body: { style: { overflow: body } },
  };
}

test('pinning marks <html> and writes no inline style, which another overlay could restore later', () => {
  const doc = fakeDocument('hidden', 'hidden');
  const undo = pinPage(doc);
  assert.equal(doc.attrs.has(PSEUDO_FULLSCREEN_ATTR), true);
  doc.documentElement.style.overflow = ''; // the chat under the player closes first
  undo();
  assert.equal(doc.attrs.has(PSEUDO_FULLSCREEN_ATTR), false);
  assert.equal(doc.documentElement.style.overflow, '');
  assert.equal(doc.body.style.overflow, 'hidden');
});

test('the history mark keeps the router fields and is recognised', () => {
  const routerState = { __NA: true, tree: ['x'] };
  const marked = markedHistoryState(routerState);
  assert.deepEqual(marked, { __NA: true, tree: ['x'], [PSEUDO_FULLSCREEN_HISTORY_KEY]: true });
  assert.equal(isMarkedHistoryState(marked), true);
  assert.equal(isMarkedHistoryState(routerState), false);
  assert.equal(isMarkedHistoryState(null), false);
  assert.deepEqual(markedHistoryState(null), { [PSEUDO_FULLSCREEN_HISTORY_KEY]: true });
});
