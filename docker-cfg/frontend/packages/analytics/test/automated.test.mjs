/** A browser that a program drives is no visitor: nothing leaves it, and what only remembers goes on. */
import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'

import { AnalyticsClient } from '../src/core/client.ts'

const before = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
afterEach(() => { if (before) Object.defineProperty(globalThis, 'navigator', before); else delete globalThis.navigator; delete globalThis.__cfgCountAutomated })

function seen(webdriver, options = {}) {
  Object.defineProperty(globalThis, 'navigator', { value: { webdriver }, configurable: true })
  const got = []
  const transport = (name, local) => ({ name, local, pageview: () => got.push(name), event: () => {} })
  const client = new AnalyticsClient({ transports: [transport('djangocfg'), transport('ga4'), transport('visit', true)], ...options })
  client.trackPageview({ event_name: 'pageview', pathname: '/', props: {} })
  return got
}

test('a person counts everywhere', () => {
  assert.deepEqual(seen(false), ['djangocfg', 'ga4', 'visit'])
  assert.deepEqual(seen(undefined), ['djangocfg', 'ga4', 'visit'])
})
test('a driven browser sends nothing', () => assert.deepEqual(seen(true), ['visit']))
test('unless a test asks for it', () => assert.deepEqual(seen(true, { countAutomated: true }), ['djangocfg', 'ga4', 'visit']))
test('or a walk through the live site does', () => {
  globalThis.__cfgCountAutomated = true
  assert.deepEqual(seen(true), ['djangocfg', 'ga4', 'visit'])
})
