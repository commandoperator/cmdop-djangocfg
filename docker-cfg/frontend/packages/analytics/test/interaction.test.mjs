import assert from 'node:assert/strict'
import { test } from 'node:test'
import { AnalyticsClient } from '../src/core/client.ts'

test('a transport hears once that a person used the page: not from a script, not from scrolling', async () => {
  const handlers = {}
  const target = { addEventListener: (type, handler) => { handlers[type] = handler }, removeEventListener: () => {} }
  const before = { window: globalThis.window, document: globalThis.document }
  Object.assign(globalThis, {
    window: { ...target, location: { pathname: '/' }, setInterval: () => 1, clearInterval: () => {} },
    document: { ...target, visibilityState: 'visible' },
  })
  try {
    let heard = 0
    const client = new AnalyticsClient({ transports: [{ name: 'x', pageview() {}, event() {}, interacted: () => { heard += 1 } }] })
    await client.init()
    handlers.scroll({ type: 'scroll', isTrusted: true })
    handlers.pointermove({ type: 'pointermove', isTrusted: false })
    assert.equal(heard, 0)
    handlers.pointermove({ type: 'pointermove', isTrusted: true })
    handlers.keydown({ type: 'keydown', isTrusted: true })
    assert.equal(heard, 1)
    client.destroy()
  } finally { Object.assign(globalThis, before) }
})
