import assert from 'node:assert/strict';
import { test } from 'node:test';

import createIntlMiddleware from 'next-intl/middleware';
import { NextRequest } from 'next/server';

import { createRouting } from './routing';
import { createProxyFromConfig } from './proxy';

test('explicit no cookie, no alternate links and disabled locale detection stay disabled', () => {
  const conf = createRouting({
    locales: ['en', 'ru'],
    defaultLocale: 'en',
    localePrefix: 'always',
    localeCookie: false,
    alternateLinks: false,
    localeDetection: false,
  });
  assert.equal(conf.localeCookie, false);
  assert.equal(conf.alternateLinks, false);
  assert.equal(conf.localeDetection, false);
  assert.equal(conf.localePrefix, 'always');
  const request = new NextRequest('https://example.com/ru', {
    headers: {
      'accept-language': 'en-US,en;q=0.9',
      cookie: 'NEXT_LOCALE=en',
      'x-forwarded-proto': 'https',
    },
  });
  const response = createIntlMiddleware(conf)(request);
  assert.equal(response.status, 200);
  assert.equal(response.headers.getSetCookie().some(v => v.startsWith('NEXT_LOCALE=')), false);
  assert.equal(response.headers.get('link'), null);
});

test('createProxyFromConfig supports no-cookie public routing without type assertions', () => {
  const proxy = createProxyFromConfig({
    locales: ['en','ru'],
    defaultLocale: 'en',
    localePrefix: 'always',
    localeCookie: false,
    alternateLinks: false,
    localeDetection: false,
  });
  const response = proxy(new NextRequest('https://example.com/ru', {
    headers: {'x-forwarded-proto': 'https', 'accept-language': 'en-US'},
  }));
  assert.equal(response.status, 200);
  assert.equal(response.headers.getSetCookie().filter(s => s.startsWith('NEXT_LOCALE=')).length, 0);
  assert.equal(response.headers.get('link'), null);
});

test('existing signed-in app defaults preserve one-year cookie and locale choice', () => {
  const conf = createRouting({locales: ['en', 'ru'], defaultLocale: 'en'});
  assert.deepEqual(conf.localeCookie, {maxAge: 31536000});
  assert.equal(conf.localePrefix, 'as-needed');
  assert.equal(conf.alternateLinks, undefined);
  assert.equal(conf.localeDetection, undefined);
});

test('custom cookie and explicit true options remain typed and survive defineRouting', () => {
  const conf = createRouting({
    locales: ['en', 'ru'],
    defaultLocale: 'en',
    localePrefix: 'always',
    localeCookie: { name: 'LANG', maxAge: 3600, path: '/' },
    alternateLinks: true,
    localeDetection: true,
  });
  assert.deepEqual(conf.localeCookie, { name: 'LANG', maxAge: 3600, path: '/' });
  assert.equal(conf.alternateLinks, true);
  assert.equal(conf.localeDetection, true);
});
