import assert from 'node:assert/strict'
import { test } from 'node:test'
import { consentGa4 } from '../src/transports/ga4-privacy.ts'
import { AnalyticsClient } from '../src/core/client.ts'

const id = 'G-TEST123'
const origin = 'https://example.test'
const events = {
  sample_copy: { format: ['json', 'curl'], user_id: ['blocked'], count: [1, 2] },
  login: {},
  page_view: {},
}
function setup({ consent = false, host = origin, path = '/catalog/private-id', dnt = '0', gpc = false, existingTag = false } = {}) {
  let choice = consent
  const listeners = new Set()
  const scripts = []
  const location = { origin: host, pathname: path, search: '?token=private&email=reader@example.test' }
  const window = { location, navigator: { doNotTrack: dnt, globalPrivacyControl: gpc } }
  if (existingTag) window.gtag = () => { throw Error('never touch existing tracker') }
  globalThis.window = window
  globalThis.document = {
    querySelector: () => null,
    createElement: () => ({}),
    head: { appendChild: (s) => { scripts.push(s) } },
  }
  const policy = {
    origin, consent: () => choice,
    subscribeConsent(listener) { listeners.add(listener); return () => listeners.delete(listener) },
    routes: [{ match: /^\/$/, path: '/' }, { match: /^\/catalog\/[^/]+$/, path: '/catalog/detail' }],
    events,
  }
  const transport = () => consentGa4(id, policy)
  const commands = () => (window.dataLayer ?? []).map((a) => Array.from(a))
  const measurements = () => commands().filter((a) => a[0] === 'event')
  const ctx = {
    window, policy, scripts, listeners, transport, commands, measurements,
    choose(value) { choice = value; for (const listener of [...listeners]) listener() },
    page(pathname) { location.pathname = pathname; return { event_name: 'pageview', pathname, props: { search: location.search }, referrer: 'https://private.test/?token=secret', page_title: 'private user' } },
    event(event_name, props) { return { event_name, pathname: location.pathname, props } },
    load() { scripts[0].onload() },
  }
  return ctx
}

test('unknown/denied consent loads no tag, sends no queue or identity', () => {
  const c = setup()
  const t = c.transport(); t.init()
  t.pageview(c.page('/catalog/private-id')); t.event(c.event('login')); t.identify('account-1')
  assert.equal(c.scripts.length, 0)
  assert.equal(c.window.dataLayer, undefined)
  t.dispose()
  assert.equal(c.listeners.size, 0)
})
test('preview, unknown route, DNT, GPC, and existing tag fail closed', () => {
  for (const options of [
    {host: 'https://new.example.test'}, {path: '/auth/token/secret'}, {dnt: '1'},
    {gpc: true}, {existingTag: true},
  ]) {
    const c = setup({...options, consent: true})
    const t = c.transport(); t.init(); t.event(c.event('login'))
    assert.equal(c.scripts.length, 0)
    assert.equal(c.window.dataLayer, undefined)
    t.dispose()
  }
})
test('affirmative grant loads once, denied defaults precede script; config and pageview are safe and manual', () => {
  const c = setup()
  const t = c.transport(); t.init()
  c.choose(true)
  // A gtag dataLayer command is an Arguments object, not a rest array.
  assert.equal(Object.prototype.toString.call(c.window.dataLayer[0]), '[object Arguments]')
  assert.equal(c.scripts.length, 1)
  assert.equal(c.scripts[0].referrerPolicy, 'no-referrer')
  assert.equal(c.scripts[0].src, 'https://www.googletagmanager.com/gtag/js?id=G-TEST123')
  assert.deepEqual(c.commands()[0], ['consent','default',{analytics_storage:'denied',ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied'}])
  assert.equal(c.measurements().length, 0)
  c.load()
  const config = c.commands().find(x=>x[0]==='config')
  assert.equal(config[2].send_page_view, false)
  assert.equal(config[2].allow_google_signals, false)
  assert.equal(config[2].allow_ad_personalization_signals, false)
  assert.equal(config[2].user_id, null)
  assert.deepEqual(c.measurements(), [['event','page_view',{page_location:origin+'/catalog/detail',page_referrer:'',page_title:'/catalog/detail',send_to:id}]])
  t.pageview(c.page('/catalog/private-id'))
  assert.equal(c.measurements().length,1)
  t.pageview(c.page('/catalog/another-id'))
  assert.equal(c.measurements().length,2)
  assert.equal(c.scripts.length,1)
  t.dispose()
})
test('only enumerated events and dimensions leave the transport; no URL, ID or secret leakage', () => {
  const c = setup({consent:true})
  const t=c.transport(); t.init(); c.load()
  t.identify('private-account-id')
  t.event(c.event('sample_copy',{format:'json',count:2,user_id:'blocked',email:'reader@example.test',token:'secret',page_location:'https://private.test/'}))
  t.event(c.event('sample_copy',{format:'arbitrary text'}))
  t.event(c.event('sample_copy',{format:'json',count:Infinity}))
  t.event(c.event('unlisted'))
  t.event(c.event('page_view'))
  assert.equal(c.measurements().length,2)
  assert.deepEqual(c.measurements().at(-1),['event','sample_copy',{format:'json',count:2,page_location:origin+'/catalog/detail',page_referrer:'',page_title:'/catalog/detail',send_to:id}])
  const serialized=JSON.stringify(c.commands())
  for(const value of ['private-account-id','reader@example.test','private-id','secret','blocked','arbitrary text']) assert.ok(!serialized.includes(value),value)
  t.dispose()
})
test('withdrawal during script load does not configure or replay anything', () => {
  const c=setup({consent:true})
  const t=c.transport();t.init();c.choose(false);c.load()
  assert.equal(c.window['ga-disable-'+id],true)
  assert.equal(c.commands().filter(a=>a[0]==='config').length,0)
  assert.equal(c.measurements().length,0)
  c.choose(true)
  assert.equal(c.commands().filter(a=>a[0]==='config').length,1)
  assert.equal(c.measurements().length,1)
  t.dispose()
})
test('withdraw, navigate private and opt in again; no duplicate remount or competing owner', () => {
  const c=setup({consent:true})
  const t=c.transport();t.init();c.load()
  c.choose(false);t.event(c.event('login'))
  assert.equal(c.window['ga-disable-'+id],true)
  assert.equal(c.measurements().length,1)
  c.choose(true)
  assert.equal(c.measurements().length,2)
  t.pageview(c.page('/auth/token/secret'));t.event(c.event('login'))
  assert.equal(c.window['ga-disable-'+id],true)
  assert.equal(c.measurements().length,2)
  t.pageview(c.page('/catalog/new-id'))
  assert.equal(c.measurements().length,3)
  const competitor=c.transport();competitor.init();competitor.event(c.event('login'));competitor.dispose()
  assert.equal(c.measurements().length,3)
  t.dispose()
  const remount=c.transport();remount.init()
  assert.equal(c.scripts.length,1)
  assert.equal(c.commands().filter(a=>a[0]==='config').length,1)
  assert.equal(c.measurements().length,3)
  remount.event(c.event('login'))
  assert.equal(c.measurements().length,4)
  remount.dispose()
  assert.equal(c.listeners.size,0)
})
test('failed script and unreadable consent never dispatch a measurement', () => {
  const c=setup({consent:true});const t=c.transport();t.init()
  c.scripts[0].onerror()
  t.event(c.event('login'))
  assert.equal(c.measurements().length,0)
  assert.equal(c.window['ga-disable-'+id],true)
  t.dispose()
  const d=setup({consent:true});d.policy.consent=()=>{throw Error('no storage')}
  const u=d.transport();u.init();u.event(d.event('login'))
  assert.equal(d.scripts.length,0)
  u.dispose()
})
test('destroy during asynchronous core init does not mount a stale destination', async () => {
  setup()
  let release
  let initialized = 0
  let disposed = 0
  const client = new AnalyticsClient({transports:[
    {name:'first',init:()=>new Promise(r=>{release=r}),pageview(){},event(){}},
    {name:'second',init(){initialized++},dispose(){disposed++},pageview(){},event(){}},
  ]})
  const pending=client.init()
  client.destroy()
  release()
  await pending
  assert.equal(initialized,0)
  assert.equal(disposed,1)
})
