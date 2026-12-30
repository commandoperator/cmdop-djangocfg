/**
 * What this browser remembers about the visit: how the person came, which pages they saw, how long they were active.
 *
 * One more transport of the client, so it listens to nothing itself. It sends nothing: a form, an error report or the chat asks
 * `readVisit()` and takes the answer along. The server checks every field again (django-cfg `django_leads.visit_of`).
 *
 * One key of localStorage, read before and written after each change, so several tabs of a site are one visit. A browser that
 * forbids storage remembers until the page is reloaded.
 */

import type { AnalyticsEventPayload, AnalyticsTransport } from '../core/types'

export interface VisitTouch {
  at: string
  path: string
  /** Host only. */
  referrer?: string
  source?: string
  medium?: string
  campaign?: string
  term?: string
  content?: string
  clickId?: string
  clickIdKind?: string
}

export interface VisitPage {
  at: string
  path: string
  title?: string
  /** The same page several times in a row. */
  views: number
}

/** What `readVisit()` gives and a form sends. */
export interface VisitSaid {
  /** The browser's own time zone, `Europe/Berlin`. */
  timezone?: string
  /** The first way in, of the last 90 days, and the one of this visit. */
  first?: VisitTouch
  last?: VisitTouch
  /** Visits in 90 days, this one counted. */
  visits: number
  firstSeenAt: string
  /** This visit, the page visible and somebody active. */
  activeSeconds: number
  /** Page views of this visit, also those that `pages` no longer holds. */
  pageCount: number
  pages: VisitPage[]
}

export interface VisitOptions {
  /** More addresses to leave out, besides those that open something for whoever has them (reset, invitation, sign-in callback). */
  private?: readonly RegExp[]
}

const KEY = 'djangocfg.visit'
const IDLE_MS = 30 * 60_000
const KEEP_MS = 90 * 24 * 60 * 60_000
const FIRST_PAGES = 10
const LAST_PAGES = 40
const MAX_VISITS = 200

/** The same words as `PRIVATE` in django-cfg's `django_leads/visit.py`. */
const PRIVATE =
  /\/(?:[^/]*[-_])?(?:reset|password|invites?|invitations?|unsubscribe|verify|verification|confirm|confirmation|activate|activation|callback|magic|otp|tokens?|guest|oauth2?|authorize|consent|signed)(?:[-_][^/]*)?(?:\/|$)/i

interface Kept {
  v: 1
  firstSeenAt: string
  /** When each visit began, ms. */
  begun: number[]
  /** Last sign of life, ms: 30 idle minutes end a visit. */
  seen: number
  first?: VisitTouch
  last?: VisitTouch
  activeMs: number
  pageCount: number
  pages: VisitPage[]
}

let options: VisitOptions | null = null // null: nobody started it, or it is off
let inMemory: Kept | null = null // when storage is forbidden or full
let pendingMs = 0
let firstOfDocument = true
let titleTimer: ReturnType<typeof setTimeout> | undefined

function load(): Kept | null {
  if (inMemory) return inMemory
  try {
    const kept = JSON.parse(window.localStorage.getItem(KEY) ?? 'null') as Kept | null
    const whole = kept?.v === 1 && Array.isArray(kept.pages) && Array.isArray(kept.begun) && typeof kept.seen === 'number' && typeof kept.firstSeenAt === 'string'
    return whole && Date.now() - kept.seen < KEEP_MS ? kept : null
  } catch {
    return null
  }
}

function save(kept: Kept): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(kept))
    inMemory = null
  } catch {
    inMemory = kept
  }
}

function isPrivate(path: string): boolean {
  return PRIVATE.test(path) || (options?.private ?? []).some((pattern) => new RegExp(pattern.source, pattern.flags.replace('g', '')).test(path))
}

function hostOf(address: string | undefined): string {
  try {
    return address ? new URL(address).hostname.toLowerCase() : ''
  } catch {
    return ''
  }
}

const cut = (text: string | undefined, size: number): string | undefined => text?.slice(0, size) || undefined

function touchOf(event: AnalyticsEventPayload, at: string, path: string): VisitTouch {
  const from = hostOf(event.referrer)
  const clickId = event.click_id && event.click_id.length <= 512 ? event.click_id : undefined
  const touch: VisitTouch = {
    at,
    path,
    referrer: from && from !== window.location.hostname ? from : undefined,
    source: cut(event.utm_source, 200),
    medium: cut(event.utm_medium, 200),
    campaign: cut(event.utm_campaign, 200),
    term: cut(event.utm_term, 200),
    content: cut(event.utm_content, 200),
    clickId,
    clickIdKind: clickId && event.click_id_param,
  }
  return touch
}

function remember(event: AnalyticsEventPayload): void {
  const now = Date.now()
  const at = new Date(now).toISOString()
  const secret = isPrivate(event.pathname)
  // The path of an address that opens something is left out; that somebody came in through it is not a secret.
  const touch = touchOf(event, at, secret ? '' : event.pathname.slice(0, 500))
  const before = load()
  const goesOn = before !== null && now - before.seen < IDLE_MS
  const kept: Kept = goesOn
    ? before
    : {
        v: 1,
        firstSeenAt: before?.firstSeenAt ?? at,
        begun: [...(before?.begun ?? []), now].filter((ms) => now - ms < KEEP_MS).slice(-MAX_VISITS),
        seen: now,
        first: before?.first,
        activeMs: 0,
        pageCount: 0,
        pages: [],
      }
  // `document.referrer` and the address stay the same while the app changes pages by itself: only a loaded document can be a new way in.
  const fromOutside = Boolean(touch.referrer || touch.source || touch.medium || touch.campaign || touch.clickId)
  if (!goesOn || (firstOfDocument && fromOutside)) kept.last = touch
  if (!kept.first || now - Date.parse(kept.first.at) > KEEP_MS) kept.first = touch
  firstOfDocument = false
  kept.seen = now
  if (!secret) {
    kept.pageCount += 1
    const previous = kept.pages[kept.pages.length - 1]
    if (previous?.path === touch.path) previous.views += 1
    else kept.pages.push({ at, path: touch.path, views: 1 })
    if (kept.pages.length > FIRST_PAGES + LAST_PAGES) kept.pages.splice(FIRST_PAGES, 1)
  }
  save(kept)
  if (secret) return
  // A router changes the title after the address, so it is read a moment later, if the page is still open.
  clearTimeout(titleTimer)
  titleTimer = setTimeout(title, 1_000)
}

function title(): void {
  const kept = load()
  const page = kept?.pages[kept.pages.length - 1]
  if (!kept || !page || page.path !== window.location.pathname || !document.title) return
  const now = document.title.slice(0, 160)
  if (page.title === now) return
  page.title = now
  save(kept)
}

/** Seconds are kept in memory and written with the next page, when the page is hidden, and when somebody asks. */
function writeActive(): void {
  if (!pendingMs) return
  const kept = load()
  if (!kept) return
  kept.activeMs += pendingMs
  kept.seen = Date.now()
  pendingMs = 0
  save(kept)
}

/** The transport that remembers. Give it to `AnalyticsProvider`; `BaseApp` does it by itself. */
export function visitMemory(given: VisitOptions = {}): AnalyticsTransport {
  return {
    name: 'visit',
    local: true,
    init() {
      options = given
    },
    dispose() {
      writeActive()
      clearTimeout(titleTimer)
      options = null
    },
    pageview(event) {
      options ??= given // a page may be counted before `init` is through
      writeActive()
      remember(event)
    },
    event() {},
    active(ms) {
      pendingMs += ms
    },
    flush() {
      writeActive()
    },
  }
}

/** What is known about this visit; undefined where nobody remembers it (no `visitMemory`, or outside a browser). */
export function readVisit(): VisitSaid | undefined {
  if (typeof window === 'undefined' || !options) return undefined
  writeActive()
  title()
  const kept = load()
  if (!kept) return undefined
  let timezone: string | undefined
  try {
    timezone = Intl.DateTimeFormat().resolvedOptions().timeZone
  } catch {
    // The visit is worth sending without it.
  }
  return {
    timezone,
    first: kept.first,
    last: kept.last,
    visits: Math.max(kept.begun.length, 1),
    firstSeenAt: kept.firstSeenAt,
    activeSeconds: Math.round(kept.activeMs / 1000),
    pageCount: kept.pageCount,
    pages: kept.pages,
  }
}

/** Forgets everything. The next page view begins anew, unless the memory is switched off. */
export function clearVisit(): void {
  if (typeof window === 'undefined') return
  clearTimeout(titleTimer)
  pendingMs = 0
  inMemory = null
  try {
    window.localStorage.removeItem(KEY)
  } catch {
    // Nothing was kept there.
  }
}
