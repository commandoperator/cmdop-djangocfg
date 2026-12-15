/** The stories viewer's rules, pure: no React, no DOM. */

export type StoryStep = 'next' | 'previous'

/** Where a step goes: an index, or `close` past the last clip (unless the set loops). Previous at the first clip stays there. */
export function nextStep(index: number, total: number, step: StoryStep, loop: boolean): number | 'close' {
  if (total <= 0) return 'close'
  if (step === 'previous') return index > 0 ? index - 1 : loop ? total - 1 : 0
  if (index < total - 1) return index + 1
  return loop ? 0 : 'close'
}

/** A press this long (ms) is a hold (pause while held), shorter is a tap. */
export const HOLD_MS = 250

export const holdOrTap = (ms: number): 'hold' | 'tap' => (ms >= HOLD_MS ? 'hold' : 'tap')

/** A drag down of at least 80 px that is more vertical than sideways closes the viewer. */
export function swipedDown(fromY: number, toY: number, fromX: number, toX: number): boolean {
  const dy = toY - fromY
  return dy >= 80 && dy > Math.abs(toX - fromX) * 1.5
}

/** The current segment's fill, 0..1; an unknown duration (a live or not yet read clip) reads 0. */
export function segmentFill(currentTime: number, duration: number): number {
  if (!Number.isFinite(duration) || duration <= 0) return 0
  return Math.min(1, Math.max(0, currentTime / duration))
}
