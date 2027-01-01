import assert from 'node:assert/strict';
import { test } from 'node:test';

import { NextResponse } from 'next/server';

import { createProxy } from '../i18n/proxy';
import { defineLanguages } from './index';
import { createLanguagesProxy } from './proxy';
import { checkLanguages } from './testing';

const base = {
  site: 'public', siteUrl: 'https://example.com', default: 'en', trailingSlash: true,
  languages: [
    { code: 'en', name: 'English', og_locale: 'en_US', own: 1 }, { code: 'ru', og_locale: 'ru_RU', own: 2 },
    { code: 'es', indexable: false, own: 3 }, { code: 'pt-BR', own: 4 }, { code: 'ja', planned: true, own: 5 },
  ],
  retired: { ko: 'en', 'zh-TW': 'ru' },
} as const;
const site = defineLanguages(base);
const plain = defineLanguages({ ...base, trailingSlash: false });

test('addresses follow one rule', () => {
  assert.deepEqual([site.path('/', 'en'), site.path('/', 'ru'), site.path('/pricing', 'en'), site.path('pricing/', 'pt-BR')], ['/', '/ru/', '/pricing/', '/pt-BR/pricing/']);
  assert.deepEqual([plain.path('/', 'en'), plain.path('/', 'ru'), plain.path('/pricing/', 'ru')], ['/', '/ru', '/ru/pricing']);
  assert.equal(site.path('/list?page=2#top', 'ru'), '/ru/list/?page=2#top');
  assert.equal(site.path('/feed.xml', 'ru'), '/ru/feed.xml');
  assert.equal(defineLanguages({ ...base, prefix: 'always' }).path('/', 'en'), '/en/');
  assert.deepEqual(site.read('/pt-BR/pricing/'), { locale: 'pt-BR', page: '/pricing/' });
  assert.deepEqual(site.read('/ru'), { locale: 'ru', page: '/' });
  for (const page of ['/', '/russia/', '/ja/x/', '/RU/x']) assert.deepEqual(site.read(page), { locale: 'en', page });
});

test('canonical and hreflang name what may be indexed and what is there', () => {
  assert.deepEqual(site.alternates('/pricing', 'ru'), {
    canonical: 'https://example.com/ru/pricing/',
    languages: { en: 'https://example.com/pricing/', ru: 'https://example.com/ru/pricing/', 'pt-BR': 'https://example.com/pt-BR/pricing/', 'x-default': 'https://example.com/pricing/' },
  });
  assert.deepEqual(site.alternates('/pricing', 'es'), { canonical: 'https://example.com/es/pricing/' }, 'a page that is not indexed names nobody');
  assert.deepEqual(site.alternates('/film', 'pt-BR', ['en', 'ru', 'es']), { canonical: 'https://example.com/pt-BR/film/' });
  assert.deepEqual(Object.keys(site.alternates('/film', 'ru', ['ru', 'pt-BR']).languages!), ['ru', 'pt-BR', 'x-default']);
  assert.equal(site.alternates('/film', 'ru', ['ru', 'pt-BR']).languages!['x-default'], 'https://example.com/ru/film/', 'not an address that has no text');
  assert.deepEqual([site.isIndexed('es'), site.isIndexed('ru'), site.isIndexed('ru', ['en'])], [false, true, false]);
  const second = site.alternates('/genre?page=2', 'ru');
  assert.equal(second.canonical, 'https://example.com/ru/genre/?page=2');
  assert.equal(second.languages!.en, 'https://example.com/genre/?page=2', 'the same page of the list, and not its first one');
  assert.deepEqual(site.alternates('/genre?page=2', 'ru', ['ru']), { canonical: second.canonical });
  assert.throws(() => defineLanguages({ ...base, siteUrl: undefined }).alternates('/', 'en'), /siteUrl/);
});

test('the sitemap has every indexed language, each with the alternates of its page', () => {
  const entries = site.sitemap('/pricing');
  assert.deepEqual(entries.map(({ url }) => url), ['en', 'ru', 'pt-BR'].map((code) => site.url('/pricing', code)));
  for (const [i, code] of ['en', 'ru', 'pt-BR'].entries()) assert.deepEqual(entries[i]!.alternates?.languages, site.alternates('/pricing', code).languages);
  assert.deepEqual(site.sitemap('/about', ['ru', 'es']), [{ url: 'https://example.com/ru/about/' }]);
});

test('an old prefix moves in one hop, whatever its case, and to no other site', () => {
  const cases = [
    ['/ko', '', '/'], ['/KO/watch/x', '?t=90', '/watch/x/?t=90'], ['/zh-tw/a/', '', '/ru/a/'], ['/en/a/', '?', '/a/'], ['/EN', '', '/'], ['/ko//evil.example/x', '', '/evil.example/x/'], ['/ko/\\evil.example', '', '/evil.example'],
  ] as const;
  for (const [from, search, to] of cases) assert.equal(site.moved(from, search), to, from);
  for (const stays of ['/', '/korea/', '/watch/ko/', '/ru/x/', '/ja/', '/english/']) assert.equal(site.moved(stays), null, stays);
  assert.equal(defineLanguages({ ...base, prefix: 'always' }).moved('/en/a/'), null);
});

test('what cannot be meant is refused at once', () => {
  const refused = (change: object, words: RegExp) => assert.throws(() => defineLanguages({ ...base, ...change } as never), words);
  refused({ site: undefined }, /`site` is/);
  refused({ retired: { RU: 'en' } }, /RU is served and retired/);
  refused({ retired: { ko: 'ja' } }, /not served/);
  refused({ default: 'ja' }, /default ja is not served/);
  refused({ languages: [...base.languages, { code: 'en' }] }, /twice/);
  refused({ site: 'app', home: 'choice' }, /`home` is for a public site/);
});

test('what a project adds to a language stays, and direction is known', () => {
  assert.equal(site.get('ru')?.own, 2);
  assert.deepEqual([site.dir('ru'), site.dir('ar'), site.dir('fa-IR')], ['ltr', 'rtl', 'rtl']);
  assert.deepEqual(site.codes, ['en', 'ru', 'es', 'pt-BR']);
});

test('patterns for next.config', () => {
  assert.deepEqual(site.sources('/film/:id'), ['/film/:id', '/:locale(en|ru|es|pt-BR)/film/:id']);
  assert.deepEqual(site.sources('/genre', '/genre/:path*'), [...site.sources('/genre'), ...site.sources('/genre/:path*')]);
  const unknown = new RegExp(`^/${site.unknownAddresses(['api', 'sitemap']).slice('/:address'.length)}$`);
  for (const path of ['/config.json', '/.env', '/x.env/title', '/wp-content/a.php', '/ja', '/enx', '/api.json']) assert.ok(unknown.test(path), path);
  for (const path of ['/', '/en/new', '/pt-BR', '/ru/a.php', '/api/x', '/sitemap/0.xml']) assert.ok(!unknown.test(path), path);
});

const everySite = {
  address: site,
  choice: defineLanguages({ ...base, home: 'choice' }),
  detect: defineLanguages({ ...base, home: 'detect' }),
  plain,
  always: defineLanguages({ ...base, prefix: 'always', home: 'detect' }),
  app: defineLanguages({ ...base, site: 'app' }),
  appAlways: defineLanguages({ ...base, site: 'app', prefix: 'always' }),
};
for (const [name, languages] of Object.entries(everySite)) {
  test(`our own proxy passes the ready test: ${name}`, () => checkLanguages(languages, createLanguagesProxy(languages), { page: languages.path('/pricing', 'en').replace(/^\/en/, '') }));
}

test('a proxy with rules of its own around the parts passes too', async () => {
  const parts = createLanguagesProxy(site);
  let before = 0;
  await checkLanguages(site, async (request) => {
    const moved = parts.moved(request);
    if (moved) return moved;
    const first = parts.route(request);
    if (first.headers.get('location')) return first;
    before += 1;
    const headers = new Headers(request.headers);
    headers.set('x-own', '1');
    const second = parts.route(request, headers);
    assert.match(second.headers.get('x-middleware-override-headers') ?? '', /x-own/, 'the page reads what the project has set');
    return second;
  }, { page: '/pricing/' });
  assert.ok(before > 10);
});

test('the ready test names each fault that real sites had', async () => {
  const fails = (proxy: Parameters<typeof checkLanguages>[1], words: RegExp, languages = site) => assert.rejects(checkLanguages(languages, proxy, { page: '/pricing/' }), words);
  const good = createLanguagesProxy(site);
  // One reader's language for all: `/` looks at the reader though the site says that it does not.
  await fails((request) => good.moved(request) ?? createProxy(site.routing, { home: 'detect' })(request), /\/ sends a reader whose browser speaks ru to \/ru\/?, and it should be en/);
  // next-intl as it comes: every page redirects by the browser and sets a cookie.
  const asItComes = createProxy({ ...site.routing, localeCookie: undefined } as never);
  await fails(asItComes, /\/pricing\/ answers a reader whose browser speaks ru with a redirect[\s\S]*every|its answer is kept for everybody/);
  await fails(asItComes, /sets a cookie, so no edge keeps it/);
  // The choice is forgotten on the home page.
  await fails(good, /\/ sends a reader who chose ru and whose browser speaks en to nowhere, and it should be ru/, everySite.choice);
  // The language of a tab and the reader's most recent choice can differ.
  const app = createLanguagesProxy(everySite.appAlways);
  await fails((request) => request.nextUrl.pathname === '/pricing/' ? undefined : app(request), /forgets the choice/, everySite.appAlways);
  await fails((request) => request.nextUrl.pathname === '/en/pricing/' && request.cookies.get('NEXT_LOCALE')?.value === 'ru'
    ? NextResponse.redirect(new URL('/ru/pricing/', request.url)) : app(request), /does not keep its explicit language/, everySite.appAlways);
  // An old prefix takes two hops, or a temporary one.
  await fails((request) => good.route(request), /\/ko\/pricing\/\?a=1 answers 200, and it should be one 301/);
  await fails((request) => (request.nextUrl.pathname === '/pricing/' && request.nextUrl.search ? NextResponse.redirect(new URL('/pricing', request.url)) : good(request)), /more than one hop/);
  // A proxy that forgets to end in next-intl still answers 200, but a language in its address reaches nobody: the redirect faults show it.
  await fails(() => undefined, /\/ko\/pricing/);
});
