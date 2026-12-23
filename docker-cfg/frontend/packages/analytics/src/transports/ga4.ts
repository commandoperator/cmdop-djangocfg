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
import { keepPageChangesOurs, publicUrl } from './ga4-page'
import { consentGa4, type Ga4PrivacyOptions } from './ga4-privacy'
export type { Ga4PrivacyOptions } from './ga4-privacy'

export interface Ga4TransportOptions {
  /** Measurement ID, e.g. `G-XXXXXXXXXX`. */
  trackingId: string
  /** Explicit consent and safe projection. Omit only for legacy compatibility. */
  privacy?: Ga4PrivacyOptions
}

export function ga4(options: Ga4TransportOptions): AnalyticsTransport {
  const { trackingId, privacy } = options
  if (privacy) return consentGa4(trackingId, privacy)

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let ReactGA: any = null
  /** The page the tag knows, without what is private in its address. Every event carries it. */
  let current = ''
  /** The page `init` counted; its own pageview may arrive after that, and is the same view. */
  let countedAtStart: string | null = null

  const addressOf = (event: AnalyticsEventPayload) =>
    publicUrl(`${window.location.origin}${event.pathname}${(event.props?.search as string) || ''}`)

  function enter(address: string, referrer: string) {
    current = address
    ReactGA.set({ page_location: address, page_referrer: referrer })
  }

  function count(address: string) {
    ReactGA.gtag('event', 'page_view', { page_location: address, page_path: new URL(address).pathname, send_to: trackingId })
  }

  return {
    name: 'ga4',

    async init() {
      if (!trackingId) return
      if (typeof window === 'undefined') return
      const mod = await import('react-ga4')
      ReactGA = mod.default ?? mod
      keepPageChangesOurs(window)
      const address = publicUrl(window.location.href)
      enter(address, publicUrl(document.referrer))
      // Every page view is sent here, the first one too: the tag's own would carry the whole address.
      ReactGA.initialize(trackingId, { gtagOptions: { send_page_view: false } })
      count(address)
      countedAtStart = `${window.location.pathname}${window.location.search}`
    },

    pageview(event) {
      if (!ReactGA) return // the page `init` counts when it is done
      const page = `${event.pathname}${(event.props?.search as string) || ''}`
      const same = page === countedAtStart
      countedAtStart = null
      if (same) return
      const address = addressOf(event)
      if (!address) return
      enter(address, current)
      count(address)
    },

    event(event) {
      if (!ReactGA) return
      ReactGA.event(event.event_name, event.props ?? {})
    },

    identify(userId) {
      if (!ReactGA) return
      // Clearing must send an explicit null, not an omission — GA4 keeps the
      // previous user_id otherwise, and it would bleed into the next session.
      ReactGA.set({ user_id: userId })
    },
  }
}
