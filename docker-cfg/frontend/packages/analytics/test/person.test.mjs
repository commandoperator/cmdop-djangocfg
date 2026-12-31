/** The one rule of who is at the page, for our transports and for a tag that a project loads itself. */
import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'

import { AnalyticsClient } from '../src/core/client.ts'
import { whenPerson } from '../src/core/person.ts'

const before = ['navigator', 'window', 'document'].map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)])
afterEach(() => {
  for (const [name, found] of before) { if (found) Object.defineProperty(globalThis, name, found); else delete globalThis[name] }
  delete globalThis.__cfgCountAutomated
})

function page({ screen = { width: 1440, height: 900 }, webdriver = false } = {}) {
  const heard = new Map()
  const add = (type, fn) => heard.set(type, (heard.get(type) ?? new Set()).add(fn))
  const drop = (type, fn) => heard.get(type)?.delete(fn)
  const put = (name, value) => Object.defineProperty(globalThis, name, { value, configurable: true, writable: true })
  put('navigator', { webdriver })
  put('document', { visibilityState: 'visible', addEventListener: add, removeEventListener: drop, referrer: '' })
  put('window', { screen, addEventListener: add, removeEventListener: drop, location: new URL('https://x.test/'), setInterval: () => 0, clearInterval: () => {} })
  return {
    fire: (type, isTrusted = true) => [...(heard.get(type) ?? [])].forEach((fn) => fn({ type, isTrusted, target: null })),
    listening: () => [...heard.values()].reduce((n, set) => n + set.size, 0),
  }
}

const calls = () => { const got = []; return [got, () => got.push(1)] }

test('an ordinary browser: at once', () => {
  page()
  const [got, run] = calls()
  whenPerson(run)
  assert.equal(got.length, 1)
})

test('a square screen: after the first real touch, once, and nothing listens on', () => {
  for (const type of ['pointerdown', 'pointermove', 'keydown', 'touchstart', 'wheel']) {
    const at = page({ screen: { width: 1366, height: 1366 } })
    const [got, run] = calls()
    whenPerson(run)
    at.fire('scroll')
    at.fire(type, false)
    assert.equal(got.length, 0, 'a script scrolls and makes events too')
    at.fire(type)
    at.fire(type)
    assert.equal(got.length, 1, type)
    assert.equal(at.listening(), 0)
  }
})

test('it can be told to stop waiting', () => {
  const at = page({ screen: { width: 1366, height: 1366 } })
  const [got, run] = calls()
  whenPerson(run)()
  at.fire('keydown')
  assert.equal(got.length, 0)
})

test('a driven browser: never, unless the walk asks for it; no browser at all: never', () => {
  page({ webdriver: true })
  const [got, run] = calls()
  whenPerson(run)
  assert.equal(got.length, 0)
  globalThis.__cfgCountAutomated = true
  whenPerson(run)
  assert.equal(got.length, 1)
  delete globalThis.window
  whenPerson(run)
  assert.equal(got.length, 1)
})

test('our own analytics take nobody for a person who only scrolled', async () => {
  const at = page()
  const events = []
  const client = new AnalyticsClient({ transports: [{ name: 'djangocfg', pageview: () => {}, event: (e) => events.push([e.event_name, e.props?.interacted]) }], debug: false })
  await client.init()
  at.fire('scroll')
  at.fire('pointerdown', false)
  assert.deepEqual(events, [])
  at.fire('wheel')
  assert.deepEqual(events.map(([, touched]) => touched), [true])
  client.destroy()
})
