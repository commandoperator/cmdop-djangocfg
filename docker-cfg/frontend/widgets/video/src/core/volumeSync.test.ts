import assert from 'node:assert/strict';
import { test } from 'vitest';

import { canSetVolume, muteQuietly, setQuietly, watchViewerVolume } from './volumeSync';

class Fake {
  volume = 1;
  muted = false;
  handlers = new Set<() => void>();
  addEventListener(_t: string, l: () => void) { this.handlers.add(l); }
  removeEventListener(_t: string, l: () => void) { this.handlers.delete(l); }
  fire() { this.handlers.forEach((h) => h()); }
}

test('our own writes never reach the host; the viewer\'s do', () => {
  const m = new Fake();
  const seen: unknown[] = [];
  const stop = watchViewerVolume(m, (s) => seen.push(s));
  setQuietly(m, { volume: 0.4, muted: true });
  m.fire();
  m.fire(); // the browser may fire twice (volume, then muted)
  assert.deepEqual(seen, []);
  m.muted = false; // viewer unmutes
  m.fire();
  assert.deepEqual(seen, [{ volume: 0.4, muted: false }]);
  stop();
  m.volume = 0.9;
  m.fire();
  assert.equal(seen.length, 1);
});

test('a forced mute is quiet and keeps the level', () => {
  const m = new Fake();
  m.volume = 0.7;
  const seen: unknown[] = [];
  watchViewerVolume(m, (s) => seen.push(s));
  muteQuietly(m);
  m.fire();
  assert.deepEqual(seen, []);
  m.muted = false; // viewer drags the slider: Video.js unmutes with it
  m.volume = 0.3;
  m.fire();
  assert.equal(seen.length, 1);
});

test('canSetVolume is a one-time read-back probe', () => {
  const ios = { get volume() { return 1; }, set volume(_v: number) {} };
  assert.equal(canSetVolume(() => ios), false);
  assert.equal(canSetVolume(() => ({ volume: 1 })), false); // memoised for the page
});

import { playOrMute, startVolume } from './volumeSync';

test('startVolume applies the record quietly; read-only volume gets mute only', () => {
  const m = new Fake();
  const seen: unknown[] = [];
  startVolume(m, { volume: 0.4, muted: true }, (s) => seen.push(s));
  m.fire();
  assert.equal(m.volume === 0.4 || m.volume === 1, true);
  assert.equal(m.muted, true);
  assert.deepEqual(seen, []);
});

test('playOrMute: a refusal on an unmuted start mutes this film and retries; nothing is reported', async () => {
  const m = Object.assign(new Fake(), {
    calls: 0,
    play(this: Fake & { calls: number }): Promise<void> {
      this.calls += 1;
      if (!this.muted) return Promise.reject(Object.assign(new Error('no'), { name: 'NotAllowedError' }));
      return Promise.resolve();
    },
  });
  const seen: unknown[] = [];
  watchViewerVolume(m, (s) => seen.push(s));
  assert.equal(await playOrMute(m), true);
  m.fire();
  assert.equal(m.muted, true);
  assert.equal(m.calls, 2);
  assert.deepEqual(seen, []);
});

test('playOrMute: another failure is not turned into a mute', async () => {
  const m = Object.assign(new Fake(), { play: () => Promise.reject(Object.assign(new Error('x'), { name: 'AbortError' })) });
  assert.equal(await playOrMute(m), false);
  assert.equal(m.muted, false);
});

test('playOrMute: refused even muted says it did not start', async () => {
  const m = Object.assign(new Fake(), { play: () => Promise.reject(Object.assign(new Error('no'), { name: 'NotAllowedError' })) });
  assert.equal(await playOrMute(m), false);
  assert.equal(m.muted, true);
});

test('playOrMute: the muted fallback is reported once (`play_muted`), a plain start and a refusal are not', async () => {
  let muted = 0;
  const onMuted = () => (muted += 1);
  const refusesSound = Object.assign(new Fake(), { play(this: Fake): Promise<void> { return this.muted ? Promise.resolve() : Promise.reject(Object.assign(new Error('no'), { name: 'NotAllowedError' })); } });
  assert.equal(await playOrMute(refusesSound, undefined, onMuted), true);
  assert.equal(muted, 1);
  assert.equal(await playOrMute(Object.assign(new Fake(), { play: () => Promise.resolve() }), undefined, onMuted), true);
  const refusesAll = Object.assign(new Fake(), { play: () => Promise.reject(Object.assign(new Error('no'), { name: 'NotAllowedError' })) });
  assert.equal(await playOrMute(refusesAll, undefined, onMuted), false);
  assert.equal(muted, 1);
});
