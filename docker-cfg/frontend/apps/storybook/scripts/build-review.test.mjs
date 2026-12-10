import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const script = fileURLToPath(new URL('./build-review.mjs', import.meta.url))
const appPackage = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
const turbo = JSON.parse(readFileSync(new URL('../../../turbo.json', import.meta.url), 'utf8'))

test('ordinary workspace build has no Storybook static task', () => {
  assert.equal(Object.hasOwn(appPackage.scripts, 'build'), false)
  assert.equal(Object.hasOwn(turbo.tasks, '@djangocfg/storybook#build'), false)
  assert.equal(appPackage.scripts['build:review'], 'node scripts/build-review.mjs')
})

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'storybook-review-test-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  mkdirSync(join(root, 'scripts'))
  copyFileSync(script, join(root, 'scripts/build-review.mjs'))
  const pkg = join(root, 'node_modules/storybook')
  mkdirSync(pkg, { recursive: true })
  writeFileSync(join(pkg, 'package.json'), JSON.stringify({name: 'storybook', version: '0.0.0', bin: './fake.cjs'}))
  writeFileSync(join(pkg, 'fake.cjs'), "require('node:fs').writeFileSync('called.json', JSON.stringify(process.argv.slice(2)))")
  const called = join(root, 'called.json')
  const execute = ref => {
    const env = {...process.env}
    delete env.STORYBOOK_REVIEW_REF
    if (ref !== undefined) env.STORYBOOK_REVIEW_REF = ref
    return spawnSync(process.execPath, [join(root, 'scripts/build-review.mjs')], {cwd: root, env, encoding: 'utf8', timeout: 5000})
  }
  return {called, execute}
}

test('missing or malformed review refuses before invoking any Storybook CLI', t => {
  const {called, execute} = fixture(t)
  for (const value of [undefined, '', ' ', '../other', 'x/../other', 'x//y', 'x/', '/tmp/x', 'x;command', 'x\nnew', 'x\n', 'x\r', 'a'.repeat(161)]) {
    const r = execute(value)
    assert.equal(r.status, 2, r.stderr)
    assert.match(r.stderr, /STORYBOOK_REVIEW_REF_REQUIRED/)
    assert.equal(existsSync(called), false)
  }
})

test('explicit reference invokes only the installed local CLI in the isolated fixture', t => {
  const {called, execute} = fixture(t)
  const r = execute('review/fixture-approved-123')
  assert.equal(r.status, 0, r.stderr)
  assert.match(r.stdout, /STORYBOOK_FROZEN_REVIEW review\/fixture-approved-123/)
  assert.deepEqual(JSON.parse(readFileSync(called, 'utf8')), ['build', '-o', 'storybook-static'])
})
