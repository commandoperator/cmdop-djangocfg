/**
 * Who is at the page: a program, a likely robot, or anybody else. One place, so that our own transports and a tag that a project loads itself
 * (a Tag Manager container) go by the same rule.
 */

/** What only a person does. Not `scroll`: a script or the browser itself scrolls too, and that event looks the same. */
export const TOUCHES = ['pointerdown', 'pointermove', 'keydown', 'touchstart', 'wheel'] as const

/** A walk through the live site that has to see the real analytics sets this in the browser's init script. */
const walkCounts = (): boolean => (globalThis as { __cfgCountAutomated?: unknown }).__cfgCountAutomated === true

/** A browser that a program drives, such as our own checks. */
export const isDriven = (): boolean => typeof navigator !== 'undefined' && navigator.webdriver === true && !walkCounts()

/**
 * A square screen, such as 1366x1366, is nearly always a robot that made one up: whole waves of them open pages in a real browser and leave, and no
 * list of robots knows them. A few people do own a square monitor, so nobody is left out: here a person has to touch the page first.
 */
export const screenIsSquare = (): boolean => {
  const { width = 0, height = 0 } = (typeof window !== 'undefined' && window.screen) || {}
  return width > 0 && width === height
}

/**
 * Runs `callback` once, when a person is at the page: at once in an ordinary browser, after the first touch, key or wheel on a square screen, and never in
 * a browser that a program drives. For a tag that you load yourself; what `ga4()` and `djangocfg()` load needs no such thing.
 *
 * ```tsx
 * useEffect(() => whenPerson(() => setLoad(true)), [])
 * ```
 *
 * Returns a function that stops waiting.
 */
export function whenPerson(callback: () => void): () => void {
  if (typeof window === 'undefined' || isDriven()) return () => {}
  if (!screenIsSquare()) {
    callback()
    return () => {}
  }
  const options = { passive: true, capture: true }
  const stop = () => TOUCHES.forEach((type) => window.removeEventListener(type, touched, options))
  const touched = (event: Event) => {
    if (!event.isTrusted) return
    stop()
    callback()
  }
  TOUCHES.forEach((type) => window.addEventListener(type, touched, options))
  return stop
}
