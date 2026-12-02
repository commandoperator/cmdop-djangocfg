import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdir, mkdtemp, rm, writeFile, utimes } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { checkStaticDirs, configStamp, main, mappingSample } from './check-static-dirs.mjs';

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'storybook-assets-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const config = join(root, '.storybook');
  await mkdir(config);
  await mkdir(join(root, 'public', 'icons'), { recursive: true });
  await mkdir(join(root, 'art'));
  await writeFile(join(root, 'public', 'icons', 'a b.svg'), '<svg>one</svg>');
  await writeFile(join(root, 'art', 'photo.webp'), 'sample image bytes');
  await writeFile(join(root, 'single.txt'), 'single file');
  await writeFile(join(config, 'main.ts'), "export default { staticDirs: ['../public', { from: '../art', to: '/images' }] };\n");
  return { root, config, entries: ['../public', { from: '../art', to: '/images' }, { from: '../single.txt', to: '/single' }] };
}

async function server(t, responses) {
  const server = createServer((req, res) => {
    const [status, body] = responses[req.url] || [404, 'missing'];
    res.writeHead(status); res.end(body);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => { server.closeAllConnections(); return new Promise(resolve => server.close(resolve)); });
  return 'http://127.0.0.1:' + server.address().port;
}
const responses = {
  '/icons/a%20b.svg': [200, '<svg>one</svg>'],
  '/images/photo.webp': [200, 'sample image bytes'],
  '/single': [200, 'single file'],
};

test('every declared root, mapped directory and single file is checked', async t => {
  const { config, entries } = await fixture(t);
  const origin = await server(t, responses);
  const logs = [];
  assert.equal((await mappingSample(entries[0], config)).path, '/icons/a%20b.svg');
  assert.equal((await mappingSample('../art:/images', config)).path, '/images/photo.webp');
  assert.equal(await checkStaticDirs(entries, config, origin, line => logs.push(line)), true);
  assert.equal(logs.filter(x => x.startsWith('staticDirs PASS')).length, 3);
});

test('404, an HTTP 200 fallback and missing source all fail', async t => {
  const { config, entries } = await fixture(t);
  const origin = await server(t, { '/images/photo.webp': [200, '<html>fallback</html>'] });
  const logs = [];
  assert.equal(await checkStaticDirs([...entries, '../missing'], config, origin, line => logs.push(line)), false);
  assert.ok(logs.some(x => x.includes('HTTP 404')));
  assert.ok(logs.some(x => x.includes('wrong bytes')));
  assert.ok(logs.some(x => x.includes('FAIL ../missing')));
});

test('empty directories fail and configured endpoint traversal is refused', async t => {
  const { root, config } = await fixture(t);
  await mkdir(join(root, 'empty'));
  await assert.rejects(mappingSample('../empty', config), /No probeable file/);
  await assert.rejects(mappingSample({ from: '../art', to: '/../other' }, config), /Invalid static endpoint/);
});

test('configuration stamp changes for nested additions, edits and removals, not ordinary asset edits', async t => {
  const { root, config } = await fixture(t);
  const before = await configStamp(config);
  await writeFile(join(root, 'art', 'photo.webp'), 'updated artwork');
  assert.deepEqual(await configStamp(config), before);
  await mkdir(join(config, 'preview'));
  const file = join(config, 'preview', 'nested.ts');
  await writeFile(file, 'export {}');
  const added = await configStamp(config);
  assert.notEqual(added.key, before.key);
  await utimes(file, new Date(), new Date(Date.now() + 1000));
  assert.notEqual((await configStamp(config)).key, added.key);
  await rm(file);
  assert.equal((await configStamp(config)).key, before.key);
});

test('real main.ts loader and freshness gate reject a stale server even with green assets', async t => {
  const { config } = await fixture(t);
  const origin = await server(t, responses);
  assert.equal(await main(['--config-dir', config, '--url', origin, '--started-at', new Date(Date.now() + 1000).toISOString()]), 0);
  assert.equal(await main(['--config-dir', config, '--url', origin, '--started-at', '2000-01-01T00:00:00Z']), 1);
});
