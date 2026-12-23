import assert from 'node:assert/strict'
import { test } from 'node:test'
import { keepPageChangesOurs, publicUrl } from '../src/transports/ga4-page.ts'

test('only campaign and click ids of a query leave the site', () => {
  assert.equal(
    publicUrl('https://example.test/find?q=red+shoes&utm_source=mail&email=a@example.test&gclid=x1&token=t&utm_term=a%20b#part'),
    'https://example.test/find?utm_source=mail&gclid=x1&utm_term=a+b',
  )
  assert.equal(publicUrl('https://example.test/a?page=2'), 'https://example.test/a')
  assert.equal(publicUrl(''), '')
  assert.equal(publicUrl('not an address'), '')
})

const change = { event: 'gtm.historyChange-v2', 'gtm.newUrl': 'https://example.test/two?email=a' }

/** As Google's tag does when it starts: keep the old `push`, put a new one that calls it. */
function tagStarts(queue, heard) {
  const before = queue.push
  queue.push = (...items) => { heard.push(...items); return before.apply(queue, items) }
}

test("Google's notice of a page change reaches neither the tag nor the queue; everything else does", () => {
  const w = {}
  keepPageChangesOurs(w)
  keepPageChangesOurs(w) // a second transport on the page
  const heard = []
  w.dataLayer.push('early')
  tagStarts(w.dataLayer, heard)
  tagStarts(w.dataLayer, heard)
  const click = { event: 'gtm.linkClick' }
  assert.equal(w.dataLayer.push(change), 1)
  w.dataLayer.push(click, change)
  assert.deepEqual(heard, [click, click])
  assert.deepEqual([...w.dataLayer], ['early', click])
})

test('a page with a Tag Manager container keeps its own triggers', () => {
  const w = { dataLayer: [], google_tag_manager: { 'GTM-ABC': {} } }
  keepPageChangesOurs(w)
  w.dataLayer.push(change)
  assert.deepEqual([...w.dataLayer], [change])
})

test('a queue nobody may change is left alone', () => {
  const w = { dataLayer: Object.freeze([]) }
  assert.doesNotThrow(() => keepPageChangesOurs(w))
})
