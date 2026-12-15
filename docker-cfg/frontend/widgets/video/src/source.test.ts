import assert from 'node:assert/strict'
import { test } from 'vitest'

import { isHlsUrl, ratioOf } from './source'

test('ratioOf reads a slash, a colon or a number, else 16/9', () => {
  assert.equal(ratioOf('9/16'), 9 / 16)
  assert.equal(ratioOf('16:9'), 16 / 9)
  assert.equal(ratioOf('0.5'), 0.5)
  assert.equal(ratioOf('nonsense'), 16 / 9)
})

test('isHlsUrl sees .m3u8 before a query or fragment', () => {
  assert.equal(isHlsUrl('https://cdn.example.com/a/master.m3u8?token=x'), true)
  assert.equal(isHlsUrl('/clip.mp4'), false)
})
