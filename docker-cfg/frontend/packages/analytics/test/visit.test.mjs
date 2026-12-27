import assert from 'node:assert/strict'
import { afterEach, beforeEach, mock, test } from 'node:test'

const KEY = 'djangocfg.visit'
const START = Date.parse('2026-12-27T13:00:00Z')
const MINUTE = 60_000
const DAY = 24 * 60 * MINUTE

let store, visit, denied, loads = 0
const browser = () => {
  denied = false
  store = new Map()
  globalThis.window = {
    location: { hostname: 'example.com', pathname: '/' },
    localStorage: {
      getItem: (key) => { if (denied) throw new Error('denied'); return store.get(key) ?? null },
      setItem: (key, value) => { if (denied) throw new Error('denied'); store.set(key, value) },
      removeItem: (key) => store.delete(key),
    },
  }
  globalThis.document = { title: '' }
}
/** A document of its own, as after a reload or in another tab: the module anew, the storage as it was. */
const open = async (options) => {
  const module = await import(`../src/visit/memory.ts?${++loads}`)
  const transport = module.visitMemory(options)
  transport.init()
  return {
    ...module,
    transport,
    go(path, more = {}) {
      window.location.pathname = path
      document.title = more.title ?? `Title of ${path}`
      transport.pageview({ event_name: 'pageview', pathname: path, referrer: '', ...more })
      mock.timers.tick(1_000)
    },
  }
}

beforeEach(async () => {
  mock.timers.enable({ apis: ['Date', 'setTimeout'], now: START })
  browser()
  visit = await open()
})
afterEach(() => mock.timers.reset())

test('a visit from an ad: the way in, the pages with their titles, the active time', () => {
  visit.go('/villas', { referrer: 'https://www.google.com/search?q=secret', utm_source: 'google', utm_medium: 'cpc', click_id: 'abc', click_id_param: 'gbraid' })
  visit.transport.active(5_000)
  visit.go('/villas/example-house')
  visit.go('/villas/example-house', { props: { search: '?photo=2' } })
  const said = visit.readVisit()
  assert.deepEqual({ ...said.first }, { ...said.last })
  assert.equal(said.first.referrer, 'www.google.com')
  assert.equal(said.first.clickIdKind, 'gbraid')
  assert.deepEqual(said.pages.map(({ path, title, views }) => [path, title, views]), [
    ['/villas', 'Title of /villas', 1],
    ['/villas/example-house', 'Title of /villas/example-house', 2],
  ])
  assert.deepEqual([said.visits, said.pageCount, said.activeSeconds], [1, 3, 5])
  assert.ok(!store.get(KEY).includes('secret'))
})

test('another tab goes on with the same visit; after 30 idle minutes a new one begins and the first way in stays', async () => {
  visit.go('/a', { referrer: 'https://news.example/' })
  const tab = await open()
  tab.go('/b', { referrer: 'https://example.com/a' })
  assert.deepEqual([tab.readVisit().visits, tab.readVisit().pageCount, tab.readVisit().last.referrer], [1, 2, 'news.example'])
  mock.timers.tick(31 * MINUTE)
  const later = await open()
  later.go('/c', { referrer: 'https://example.com/b' })
  const said = later.readVisit()
  assert.deepEqual([said.visits, said.pageCount, said.activeSeconds, said.first.referrer, said.last.referrer, said.last.path], [2, 1, 0, 'news.example', undefined, '/c'])
  assert.equal(said.firstSeenAt, new Date(START).toISOString())
})

test('an ad clicked during a visit is its new way in; a page changed by the app is not', async () => {
  visit.go('/a')
  visit.go('/b', { referrer: 'https://news.example/' })
  assert.equal(visit.readVisit().last.referrer, undefined)
  const landed = await open()
  landed.go('/c', { utm_source: 'google', utm_medium: 'cpc' })
  assert.deepEqual([landed.readVisit().visits, landed.readVisit().last.source, landed.readVisit().first.source], [1, 'google', undefined])
})

test('reading a long page for more than 30 minutes is one visit', () => {
  visit.go('/a')
  for (let i = 0; i < 8; i++) {
    mock.timers.tick(10 * MINUTE)
    visit.transport.active(5_000)
    visit.transport.flush(true)
  }
  visit.go('/b')
  assert.deepEqual([visit.readVisit().visits, visit.readVisit().activeSeconds], [1, 40])
})

test('after 90 days nothing is remembered, and an old way in gives way to the present one', async () => {
  visit.go('/a', { referrer: 'https://news.example/' })
  mock.timers.tick(60 * DAY)
  visit = await open()
  visit.go('/b')
  mock.timers.tick(40 * DAY)
  visit = await open()
  visit.go('/c', { referrer: 'https://other.example/' })
  assert.deepEqual([visit.readVisit().visits, visit.readVisit().first.referrer], [2, 'other.example'])
  mock.timers.tick(91 * DAY)
  visit = await open()
  visit.go('/d')
  assert.deepEqual([visit.readVisit().visits, visit.readVisit().first.path], [1, '/d'])
})

test('an address that opens something is not kept, here nor as the way in', async () => {
  visit = await open({ private: [/^\/shared\//g] })
  for (const path of ['/reset-password/abc', '/en/invite/x1', '/auth/callback', '/shared/one', '/shared/two']) visit.go(path)
  visit.go('/villas')
  const said = visit.readVisit()
  assert.deepEqual([said.pages.map((page) => page.path), said.pageCount, said.first.path], [['/villas'], 1, ''])
  assert.ok(!/abc|x1|shared/.test(store.get(KEY)))
})

test('a long visit keeps its beginning and its end, and stays small', () => {
  for (let i = 0; i < 300; i++) visit.go(`/p${i}`)
  const paths = visit.readVisit().pages.map((page) => page.path)
  assert.deepEqual([paths.length, paths[9], paths[10], paths[49], visit.readVisit().pageCount], [50, '/p9', '/p260', '/p299', 300])
  assert.ok(store.get(KEY).length < 16_000)
})

test('forbidden, full or spoilt storage never breaks a page', async () => {
  denied = true
  visit.go('/a')
  visit.go('/b')
  assert.equal(visit.readVisit().pageCount, 2)
  denied = false
  for (const spoilt of ['{', '7', '{"v":1}', '{"v":9,"pages":[],"begun":[]}']) {
    store.set(KEY, spoilt)
    visit = await open()
    visit.go('/c')
    assert.equal(visit.readVisit().pageCount, 1)
  }
})

test('clear forgets; switched off nothing is said; on the server nothing happens', () => {
  visit.go('/a')
  visit.clearVisit()
  assert.equal(store.has(KEY), false)
  assert.equal(visit.readVisit(), undefined)
  visit.go('/b')
  assert.deepEqual([visit.readVisit().visits, visit.readVisit().pageCount], [1, 1])
  visit.transport.dispose()
  assert.equal(visit.readVisit(), undefined)
  delete globalThis.window
  assert.equal(visit.readVisit(), undefined)
  visit.clearVisit()
})

test('the trail names controls and never what was typed', async () => {
  const { readTrail, trailPage, trailPress, clearTrail } = await import('../src/visit/trail.ts')
  const element = (tag, attributes = {}, text = '', hidden = false) => ({
    tagName: tag.toUpperCase(), textContent: text, getAttribute: (name) => attributes[name] ?? null, hasAttribute: (name) => name in attributes,
    closest(selector) { return selector === '[data-private]' ? (hidden ? this : null) : selector.split(', ').some((one) => one.split('[')[0] === tag) ? this : null },
  })
  trailPage('/contact')
  trailPress(element('button', {}, '  Send \n now '))
  trailPress(element('input', { type: 'email', name: 'email', value: 'avery@example.invalid' }))
  trailPress(element('button', {}, 'Avery Quinn', true))
  trailPress(element('div', {}, 'just text'))
  trailPress(null)
  assert.deepEqual(readTrail().map(({ did, what }) => `${did} ${what}`), ['page /contact', 'press button "Send now"', 'use email "email"', 'press button'])
  for (let i = 0; i < 50; i++) trailPage(`/p${i}`)
  assert.equal(readTrail().length, 20)
  clearTrail()
  assert.deepEqual(readTrail(), [])
})

test('a name in the trail carries no address, number, person of a list or text of a link', async () => {
  const { readTrail, trailPress, clearTrail } = await import('../src/visit/trail.ts')
  globalThis.window = { location: { href: 'https://example.com/en/clients', origin: 'https://example.com' } }
  const element = (tag, attributes, text = '') => ({
    tagName: tag.toUpperCase(), textContent: text,
    getAttribute: (name) => attributes[name] ?? null,
    hasAttribute: (name) => name in attributes,
    closest(selector) { return selector === '[data-private]' ? null : selector.startsWith('input') ? (tag === 'input' ? this : null) : this },
  })
  clearTrail()
  trailPress(element('a', { href: '/en/clients/12?token=abc#x' }, 'Avery Quinn'))
  trailPress(element('a', { href: 'https://other.example.org/x' }, 'Elsewhere'))
  trailPress(element('a', { href: 'mailto:avery@example.invalid' }, 'avery@example.invalid'))
  trailPress(element('a', { href: 'http://[' }, 'Avery'))
  trailPress(element('a', { href: 'billing', role: 'menuitem' }, 'Billing'))
  trailPress(element('div', { role: 'option' }, 'Avery Quinn'))
  trailPress(element('button', { 'aria-label': 'Write to avery@example.invalid' }))
  trailPress(element('button', {}, 'Call +1 (555) 010-99-88 now'))
  trailPress(element('button', {}, 'Page 12 of 40'))
  assert.deepEqual(readTrail().map(({ what }) => what), [
    'a /en/clients/12', 'a other.example.org', 'a mailto:', 'a', 'menuitem /en/billing', 'option',
    'button "Write to [email]"', 'button "Call [number] now"', 'button "Page 12 of 40"',
  ])
  clearTrail()
})
