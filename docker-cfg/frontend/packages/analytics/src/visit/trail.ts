/**
 * The last pages and presses of this document, for an error report: a fault that needs three steps cannot be repeated from one address.
 *
 * In memory only. Names of controls, never values: a field says that it was used, not what was typed. A name may still be somebody's
 * data (a row with a person, a button with an address), so a link is told by its path, an option of a list by its role alone, and mail
 * addresses and long numbers are masked. A person's name on a button cannot be recognised: `data-private` on it, or above it, leaves the
 * name out.
 */

export interface TrailStep {
  /** Milliseconds before the trail was read. */
  ago: number
  did: 'page' | 'press' | 'use'
  what: string
}

const MAX_STEPS = 20
const steps: Array<{ at: number; did: TrailStep['did']; what: string }> = []

function add(did: TrailStep['did'], what: string): void {
  const last = steps[steps.length - 1]
  if (last?.did === did && last.what === what && did !== 'press') last.at = Date.now()
  else steps.push({ at: Date.now(), did, what })
  if (steps.length > MAX_STEPS) steps.shift()
}

export const trailPage = (path: string): void => add('page', path.slice(0, 200))

const mask = (text: string): string => text.replace(/[^\s@<>"]+@[^\s@<>"]+/g, '[email]').replace(/\+?\d(?:[\s().-]*\d){5,}/g, '[number]')

/** Where a link goes says more than its text, and a row's text is often a person or a file. */
function placeOf(link: Element): string {
  try {
    const here = window.location
    const url = new URL(link.getAttribute('href') ?? '', here.href)
    if (!/^https?:$/.test(url.protocol)) return url.protocol
    return url.origin === here.origin ? url.pathname.slice(0, 200) : url.hostname
  } catch {
    return ''
  }
}

function nameOf(element: Element): string {
  const role = element.getAttribute('role') ?? element.tagName.toLowerCase()
  if (element.closest('[data-private]')) return role
  if (role === 'option') return role
  if (element.hasAttribute('href')) return `${role} ${placeOf(element)}`.trim()
  const name = mask((element.getAttribute('aria-label') ?? element.textContent ?? '').replace(/\s+/g, ' ').trim()).slice(0, 60)
  return name ? `${role} "${name}"` : role
}

const CONTROL = 'button, a[href], summary, label, [role=button], [role=tab], [role=menuitem], [role=option], [role=switch], [role=checkbox], [role=combobox]'
const FIELD = 'input, textarea, select, [contenteditable=""], [contenteditable=true]'

/** Called for every click; cheap, and never in the way of the page. */
export function trailPress(target: EventTarget | null): void {
  const element = target as Element | null
  if (typeof element?.closest !== 'function') return
  const field = element.closest(FIELD)
  if (field) {
    const type = field.getAttribute('type') ?? field.tagName.toLowerCase()
    const name = field.closest('[data-private]') ? '' : mask(field.getAttribute('name') ?? field.getAttribute('aria-label') ?? '').slice(0, 60)
    return add('use', name ? `${type} "${name}"` : type)
  }
  const control = element.closest(CONTROL)
  if (control) add('press', nameOf(control))
}

/** Oldest first. */
export function readTrail(): TrailStep[] {
  const now = Date.now()
  return steps.map(({ at, did, what }) => ({ ago: now - at, did, what }))
}

export function clearTrail(): void {
  steps.length = 0
}
