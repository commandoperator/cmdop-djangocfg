import assert from 'node:assert/strict'
import { test } from 'vitest'

import { holdOrTap, nextStep, segmentFill, swipedDown } from './storiesModel'

test('nextStep moves within the set, closes after the last unless it loops', () => {
  assert.equal(nextStep(0, 3, 'next', false), 1)
  assert.equal(nextStep(2, 3, 'next', false), 'close')
  assert.equal(nextStep(2, 3, 'next', true), 0)
  assert.equal(nextStep(0, 3, 'previous', false), 0)
  assert.equal(nextStep(0, 3, 'previous', true), 2)
  assert.equal(nextStep(0, 0, 'next', false), 'close')
})

test('a long press is a hold, a short one a tap', () => {
  assert.equal(holdOrTap(100), 'tap')
  assert.equal(holdOrTap(300), 'hold')
})

test('a swipe down closes only when it is mostly vertical and long enough', () => {
  assert.equal(swipedDown(100, 220, 50, 60), true)
  assert.equal(swipedDown(100, 150, 50, 50), false)
  assert.equal(swipedDown(100, 220, 50, 200), false)
})

test('segment fill is time over duration, 0 for an unknown duration', () => {
  assert.equal(segmentFill(2, 4), 0.5)
  assert.equal(segmentFill(5, 4), 1)
  assert.equal(segmentFill(1, Number.NaN), 0)
  assert.equal(segmentFill(1, Infinity), 0)
})
