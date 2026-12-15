/**
 * What a player may remember about one viewer, as pure rules: no React, no storage, no clock. The host keeps the record
 * (localStorage, the account, nothing at all); this file says what each value means for the next video.
 *
 * Universal on purpose: volume, mute and a quality ceiling. A product with more to remember (per-title positions,
 * language picks per locale) keeps its own record and passes the values in.
 */

/** The viewer's remembered sound. */
export interface VolumePreference {
  /** 0.05..1, two decimals. */
  volume?: number
  muted?: boolean
}

/** The lowest stored level: a slider at zero is a mute, not a level. */
export const MIN_VOLUME = 0.05

const round2 = (value: number): number => Math.round(value * 100) / 100

// --- Picture quality ----------------------------------------------------------------------------------------------------

/** The best of `heights` for a wish: the highest not above it, else the lowest ("no more than this", not auto). `null`: nothing to pick from. */
export function pickHeight(heights: readonly number[], wanted: number): number | null {
  const known = heights.filter((h) => Number.isFinite(h) && h > 0)
  if (!known.length) return null
  const below = known.filter((h) => h <= wanted)
  return below.length ? Math.max(...below) : Math.min(...known)
}

/** Index of the level for a wanted height, `-1` (auto) when there is no wish or no level with a height. */
export function pickLevel(levels: readonly { height?: number }[], wanted: number | null | undefined): number {
  if (!wanted) return -1
  const height = pickHeight(levels.map((l) => l.height ?? 0), wanted)
  return height === null ? -1 : levels.findIndex((l) => l.height === height)
}

/** The slice of `navigator.connection` the data-saver rule reads. */
export interface ConnectionInfo {
  saveData?: boolean
  effectiveType?: string
}

/** Height ceilings while the viewer saves data or the link is slow (`slow-2g`, `2g`, `3g`); `null` otherwise (Safari has no `connection`). */
export function dataSaverCap(connection: ConnectionInfo | null | undefined, cap = { pinMax: 480, autoMax: 360 }): { pinMax: number; autoMax: number } | null {
  if (!connection) return null
  const slow = connection.effectiveType === 'slow-2g' || connection.effectiveType === '2g' || connection.effectiveType === '3g'
  return connection.saveData === true || slow ? cap : null
}

// --- Volume and mute ----------------------------------------------------------------------------------------------------

/** What to put on the media element at the start of a video. */
export interface VolumeApply {
  volume?: number
  muted?: boolean
}

/** Where volume cannot be set from script (iOS reads 1 always) only `muted` is applied; the hardware buttons own the level. */
export function volumeToApply(remembered: VolumePreference, canSetVolume: boolean): VolumeApply {
  const out: VolumeApply = {}
  if (canSetVolume && remembered.volume !== undefined) out.volume = remembered.volume
  if (remembered.muted !== undefined) out.muted = remembered.muted
  return out
}

/** `volume` reads back what was written, so it is settable. iOS Safari ignores the write and reads 1. */
export function volumeReadsBack(element: { volume: number }): boolean {
  try {
    const before = element.volume
    element.volume = 0.5
    const ok = element.volume === 0.5
    element.volume = before
    return ok
  } catch {
    return false
  }
}

/** The state of the element after a change, as the viewer left it. */
export interface MediaVolume {
  volume: number
  muted: boolean
}

/**
 * The preference after the viewer moved the slider or pressed mute. The slider at zero is a mute that keeps the last level (unmute
 * returns to a sound, not silence); a level is clamped to 0.05..1 with two decimals; where volume is read-only only `muted` is kept.
 */
export function afterVolumeChange(prev: VolumePreference, media: MediaVolume, canSetVolume: boolean): VolumePreference {
  if (!canSetVolume) return { ...prev, muted: media.muted }
  if (media.volume <= 0) return { ...prev, muted: true }
  return { ...prev, volume: round2(Math.min(1, Math.max(MIN_VOLUME, media.volume))), muted: media.muted }
}

/** True when the element is in the state we put it in ourselves (start, a forced mute, a host command): not the viewer's action. */
export function isOwnVolumeState(expected: VolumeApply | undefined, media: MediaVolume): boolean {
  if (!expected) return false
  if (expected.muted !== undefined && expected.muted !== media.muted) return false
  return expected.volume === undefined || Math.abs(expected.volume - media.volume) < 0.005
}
