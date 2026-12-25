// By hand, before a release that touches the Google transports:
//   GA4_ID=G-... node test/ga4-real-tag-hidden.mjs
// Google's REAL script in a real browser, on pages whose address is a secret. Every measurement is answered here: nothing reaches Google.
// A stand-in for the script cannot show this: Google makes events by itself (page changes, scroll, clicks, forms). Take a property with
// enhanced measurement on, the default. Try more than one: the scripts of two properties behave differently at the start.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const id = process.env.GA4_ID
assert.match(id ?? '', /^G-[A-Z0-9]+$/, 'GA4_ID=G-... is needed')
const only = process.argv[2]
const story = createRequire(new URL('../../../apps/storybook/package.json', import.meta.url))
const { chromium } = story('playwright')
const esbuild = createRequire(story.resolve('vite'))('esbuild')
const src = fileURLToPath(new URL('../src', import.meta.url))
const bundle = await esbuild.build({
  stdin: { contents: "export { ga4 } from './transports/ga4'; export { AnalyticsClient } from './core/client'", resolveDir: src, loader: 'ts' },
  bundle: true, write: false, format: 'iife', globalName: 'LAB',
})
const tag = await (await fetch(`https://www.googletagmanager.com/gtag/js?id=${id}`)).text()
for (const on of ['"vtp_historyEvents":true', '"vtp_enableScroll":true', '"vtp_enableForm":true']) assert.ok(tag.includes(on), `this property has ${on} off: take another one`)
const browser = await chromium.launch()
const body = (p) => `<!doctype html><title>Title of ${p}</title><body style="height:5000px"><a id=out href="https://other.test/x">out</a><a id=file href="/quote/secretfile.pdf">file</a><form id=f action="/quote/secretform"><input name=q><button>go</button></form></body>`
async function visit(name, { expected, referer, quick, container, first, rule, steps, sendAfter, delayInit = 0 }) {
  const context = await browser.newContext(); const page = await context.newPage(); const sent = []
  await context.route('**/*', (route) => {
    const url = new URL(route.request().url())
    if (url.hostname === 'example.test') return route.fulfill({ contentType: 'text/html', body: body(url.pathname) })
    if (url.pathname === '/gtag/js') return route.fulfill({ contentType: 'application/javascript', body: tag })
    if (url.pathname.endsWith('/collect')) for (const line of (route.request().postData() || ' ').split('\n')) sent.push(new URLSearchParams(`${url.search}&${line.trim()}`))
    return route.fulfill({ status: 204 })
  })
  if (container) await context.addInitScript(() => { window.google_tag_manager = { 'GTM-ABC': {} } })
  await page.goto('https://example.test' + first, { referer })
  await page.addScriptTag({ content: bundle.outputFiles[0].text })
  await page.evaluate(async ({ id, rule, sendAfter }) => {
    const page = rule === 'map' ? (p) => p.replace(/^\/quote\/.+/, '/quote/detail') : rule === 'null' ? (p) => (p.startsWith('/quote/') ? null : p) : undefined
    const client = new LAB.AnalyticsClient({ transports: [LAB.ga4({ trackingId: id, page, sendAfter, privacy: rule === 'privacy' ? { origin: 'https://example.test', consent: () => true, subscribeConsent: () => () => {}, routes: [{ match: /^\/$/, path: '/' }, { match: /^\/end$/, path: '/end' }, { match: /^\/quote\/[^/]+$/, path: '/quote/detail' }], events: { mine: {} } } : undefined })], debug: false })
    window.client = client
    window.view = () => client.trackPageview({ event_name: 'pageview', pathname: location.pathname, props: { search: location.search } })
    window.view(); await client.init()
  }, { id, rule, sendAfter })
  await page.waitForTimeout(1200)
  for (const step of steps) {
    if (step.go) { await page.evaluate((to) => { history.pushState({}, '', to); document.title = 'Title of ' + to }, step.go); await page.waitForTimeout(60); await page.evaluate(() => window.view()) }
    if (step.scroll) await page.evaluate(() => window.scrollTo(0, 5000))
    if (step.click) await page.evaluate((s) => { const a = document.querySelector(s); a.addEventListener('click', (e) => e.preventDefault(), { once: true }); a.click() }, step.click)
    if (step.form) await page.evaluate(() => { const f = document.querySelector('#f'); f.querySelector('input').focus(); f.querySelector('input').value='a'; f.querySelector('input').dispatchEvent(new Event('change',{bubbles:true})); f.addEventListener('submit', (e) => e.preventDefault()); f.requestSubmit() })
    if (step.event) await page.evaluate((n) => window.client.trackEvent(n, {}), step.event)
    await page.waitForTimeout(900)
  }
  if (!quick) await page.waitForTimeout(5500) // the tag sends in batches; whoever leaves earlier is sent as the page goes
  await page.goto('about:blank').catch(() => {}); await page.waitForTimeout(400)
  await context.close()
  const last = (p, k) => p.getAll(k).pop() ?? ''
  const views = sent.filter((p) => last(p, 'en') === 'page_view').map((p) => new URL(last(p, 'dl')).pathname)
  for (const p of sent) assert.ok(!/secret/i.test(p.toString()), `${name}: ${last(p, 'en')} tells ${[...p].filter(([, v]) => /secret/i.test(v)).map(([k]) => k)}`)
  assert.deepEqual(views, expected, name)
}
const act = [{ scroll: 1 }, { click: '#out' }, { click: '#file' }, { form: 1 }, { event: 'mine' }]
const quote = '/quote/detail'
const cases = {
  'no rule, one view for the first page': { first: '/start?token=secret0&utm_source=mail', steps: [{ go: '/two' }], expected: ['/start', '/two'] },
  'map, left at once': { first: '/quote/secret10', rule: 'map', quick: true, steps: [], expected: [quote] },
  'privacy, left at once': { first: '/quote/secret11', rule: 'privacy', quick: true, steps: [], expected: [quote] },
  'map, the page after it, loaded anew': { first: '/end', referer: 'https://example.test/quote/secret12', rule: 'map', steps: act, expected: ['/end'] },
  'privacy, the page after it, loaded anew': { first: '/end', referer: 'https://example.test/quote/secret13', rule: 'privacy', steps: act, expected: ['/end'] },
  'map, lands on it': { first: '/quote/secret1?utm_source=mail', rule: 'map', steps: act, expected: [quote] },
  'map, goes to it': { first: '/', rule: 'map', steps: [{ go: '/quote/secret2' }, ...act, { go: '/end' }], expected: ['/', quote, '/end'] },
  'null, lands on it': { first: '/quote/secret3', rule: 'null', steps: [...act, { go: '/end' }], expected: ['/end'] },
  'null, goes to it': { first: '/', rule: 'null', steps: [{ go: '/quote/secret4' }, ...act, { go: '/end' }], expected: ['/', '/end'] },
  'map, beside a container': { container: true, first: '/', rule: 'map', steps: [{ go: '/quote/secret5' }, ...act, { go: '/end' }], expected: ['/', quote, '/end'] },
  'privacy, goes to it': { first: '/', rule: 'privacy', steps: [{ go: '/quote/secret6' }, ...act, { go: '/end' }, { go: '/not/listed-secret7' }, { scroll: 1 }], expected: ['/', quote, '/end'] },
  'privacy, lands on it': { first: '/quote/secret8', rule: 'privacy', steps: act, expected: [quote] },
  'privacy, beside a container': { container: true, first: '/', rule: 'privacy', steps: [{ go: '/quote/secret9' }, ...act], expected: ['/', quote] },
}
try {
  await Promise.all(Object.entries(cases).filter(([n]) => !only || n.includes(only)).map(([n, c]) => visit(n, c)))
  console.log('GA4_REAL_TAG_HIDDEN_PASS: no secret address, title or link in any measurement; one view for each page')
} finally { await browser.close() }
