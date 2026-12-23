// Run in the existing framework browser-test image with --network none.
// Every request is fulfilled or refused locally; no Google receiver is used.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const storyRequire = createRequire(new URL('../../../apps/storybook/package.json', import.meta.url))
const { chromium } = storyRequire('playwright')
const ts = require('typescript')
const read = (name) => readFileSync(new URL(`../src/transports/${name}.ts`, import.meta.url), 'utf8')
const source = read('ga4-page') + read('ga4-privacy').replace(/^import \{ keepPageChangesOurs \}.*$/m, '')
const js = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText
const browser = await chromium.launch({headless:true,args:['--no-sandbox']})
try {
  const page = await browser.newPage()
  const requests = []
  const errors = []
  page.on('pageerror', e => errors.push(String(e)))
  await page.route('**/*', async route => {
    const url = new URL(route.request().url())
    if (url.hostname === 'example.test' && route.request().isNavigationRequest()) {
      return route.fulfill({status:200,contentType:'text/html',body:'<!doctype html><html><head><title>Private title</title></head><body>Local fixture</body></html>'})
    }
    if (url.origin === 'https://www.googletagmanager.com' && url.pathname === '/gtag/js') {
      requests.push({url: url.origin + url.pathname, referrer:route.request().headers().referer ?? null})
      return route.fulfill({status:200,contentType:'application/javascript',body:'window.fixtureTagLoaded=true;'})
    }
    requests.push({unexpected: url.origin + url.pathname})
    return route.abort()
  })
  await page.goto('https://example.test/catalog/example-private-id?token=fixture-secret')
  await page.addScriptTag({type:'module',content:js+'\nwindow.fixtureGa4=consentGa4;'})
  await page.waitForFunction(()=>typeof window.fixtureGa4 === 'function')
  await page.evaluate(()=>{
    let allowed=false
    let listener
    const t=window.fixtureGa4('G-TEST123',{
      origin:'https://example.test',consent:()=>allowed,
      subscribeConsent(fn){listener=fn;return()=>{listener=undefined}},
      routes:[{match:/^\/catalog\/[^/]+$/,path:'/catalog/detail'}],
      events:{sample_copy:{format:['json']}},
    })
    window.fixtureTransport=t
    window.chooseConsent=(v)=>{allowed=v;listener?.()}
    window.sendPage=()=>t.pageview({event_name:'pageview',pathname:location.pathname,props:{search:location.search}})
    t.init()
    window.sendPage()
  })
  assert.deepEqual(requests,[])
  assert.equal(await page.evaluate(()=>window.dataLayer),undefined)
  await page.evaluate(()=>window.chooseConsent(true))
  await page.waitForFunction(()=>window.fixtureTagLoaded && window.dataLayer.some(x=>x[0]==='event'&&x[1]==='page_view'))
  await page.evaluate(()=>{
    window.sendPage()
    window.fixtureTransport.identify('fixture-account')
    window.fixtureTransport.event({event_name:'sample_copy',pathname:location.pathname,props:{format:'json',email:'fixture@example.test'}})
    window.chooseConsent(false)
    window.fixtureTransport.event({event_name:'sample_copy',pathname:location.pathname,props:{format:'json'}})
    history.pushState({},'', '/auth/fixture-secret')
    window.chooseConsent(true)
    window.sendPage()
  })
  const commands=await page.evaluate(()=>window.dataLayer.map(x=>Array.from(x)))
  const measurements=commands.filter(x=>x[0]==='event')
  assert.equal(measurements.length,2)
  assert.deepEqual(measurements.map(x=>x[1]),['page_view','sample_copy'])
  assert.equal(commands.find(x=>x[0]==='config')[2].send_page_view,false)
  assert.equal(await page.evaluate(()=>window['ga-disable-G-TEST123']),true)
  for(const value of ['fixture-secret','fixture-account','fixture@example.test','example-private-id','Private title']) assert.ok(!JSON.stringify(commands).includes(value),value)
  assert.deepEqual(requests,[{url:'https://www.googletagmanager.com/gtag/js',referrer:null}])
  assert.deepEqual(errors,[])
  await page.evaluate(()=>window.fixtureTransport.dispose())
  console.log('GA4_BROWSER_CONTRACT_PASS: one intercepted tag request; no referrer; 1 pageview and 1 allowed event; denial, projection and withdrawal verified')
} finally { await browser.close() }
