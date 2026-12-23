// By hand, after an update of the transport or when page views look doubled:
//   GA4_ID=G-... node test/ga4-real-tag.mjs
// Loads Google's real tag of that property into a local page and answers every measurement here: nothing reaches Google.
// Take a property whose enhanced measurement counts page changes (the default); the trial turns that off by itself for the second half.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const id = process.env.GA4_ID
assert.match(id ?? '', /^G-[A-Z0-9]+$/, 'GA4_ID=G-... is needed')
const story = createRequire(new URL('../../../apps/storybook/package.json', import.meta.url))
const { chromium } = story('playwright')
const esbuild = createRequire(story.resolve('vite'))('esbuild')
const src = fileURLToPath(new URL('../src', import.meta.url))
const bundle = await esbuild.build({
  stdin: { contents: "export { ga4 } from './transports/ga4'; export { AnalyticsClient } from './core/client'", resolveDir: src, loader: 'ts' },
  bundle: true, write: false, format: 'iife', globalName: 'LAB',
})
const tag = await (await fetch(`https://www.googletagmanager.com/gtag/js?id=${id}`)).text()
assert.ok(tag.includes('"vtp_historyEvents":true'), 'this property does not count page changes by itself: take another one')
const browser = await chromium.launch()

/** A visit of five pages; returns what the tag wanted to send. */
async function visit({ setting, viewFirst }) {
  const page = await browser.newPage()
  const sent = []
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url())
    if (url.hostname === 'example.test') return route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>T</title>' })
    if (url.pathname === '/gtag/js') return route.fulfill({ contentType: 'application/javascript', body: setting ? tag : tag.replaceAll('istoryEvents":true', 'istoryEvents":false') })
    if (url.pathname.endsWith('/collect')) {
      for (const line of (route.request().postData() || ' ').split('\n')) sent.push(new URLSearchParams(`${url.search}&${line.trim()}`))
    }
    return route.fulfill({ status: 204 })
  })
  await page.goto('https://example.test/start?token=secret&utm_source=mail')
  await page.addScriptTag({ content: bundle.outputFiles[0].text })
  await page.evaluate(async ({ id, viewFirst }) => {
    const client = new LAB.AnalyticsClient({ transports: [LAB.ga4({ trackingId: id })], debug: false })
    window.view = () => client.trackPageview({ event_name: 'pageview', pathname: location.pathname, props: { search: location.search } })
    if (viewFirst) window.view()
    await client.init()
    if (!viewFirst) window.view()
  }, { id, viewFirst })
  await page.waitForTimeout(1500)
  for (const go of ["history.pushState({}, '', '/two?email=secret@example.test')", "history.pushState({}, '', '/three')", "history.replaceState({}, '', '/four?q=secret')", 'history.back()']) {
    await page.evaluate(go)
    await page.waitForTimeout(150)
    await page.evaluate(() => window.view())
    await page.waitForTimeout(1500)
  }
  await page.waitForTimeout(5500) // the tag sends in batches
  await page.close()
  return sent
}

const last = (params, key) => params.getAll(key).pop() ?? ''
try {
  const cases = [true, false].flatMap((setting) => [true, false].map((viewFirst) => ({ setting, viewFirst })))
  const visits = await Promise.all(cases.map(visit))
  visits.forEach((sent, n) => {
    const views = sent.filter((params) => last(params, 'en') === 'page_view').map((params) => last(params, 'dl'))
    const origin = 'https://example.test'
    assert.deepEqual(views, [`${origin}/start?utm_source=mail`, `${origin}/two`, `${origin}/three`, `${origin}/four`, `${origin}/two`], JSON.stringify(cases[n]))
    for (const params of sent) for (const key of ['dl', 'dr', 'dp', 'ep.page_path']) assert.ok(!last(params, key).includes('secret'), `${last(params, 'en')} ${key}`)
  })
  console.log('GA4_REAL_TAG_PASS: five pages, five page views, no private query; with the setting on and off, the first view before and after init')
} finally { await browser.close() }
