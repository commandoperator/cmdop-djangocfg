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
async function visit(first, page, referrer = '', sendAfter, visibleSeconds, screen) {
  const scripts = []
  const document = { visibilityState: 'visible', referrer, title: '', createElement: () => ({}), head: { appendChild: (s) => scripts.push(s) }, body: { appendChild: (s) => scripts.push(s) } }
  const window = { document, dataLayer: undefined, screen }
  const go = (path) => {
    const url = new URL(path, ORIGIN)
    window.location = { href: url.href, origin: url.origin, pathname: url.pathname, search: url.search }
    return { event_name: 'pageview', pathname: url.pathname, props: { search: url.search } }
  }
  const before = { window: globalThis.window, document: globalThis.document }
  Object.assign(globalThis, { window, document })
  const start = go(first)
  const transport = ga4({ trackingId: 'G-TEST', page, sendAfter, visibleSeconds })
  await transport.init()
  transport.pageview(start)
  return {
    document, transport, scripts, go: (path) => transport.pageview(go(path)),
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

const settle = () => new Promise((resolve) => setTimeout(resolve, 250)) // long enough for the first import of the module

test('with sendAfter nothing reaches Google, not even its tag, until the page is used; then all of it, in order', async () => {
  const v = await visit('/a?utm_source=mail', undefined, 'https://search.test/', 'interaction')
  try {
    v.transport.identify('7')
    v.transport.event({ event_name: 'opened', pathname: '/a', props: {} })
    v.go('/b')
    await settle()
    assert.equal(v.told(), '[]') // the tag would have put itself in here; react-ga4 adds its script once per process
    v.transport.interacted()
    v.transport.interacted()
    await settle()
    assert.deepEqual(v.views(), ['/a', '/b'])
    const told = v.told()
    assert.ok(told.indexOf('"page_path":"/a"') < told.indexOf('"opened"') && told.indexOf('"opened"') < told.indexOf('"page_path":"/b"'))
    assert.match(told, /"page_location":"https:\/\/example\.test\/a\?utm_source=mail","page_referrer":"https:\/\/search\.test\/"/)
    v.transport.event({ event_name: 'later', pathname: '/b', props: {} })
    assert.match(v.told(), /later/)
  } finally { v.done() }
})

test('a sign-in is a person even where the page saw no input', async () => {
  const v = await visit('/login', undefined, '', 'interaction')
  try {
    v.transport.event({ event_name: 'sign_up', pathname: '/login', props: {} })
    await settle()
    assert.deepEqual(v.views(), ['/login'])
    assert.match(v.told(), /sign_up/)
  } finally { v.done() }
})

test('what comes while the tag loads is not lost, and a second start counts nothing twice', async () => {
  const v = await visit('/a', undefined, '')
  try {
    await v.transport.init()
    assert.deepEqual(v.views(), ['/a'])
  } finally { v.done() }
  const early = ga4({ trackingId: 'G-TEST' })
  const w = await visit('/x', undefined, '')
  try {
    const loading = early.init()
    early.event({ event_name: 'early', pathname: '/x', props: {} })
    await loading
    assert.match(w.told(), /early/)
  } finally { w.done() }
})

test('reading counts as a person after so many seconds in sight, and only those', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] })
  const w = await visit('/a', undefined, '', 'interaction', 3)
  try {
    w.document.visibilityState = 'hidden'
    t.mock.timers.tick(10_000)
    w.document.visibilityState = 'visible'
    t.mock.timers.tick(2_000)
    await settle()
    assert.equal(w.told(), '[]')
    t.mock.timers.tick(1_000)
    await settle()
    assert.deepEqual(w.views(), ['/a'])
  } finally { w.done() }
})

test('a square screen: Google hears nothing, not even after a while, until a person touches the page', async () => {
  for (const sendAfter of [undefined, 'interaction']) {
    const v = await visit('/pricing', undefined, '', sendAfter, 1, { width: 1366, height: 1366 })
    try {
      v.go('/orders/b')
      await new Promise((resolve) => setTimeout(resolve, 1300))
      assert.equal(v.scripts.length, 0, 'the tag is not loaded')
      assert.deepEqual(v.views(), [])
      v.transport.interacted()
      await settle()
      assert.deepEqual(v.views(), ['/pricing', '/orders/b'], 'a person with such a monitor is counted whole')
    } finally { v.transport.dispose(); v.done() }
  }
})

test('every other screen, and none at all, is told at once', async () => {
  for (const screen of [{ width: 1366, height: 768 }, { width: 390, height: 844 }, { width: 0, height: 0 }, undefined]) {
    const v = await visit('/pricing', undefined, '', undefined, undefined, screen)
    try { assert.deepEqual(v.views(), ['/pricing'], JSON.stringify(screen)) } finally { v.done() }
  }
})
