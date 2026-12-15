// Run: node --experimental-strip-types --test src/core/recover.test.ts   (fake timers, no network)
import assert from 'node:assert/strict';
import { test, vi } from 'vitest';

import { createRecovery, delayFor, needsRefresh, recoverProgress, recoverShown, LONG_PAUSE_MS, RESUME_MS, START_MS, STABLE_MS, TRIES, type RecoverInfo } from './recover';

const setup = (refresh: (at: number, n: number) => Promise<boolean>, over: { online?: () => boolean } = {}) => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  const states: string[] = [];
  const reports: Array<[string, Record<string, unknown>]> = [];
  const gaveUp: number[] = [];
  const r = createRecovery({
    refresh,
    onChange: (i: RecoverInfo) => states.push(i.state),
    onGiveUp: (at) => gaveUp.push(at),
    report: (n, p) => reports.push([n, p]),
    random: () => 0,
    ...over,
  });
  return { r, states, reports, gaveUp };
};
const flush = async () => {
  for (let i = 0; i < 5; i++) await Promise.resolve();
};

test('needsRefresh: long pause, near expiry, otherwise no', () => {
  assert.equal(needsRefresh({ pausedAt: 0, now: LONG_PAUSE_MS }), true);
  assert.equal(needsRefresh({ pausedAt: 0, now: LONG_PAUSE_MS - 1 }), false);
  assert.equal(needsRefresh({ pausedAt: null, now: 1000, expiresAt: 1000 + 59_000 }), true);
  assert.equal(needsRefresh({ pausedAt: null, now: 1000, expiresAt: 1000 + 61_000 }), false);
  assert.equal(needsRefresh({ pausedAt: null, now: 1000 }), false);
});

test('backoff is 0 / 2 / 5 / 10 s with up to a fifth of jitter', () => {
  assert.deepEqual([1, 2, 3, 4].map((n) => delayFor(n, () => 0)), [0, 2000, 5000, 10000]);
  assert.equal(delayFor(2, () => 1), 2400);
});

test('a refreshed source that shows a frame ends the trouble; the episode closes after stable playing', async () => {
  const { r, states, reports } = setup(async () => true);
  r.trigger('long_pause', 42);
  vi.advanceTimersByTime(0);
  await flush();
  assert.equal(r.info.state, 'resuming');
  r.resumed();
  assert.equal(r.info.state, 'idle');
  assert.equal(r.info.at, 42);
  vi.advanceTimersByTime(STABLE_MS);
  assert.deepEqual(reports.map((x) => x[0]), ['recover_start', 'recover_try', 'recover_done']);
  assert.ok(states.includes('reloading'));
  vi.useRealTimers();
});

test('failed tries back off and stop after the limit with one give-up at the position', async () => {
  let calls = 0;
  const { r, gaveUp, reports } = setup(async () => (calls++, false));
  r.trigger('error', 77);
  for (const ms of [0, 2000, 5000, 10000]) {
    vi.advanceTimersByTime(ms);
    await flush();
  }
  assert.equal(calls, TRIES);
  assert.deepEqual(gaveUp, [77]);
  assert.equal(reports.at(-1)![0], 'recover_giveup');
  assert.equal(r.info.state, 'idle');
  vi.useRealTimers();
});

test('a refresh that throws counts as a failed try; one that never shows a frame is cut by the watchdog', async () => {
  let n = 0;
  const { r } = setup(async () => {
    if (n++ === 0) throw new Error('x');
    return true;
  });
  r.trigger('stall', 5);
  vi.advanceTimersByTime(0);
  await flush();
  assert.equal(r.info.tryNo, 2); // try 1 threw, try 2 waits its 2 s
  vi.advanceTimersByTime(2000);
  await flush();
  assert.equal(r.info.state, 'resuming');
  vi.advanceTimersByTime(RESUME_MS); // no frame: the third try is next
  await flush();
  assert.equal(r.info.tryNo, 3);
  vi.useRealTimers();
});

test('trouble inside an open episode keeps spending the same tries', async () => {
  let calls = 0;
  const { r, gaveUp } = setup(async () => (calls++, true));
  for (let i = 0; i < TRIES; i++) {
    r.trigger('stall', 9);
    vi.advanceTimersByTime(10_000);
    await flush();
    r.resumed(); // a frame, but it dies again before STABLE_MS
    vi.advanceTimersByTime(1000);
  }
  r.trigger('stall', 9);
  assert.equal(calls, TRIES);
  assert.deepEqual(gaveUp, [9]);
  vi.useRealTimers();
});

test('offline spends no try; online resumes the wait', async () => {
  let online = false;
  let calls = 0;
  const { r } = setup(async () => (calls++, true), { online: () => online });
  r.trigger('online', 3);
  vi.advanceTimersByTime(20_000);
  await flush();
  assert.equal(calls, 0);
  online = true;
  r.online();
  vi.advanceTimersByTime(0);
  await flush();
  assert.equal(calls, 1);
  vi.useRealTimers();
});

test('a second trigger while a try runs is ignored', () => {
  const { r, reports } = setup(async () => true);
  r.trigger('error', 1);
  r.trigger('stall', 2);
  assert.equal(reports.filter((x) => x[0] === 'recover_start').length, 1);
  vi.useRealTimers();
});

const info = (over: Partial<RecoverInfo>): RecoverInfo => ({ state: 'reloading', tryNo: 1, tries: TRIES, silent: false, at: 0, wasPlaying: true, ...over });

test('the recovery overlay shows for reloading/resuming only, never for a silent check (so the native spinner hides only then)', () => {
  assert.equal(recoverShown(info({ state: 'reloading' })), true);
  assert.equal(recoverShown(info({ state: 'resuming' })), true);
  assert.equal(recoverShown(info({ state: 'idle' })), false);
  assert.equal(recoverShown(info({ state: 'giving_up' })), false);
  assert.equal(recoverShown(info({ silent: true })), false);
});

test('the ring only grows through the tries and stays inside 0..1', () => {
  const steps: number[] = [];
  for (let n = 1; n <= TRIES; n++) {
    steps.push(recoverProgress(info({ tryNo: n, state: 'reloading' })), recoverProgress(info({ tryNo: n, state: 'resuming' })));
  }
  for (let i = 1; i < steps.length; i++) assert.ok(steps[i]! > steps[i - 1]!, `step ${i}`);
  assert.ok(steps[0]! >= 0.08 && steps.at(-1)! <= 0.98);
  assert.ok(recoverProgress(info({ tryNo: 0 })) >= 0.08);
});

// ---- the start (2026-11-18): a title that never showed a frame must end, whatever the outcome ----

test('start: a master that keeps failing is tried TRIES times with the backoff, then gives up (no endless Loading)', async () => {
  const seen: number[] = [];
  const { r, reports, gaveUp } = setup(async (_at, n) => (seen.push(n), false));
  r.trigger('start', 0);
  for (const wait of [0, 2000, 5000, 10000]) {
    vi.advanceTimersByTime(wait);
    await flush();
  }
  assert.deepEqual(seen, [1, 2, 3, 4]);
  assert.deepEqual(gaveUp, [0]);
  assert.equal(reports.at(-1)?.[0], 'recover_giveup');
  assert.equal(reports.at(-1)?.[1].code, 'start');
  vi.useRealTimers();
});

test('start: a reload that is accepted but shows no frame is judged by the RESUME_MS watchdog, also ending in give-up', async () => {
  const { r, gaveUp } = setup(async () => true);
  r.trigger('start', 0);
  for (let i = 0; i < TRIES; i++) {
    vi.advanceTimersByTime(10_000);
    await flush();
    vi.advanceTimersByTime(RESUME_MS);
    await flush();
  }
  assert.deepEqual(gaveUp, [0]);
  assert.equal(r.info.state, 'idle');
  vi.useRealTimers();
});

test('start: a reload whose frame arrives ends the trouble', async () => {
  const { r, gaveUp } = setup(async () => true);
  r.trigger('start', 0);
  vi.advanceTimersByTime(0);
  await flush();
  r.resumed();
  assert.equal(r.info.state, 'idle');
  assert.deepEqual(gaveUp, []);
  vi.useRealTimers();
});

test('START_MS is longer than a dead file\'s window but bounded', () => {
  assert.ok(START_MS >= 12_000 && START_MS <= 30_000);
});
