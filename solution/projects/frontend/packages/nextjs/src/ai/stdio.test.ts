import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createServer } from 'node:http';
import { execFileSync } from 'node:child_process';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { DOCS_BASE_URL, DOCS_INDEX_PATH } from './constants';
import { getLocalMcpConfig } from './client';

const index = {
  schema: 1, origin: DOCS_BASE_URL,
  pages: [{ path: '/configuration/database', title: 'DatabaseConfig', description: 'PostgreSQL database configuration',
    category: 'configuration', content: 'DatabaseConfig validates PostgreSQL settings. Use port 5432.' }],
};

test('local configuration points at installed CLI and only the serve command', () => {
  assert.deepEqual(getLocalMcpConfig(), { mcpServers: {
    'djangocfg-docs': { command: 'djangocfg-docs', args: ['serve'] }
  } });
});

for (const era of ['legacy', 'modern'] as const) {
  test('official SDK stdio handshake and read-only tools: ' + era, async () => {
    const requests: string[] = [];
    const http = createServer((req, res) => {
      requests.push(req.url!);
      if (req.url !== DOCS_INDEX_PATH) { res.statusCode = 404; res.end(); return; }
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(index));
    });
    await new Promise<void>(resolve => http.listen(0, '127.0.0.1', resolve));
    const address = http.address();
    assert(address && typeof address === 'object');
    const origin = 'http://127.0.0.1:' + address.port;
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: ['--import', 'tsx', '-e',
        'const {serveDocumentation}=require("./src/ai/stdio.ts");' +
        'const {DjangoCfgDocsClient}=require("./src/ai/client.ts");' +
        'serveDocumentation(new DjangoCfgDocsClient(' + JSON.stringify(origin) + ',2000,"static"));'],
      cwd: process.cwd(), stderr: 'pipe',
    });
    const client = new Client({ name: 'documentation-acceptance', version: '1.0.0' }, {
      versionNegotiation: { mode: era === 'modern' ? { pin: '2026-07-28' } : 'legacy' },
    });
    try {
      await client.connect(transport, { timeout: 10000 });
      assert.equal(client.getProtocolEra(), era);
      assert.equal(client.getServerVersion()?.name, 'djangocfg-docs');
      const { tools } = await client.listTools(undefined, { timeout: 5000 });
      assert.deepEqual(tools.map(t => t.name).sort(), ['get_docs', 'search_docs']);
      assert(tools.every(t => t.annotations?.readOnlyHint === true && t.annotations?.destructiveHint === false));
      const search = await client.callTool({ name: 'search_docs', arguments: { query: 'PostgreSQL', limit: 1 } }, { timeout: 5000 });
      assert(!search.isError);
      assert.match(JSON.stringify(search.content), /DatabaseConfig/);
      assert.match(JSON.stringify(search.content), /djangocfg.cmdop.ai/);
      const info = await client.callTool({ name: 'get_docs', arguments: { topic: 'DatabaseConfig' } }, { timeout: 5000 });
      assert(!info.isError);
      assert.match(JSON.stringify(info.content), /5432/);
      const invalid = await client.callTool({ name: 'search_docs', arguments: { query: 'PostgreSQL', limit: 11 } }, { timeout: 5000 }).catch(() => ({isError: true}));
      assert.equal(invalid.isError, true);
      assert.deepEqual(requests, [DOCS_INDEX_PATH]);
      console.log('STDIO_OK', era, client.getNegotiatedProtocolVersion(), tools.length, 'tools; one index fetch');
    } finally {
      await client.close();
      await new Promise<void>((resolve,reject) => http.close(err => err ? reject(err) : resolve()));
    }
  });
}


test('CLI mcp config and actual serve entry use the local transport', async () => {
  const args = ['--import', 'tsx', 'src/ai/cli.ts'];
  const printed = execFileSync(process.execPath, [...args, 'mcp'], { encoding: 'utf8' });
  assert.deepEqual(JSON.parse(printed), getLocalMcpConfig());
  const transport = new StdioClientTransport({
    command: process.execPath, args: [...args, 'serve'], cwd: process.cwd(), stderr: 'pipe',
  });
  const client = new Client({ name: 'cli-acceptance', version: '1.0.0' });
  try {
    await client.connect(transport, { timeout: 10000 });
    const { tools } = await client.listTools(undefined, { timeout: 5000 });
    assert.deepEqual(tools.map(t => t.name).sort(), ['get_docs', 'search_docs']);
  } finally {
    await client.close();
  }
});
