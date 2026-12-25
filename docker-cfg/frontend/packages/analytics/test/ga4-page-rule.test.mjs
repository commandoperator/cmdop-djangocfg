import assert from 'node:assert/strict'
import { test } from 'node:test'
import { toldAddress, toldReferrer } from '../src/transports/ga4-page.ts'
import { ga4 } from '../src/transports/ga4.ts'

const ORIGIN = 'https://example.test'
const rule = (path) => (path.startsWith('/share/') ? null : path.replace(/^\/orders\/[^/]+$/, '/orders/detail'))

test('Google knows a page by the rule, with the campaign, and never by its own path when the rule fails', () => {
  assert.equal(toldAddress(`${ORIGIN}/orders/8f3a?utm_source=mail&token=t`, rule), `${ORIGIN}/orders/detail?utm_source=mail`)
  assert.equal(toldAddress(`${ORIGIN}/pricing`, rule), `${ORIGIN}/pricing`)
  assert.equal(toldAddress(`${ORIGIN}/orders/8f3a`), `${ORIGIN}/orders/8f3a`)
  assert.equal(toldAddress(`${ORIGIN}/share/8f3a`, rule), '')
  for (const bad of [() => { throw new Error('x') }, () => undefined, () => 'orders', () => '//elsewhere.test/a', () => '/\\elsewhere.test/a']) {
    assert.equal(toldAddress(`${ORIGIN}/orders/8f3a`, bad), '')
  }
})

test('another site as the referrer stays, a page of this one goes through the rule', () => {
  assert.equal(toldReferrer('https://search.test/find?q=a', ORIGIN, rule), 'https://search.test/find')
  assert.equal(toldReferrer(`${ORIGIN}/orders/8f3a`, ORIGIN, rule), `${ORIGIN}/orders/detail`)
  assert.equal(toldReferrer(`${ORIGIN}/share/8f3a`, ORIGIN, rule), '')
  assert.equal(toldReferrer('', ORIGIN, rule), '')
})

/** The transport with Google's own loader script never fetched: what it would be told stands in the data layer. */
async function visit(first, page, referrer = '') {
  const scripts = []
  const document = { referrer, title: '', createElement: () => ({}), head: { appendChild: (s) => scripts.push(s) }, body: { appendChild: (s) => scripts.push(s) } }
  const window = { document, dataLayer: undefined }
  const go = (path) => {
    const url = new URL(path, ORIGIN)
    window.location = { href: url.href, origin: url.origin, pathname: url.pathname, search: url.search }
    return { event_name: 'pageview', pathname: url.pathname, props: { search: url.search } }
  }
  const before = { window: globalThis.window, document: globalThis.document }
  Object.assign(globalThis, { window, document })
  const start = go(first)
  const transport = ga4({ trackingId: 'G-TEST', page })
  await transport.init()
  transport.pageview(start)
  return {
    transport, scripts, go: (path) => transport.pageview(go(path)),
    told: () => JSON.stringify([...(window.dataLayer ?? [])].map((item) => Array.from(item))),
    views: () => [...(window.dataLayer ?? [])].map((item) => Array.from(item)).filter((item) => item[0] === 'event' && item[1] === 'page_view').map((item) => item[2].page_path),
    done: () => Object.assign(globalThis, before),
  }
}

test('a page that Google is not told about leaves no trace there, also as the first one', async () => {
  const v = await visit('/share/secret1', rule, `${ORIGIN}/share/secret0`)
  try {
    v.transport.event({ event_name: 'opened', pathname: '/share/secret1', props: {} })
    assert.equal(v.scripts.length, 0, 'the tag is not even loaded')
    v.go('/orders/secret2?utm_source=mail')
    v.transport.event({ event_name: 'ordered', pathname: '/orders/secret2', props: {} })
    v.go('/share/secret3')
    v.transport.event({ event_name: 'copied', pathname: '/share/secret3', props: {} })
    v.go('/pricing')
    assert.deepEqual(v.views(), ['/orders/detail', '/pricing'])
    assert.doesNotMatch(v.told(), /secret|opened|copied/)
    assert.match(v.told(), /ordered/)
    assert.equal(v.scripts.length, 1)
  } finally { v.done() }
})

test('without a rule nothing changes: each page once, by its path', async () => {
  const v = await visit('/orders/a', undefined)
  try {
    v.go('/orders/b')
    assert.deepEqual(v.views(), ['/orders/a', '/orders/b'])
  } finally { v.done() }
})
