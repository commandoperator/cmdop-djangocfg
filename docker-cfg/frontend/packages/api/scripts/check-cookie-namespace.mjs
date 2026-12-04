/** Built-entry + real Chromium acceptance. Local synthetic HTTPS only; stdout contains no token or Cookie values. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash, X509Certificate } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import https from 'node:https';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const directory = dirname(fileURLToPath(import.meta.url));
const require = createRequire(join(directory, '../package.json'));
const tools = createRequire(require.resolve('tsup/package.json'));
const storybook = createRequire(new URL('../../../apps/storybook/package.json', import.meta.url));
const { chromium } = storybook('playwright');
const { build } = tools('esbuild');
const frontend = join(directory, '../../..');
const output = await build({
  entryPoints: [join(directory, 'cookie-namespace-page.jsx')], bundle: true, write: false, platform: 'browser',
  format: 'iife', logLevel: 'error', jsx: 'automatic', metafile: true, minify: true,
  nodePaths: [join(frontend, 'apps/storybook/node_modules'), join(frontend, 'node_modules/.pnpm/node_modules')],
  define: { 'process.env.NODE_ENV': '"production"', 'process.env': '{}' },
});
for (const entry of ['index', 'auth', 'clients', 'hooks', 'storage']) {
  assert.ok(Object.keys(output.metafile.inputs).some(path => path.endsWith('/dist/' + entry + '.mjs') || path === 'dist/' + entry + '.mjs'), 'missing built public entry ' + entry);
}
const dir = await mkdtemp(join(tmpdir(), 'cfg-cookie-namespace-'));
const certPath = join(dir, 'cert.pem'), keyPath = join(dir, 'key.pem');
const parent = 'parent.cookie.test', rc = 'new.cookie.test', sibling = 'sibling.cookie.test';
const fields = ['access_token', 'refresh_token'];
const legacy = fields.map(name => 'cfg.auth.' + name);
const own = fields.map(name => '__Host-cfg.auth.isolated.release_candidate.' + name);
const mint = (id, nonce, expiry = Math.floor(Date.now() / 1000) + 3600) =>
  'e30.' + Buffer.from(JSON.stringify({ user_id: id, nonce, exp: expiry })).toString('base64url') + '.synthetic';
const pair = (id, tag) => ({ access: mint(id, tag + '-a'), refresh: mint(id, tag + '-r') });
const initial = pair(8, 'candidate'), rotated = pair(8, 'rotated'), inherited = pair(7, 'legacy'), alternate = pair(9, 'sibling');
const user = id => ({ id, email: `person${id}@example.test`, first_name: 'Fixture', last_name: null, full_name: 'Fixture',
  initials: 'F', display_username: 'fixture', company: null, phone: null, position: null, language: 'en',
  timezone: null, avatar: null, is_staff: false, is_superuser: false, date_joined: '2026-01-01T00:00:00Z',
  last_login: null, unanswered_messages_count: 0, api_key: null });
const events = [];
let browser, server;
try {
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-subj', '/CN=parent.cookie.test',
    '-addext', 'subjectAltName=DNS:parent.cookie.test,DNS:new.cookie.test,DNS:sibling.cookie.test',
    '-keyout', keyPath, '-out', certPath], { stdio: 'ignore' });
  const cert = await readFile(certPath), key = await readFile(keyPath);
  const pin = createHash('sha256').update(new X509Certificate(cert).publicKey.export({ type: 'spki', format: 'der' })).digest('base64');
  server = https.createServer({ cert, key }, async (req, res) => {
    const host = req.headers.host.split(':')[0];
    const path = req.url.split('?')[0];
    const cookie = req.headers.cookie ?? '';
    const auth = req.headers.authorization ?? '';
    const selected = [initial.access, rotated.access, alternate.access].some(token => auth === 'Bearer ' + token);
    if (path === '/fixture.js') { res.setHeader('Content-Type', 'text/javascript'); return res.end(output.outputFiles[0].contents); }
    if (path === '/fixture') {
      events.push({ host, path, legacySeen: legacy.some(key => cookie.includes(key + '=')) });
      res.setHeader('Content-Type', 'text/html');
      return res.end('<!doctype html><div id="root"></div><script src="/fixture.js"></script>');
    }
    if (path === '/favicon.ico') { res.statusCode = 204; return res.end(); }
    const chunks = [];
    for await (const part of req) chunks.push(part);
    const raw = Buffer.concat(chunks).toString();
    const body = raw ? JSON.parse(raw) : {};
    events.push({ host, path, hasCookies: Boolean(cookie), hasBearer: Boolean(auth), selected,
      selectedRefresh: body.refresh === initial.refresh, selectedMetrics: body.auth === rotated.access,
      inheritedCredential: auth === 'Bearer ' + inherited.access || body.refresh === inherited.refresh || body.auth === inherited.access });
    res.setHeader('Content-Type', 'application/json');
    if (path.endsWith('/token/refresh/')) return res.end(JSON.stringify(rotated));
    if (path.endsWith('/profile/')) return res.end(JSON.stringify(user(selected ? (auth === 'Bearer ' + alternate.access ? 9 : 8) : 7)));
    if (path.endsWith('/consent-policy/')) return res.end(JSON.stringify({ country: '', marketing_consent_default: 'unchecked' }));
    return res.end('{}');
  });
  await new Promise((yes, no) => server.once('error', no).listen(0, '127.0.0.1', yes));
  const origin = host => 'https://' + host + ':' + server.address().port;
  const launch = ['--no-proxy-server', '--host-resolver-rules=' + [parent, rc, sibling].map(host => 'MAP ' + host + ' 127.0.0.1').join(', '),
    '--ignore-certificate-errors-spki-list=' + pin];
  browser = await chromium.launch({ args: launch });
  const session = (page, state) => page.locator('output[data-session="' + state + '"][data-snapshot="' + state + '"]').waitFor({ timeout: 10000 });
  const safeJar = async (ctx, predicate) => (await ctx.cookies()).filter(predicate)
    .map(c => [c.domain, c.path, c.name, createHash('sha256').update(c.value).digest('hex'), c.secure, c.sameSite]).sort();
  for (const parentFirst of [true, false]) {
    events.length = 0;
    const context = await browser.newContext();
    try {
      const errors = [];
      const pageFor = async (host, mode) => {
        const page = await context.newPage();
        page.on('pageerror', e => errors.push(e.name + ': ' + e.message.replace(/[A-Za-z0-9_-]{24,}/g, '[redacted]').slice(0,150)));
        await page.goto(origin(host) + '/fixture?mode=' + mode);
        return page;
      };
      const p = await pageFor(parent, 'sso');
      await session(p, 'anonymous');
      const legacyWrite = () => p.evaluate(x => window.cookieGate.signIn(x), inherited);
      const duplicateWrite = () => context.addCookies(legacy.map((name, i) => ({ name, value: 'fixture-shadow-' + i, url: origin(rc),
        secure: true, sameSite: 'Lax' })));
      if (parentFirst) { await legacyWrite(); await duplicateWrite(); } else { await duplicateWrite(); await legacyWrite(); }
      await session(p, 'authenticated');
      const before = await safeJar(context, c => legacy.includes(c.name));
      assert.ok(before.length === 4, 'parent pair and legacy host-only twins must both exist');
      const candidate = await pageFor(rc, 'isolated');
      await session(candidate, 'anonymous');
      assert.ok(await candidate.evaluate(() => window.cookieGate.eagerImportsDidNotReadSession), 'eager public imports read the store');
      assert.ok(events.some(e => e.host === rc && e.path === '/fixture' && e.legacySeen), 'ordinary navigation must demonstrate ambient browser cookies');
      assert.ok(!events.some(e => e.host === rc && e.path.startsWith('/cfg/')), 'legacy-only bootstrap must not fetch auth/profile/refresh');
      await candidate.evaluate(() => window.cookieGate.hookRequest());
      await candidate.evaluate(() => window.cookieGate.directBootstrap());
      assert.ok(events.some(e => e.host === rc && e.path.endsWith('consent-policy/') && !e.hasCookies), 'published hooks entry must omit cookies');
      const other = await pageFor(sibling, 'isolated');
      await session(other, 'anonymous');
      await other.evaluate(x => window.cookieGate.signIn(x), alternate);
      await session(other, 'authenticated');
      const siblingBefore = await safeJar(context, c => c.domain === sibling && own.includes(c.name));
      await candidate.evaluate(x => window.cookieGate.signIn(x), initial);
      await session(candidate, 'authenticated');
      await candidate.reload();
      await session(candidate, 'authenticated');
      assert.ok(await candidate.evaluate(x => window.cookieGate.selected(x) && window.cookieGate.sameSnapshot(), initial.access));
      const cookieAttributes = (await context.cookies()).filter(c => own.includes(c.name) && c.domain === rc);
      assert.ok(cookieAttributes.length === 2 && cookieAttributes.every(c => c.secure && c.path === '/' && c.sameSite === 'Lax' && c.expires > Date.now()/1000));
      await candidate.evaluate(() => window.cookieGate.refresh());
      assert.ok(await candidate.evaluate(x => window.cookieGate.selected(x), rotated.access));
      await candidate.evaluate(() => window.cookieGate.profile());
      for (const final of [false, true]) {
        const received = candidate.waitForResponse(r => r.url().endsWith('/fixture/collect'));
        await candidate.evaluate(final => window.cookieGate.flushMetrics(final), final);
        await received;
      }
      const paths = events.filter(e => e.host === rc && (e.path.startsWith('/cfg/') || e.path === '/fixture/collect'));
      assert.ok(paths.every(e => !e.hasCookies && !e.inheritedCredential));
      assert.ok(paths.some(e => e.path.endsWith('token/refresh/') && e.selectedRefresh));
      assert.ok(paths.some(e => e.path.endsWith('profile/') && e.selected));
      assert.equal(paths.filter(e => e.path === '/fixture/collect' && e.selectedMetrics).length, 2);
      assert.ok(JSON.stringify(before) === JSON.stringify(await safeJar(context, c => legacy.includes(c.name))), 'rotation changed legacy cookies');
      await candidate.evaluate(() => window.cookieGate.clearAll());
      await session(candidate, 'anonymous');
      assert.ok(JSON.stringify(before) === JSON.stringify(await safeJar(context, c => legacy.includes(c.name))), 'cleanup changed legacy cookies');
      assert.ok(JSON.stringify(siblingBefore) === JSON.stringify(await safeJar(context, c => c.domain === sibling && own.includes(c.name))), 'cleanup changed sibling cookies');
      await candidate.evaluate(x => window.cookieGate.signIn(x), initial);
      await session(candidate, 'authenticated');
      await p.evaluate(x => window.cookieGate.signIn(x), pair(7, 'new-parent'));
      await p.evaluate(() => window.cookieGate.clear());
      await session(p, 'anonymous');
      await candidate.evaluate(() => window.dispatchEvent(new Event('focus')));
      assert.ok(await candidate.evaluate(x => window.cookieGate.selected(x), initial.access), 'parent logout changed RC session');
      assert.ok(await other.evaluate(x => window.cookieGate.selected(x), alternate.access));
      await candidate.evaluate(x => window.cookieGate.signIn(x), { access: mint(8, 'dead', 1), refresh: mint(8, 'dead-r', 1) });
      await session(candidate, 'anonymous');
      assert.ok(!(await context.cookies()).some(c => c.domain === rc && own.includes(c.name)), 'expired isolated cookies were not cleaned');
      assert.ok(errors.length === 0, 'fixture page error: ' + errors.join('; '));
      console.log('PASS isolated HTTPS, ' + (parentFirst ? 'parent-first' : 'host-first') + ': 5 built entries, eager imports, guest bootstrap, reload, rotation, metrics/keepalive, expiry and independent signout');
    } finally { await context.close(); }
  }
  const control = await browser.newContext();
  try {
    const a = await control.newPage(), b = await control.newPage();
    await a.goto(origin(parent) + '/fixture?mode=sso'); await session(a, 'anonymous');
    await a.evaluate(x => window.cookieGate.signIn(x), inherited); await session(a, 'authenticated');
    await b.goto(origin(sibling) + '/fixture?mode=sso'); await session(b, 'authenticated');
    assert.ok(await b.evaluate(x => window.cookieGate.ssoEnabled && window.cookieGate.selected(x), inherited.access));
    await b.evaluate(() => window.cookieGate.clear());
    await a.evaluate(() => window.dispatchEvent(new Event('focus'))); await session(a, 'anonymous');
    console.log('PASS explicit SSO control: apex session, sibling adoption, shared logout');
  } finally { await control.close(); }
} finally {
  if (browser) await browser.close();
  if (server) await new Promise(resolve => server.close(resolve));
  await rm(dir, { recursive: true, force: true });
}
