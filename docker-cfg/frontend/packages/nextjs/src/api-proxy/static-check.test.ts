import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { checkStaticOrigin } from './static-check';

test('detects the internal hostname in static output only', async () => {
  const root = await mkdtemp(join(tmpdir(), 'cfg-static-'));
  try {
    await assert.rejects(checkStaticOrigin(join(root, 'static'), 'http://django-internal:8000'));
    await mkdir(join(root, 'static/chunks'), { recursive: true });
    await writeFile(join(root, 'server.js'), 'http://django-internal:8000/');
    await writeFile(join(root, 'static/chunks/page.js'), 'https://site.example/');
    assert.deepEqual(await checkStaticOrigin(join(root, 'static'), 'http://django-internal:8000'), []);
    await writeFile(join(root, 'static/chunks/page.js'), 'http://django-internal:8000/');
    assert.deepEqual(await checkStaticOrigin(join(root, 'static'), 'http://django-internal:8000'), ['chunks/page.js']);
  } finally {
    await rm(root, { recursive: true });
  }
});
