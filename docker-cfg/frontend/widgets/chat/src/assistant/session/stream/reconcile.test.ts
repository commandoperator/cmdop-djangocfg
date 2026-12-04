import assert from 'node:assert/strict';
import { test } from 'vitest';

import type { StoredConversation } from '../../wire/stored';
import { reconcile } from './reconcile';

const running: StoredConversation = { id: 'thread', messages: [{
  id: 'answer', seq: 1, role: 'assistant', text: '', status: 'running',
  parts: [], error_code: null, created_at: '2026-12-04T00:00:00Z',
}] };

function deferred() {
  let resolve: () => void = () => { throw new Error('Deferred not initialized'); };
  const promise = new Promise<void>(finish => { resolve = finish; });
  return { promise, resolve };
}

test('abandoning reconciliation during its wait prevents the next poll', async () => {
  const controller = new AbortController();
  const waiting = deferred(), release = deferred();
  let reads = 0;
  const reading = reconcile({
    signal: controller.signal,
    fetchConversation: async () => { reads += 1; return running; },
    sleep: () => { waiting.resolve(); return release.promise; },
  });
  await waiting.promise;
  controller.abort();
  release.resolve();
  await assert.rejects(reading, { name: 'AbortError' });
  assert.equal(reads, 1);
});

test('a disposed reconciliation never fetches', async () => {
  const controller = new AbortController();
  controller.abort();
  let reads = 0;
  await assert.rejects(reconcile({
    signal: controller.signal,
    fetchConversation: async () => { reads += 1; return running; },
  }), { name: 'AbortError' });
  assert.equal(reads, 0);
});
