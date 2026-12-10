// Frozen interactive reviews are an explicit exception to the live workbench.
// This reference records a review decision; it does not authenticate an operator.
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const review = process.env.STORYBOOK_REVIEW_REF ?? ''
if (review !== review.trim() || !/^[A-Za-z0-9][A-Za-z0-9._/-]{0,159}$/.test(review) ||
    review.split('/').some(part => !part || part === '.' || part === '..')) {
  console.error('STORYBOOK_REVIEW_REF_REQUIRED: use the existing owner-approved frozen interactive review reference; ordinary review uses HMR')
  process.exit(2)
}

const app = fileURLToPath(new URL('../', import.meta.url))
const require = createRequire(import.meta.url)
const manifest = require.resolve('storybook/package.json')
const pkg = JSON.parse(readFileSync(manifest, 'utf8'))
const bin = typeof pkg.bin === 'string' ? pkg.bin : pkg.bin?.storybook
if (typeof bin !== 'string' || !bin) {
  console.error('Installed Storybook executable is unavailable')
  process.exit(2)
}
console.log('STORYBOOK_FROZEN_REVIEW', review)
const result = spawnSync(process.execPath, [resolve(dirname(manifest), bin), 'build', '-o', 'storybook-static'], {
  cwd: app,
  stdio: 'inherit',
})
process.exit(result.status ?? 1)
