/** Actual Storybook dev CLI, isolated config, unexposed loopback port. */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile, rename } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';

async function freePort() {
  const server = createServer();
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  await new Promise(resolve => server.close(resolve));
  return port;
}

test('configuration change restarts the real dev server and remaps moved assets', { timeout: 180_000 }, async t => {
  const root = await mkdtemp(join(process.cwd(), '.workbench-restart-'));
  const configDir = join(root, '.storybook');
  const main = join(configDir, 'main.ts');
  const story = join(root, 'Fixture.stories.ts');
  const port = await freePort();
  const origin = 'http://127.0.0.1:' + port;
  const require = createRequire(join(process.cwd(), 'package.json'));
  const framework = dirname(require.resolve('@storybook/nextjs-vite/package.json'));
  const storyText = "export default { title: 'Workbench fixture', render: () => 'fixture' };\nexport const Default = {};\n";
  await mkdir(configDir);
  await mkdir(join(root, 'old-assets'));
  await mkdir(join(root, 'extra-assets'));
  await writeFile(join(root, 'old-assets', 'asset.svg'), '<svg>old</svg>');
  await writeFile(join(root, 'extra-assets', 'extra.txt'), 'extra');
  await writeFile(story, storyText);
  const configure = dir => writeFile(main, 'export default ' + JSON.stringify({
    framework: { name: framework, options: {} },
    stories: ['../Fixture.stories.ts'],
    staticDirs: [{ from: '../' + dir, to: '/asset-map' }, '../extra-assets'],
    core: { disableTelemetry: true },
    typescript: { reactDocgen: false },
  }) + ';\n');
  await configure('old-assets');
  const child = spawn(process.execPath, [resolve('scripts/storybook-dev.mjs'), '--config-dir', configDir, '--host', '127.0.0.1', '--port', String(port), '--ci', '--disable-telemetry'], {
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let log = '';
  let exit = null;
  for (const stream of [child.stdout, child.stderr]) stream.on('data', chunk => { log += chunk; });
  const done = new Promise(resolve => child.once('exit', code => { exit = code ?? -1; resolve(exit); }));
  t.after(async () => {
    if (exit === null) child.kill('SIGTERM');
    await done;
    await rm(root, { recursive: true, force: true });
    console.log(log);
  });
  const ready = async (count) => {
    const deadline = Date.now() + 70_000;
    while (Date.now() < deadline && exit === null) {
      if ((log.match(/staticDirs: 2\/2 mapped sources verified/g) || []).length >= count) return;
      await delay(250);
    }
    assert.fail('Dev server did not verify static mappings: ' + log.slice(-3500));
  };
  const asset = async expected => {
    const response = await fetch(origin + '/asset-map/asset.svg');
    assert.equal(response.status, 200);
    assert.equal(await response.text(), expected);
  };
  await ready(1);
  await asset('<svg>old</svg>');
  // Story edits remain HMR, not whole-server restarts.
  const before = (log.match(/started generation/g) || []).length;
  await writeFile(story, storyText + 'export const Updated = {};\n');
  await delay(1800);
  assert.equal((log.match(/started generation/g) || []).length, before);
  // Move a directory and change the actual configuration. The old server
  // must not keep answering from its old staticDirs mapping.
  await rename(join(root, 'old-assets'), join(root, 'new-assets'));
  await writeFile(join(root, 'new-assets', 'asset.svg'), '<svg>new</svg>');
  await configure('new-assets');
  await ready(2);
  await asset('<svg>new</svg>');
  assert.equal((log.match(/started generation/g) || []).length, before + 1);
  assert.match(log, /configuration changed; restarting on port/);
});
