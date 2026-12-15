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

test('pinning marks <html>, stops the page scroll, and the undo restores what was there', () => {
  const doc = fakeDocument('auto', 'scroll');
  const undo = pinPage(doc);
  assert.equal(doc.attrs.has(PSEUDO_FULLSCREEN_ATTR), true);
  assert.equal(doc.documentElement.style.overflow, 'hidden');
  assert.equal(doc.body.style.overflow, 'hidden');
  undo();
  assert.equal(doc.attrs.has(PSEUDO_FULLSCREEN_ATTR), false);
  assert.equal(doc.documentElement.style.overflow, 'auto');
  assert.equal(doc.body.style.overflow, 'scroll');
});

test('pinning works without a body', () => {
  const doc = { ...fakeDocument(), body: null };
  pinPage(doc)();
  assert.equal(doc.documentElement.style.overflow, '');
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
