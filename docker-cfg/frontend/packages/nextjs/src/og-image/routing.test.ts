import assert from 'node:assert/strict'
import { test } from 'node:test'

import { addressIn } from '../i18n/shared-locale'
import { createRouting } from '../i18n/routing'
import { makeMetadataFactory } from './metadata-factory'

const site = { name: 'Site', description: 'Example', siteUrl: 'https://example.org', ogImage: '/cover.png' }
const here = { search: '?page=2', hash: '#row' }

test('without English, the first language supplies the default canonical and Open Graph URL', () => {
  const make = makeMetadataFactory({ ...site, locales: ['es', 'fr'], localePrefix: 'as-needed' })
  const meta = make({ path: '/news' })
  assert.equal(meta.alternates?.canonical, site.siteUrl + '/news')
  assert.equal(meta.openGraph?.url, site.siteUrl + '/news')
  assert.equal(meta.alternates?.languages?.['x-default'], meta.alternates?.canonical)
})

for (const [mode, main, other] of [
  ['always', '/es/news', '/fr/news'],
  ['as-needed', '/news', '/fr/news'],
  ['never', '/news', '/news'],
] as const) {
  test(`one ${mode} routing drives metadata and a language change`, () => {
    const routing = createRouting({ locales: ['fr', 'es'], defaultLocale: 'es', localePrefix: mode })
    const make = makeMetadataFactory({ ...site, routing })
    for (const [locale, path] of [['es', main], ['fr', other]] as const) {
      const meta = make({ path: '/news', locale })
      assert.equal(meta.alternates?.canonical, site.siteUrl + path)
      assert.equal(meta.openGraph?.url, site.siteUrl + path)
      assert.equal(addressIn(locale, '/news', here, routing), mode === 'never' ? null : path + '?page=2#row')
      if (mode === 'never') assert.equal(meta.alternates?.languages, undefined)
      else assert.equal(meta.alternates?.languages?.[locale], meta.alternates?.canonical)
    }
    assert.equal(make({ path: '/news' }).alternates?.canonical, site.siteUrl + main)
  })
}

test('metadata rejects conflicting copies of the same routing option', () => {
  const routing = createRouting({ locales: ['es', 'fr'], defaultLocale: 'es' })
  assert.throws(() => makeMetadataFactory({ ...site, routing, localePrefix: 'always' }), /localePrefix/)
  assert.throws(() => makeMetadataFactory({ ...site, routing, defaultLocale: 'fr' }), /defaultLocale/)
  assert.throws(() => makeMetadataFactory({ ...site, routing, locales: ['es'] }), /locales/)
  const make = makeMetadataFactory({ ...site, routing, localePrefix: 'as-needed', defaultLocale: 'es', locales: ['es', 'fr'] })
  assert.equal(make({ path: '/a' }).alternates?.canonical, site.siteUrl + '/a')
})

test('switching the home page keeps filters and fragment after the final prefix', () => {
  const routing = createRouting({ locales: ['es', 'fr'], defaultLocale: 'es' })
  assert.equal(addressIn('es', '/', here, routing), '/?page=2#row')
  assert.equal(addressIn('fr', '/', here, routing), '/fr?page=2#row')
  assert.equal(addressIn('es', '//news/', here, routing), '/news/?page=2#row')
})

test('verbose modes agree with plain modes and custom prefixes are never silently ignored', () => {
  const base = createRouting({ locales: ['es', 'fr'], defaultLocale: 'es' })
  const routing = { ...base, localePrefix: { mode: 'as-needed' as const } }
  assert.equal(makeMetadataFactory({ ...site, routing })().alternates?.canonical, site.siteUrl)
  const custom = { ...routing, localePrefix: { mode: 'always' as const, prefixes: { fr: '/france' } } }
  assert.throws(() => makeMetadataFactory({ ...site, routing: custom }), /Custom locale prefixes/)
  assert.throws(() => addressIn('fr', '/', here, custom), /Custom locale prefixes/)
})

test('cookie-only switches reload the exact URL, even when the first segment is a locale', () => {
  const routing = createRouting({ locales: ['es', 'fr'], defaultLocale: 'es', localePrefix: 'never' })
  assert.equal(addressIn('fr', '/es/news', here, routing), null)
})
