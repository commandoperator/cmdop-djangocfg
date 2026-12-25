import assert from 'node:assert/strict'
import { test } from 'node:test'
import { keepHiddenPathsHere, keepPageChangesOurs } from '../src/transports/ga4-page.ts'

const ORIGIN = 'https://example.test'
const rule = (path) => path.replace(/^\/quote\/.+/, '/quote/detail')
const page = (path) => ({ location: { href: ORIGIN + path, origin: ORIGIN, pathname: new URL(path, ORIGIN).pathname } })
const heard = (w) => [...w.dataLayer].map((item) => item.event)
const own = ['gtm.scrollDepth', 'gtm.linkClick', 'gtm.formInteract', 'gtm.formSubmit', 'gtm.video', 'gtm.somethingNew', 'gtm.historyChange-v2']

test("on a hidden page none of Google's own events gets through, with a Tag Manager container too", () => {
  for (const container of [{}, { google_tag_manager: { 'GTM-ABC': {} } }]) {
    const w = { ...page('/quote/secret'), ...container }
    keepPageChangesOurs(w, { page: rule })
    for (const event of ['gtm.js', 'gtm.dom', 'gtm.load', ...own, 'mine']) w.dataLayer.push({ event })
    assert.deepEqual(heard(w), ['gtm.js', 'gtm.dom', 'gtm.load', 'mine'])
  }
})

test('on another page they do, but for one that names a hidden address of this site', () => {
  const w = page('/pricing')
  keepPageChangesOurs(w, { page: rule })
  w.dataLayer.push({ event: 'gtm.scrollDepth' }, { event: 'gtm.linkClick', 'gtm.elementUrl': `${ORIGIN}/quote/secret` }, { event: 'gtm.linkClick', 'gtm.elementUrl': 'https://other.test/quote/x' })
  assert.deepEqual(heard(w), ['gtm.scrollDepth', 'gtm.linkClick'])
  Object.assign(w, page('/quote/secret')) // the page has changed, and nobody has told us yet
  w.dataLayer.push({ event: 'gtm.scrollDepth' })
  assert.equal(heard(w).length, 2)
})

test('a mode that sends only what the site names lets none through anywhere', () => {
  const w = { ...page('/pricing'), google_tag_manager: { 'GTM-ABC': {} } }
  keepPageChangesOurs(w, { only: true })
  for (const event of [...own, 'mine']) w.dataLayer.push({ event })
  assert.deepEqual(heard(w), ['mine'])
})

test('the last door: a measurement that names a hidden address stays here, everything else goes', async () => {
  const gone = []
  const navigator = { sendBeacon: (url) => { gone.push(url); return true } }
  const w = { ...page('/quote/secret'), navigator, fetch: async (url) => { gone.push(url); return new Response('ok') } }
  keepHiddenPathsHere(w, rule)
  keepHiddenPathsHere(w, rule)
  const collect = 'https://region1.google-analytics.com/g/collect?v=2&en=page_view&dl='
  await w.fetch(collect + encodeURIComponent(`${ORIGIN}/quote/secret`))
  navigator.sendBeacon(collect, `en=scroll&dl=${encodeURIComponent(`${ORIGIN}/quote/secret`)}`)
  Object.assign(w, page('/pricing')) // the last page's events may go out later
  navigator.sendBeacon(collect + encodeURIComponent(`${ORIGIN}/quote/secret`))
  assert.deepEqual(gone, [])
  const fine = [collect + encodeURIComponent(`${ORIGIN}/quote/detail`), '/api/quote/secret']
  for (const url of fine) await w.fetch(url)
  assert.deepEqual(gone, fine)
})
