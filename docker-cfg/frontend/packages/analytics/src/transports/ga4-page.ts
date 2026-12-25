/**
 * What Google may know about a page, and who tells it that the page changed.
 */

/** Campaign and click ids: Google needs them to say where a visitor came from. Everything else in a query stays here. */
const KEPT = /^(?:utm_[a-z_]+|gclid|gbraid|wbraid|dclid)$/i

/** The address without its fragment and query, but for the campaign parts: a query holds search words, emails and tokens. */
export function publicUrl(address: string): string {
  try {
    const url = new URL(address)
    const kept = new URLSearchParams([...url.searchParams].filter(([key]) => KEPT.test(key)))
    const query = kept.toString()
    return `${url.origin}${url.pathname}${query ? `?${query}` : ''}`
  } catch {
    return ''
  }
}

/** What Google is told instead of a page's path; null: nothing about this page. */
export type Ga4Page = (pathname: string) => string | null

/** The address Google may know for a page, or '' for none. A rule that fails says nothing, rather than the real path. */
export function toldAddress(address: string, page?: Ga4Page): string {
  const known = publicUrl(address)
  if (!page || !known) return known
  try {
    const url = new URL(known)
    const path = page(url.pathname)
    if (typeof path !== 'string' || !path.startsWith('/')) return ''
    const told = new URL(path, url.origin)
    return told.origin === url.origin ? `${told.origin}${told.pathname}${url.search}` : ''
  } catch {
    return ''
  }
}

/** The page a visitor came from: another site as it is, a page of this one as Google may know it. */
export function toldReferrer(referrer: string, origin: string, page?: Ga4Page): string {
  const known = publicUrl(referrer)
  return known && new URL(known).origin === origin ? toldAddress(known, page) : known
}

/** Is this a page whose own address Google must not see? */
function hidden(address: string, page?: Ga4Page): boolean {
  const known = publicUrl(address)
  return page !== undefined && known !== '' && toldAddress(address, page) !== known
}

type Queue = unknown[] & { push: (...items: unknown[]) => number }
type TagWindow = { dataLayer?: Queue; google_tag_manager?: Record<string, unknown> }

/** The newest rules win: a provider that mounts again brings its own. */
const guarded = new WeakMap<object, Rules>()
const doors = new WeakMap<object, Ga4Page>()

/** Google's own notice that the address changed, which its enhanced measurement turns into a second `page_view`. */
function isPageChange(item: unknown): boolean {
  return typeof item === 'object' && item !== null && (item as { event?: unknown }).event === 'gtm.historyChange-v2'
}

/** What the tag needs to run. Every other `gtm.*` notice becomes an event that Google makes by itself: scroll, click, form, video. */
const RUNS_THE_TAG = new Set(['gtm.js', 'gtm.dom', 'gtm.load', 'gtm.init', 'gtm.init_consent'])

interface Rules {
  page?: Ga4Page
  /** Only the events the site names itself: none that Google makes. */
  only?: boolean
}

/**
 * A notice for an event of Google's own that would tell a hidden address. Such an event carries the page's title, and a form's
 * or link's address, from the page itself, so on a hidden page none is let through. Asked with the address of this moment: the
 * page may have changed a moment before we hear of it.
 */
function tellsHidden(item: unknown, w: Window, { page, only }: Rules): boolean {
  if (typeof item !== 'object' || item === null) return false
  const { event, 'gtm.elementUrl': target } = item as { event?: unknown; 'gtm.elementUrl'?: unknown }
  if (typeof event !== 'string' || !event.startsWith('gtm.') || RUNS_THE_TAG.has(event)) return false
  if (only) return true
  if (!page) return false
  if (hidden(w.location.href, page)) return true
  return typeof target === 'string' && target.startsWith(w.location.origin) && hidden(target, page)
}

/**
 * The last door: a measurement that names a hidden address does not leave the page, whatever Google's script does tomorrow.
 * Knows the hidden paths of this visit. Loses the whole message, which may hold other events too.
 */
export function keepHiddenPathsHere(w: Window, page: Ga4Page): void {
  const known = doors.has(w)
  doors.set(w, page)
  if (known) return
  const paths = new Set<string>()
  const note = () => {
    if (hidden(w.location.href, doors.get(w))) paths.add(w.location.pathname)
  }
  const names = (url: unknown, body: unknown): boolean => {
    const address = typeof url === 'string' ? url : url instanceof URL ? url.href : ((url as Request | undefined)?.url ?? '')
    if (!/\/collect\b/.test(address)) return false
    note()
    let text = `${address} ${typeof body === 'string' ? body : ''}`
    try {
      text += ` ${decodeURIComponent(text)}`
    } catch {
      // Not encoded as a whole: the raw text is searched.
    }
    return [...paths].some((path) => path.length > 1 && (text.includes(path) || text.includes(encodeURIComponent(path))))
  }
  note()
  const { fetch, navigator } = w
  const beacon = navigator?.sendBeacon?.bind(navigator)
  w.fetch = (input, init) => (names(input, init?.body) ? Promise.resolve(new Response(null, { status: 204 })) : fetch.call(w, input, init))
  if (beacon) navigator.sendBeacon = (url, data) => names(url, data) || beacon(url, data)
}

/**
 * One page change, one page view: ours. "Page changes based on browser history events" is on by default in every GA4
 * property, no parameter of `gtag` turns it off (`send_page_view: false` does not), and it sends the whole address. Its
 * listener puts a notice into the data layer first; this keeps that notice out.
 *
 * Call it before the tag loads: the tag replaces `push` when it starts, so `push` is an accessor that wraps whatever is
 * put there. A page with a Tag Manager container is left alone, whose own triggers may live on the same notice. Should Google
 * rename the notice, page views are counted twice again and nothing else breaks: `test/ga4-real-tag.mjs` tells.
 */
export function keepPageChangesOurs(w: Window, rules: Rules = {}): void {
  const tagged = w as unknown as TagWindow
  const queue = (tagged.dataLayer ??= [] as unknown[] as Queue)
  const known = guarded.has(queue)
  guarded.set(queue, rules)
  if (known) return
  const watched = (next: Queue['push']): Queue['push'] =>
    function (...items: unknown[]): number {
      const container = Object.keys(tagged.google_tag_manager ?? {}).some((id) => id.startsWith('GTM-'))
      const rest = items.filter((item) => !tellsHidden(item, w, guarded.get(queue) ?? {}) && (container || !isPageChange(item)))
      return rest.length > 0 ? next.apply(queue, rest) : queue.length
    }
  let push = watched(queue.push)
  try {
    // Whoever reads `push` to call it from a new one gets the one before, never the new one: no circle.
    Object.defineProperty(queue, 'push', { configurable: true, get: () => push, set: (next: Queue['push']) => { push = watched(next) } })
  } catch {
    guarded.delete(queue)
    // A frozen queue of somebody else's: leave it.
  }
}
