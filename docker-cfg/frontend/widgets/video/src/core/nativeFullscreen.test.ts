import assert from 'node:assert/strict';
import { test } from 'vitest';

import {
  enabledAudioLanguage,
  fullscreenCapabilities,
  fullscreenPlan,
  lockLandscape,
  offerTapFullscreen,
  unlockOrientation,
  wantsLandscape,
} from './nativeFullscreen';

const fn = () => undefined;
const iphoneVideo = { webkitEnterFullscreen: fn, webkitSetPresentationMode: fn };
const iphone = fullscreenCapabilities({ fullscreenEnabled: false }, iphoneVideo);
const android = fullscreenCapabilities({ fullscreenEnabled: true }, {});
const macSafari = fullscreenCapabilities({ fullscreenEnabled: true }, iphoneVideo);
const bare = fullscreenCapabilities({}, {});

test('capabilities come from the document and a video, nothing else', () => {
  assert.deepEqual(iphone, { element: false, videoNative: true, pseudo: true });
  assert.deepEqual(android, { element: true, videoNative: false, pseudo: false });
  assert.deepEqual(fullscreenCapabilities({ webkitFullscreenEnabled: true }, null), { element: true, videoNative: false, pseudo: false });
  assert.deepEqual(fullscreenCapabilities(null, null), { element: false, videoNative: false, pseudo: false });
});

test('iPhone policy opens the system player where it exists', () => {
  assert.equal(fullscreenPlan(iphone, 'native'), 'native');
  // A desktop Safari wrongly called an iPhone still has the system player; the host's call wins.
  assert.equal(fullscreenPlan(macSafari, 'native'), 'native');
  // Called an iPhone but no system player: as default.
  assert.equal(fullscreenPlan(android, 'native'), 'container');
  assert.equal(fullscreenPlan(bare, 'native'), 'none');
});

test('default keeps today: element fullscreen, else pseudo, else none', () => {
  assert.equal(fullscreenPlan(android, 'default'), 'container');
  assert.equal(fullscreenPlan(macSafari, 'default'), 'container');
  assert.equal(fullscreenPlan(iphone, 'default'), 'pseudo');
  assert.equal(fullscreenPlan(bare, 'default'), 'none');
});

test('Android phone policy is element fullscreen; an iPhone called Android keeps pseudo', () => {
  assert.equal(fullscreenPlan(android, 'container'), 'container');
  assert.equal(fullscreenPlan(iphone, 'container'), 'pseudo');
});

test('landscape lock only for the Android policy, a container plan and a wide or unknown picture', () => {
  assert.equal(wantsLandscape('container', 'container', { videoWidth: 1920, videoHeight: 800 }), true);
  assert.equal(wantsLandscape('container', 'container', { videoWidth: 0, videoHeight: 0 }), true);
  assert.equal(wantsLandscape('container', 'container', { videoWidth: 720, videoHeight: 1280 }), false);
  assert.equal(wantsLandscape('default', 'container', { videoWidth: 1920, videoHeight: 800 }), false);
  assert.equal(wantsLandscape('native', 'native', { videoWidth: 1920, videoHeight: 800 }), false);
  assert.equal(wantsLandscape('container', 'container', null), false);
});

test('orientation lock and unlock never throw', () => {
  const calls: string[] = [];
  lockLandscape({ lock: (t) => (calls.push(t), Promise.reject(new Error('NotSupportedError'))) });
  lockLandscape({
    lock: () => {
      throw new Error('sync');
    },
  });
  lockLandscape(undefined);
  unlockOrientation({ unlock: () => void calls.push('unlock') });
  unlockOrientation({
    unlock: () => {
      throw new Error('none');
    },
  });
  unlockOrientation(null);
  assert.deepEqual(calls, ['landscape', 'unlock']);
});

test('the pill shows only on a phone policy, in landscape, playing, not fullscreen', () => {
  const on = { landscape: true, playing: true, fullscreen: false };
  assert.equal(offerTapFullscreen('native', on), true);
  assert.equal(offerTapFullscreen('container', on), true);
  assert.equal(offerTapFullscreen('default', on), false);
  assert.equal(offerTapFullscreen('native', { ...on, landscape: false }), false);
  assert.equal(offerTapFullscreen('native', { ...on, playing: false }), false);
  assert.equal(offerTapFullscreen('native', { ...on, fullscreen: true }), false);
});

test('the enabled native audio track gives its language', () => {
  assert.equal(enabledAudioLanguage([{ enabled: false, language: 'en' }, { enabled: true, language: 'ru' }]), 'ru');
  assert.equal(enabledAudioLanguage([{ enabled: true, language: '' }]), null);
  assert.equal(enabledAudioLanguage([{ enabled: false, language: 'en' }]), null);
  assert.equal(enabledAudioLanguage(undefined), null);
});
