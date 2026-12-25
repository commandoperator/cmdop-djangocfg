/**
 * An explicit opt-in to browser Google measurement. The host supplies consent
 * and a closed projection; the first-party transport is independent.
 */
import type { AnalyticsEventPayload, AnalyticsTransport } from '../core/types'
import { keepHiddenPathsHere, keepPageChangesOurs } from './ga4-page'

type Scalar = string | number | boolean

export interface Ga4PrivacyOptions {
  /** Exact HTTPS production origin. A preview cannot opt in with this policy. */
  origin: string
  /** Read current affirmative analytics consent, not a default or inferred yes. */
  consent: () => boolean
  /** Notify after grant, refusal or withdrawal; return the unsubscribe function. */
  subscribeConsent: (listener: () => void) => () => void
  /** Match actual pathname, emit a fixed, non-identifying public page path. */
  routes: readonly { match: RegExp; path: string }[]
  /** Closed event names and property values. Omitted events are not sent. */
  events?: Readonly<Record<string, Readonly<Record<string, readonly Scalar[]>>>>
}

type Command = (...args: unknown[]) => void
type Browser = Window & Record<string, unknown>
type Tag = {
  id: string
  command: Command
  loaded: boolean
  configured: boolean
  failed: boolean
  changed: () => void
  owner: object | null
  lastPathname: string | null
}

// The tag cannot be unloaded once Google has executed it. Keep ownership for
// the document lifetime; a React remount must not install another destination.
const tags = new WeakMap<Window, Tag>()
const denied = {
  analytics_storage: 'denied',
  ad_storage: 'denied',
  ad_user_data: 'denied',
  ad_personalization: 'denied',
} as const
const granted = { ...denied, analytics_storage: 'granted' } as const

const safePath = /^\/(?:[a-z0-9_-]+\/)*[a-z0-9_-]*$/
const safeName = /^[a-z][a-z0-9_]{0,39}$/
const safeValue = /^[a-zA-Z0-9._-]{1,64}$/
const reserved = new Set([
  'user_id', 'client_id', 'session_id', 'send_to', 'page_location', 'page_path',
  'page_referrer', 'page_title', 'event_callback', 'event_timeout', 'user_properties',
  'gclid', 'dclid', 'email', 'phone', 'token', 'transaction_id', 'user_data',
  'link_url', 'page', 'location', 'referrer', 'page_title', 'page_referrer',
])

function projectPage(policy: Ga4PrivacyOptions, pathname: string): string | null {
  for (const rule of policy.routes) {
    if (rule.match.global || rule.match.sticky) continue
    if (safePath.test(rule.path) && rule.match.test(pathname)) return rule.path
  }
  return null
}

function projectEvent(policy: Ga4PrivacyOptions, event: AnalyticsEventPayload) {
  const name = event.event_name
  if (!safeName.test(name) || name === 'page_view' || name === 'pageview' ||
      !policy.events || !Object.hasOwn(policy.events, name)) return null
  const dimensions = policy.events[name]
  if (!dimensions) return null
  const props: Record<string, Scalar> = {}
  for (const [key, values] of Object.entries(dimensions)) {
    if (!safeName.test(key) || reserved.has(key)) continue
    const value = event.props?.[key]
    if (value === undefined) continue
    if (
      (typeof value !== 'string' && typeof value !== 'number' && typeof value !== 'boolean') ||
      (typeof value === 'string' && !safeValue.test(value)) ||
      (typeof value === 'number' && !Number.isFinite(value)) ||
      !values.includes(value)
    ) return null
    props[key] = value
  }
  return { name, props }
}

export function consentGa4(trackingId: string, policy: Ga4PrivacyOptions): AnalyticsTransport {
  let active = false
  let unsubscribe: (() => void) | undefined
  let tag: Tag | undefined
  let enabled = false
  let pendingPage = false
  const owner = {}

  const browser = (): Browser | null =>
    typeof window === 'undefined' ? null : window as unknown as Browser

  function allowed(): string | null {
    const w = browser()
    if (!active || !w || !/^G-[A-Z0-9]+$/.test(trackingId)) return null
    try {
      if (!policy.origin.startsWith('https://') || new URL(policy.origin).origin !== policy.origin ||
          w.location.origin !== policy.origin || w.navigator.doNotTrack === '1' ||
          (w.navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl === true ||
          policy.consent() !== true) return null
      return projectPage(policy, w.location.pathname)
    } catch {
      return null
    }
  }

  function disable(resetPage = true) {
    const w = browser()
    if (w && tag && tags.get(w) === tag && tag.owner === owner) {
      w['ga-disable-' + trackingId] = true
      if (resetPage) tag.lastPathname = null
      if (enabled && tag.configured) tag.command('consent', 'update', denied)
    }
    enabled = false
    pendingPage = false
  }

  const pageFields = (path: string) => ({
    page_location: policy.origin + path,
    page_referrer: '',
    page_title: path,
  })

  function ensureTag(w: Browser, path: string): Tag | undefined {
    const existing = tags.get(w)
    if (existing) {
      // A different integration may not take over a loaded document.
      if (existing.id !== trackingId || w.gtag !== existing.command ||
          (existing.owner !== null && existing.owner !== owner)) return
      existing.owner = owner
      existing.changed = refresh
      return existing
    }
    // An independently installed GTM/gtag is not ours to reconfigure. In
    // strict mode fail closed rather than send to unknown destinations.
    if (w.gtag !== undefined || w.dataLayer !== undefined ||
        document.querySelector('script[src*="googletagmanager.com/"]')) return

    const layer: IArguments[] = []
    // Google gtag queues the native Arguments object, not a rest-parameter array.
    // eslint-disable-next-line prefer-rest-params -- preserve the exact gtag queue payload
    const command: Command = function (..._args: unknown[]) { layer.push(arguments) }
    const owned: Tag = { id: trackingId, command, loaded: false, configured: false,
      failed: false, changed: refresh, owner, lastPathname: null }
    tags.set(w, owned)
    w.dataLayer = layer
    // Google makes events by itself (page changes, scroll, clicks, forms), with the real address: this mode sends only what the
    // policy names. The second line is for the day Google's script finds another way.
    keepPageChangesOurs(w, { only: true })
    keepHiddenPathsHere(w, (pathname) => projectPage(policy, pathname))
    w.gtag = command
    w['ga-disable-' + trackingId] = true
    command('consent', 'default', denied)
    // Before all else: the script of some properties sets itself up without waiting for `config`, and would send the first page
    // by itself, with the real address.
    command('set', { send_page_view: false, ...pageFields(path) })
    const script = document.createElement('script')
    script.async = true
    script.referrerPolicy = 'no-referrer'
    script.src = 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(trackingId)
    script.onload = () => { owned.loaded = true; owned.changed() }
    script.onerror = () => { owned.failed = true; owned.changed() }
    document.head.appendChild(script)
    return owned
  }

  function sync(): string | null {
    const path = allowed()
    if (path === null) { disable(); return null }
    const w = browser()!
    const owned = ensureTag(w, path)
    if (!owned) { disable(); return null }
    tag = owned
    if (!tag || tag.failed || !tag.loaded || w.gtag !== tag.command) {
      if (tag?.failed) disable()
      return null
    }
    // Recheck after an asynchronous script load; do not queue configuration
    // or measurements when consent has been withdrawn while loading.
    if (allowed() !== path) { disable(); return null }
    w['ga-disable-' + trackingId] = false
    if (!enabled) tag.command('consent', 'update', granted)
    enabled = true
    if (!tag.configured) {
      tag.command('js', new Date())
      tag.command('config', trackingId, {
        ...pageFields(path),
        send_page_view: false,
        allow_google_signals: false,
        allow_ad_personalization_signals: false,
        user_id: null,
      })
      tag.configured = true
    }
    if (pendingPage) {
      pendingPage = false
      // One initial manual view, even if grant happened after route tracking.
      if (tag.lastPathname !== w.location.pathname) {
        tag.lastPathname = w.location.pathname
        tag.command('set', pageFields(path))
        tag.command('event', 'page_view', { ...pageFields(path), send_to: trackingId })
      }
    }
    return path
  }

  function refresh() {
    try { sync() } catch { disable() }
  }

  return {
    name: 'ga4',
    init() {
      if (active || !browser()) return
      active = true
      try {
        unsubscribe = policy.subscribeConsent(() => {
          // A late affirmative choice measures the current safe page, not a
          // replay of the visitor's earlier denied journey.
          pendingPage = allowed() !== null
          refresh()
        })
        // The first route effect may run before async core initialization.
        // Measure the current permitted path on startup; no replay of history.
        pendingPage = allowed() !== null
        refresh()
      } catch {
        active = false
        disable()
      }
    },
    pageview(event) {
      const w = browser()
      if (!w || event.pathname !== w.location.pathname || allowed() === null) {
        if (allowed() === null) disable()
        return
      }
      // Do not treat an unmeasured query-string change or provider remount
      // as another Google pageview. Distinct paths still map to their template.
      pendingPage = true
      sync()
    },
    event(event) {
      const w = browser()
      if (!w || event.pathname !== w.location.pathname) return
      const path = sync()
      if (path === null || !tag) return
      const projected = projectEvent(policy, event)
      if (!projected) return
      tag.command('event', projected.name, {
        ...projected.props, ...pageFields(path), send_to: trackingId,
      })
    },
    // First-party attribution stays first-party. Never forward account IDs.
    identify() {},
    dispose() {
      active = false
      try { unsubscribe?.() } finally {
        unsubscribe = undefined
        disable(false)
        if (tag?.owner === owner) {
          tag.changed = () => {}
          tag.owner = null
        }
      }
    },
  }
}
