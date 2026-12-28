import assert from 'node:assert/strict';
import { test } from 'node:test';
import { NextRequest, NextResponse } from 'next/server';
import { createProxy, shareLocaleCookie } from './proxy';
import { createRouting } from './routing';

const page = (url: string, cookie: string) =>
  new NextRequest(url, { headers: { cookie, 'sec-fetch-dest': 'document', 'accept-language': 'en-US,en;q=0.9', 'x-forwarded-proto': 'https' } });

test('a host without the reader\'s locale leaves the shared cookie alone', () => {
  // reforms.ai serves English only; the reader picked Russian on my.reforms.ai.
  const proxy = createProxy(createRouting({ locales: ['en'], defaultLocale: 'en' }));
  const out = proxy(page('https://reforms.ai/', 'NEXT_LOCALE=ru'));
  assert.equal(out.headers.getSetCookie().filter((l) => l.startsWith('NEXT_LOCALE=')).length, 0);
});

test('a host with the reader\'s locale still follows the cookie', () => {
  const proxy = createProxy(createRouting({ locales: ['en', 'ru'], defaultLocale: 'en' }));
  const out = proxy(page('https://my.reforms.ai/', 'NEXT_LOCALE=ru'));
  assert.equal(out.status, 307);
  assert.equal(new URL(out.headers.get('location')!).pathname, '/ru');
});

test('a switch the server sees is remembered for a year, not the session', () => {
  const routing = createRouting({ locales: ['en', 'ru'], defaultLocale: 'en' });
  assert.deepEqual(routing.localeCookie, { maxAge: 60 * 60 * 24 * 365 });
  const out = createProxy(routing)(page('https://my.reforms.ai/ru', 'NEXT_LOCALE=en'));
  assert.ok(out.headers.getSetCookie().some((l) => l.startsWith('NEXT_LOCALE=ru') && l.includes('Max-Age=31536000')));
});

test('rewrites the cookie onto the registrable domain', () => {
  const request = new NextRequest('https://hub.example.com/ru', { headers: { 'x-forwarded-proto': 'https' } });
  const response = NextResponse.next();
  response.cookies.set('NEXT_LOCALE', 'ru', { path: '/' });
  const out = shareLocaleCookie(request, response);
  const lines = out.headers.getSetCookie();
  assert.ok(lines.some((l) => l.startsWith('NEXT_LOCALE=ru') && l.includes('Domain=example.com')));
  assert.ok(lines.some((l) => l.startsWith('NEXT_LOCALE=;') && l.includes('Max-Age=0') && !l.includes('Domain')));
});

test('localhost is left alone', () => {
  const request = new NextRequest('http://localhost:3211/ru');
  const response = NextResponse.next();
  response.cookies.set('NEXT_LOCALE', 'ru', { path: '/' });
  const out = shareLocaleCookie(request, response);
  assert.equal(out.headers.getSetCookie().length, 1);
});

// A public site whose pages an edge keeps: `localeCookie: false`.

const site = (home?: 'detect' | 'choice' | 'address', more: Parameters<typeof createRouting>[0] = {}) =>
  createProxy(createRouting({ locales: ['en', 'ru', 'de'], defaultLocale: 'en', localeCookie: false, ...more }), home && { home });
const visit = (path: string, { choice, browser }: { choice?: string; browser?: string }) => {
  const headers = new Headers({ 'sec-fetch-dest': 'document', 'x-forwarded-proto': 'https' });
  if (choice) headers.set('cookie', `NEXT_LOCALE=${choice}`);
  if (browser) headers.set('accept-language', browser);
  return new NextRequest(`https://example.com${path}`, { headers });
};
const goesTo = (response: NextResponse) => (response.headers.get('location') ? new URL(response.headers.get('location')!).pathname : null);

test('the home page keeps the language that the reader chose, in both directions', () => {
  assert.equal(goesTo(site('detect')(visit('/', { choice: 'ru', browser: 'en-US' }))), '/ru');
  assert.equal(goesTo(site('detect')(visit('/', { choice: 'en', browser: 'ru-RU,ru' }))), null);
});

test('without a choice the browser decides, and a language that the site has not got is no choice', () => {
  assert.equal(goesTo(site('detect')(visit('/', { browser: 'de-DE,de;q=0.9' }))), '/de');
  assert.equal(goesTo(site('detect')(visit('/', { choice: 'fr', browser: 'de-DE' }))), '/de');
  assert.equal(goesTo(site('detect')(visit('/', {}))), null);
});

test('nobody keeps an answer of the home page, and it writes no cookie', () => {
  for (const reader of [{ choice: 'ru' }, { browser: 'de' }, { choice: 'en', browser: 'ru' }, {}]) {
    const response = site('detect')(visit('/', reader));
    assert.equal(response.headers.get('cache-control'), 'private, no-store');
    assert.deepEqual(response.headers.getSetCookie(), []);
    assert.equal(response.headers.get('x-middleware-set-cookie'), null);
  }
});

test('any other address answers everybody alike', () => {
  for (const path of ['/watch/a-film', '/about?x=1', '/ru', '/ru/about', '/en/about']) {
    const answers = [{}, { choice: 'ru' }, { browser: 'ru-RU' }, { choice: 'de', browser: 'ru' }].map((reader) => {
      const response = site('detect')(visit(path, reader));
      return JSON.stringify([response.status, goesTo(response), response.headers.getSetCookie(), response.headers.get('cache-control')]);
    });
    assert.equal(new Set(answers).size, 1, path);
  }
  assert.equal(goesTo(site('detect')(visit('/watch/a-film', { browser: 'ru' }))), null);
  assert.equal(site('detect')(visit('/ru/about', {})).headers.get('cache-control'), null, 'the page itself says how long it is kept');
});

test('a site can follow the choice alone, or nothing', () => {
  assert.equal(goesTo(site('choice')(visit('/', { browser: 'ru' }))), null);
  assert.equal(goesTo(site('choice', { localeDetection: false })(visit('/', { choice: 'ru', browser: 'de' }))), '/ru');
  for (const still of [site(), site('address'), site(undefined, { localeDetection: false })]) {
    const response = still(visit('/', { choice: 'ru', browser: 'de' }));
    assert.equal(goesTo(response), null);
    assert.equal(response.headers.get('cache-control'), null);
  }
});

test('with a prefix for every language the choice counts too', () => {
  const always = site('detect', { localePrefix: 'always' });
  assert.equal(goesTo(always(visit('/', { choice: 'ru', browser: 'de' }))), '/ru');
  assert.equal(goesTo(always(visit('/about', { choice: 'ru' }))), '/en/about');
});

test('a site with one language: the home page is kept like every other', () => {
  const response = site(undefined, { locales: ['en'] })(visit('/', { choice: 'ru', browser: 'de' }));
  assert.deepEqual([response.status, goesTo(response), response.headers.get('cache-control')], [200, null, null]);
});
