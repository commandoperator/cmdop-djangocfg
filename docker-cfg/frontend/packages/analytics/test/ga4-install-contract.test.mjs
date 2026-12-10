import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

const manifest = JSON.parse(
  readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
)
const legacyTransport = readFileSync(
  new URL('../src/transports/ga4.ts', import.meta.url),
  'utf8',
)

test('published Analytics supplies its lazy GA4 module to no-GA4 consumers', () => {
  // The public analytics index re-exports ga4. TypeScript resolves even lazy
  // imports there, so an optional peer breaks unrelated Next.js app typecheck.
  assert.match(manifest.dependencies?.['react-ga4'], /^\^3\./)
  assert.equal(manifest.peerDependencies?.['react-ga4'], undefined)
  assert.equal(manifest.peerDependenciesMeta?.['react-ga4'], undefined)
  assert.equal(manifest.devDependencies?.['react-ga4'], undefined)
})

test('runtime GA4 is still lazy and requires an explicit tracking ID', () => {
  // Keep the module name a static specifier so Next.js can code-split it.
  // The package dependency is installed but never imported without a tag ID.
  assert.doesNotMatch(legacyTransport, /^import .* from ['"]react-ga4['"]/m)
  const initStart = legacyTransport.indexOf('async init()')
  const guard = legacyTransport.indexOf('if (!trackingId) return', initStart)
  const lazyImport = legacyTransport.indexOf("await import('react-ga4')", initStart)
  assert.ok(initStart > 0 && guard > initStart && lazyImport > guard)
})
