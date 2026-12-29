/** Actual browser regression for the storage owner. Run after pnpm --filter @djangocfg/api build.
 *  --source is for a source-only reproduction (Node >=22.18); no credentials or external network. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash, X509Certificate } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import http from 'node:http';
import https from 'node:https';
import { createRequire, stripTypeScriptTypes } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(new URL('../../../apps/storybook/package.json', import.meta.url));
const { chromium } = require('playwright');
const tools = createRequire(createRequire(new URL('../package.json', import.meta.url)).resolve('tsup/package.json'));
const sourceMode = process.argv.includes('--source');
const script = sourceMode
  ? stripTypeScriptTypes(await readFile(new URL('../src/runtime/keys.ts', import.meta.url), 'utf8'))
  // One file for the test page: the entry imports its parts from dist/lib.
  : (await tools('esbuild').build({
      entryPoints: [fileURLToPath(new URL('../dist/storage.mjs', import.meta.url))],
      bundle: true, write: false, format: 'esm', platform: 'browser', logLevel: 'error',
    })).outputFiles[0].text;
const dir = await mkdtemp(join(tmpdir(), 'cfg-cookie-transport-'));
const certPath = join(dir, 'cert.pem');
const keyPath = join(dir, 'key.pem');
const keys = ['cfg.auth.access_token', 'cfg.auth.refresh_token'];
let browser;
const servers = [];
try {
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-subj', '/CN=a.cookie.test',
    '-addext', 'subjectAltName=DNS:a.cookie.test,DNS:b.cookie.test', '-keyout', keyPath, '-out', certPath], { stdio: 'ignore' });
  const cert = await readFile(certPath);
  const key = await readFile(keyPath);
  const pin = createHash('sha256').update(new X509Certificate(cert).publicKey.export({ type: 'spki', format: 'der' })).digest('base64');
  const handler = (req, res) => {
    if (req.url === '/storage.mjs') {
      res.setHeader('Content-Type', 'text/javascript');
      res.end(script);
    } else if (req.url === '/cookie-check') {
      // Return names only, never cookie contents.
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ received: keys.filter(k => (req.headers.cookie || '').split('; ').some(c => c.startsWith(k + '='))) }));
    } else {
      res.setHeader('Content-Type', 'text/html');
      res.end('<!doctype html><title>Cookie transport regression</title>');
    }
  };
  const tls = https.createServer({ cert, key }, handler);
  const plain = http.createServer(handler);
  for (const server of [tls, plain]) {
    servers.push(server);
    await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  }
  const httpsOrigin = host => `https://${host}:${tls.address().port}`;
  const httpOrigin = host => `http://${host}:${plain.address().port}`;
  const origin = httpsOrigin('a.cookie.test');
  browser = await chromium.launch({ args: [
    '--no-proxy-server', '--host-resolver-rules=MAP a.cookie.test 127.0.0.1, MAP b.cookie.test 127.0.0.1',
    '--ignore-certificate-errors-spki-list=' + pin,
  ] });
  for (const policy of ['auto', 'cookie.test', false]) {
    const context = await browser.newContext();
    try {
      const page = await context.newPage();
      await page.goto(origin);
      const isShared = policy !== false;
      const domain = await page.evaluate(async ({ policy, isShared }) => {
        const { createStorage, CFG_KEYS } = await import('/storage.mjs');
        if (isShared) document.cookie = `${CFG_KEYS.accessToken.key}=old-host-only; Path=/; SameSite=Lax`;
        const storage = createStorage('cfg', { cookieDomain: policy, keys: CFG_KEYS });
        for (const [i, spec] of [CFG_KEYS.accessToken, CFG_KEYS.refreshToken].entries()) {
          if (!storage.write(spec.key, `synthetic-${i}`, spec.store, { maxAgeSeconds: 120 })) throw new Error('cookie write rejected');
        }
        return storage.cookieDomain();
      }, { policy, isShared });
      assert.equal(domain, isShared ? 'cookie.test' : null);
      const verify = async () => {
        const cookies = (await context.cookies()).filter(c => keys.includes(c.name));
        assert.equal(cookies.length, 2, 'no duplicate legacy host-only token');
        for (const cookie of cookies) {
          assert.equal(cookie.secure, true, `${policy}: ${cookie.name} must be Secure on HTTPS`);
          assert.equal(cookie.sameSite, 'Lax');
          assert.equal(cookie.path, '/');
          assert.equal(cookie.domain, isShared ? '.cookie.test' : 'a.cookie.test');
          assert.ok(cookie.expires > Date.now() / 1000, 'expiry retained');
        }
      };
      await verify();
      // Refresh rotation must keep the attributes on both tokens.
      await page.evaluate(async policy => {
        const { createStorage, CFG_KEYS } = await import('/storage.mjs');
        const storage = createStorage('cfg', { cookieDomain: policy, keys: CFG_KEYS });
        for (const spec of [CFG_KEYS.accessToken, CFG_KEYS.refreshToken]) {
          if (!storage.write(spec.key, 'rotated-synthetic', spec.store)) throw new Error('rotation rejected');
        }
      }, policy);
      await verify();
      const sibling = await context.newPage();
      const siblingResponse = await sibling.goto(httpsOrigin('b.cookie.test') + '/cookie-check');
      assert.deepEqual((await siblingResponse.json()).received, isShared ? keys : []);
      const insecure = await context.newPage();
      const response = await insecure.goto(httpOrigin('a.cookie.test') + '/cookie-check');
      assert.equal(new URL(response.url()).protocol, 'http:');
      assert.deepEqual((await response.json()).received, [], 'HTTPS tokens must not travel over HTTP');
      await page.evaluate(async ({ policy, isShared }) => {
        const { createStorage, CFG_KEYS } = await import('/storage.mjs');
        if (isShared) document.cookie = `${CFG_KEYS.accessToken.key}=stray; Path=/; SameSite=Lax; Secure`;
        createStorage('cfg', { cookieDomain: policy, keys: CFG_KEYS }).clearAll();
      }, { policy, isShared });
      assert.equal((await context.cookies()).filter(c => keys.includes(c.name)).length, 0, 'sign-out clears host and shared cookies');
      console.log(`PASS ${String(policy)}: HTTPS write, rotation, scope, HTTP exclusion, logout`);
    } finally { await context.close(); }
  }
  const local = await browser.newContext();
  try {
    const page = await local.newPage();
    await page.goto(httpOrigin('localhost'));
    await page.evaluate(async () => {
      const { createStorage, CFG_KEYS } = await import('/storage.mjs');
      const storage = createStorage('cfg', { keys: CFG_KEYS });
      for (const spec of [CFG_KEYS.accessToken, CFG_KEYS.refreshToken]) {
        if (!storage.write(spec.key, 'synthetic-local', spec.store)) throw new Error('localhost write rejected');
      }
    });
    const cookies = (await local.cookies()).filter(c => keys.includes(c.name));
    assert.equal(cookies.length, 2);
    assert.ok(cookies.every(c => !c.secure && c.domain === 'localhost' && c.sameSite === 'Lax'));
    const response = await page.goto(httpOrigin('localhost') + '/cookie-check');
    assert.deepEqual((await response.json()).received, keys);
    console.log('PASS localhost HTTP: development cookie behavior retained');
  } finally { await local.close(); }
} finally {
  if (browser) await browser.close();
  for (const server of servers) await new Promise(resolve => server.close(resolve));
  await rm(dir, { recursive: true, force: true });
}
