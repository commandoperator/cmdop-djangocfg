import assert from 'node:assert/strict'
import { test } from 'vitest'

import { afterVolumeChange, dataSaverCap, isOwnVolumeState, pickHeight, pickLevel, volumeToApply } from './preferences'

test('pickHeight takes the highest not above the wish, else the lowest', () => {
  assert.equal(pickHeight([360, 720, 1080], 800), 720)
  assert.equal(pickHeight([720, 1080], 480), 720)
  assert.equal(pickHeight([], 720), null)
})

test('pickLevel is auto without a wish or heights', () => {
  assert.equal(pickLevel([{ height: 360 }, { height: 720 }], 720), 1)
  assert.equal(pickLevel([{ height: 360 }], null), -1)
  assert.equal(pickLevel([{}], 720), -1)
})

test('dataSaverCap applies on save-data or a slow link only', () => {
  assert.deepEqual(dataSaverCap({ saveData: true }), { pinMax: 480, autoMax: 360 })
  assert.deepEqual(dataSaverCap({ effectiveType: '3g' }), { pinMax: 480, autoMax: 360 })
  assert.equal(dataSaverCap({ effectiveType: '4g' }), null)
  assert.equal(dataSaverCap(undefined), null)
})

test('volume: read-only level keeps only mute; zero is a mute that keeps the level', () => {
  assert.deepEqual(volumeToApply({ volume: 0.4, muted: false }, false), { muted: false })
  assert.deepEqual(afterVolumeChange({ volume: 0.4 }, { volume: 0, muted: false }, true), { volume: 0.4, muted: true })
  assert.deepEqual(afterVolumeChange({}, { volume: 0.333, muted: false }, true), { volume: 0.33, muted: false })
  assert.equal(isOwnVolumeState({ volume: 0.5, muted: false }, { volume: 0.501, muted: false }), true)
  assert.equal(isOwnVolumeState(undefined, { volume: 0.5, muted: false }), false)
})
