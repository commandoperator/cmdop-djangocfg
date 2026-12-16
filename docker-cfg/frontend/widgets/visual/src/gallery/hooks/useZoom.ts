'use client'

import { useCallback, useEffect, useRef, useState } from 'react';

export interface ZoomState {
  scale: number
  x: number
  y: number
}

export interface UseZoomOptions {
  minScale?: number
  maxScale?: number
  desktopScale?: number
  onZoomChange?: (zoomed: boolean) => void
}

export interface UseZoomReturn {
  state: ZoomState
  isZoomed: boolean
  isDragging: boolean
  handlers: {
    onTouchStart: (e: React.TouchEvent) => void
    onTouchMove: (e: React.TouchEvent) => void
    onTouchEnd: (e: React.TouchEvent) => void
    onClick: (e: React.MouseEvent) => void
    onMouseDown: (e: React.MouseEvent) => void
    onMouseMove: (e: React.MouseEvent) => void
    onMouseUp: () => void
    onMouseLeave: () => void
  }
  /**
   * Attach to the zoomed element: trackpad pinch (a `wheel` event with `ctrlKey`) zooms around the pointer and back
   * out to fit, and a plain wheel pans while zoomed. A native, non-passive listener, so the page itself never zooms.
   */
  ref: (element: HTMLElement | null) => void
  reset: () => void
  zoomTo: (scale: number, x?: number, y?: number) => void
  toggleZoom: () => void
}

export const INITIAL_ZOOM: ZoomState = { scale: 1, x: 0, y: 0 }
/** Above this scale the image counts as zoomed. */
export const ZOOM_THRESHOLD = 1.05
/** A pinch released below this scale settles back to fit, as in Photos. */
export const SNAP_BACK_SCALE = 1.15
/** A pinch may shrink the image this far below fit while the fingers are down (rubber band). */
export const RUBBER_BAND_MIN = 0.8
/** Pointer travel, in px, below which a press-and-release is a click, not a drag. */
export const DRAG_SLOP = 4

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))

/**
 * Keep the pan inside the image. The element is drawn as `scale(s) translate(x, y)` around its centre, so a
 * translate of `t` moves the picture by `s·t`, and the picture may move at most `size·(s − 1) / 2` each way.
 */
export function clampPan(
  x: number,
  y: number,
  scale: number,
  container: { width: number; height: number },
): { x: number; y: number } {
  if (scale <= 1) return { x: 0, y: 0 }
  const maxX = (container.width * (scale - 1)) / (2 * scale)
  const maxY = (container.height * (scale - 1)) / (2 * scale)
  return { x: clamp(x, -maxX, maxX), y: clamp(y, -maxY, maxY) }
}

/**
 * The zoom state after scaling to `nextScale` around `point` (px from the element's centre): the content under the
 * point stays under it. At or below fit it is the initial state, so zooming out always lands on "not zoomed".
 */
export function zoomAround(
  state: ZoomState,
  nextScale: number,
  point: { x: number; y: number },
  container: { width: number; height: number },
  limits: { min: number; max: number },
): ZoomState {
  const scale = clamp(nextScale, limits.min, limits.max)
  if (scale <= ZOOM_THRESHOLD) return INITIAL_ZOOM
  const x = point.x / scale - point.x / state.scale + state.x
  const y = point.y / scale - point.y / state.scale + state.y
  return { scale, ...clampPan(x, y, scale, container) }
}

/** Scale factor of one trackpad-pinch `wheel` event (`deltaY` > 0 is pinching in, i.e. zooming out). */
export function pinchFactor(deltaY: number): number {
  return Math.exp(-deltaY * 0.01)
}

/**
 * Zoom for the lightbox image, desktop and touch.
 *
 * Getting out of zoom must be as natural as getting in: a click (not a drag), a double-click, a double-tap,
 * pinching back out (trackpad or fingers) or Escape all return to fit.
 */
export function useZoom(options: UseZoomOptions = {}): UseZoomReturn {
  const { minScale = 1, maxScale = 3, desktopScale = 2, onZoomChange } = options

  const [state, setState] = useState<ZoomState>(INITIAL_ZOOM)
  const [isDragging, setIsDragging] = useState(false)
  const stateRef = useRef(state)
  stateRef.current = state

  const isZoomed = state.scale > ZOOM_THRESHOLD

  const gesture = useRef({
    containerWidth: 0,
    containerHeight: 0,
    // Touch
    initialDistance: 0,
    initialScale: 1,
    initialX: 0,
    initialY: 0,
    centerX: 0,
    centerY: 0,
    isPinching: false,
    lastTap: 0,
    // Mouse
    pressed: false,
    moved: false,
    pressX: 0,
    pressY: 0,
    dragStartX: 0,
    dragStartY: 0,
  })

  const container = () => ({ width: gesture.current.containerWidth, height: gesture.current.containerHeight })

  const measure = (element: Element) => {
    const rect = element.getBoundingClientRect()
    gesture.current.containerWidth = rect.width
    gesture.current.containerHeight = rect.height
    return rect
  }

  const apply = useCallback(
    (next: ZoomState) => {
      const wasZoomed = stateRef.current.scale > ZOOM_THRESHOLD
      stateRef.current = next
      setState(next)
      const zoomed = next.scale > ZOOM_THRESHOLD
      if (zoomed !== wasZoomed) onZoomChange?.(zoomed)
    },
    [onZoomChange],
  )

  /** Zoom in to the desktop scale around a point, or back to fit when zoomed. */
  const toggleAt = useCallback(
    (point: { x: number; y: number }) => {
      const current = stateRef.current
      if (current.scale > ZOOM_THRESHOLD) apply(INITIAL_ZOOM)
      else apply(zoomAround(current, desktopScale, point, container(), { min: minScale, max: maxScale }))
    },
    [apply, desktopScale, minScale, maxScale],
  )

  // ========== TOUCH ==========

  const getDistance = (touches: React.TouchList): number => {
    const a = touches[0]
    const b = touches[1]
    if (!a || !b) return 0
    return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)
  }

  const getCenter = (touches: React.TouchList): { x: number; y: number } => {
    const a = touches[0]
    const b = touches[1]
    if (!a) return { x: 0, y: 0 }
    if (!b) return { x: a.clientX, y: a.clientY }
    return { x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 }
  }

  const handleTouchStart = useCallback(
    (e: React.TouchEvent) => {
      const touches = e.touches
      const rect = measure(e.currentTarget)
      const current = stateRef.current
      const touch0 = touches[0]

      if (touches.length === 1 && touch0) {
        const now = Date.now()
        // Double tap: in to the tapped point, or back to fit.
        if (now - gesture.current.lastTap < 300) {
          e.preventDefault()
          gesture.current.lastTap = 0
          toggleAt({ x: touch0.clientX - rect.left - rect.width / 2, y: touch0.clientY - rect.top - rect.height / 2 })
          return
        }
        gesture.current.lastTap = now
        gesture.current.initialX = touch0.clientX
        gesture.current.initialY = touch0.clientY
        gesture.current.dragStartX = current.x
        gesture.current.dragStartY = current.y
      }

      if (touches.length === 2) {
        e.preventDefault()
        const center = getCenter(touches)
        gesture.current.isPinching = true
        gesture.current.initialDistance = getDistance(touches)
        gesture.current.initialScale = current.scale
        gesture.current.centerX = center.x - rect.left - rect.width / 2
        gesture.current.centerY = center.y - rect.top - rect.height / 2
        gesture.current.initialX = current.x
        gesture.current.initialY = current.y
      }
    },
    [toggleAt],
  )

  const handleTouchMove = useCallback(
    (e: React.TouchEvent) => {
      const touches = e.touches
      const g = gesture.current

      if (touches.length === 2 && g.isPinching && g.initialDistance > 0) {
        e.preventDefault()
        // Below fit the image follows the fingers a little (rubber band); release settles it back.
        const scale = clamp(g.initialScale * (getDistance(touches) / g.initialDistance), minScale * RUBBER_BAND_MIN, maxScale)
        if (scale <= 1) {
          stateRef.current = { scale, x: 0, y: 0 }
          setState(stateRef.current)
          return
        }
        const from = { scale: g.initialScale, x: g.initialX, y: g.initialY }
        apply(zoomAround(from, scale, { x: g.centerX, y: g.centerY }, container(), { min: 1, max: maxScale }))
        return
      }

      const touch = touches[0]
      if (touches.length === 1 && touch && !g.isPinching && stateRef.current.scale > ZOOM_THRESHOLD) {
        e.preventDefault()
        const { scale } = stateRef.current
        const x = g.dragStartX + (touch.clientX - g.initialX) / scale
        const y = g.dragStartY + (touch.clientY - g.initialY) / scale
        stateRef.current = { scale, ...clampPan(x, y, scale, container()) }
        setState(stateRef.current)
      }
    },
    [apply, minScale, maxScale],
  )

  const handleTouchEnd = useCallback(
    (e: React.TouchEvent) => {
      if (e.touches.length < 2) gesture.current.isPinching = false
      if (e.touches.length === 0 && stateRef.current.scale < SNAP_BACK_SCALE) apply(INITIAL_ZOOM)
    },
    [apply],
  )

  // ========== MOUSE ==========

  const handleMouseDown = useCallback((e: React.MouseEvent) => {
    measure(e.currentTarget)
    const g = gesture.current
    g.pressed = true
    g.moved = false
    g.pressX = e.clientX
    g.pressY = e.clientY
    g.dragStartX = stateRef.current.x
    g.dragStartY = stateRef.current.y
    if (stateRef.current.scale > ZOOM_THRESHOLD) e.preventDefault()
  }, [])

  const handleMouseMove = useCallback((e: React.MouseEvent) => {
    const g = gesture.current
    if (!g.pressed || stateRef.current.scale <= ZOOM_THRESHOLD) return
    const dx = e.clientX - g.pressX
    const dy = e.clientY - g.pressY
    if (!g.moved && Math.hypot(dx, dy) < DRAG_SLOP) return
    g.moved = true
    setIsDragging(true)
    const { scale } = stateRef.current
    stateRef.current = { scale, ...clampPan(g.dragStartX + dx / scale, g.dragStartY + dy / scale, scale, container()) }
    setState(stateRef.current)
  }, [])

  const handleMouseUp = useCallback(() => {
    gesture.current.pressed = false
    setIsDragging(false)
  }, [])

  const handleClick = useCallback(
    (e: React.MouseEvent) => {
      // A drag that ends over the image is not a click. The second click of a double-click is ignored, so a
      // double-click toggles once, like the first click alone.
      if (gesture.current.moved) {
        gesture.current.moved = false
        return
      }
      if (e.detail > 1) return
      const rect = measure(e.currentTarget)
      toggleAt({ x: e.clientX - rect.left - rect.width / 2, y: e.clientY - rect.top - rect.height / 2 })
    },
    [toggleAt],
  )

  // ========== TRACKPAD / WHEEL ==========

  const [element, setElement] = useState<HTMLElement | null>(null)

  useEffect(() => {
    if (!element) return
    const onWheel = (e: WheelEvent) => {
      const rect = measure(element)
      const current = stateRef.current
      if (e.ctrlKey) {
        // Trackpad pinch (and ctrl + wheel): zoom around the pointer; pinching back out lands on fit.
        e.preventDefault()
        const point = { x: e.clientX - rect.left - rect.width / 2, y: e.clientY - rect.top - rect.height / 2 }
        apply(zoomAround(current, current.scale * pinchFactor(e.deltaY), point, container(), { min: minScale, max: maxScale }))
        return
      }
      if (current.scale > ZOOM_THRESHOLD) {
        // Two-finger scroll pans the zoomed image.
        e.preventDefault()
        const { scale } = current
        apply({ scale, ...clampPan(current.x - e.deltaX / scale, current.y - e.deltaY / scale, scale, container()) })
      }
    }
    element.addEventListener('wheel', onWheel, { passive: false })
    return () => element.removeEventListener('wheel', onWheel)
  }, [element, apply, minScale, maxScale])

  // ========== COMMON ==========

  const reset = useCallback(() => {
    apply(INITIAL_ZOOM)
    gesture.current.pressed = false
    gesture.current.moved = false
    setIsDragging(false)
  }, [apply])

  const zoomTo = useCallback(
    (scale: number, x = 0, y = 0) => {
      const s = clamp(scale, minScale, maxScale)
      apply(s <= ZOOM_THRESHOLD ? INITIAL_ZOOM : { scale: s, ...clampPan(x, y, s, container()) })
    },
    [apply, minScale, maxScale],
  )

  const toggleZoom = useCallback(() => toggleAt({ x: 0, y: 0 }), [toggleAt])

  return {
    state,
    isZoomed,
    isDragging,
    handlers: {
      onTouchStart: handleTouchStart,
      onTouchMove: handleTouchMove,
      onTouchEnd: handleTouchEnd,
      onClick: handleClick,
      onMouseDown: handleMouseDown,
      onMouseMove: handleMouseMove,
      onMouseUp: handleMouseUp,
      onMouseLeave: handleMouseUp,
    },
    ref: setElement,
    reset,
    zoomTo,
    toggleZoom,
  }
}
