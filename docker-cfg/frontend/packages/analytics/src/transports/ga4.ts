/**
 * Google Analytics 4 transport.
 *
 * This is the old `packages/layouts/src/snippets/Analytics` layer, turned into a
 * transport. It kept its own route listener; now it is one destination among N,
 * fed by the single listener in core/client.ts. Two listeners would double-fire
 * with drifting taxonomies.
 *
 * react-ga4 is a small direct package dependency for complete consumer typing.
 * Its runtime is imported LAZILY only for an enabled legacy GA4 tracking ID;
 * an app without GA4 does not load it or emit third-party traffic.
 *
 * Behavior change worth knowing about: the old layer hard-gated on `isProd`, so
 * it was completely silent in development. That gate is not reproduced here —
 * whether to track in dev is now the caller's decision (`debug` on the client),
 * not a hardcoded rule. GA4 still filters its own internal traffic server-side.
 */

import type { AnalyticsEventPayload, AnalyticsTransport } from '../core/types'
import { keepHiddenPathsHere, keepPageChangesOurs, publicUrl, toldAddress, toldReferrer, type Ga4Page } from './ga4-page'
import { consentGa4, type Ga4PrivacyOptions } from './ga4-privacy'
export type { Ga4PrivacyOptions } from './ga4-privacy'
export type { Ga4Page } from './ga4-page'

export interface Ga4TransportOptions {
  /** Measurement ID, e.g. `G-XXXXXXXXXX`. */
  trackingId: string
  /** Explicit consent and safe projection. Omit only for legacy compatibility. */
  privacy?: Ga4PrivacyOptions
  /**
   * What Google is told instead of a page's path, such as `/orders/detail` for `/orders/8f3a`. Null: nothing is sent about
   * that page. For addresses that open something for whoever has them. Not used with `privacy`, which has `routes`.
   */
  page?: Ga4Page
  /**
   * Tell Google nothing, and do not load its tag, before a person shows on the page: a pointer, a key, a touch, a wheel, a
   * completed sign-in, or `visibleSeconds` of reading. What happened until then is sent in order at that moment. Keeps out robots that open pages in a real
   * browser and leave at once; a person who does the same is not counted either. Not used with `privacy`.
   */
  sendAfter?: 'interaction'
  /** With `sendAfter`: so many seconds with the page in sight count as a person too. 10 by default, 0 for never. */
  visibleSeconds?: number
}

/** A sign-in is a person even where the page saw no input, as in Google's own One Tap window. */
const SIGNED_IN = new Set(['auth_login_success', 'sign_up'])
/**
 * A square screen, such as 1366x1366, is nearly always a robot that made one up: whole waves of them open pages in a real browser and leave, and no
 * list of robots knows them. A few people do own a square monitor, so nobody is left out: here a person has to touch the page first.
 */
const screenIsSquare = () => {
  const { width = 0, height = 0 } = window.screen ?? {}
  return width > 0 && width === height
}
/** What may wait for the tag. A page that sends more than this unused is no person's. */
const HELD = 100

export function ga4(options: Ga4TransportOptions): AnalyticsTransport {
  const { trackingId, privacy, page, sendAfter, visibleSeconds = 10 } = options
  if (privacy) return consentGa4(trackingId, privacy)

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let ReactGA: any = null
  /** The page the tag knows, without what is private in its address. Every event carries it. */
  let current = ''
  /** The page `init` counted; its own pageview may arrive after that, and is the same view. */
  let countedAtStart: string | null = null
  /** The tag loads with the first page Google may know: before that it would read the address by itself. */
  let started = false
  /** The visitor is on a page Google is not told about. */
  let untold = false

  const addressOf = (event: AnalyticsEventPayload) =>
    toldAddress(`${window.location.origin}${event.pathname}${(event.props?.search as string) || ''}`, page)

  /** The title of the last hidden page: it stays in the document for a moment after the visitor has moved on. */
  let hiddenTitle: string | undefined

  function enter(address: string, referrer: string) {
    current = address
    const hides = address !== publicUrl(window.location.href)
    // A title often names what the address does. Google's tag reads it by itself, so it is told another one.
    const title = page && (hides || document.title === hiddenTitle) ? new URL(address).pathname : undefined
    if (hides) hiddenTitle = document.title
    // `send_page_view` here too: the script of some properties sets itself up before our `config` is read, and then only a
    // `set` that stands in front of everything keeps it from sending the first page by itself.
    ReactGA.set({ send_page_view: false, page_location: address, page_referrer: referrer, page_title: title })
  }

  function count(address: string) {
    ReactGA.gtag('event', 'page_view', { page_location: address, page_path: new URL(address).pathname, send_to: trackingId })
  }

  function start(address: string) {
    started = true
    keepPageChangesOurs(window, { page })
    if (page) keepHiddenPathsHere(window, page)
    enter(address, current || toldReferrer(document.referrer, window.location.origin, page))
    // Every page view is sent here, the first one too: the tag's own would carry the whole address.
    ReactGA.initialize(trackingId, { gtagOptions: { send_page_view: false } })
    count(address)
  }

  // Until the tag is there everything waits here, in order: also what comes while it loads.
  let held: (() => void)[] = []
  let landing: { view: string; address: string } | null = null
  let opening = false
  let open = false
  let watch: ReturnType<typeof setInterval> | undefined

  function countVisibleSeconds() {
    if (!(visibleSeconds > 0)) return
    let seen = 0
    watch = setInterval(() => {
      if (document.visibilityState === 'visible' && ++seen >= visibleSeconds) void openTag()
    }, 1000)
  }

  function whenOpen(send: () => void) {
    if (open) send()
    else if (held.length < HELD) held.push(send)
  }

  async function openTag() {
    if (opening || !landing) return
    opening = true
    clearInterval(watch)
    const mod = await import('react-ga4')
    ReactGA = mod.default ?? mod
    untold = !landing.address
    if (!untold) {
      start(landing.address)
      countedAtStart = landing.view
    }
    open = true
    const waiting = held
    held = []
    for (const send of waiting) send()
  }

  function pageview(event: AnalyticsEventPayload) {
    const view = `${event.pathname}${(event.props?.search as string) || ''}`
    const same = view === countedAtStart
    countedAtStart = null
    if (same) return
    const address = addressOf(event)
    untold = !address
    if (untold) return
    if (!started) return start(address)
    enter(address, current)
    count(address)
  }

  return {
    name: 'ga4',

    async init() {
      if (!trackingId) return
      if (typeof window === 'undefined' || landing) return
      landing = {
        view: `${window.location.pathname}${window.location.search}`,
        address: toldAddress(window.location.href, page),
      }
      if (screenIsSquare()) return // only `interacted` and a sign-in open the tag: such robots can wait
      if (sendAfter === 'interaction') countVisibleSeconds()
      else await openTag()
    },

    dispose() {
      clearInterval(watch)
    },

    interacted() {
      void openTag()
    },

    pageview(event) {
      whenOpen(() => pageview(event))
    },

    event(event) {
      whenOpen(() => {
        if (started && !untold) ReactGA.event(event.event_name, event.props ?? {})
      })
      if (SIGNED_IN.has(event.event_name)) void openTag()
    },

    identify(userId) {
      // Clearing must send an explicit null, not an omission — GA4 keeps the
      // previous user_id otherwise, and it would bleed into the next session.
      whenOpen(() => ReactGA.set({ user_id: userId }))
    },
  }
}
