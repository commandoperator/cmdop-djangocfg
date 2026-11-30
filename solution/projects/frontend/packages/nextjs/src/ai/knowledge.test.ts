import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createServer } from 'node:http';
import { DOCS_BASE_URL, DOCS_INDEX_PATH, MCP_BASE_URL } from './constants';
import { DjangoCfgDocsClient } from './client';
import { searchKnowledge, validateIndex } from './knowledge';

const sample = {
  schema: 1, origin: DOCS_BASE_URL,
  pages: [
    { path: '/configuration/database', title: 'DatabaseConfig', description: 'PostgreSQL database configuration',
      category: 'configuration', content: 'DatabaseConfig validates PostgreSQL settings. Use port 5432.' },
    { path: '/configuration/cache', title: 'Cache', description: 'Redis cache',
      category: 'configuration', content: 'Redis cache stores query results.' },
    { path: '/getting-started', title: 'Introduction', description: 'Start your app',
      category: 'getting-started', content: 'Database configuration and cache are supported.' },
  ],
};
test('deterministic ranking, category, limit and no invented matches', () => {
  const index = validateIndex(sample);
  const results = searchKnowledge(index, 'How do I configure PostgreSQL database?');
  assert(results[0]);
  assert.equal(results[0].url, DOCS_BASE_URL + '/configuration/database');
  assert.match(results[0].content, /5432/);
  assert.equal(searchKnowledge(index, 'cache', { category: 'configuration', limit: 1 })[0]?.title, 'Cache');
  assert.deepEqual(searchKnowledge(index, 'unrelatedxyz'), []);
  assert.deepEqual(searchKnowledge(index, 'the'), []);
  assert.throws(() => searchKnowledge(index, 'a', { limit: 26 }));
});
test('reject foreign origins, duplicate routes and noncanonical paths', () => {
  assert.throws(() => validateIndex({ ...sample, origin: 'https://foreign.example' }));
  assert.throws(() => validateIndex({ ...sample, pages: [sample.pages[0], sample.pages[0]] }));
  assert.throws(() => validateIndex({ ...sample, pages: [{ ...sample.pages[0], path: '//foreign.example' }] }));
});
test('static client uses only the index, shares cached fetch, and never advertises a fake MCP endpoint', async () => {
  const requests: string[] = [];
  const server = createServer((req, res) => {
    requests.push(req.url!);
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify(sample));
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const address = server.address();
    assert(address && typeof address === 'object');
    const client = new DjangoCfgDocsClient('http://127.0.0.1:' + address.port, 2000, 'static');
    const [db, cache] = await Promise.all([client.search('PostgreSQL'), client.search('Redis')]);
    assert.equal(db[0]?.title, 'DatabaseConfig');
    assert.equal(cache[0]?.title, 'Cache');
    const info = await client.getInfo('PostgreSQL');
    assert.match(JSON.stringify(info), /5432/);
    assert.deepEqual(requests, [DOCS_INDEX_PATH]);
    assert.throws(() => client.getMcpConfig(), /No hosted/);
    assert.throws(() => new DjangoCfgDocsClient(MCP_BASE_URL), /Retired/);
    assert.throws(() => new DjangoCfgDocsClient(DOCS_BASE_URL, 2000, 'legacy'), /static/);
    assert.equal(new DjangoCfgDocsClient('https://provider.example.com').getMcpConfig().mcpServers['djangocfg-docs'].url,
      'https://provider.example.com/mcp');
  } finally {
    await new Promise<void>((resolve, reject) => server.close(err => err ? reject(err) : resolve()));
  }
});
test('reject HTML fallback and recover after a failed fetch', async () => {
  let calls = 0;
  const server = createServer((_, res) => {
    calls++;
    if (calls === 1) { res.setHeader('Content-Type', 'text/html'); res.end('<html>not an index</html>'); }
    else { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(sample)); }
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const address = server.address();
    assert(address && typeof address === 'object');
    const client = new DjangoCfgDocsClient('http://127.0.0.1:' + address.port, 2000, 'static');
    await assert.rejects(client.search('Redis'), /Expected static documentation JSON/);
    assert.equal((await client.search('Redis'))[0]?.title, 'Cache');
    assert.equal(calls, 2);
  } finally {
    await new Promise<void>((resolve, reject) => server.close(err => err ? reject(err) : resolve()));
  }
});
