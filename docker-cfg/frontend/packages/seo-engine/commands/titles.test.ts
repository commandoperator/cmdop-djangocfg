import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import type { NextraSeoConfig } from '../core/types.js';
import { checkHeads } from './titles.js';

test('names two pages with one title, whatever the case and the quotes, and a head that is no YAML', async () => {
  const contentDir = await mkdtemp(join(tmpdir(), 'titles-'));
  try {
    await mkdir(join(contentDir, 'guides'));
    await writeFile(join(contentDir, 'index.mdx'), '---\ntitle: Home\n---\n# Home');
    await writeFile(join(contentDir, 'deployment.mdx'), '---\ntitle: Deployment\n---\n');
    await writeFile(join(contentDir, 'guides', 'deployment.mdx'), '---\ntitle: "deployment"\n---\n');
    await writeFile(join(contentDir, 'guides', 'bare.mdx'), '# Deployment');
    await writeFile(join(contentDir, 'guides', 'colon.mdx'), '---\ntitle: Colon\ndescription: Two things: this and that\n---\n');
    await writeFile(join(contentDir, 'guides', 'quoted.mdx'), '---\ntitle: Quoted\ndescription: "Two things: this and that"\n---\n');
    const config: NextraSeoConfig = {
      name: 'Test', contentDir, baseUrl: 'https://example.com', outputDir: 'public', publicDir: 'public', ignore: [], basePath: '', appGlobs: [],
    };
    const { repeated: found, unreadable } = await checkHeads(config);
    assert.deepEqual(unreadable.map((one) => one.path), ['/guides/colon']);
    assert.equal(found.length, 1);
    assert.deepEqual(found[0]?.paths.toSorted(), ['/deployment', '/guides/deployment']);
  } finally {
    await rm(contentDir, { recursive: true });
  }
});
