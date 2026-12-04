import assert from 'node:assert/strict'
import test from 'node:test'
import { BeaconTransport } from '../src/core/transport.ts'

test('credentials are resolved at flush; restricted modes bypass sendBeacon even on unload', async () => {
  const originalFetch = globalThis.fetch
  const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
  const fetches = []
  let beacons = 0
  globalThis.fetch = async (_url, init) => { fetches.push(init); return new Response(null, { status: 202 }) }
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { sendBeacon() { beacons++; return true } } })
  try {
    let mode = 'include'
    const sender = new BeaconTransport({ url: '/collect', serialize: JSON.stringify, getRequestCredentials: () => mode })
    for (mode of ['omit', 'same-origin']) {
      sender.push({ name: 'test' })
      sender.flush(true)
    }
    assert.equal(beacons, 0)
    assert.deepEqual(fetches.map(i => [i.credentials, i.keepalive, i.headers['Content-Type']]), [
      ['omit', true, 'text/plain'], ['same-origin', true, 'text/plain'],
    ])
    const legacy = new BeaconTransport({ url: '/collect', serialize: JSON.stringify })
    legacy.push({ name: 'test' })
    legacy.flush(true)
    assert.equal(beacons, 1)
  } finally {
    globalThis.fetch = originalFetch
    if (originalNavigator) Object.defineProperty(globalThis, 'navigator', originalNavigator)
    else Reflect.deleteProperty(globalThis, 'navigator')
  }
})
