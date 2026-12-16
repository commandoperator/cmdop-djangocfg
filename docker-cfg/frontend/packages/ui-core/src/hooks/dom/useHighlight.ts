"use client"

import * as React from 'react'

/**
 * The active-row state for a cmdk list inside a popover, and the scroll that
 * has to accompany it.
 *
 * Two things are going on, and neither works alone:
 *
 * 1. **The highlight is controlled.** cmdk otherwise activates the FIRST row,
 *    so a picker with a selection opens showing the top of the list rather than
 *    the value it holds. `onValueChange` is mandatory with a controlled value —
 *    cmdk then stores nothing itself and delegates every move to the caller, so
 *    omitting it freezes the arrow keys.
 *
 * 2. **Opening has to scroll.** cmdk schedules its own `scrollIntoView` when
 *    the value changes, but the popover keeps its list MOUNTED between opens
 *    (`sameNodeAcrossOpens: true`), so on the second open nothing re-mounts and
 *    nothing re-scrolls; on the first, the value is set before 252 rows have
 *    finished registering and there is nothing to scroll to yet. Measured both
 *    ways: selection at index 84, `scrollTop` 0. So the scroll is driven from
 *    the OPEN transition, after a paint, rather than left to the library.
 *
 * 3. **Filtering moves it onto a row that is there** (`visible`). With
 *    `shouldFilter={false}` the picker filters the rows itself, and cmdk keeps
 *    the highlight on a value whose row the search just removed: Enter then
 *    selects nothing. Type "ban", press Enter, and Banana is not picked
 *    (2026-12-16, every multi-select). Pass the values of the rows on screen
 *    (enabled ones, in order); when the highlighted one is not among them, the
 *    first one is highlighted.
 *
 * Ongoing arrow-key movement stays cmdk's own job; this only handles the jump
 * that opening owes the user.
 *
 * ```tsx
 * const highlight = useHighlight(open, value, visibleValues(filteredOptions))
 * <Command value={highlight.value} onValueChange={highlight.setValue}>
 *   <CommandList ref={highlight.listRef}>…</CommandList>
 * </Command>
 * ```
 */
export function useHighlight(
  open: boolean,
  selected: string | null | undefined,
  visible?: readonly string[],
) {
  const [value, setValue] = React.useState("")
  const listRef = React.useRef<HTMLDivElement | null>(null)

  // `selected` is read through a ref so that changing the selection does not
  // re-run the open effect — only the open transition itself should scroll.
  const selectedRef = React.useRef(selected)
  selectedRef.current = selected

  React.useEffect(() => {
    if (!open) return
    setValue(selectedRef.current ?? "")
  }, [open])

  // Keyed on the contents, not the array: callers build `visible` on every render.
  const visibleKey = visible ? visible.join("\u0000") : null
  const visibleRef = React.useRef(visible)
  visibleRef.current = visible
  React.useEffect(() => {
    const rows = visibleRef.current
    if (!open || !rows || rows.length === 0) return
    setValue((current) => (rows.includes(current) ? current : rows[0]!))
  }, [open, visibleKey])

  // Deliberately NOT `requestAnimationFrame`: a background tab never runs one,
  // so a popover opened in an inactive window would stay parked at the top
  // (this is how the bug first showed up — `document.hidden` and no scroll).
  // A layout effect keyed on the resolved highlight runs as soon as React has
  // committed the rows, in any tab, and before the browser paints.
  React.useLayoutEffect(() => {
    if (!open || !value) return
    const list = listRef.current
    if (!list) return

    // The row is found by VALUE rather than by `aria-selected`, which cmdk sets
    // in its own scheduled pass — by then this effect has already run.
    const row = list.querySelector(
      `[cmdk-item][data-value="${CSS.escape(value)}"]`
    )
    row?.scrollIntoView({ block: 'nearest' })
  }, [open, value])

  return { value, setValue, listRef }
}

/** The values `useHighlight` may land on: enabled options, groups flattened, in display order. */
export function visibleValues(
  items: ReadonlyArray<{ value: string; disabled?: boolean } | { options: ReadonlyArray<{ value: string; disabled?: boolean }> }>,
): string[] {
  const out: string[] = []
  for (const item of items) {
    if ('options' in item) {
      for (const option of item.options) if (!option.disabled) out.push(option.value)
    } else if (!item.disabled) out.push(item.value)
  }
  return out
}
