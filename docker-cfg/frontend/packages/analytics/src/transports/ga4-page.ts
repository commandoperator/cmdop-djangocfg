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

type Queue = unknown[] & { push: (...items: unknown[]) => number }
type TagWindow = { dataLayer?: Queue; google_tag_manager?: Record<string, unknown> }

const guarded = new WeakSet<object>()

/** Google's own notice that the address changed, which its enhanced measurement turns into a second `page_view`. */
function isPageChange(item: unknown): boolean {
  return typeof item === 'object' && item !== null && (item as { event?: unknown }).event === 'gtm.historyChange-v2'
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
export function keepPageChangesOurs(w: Window): void {
  const tagged = w as unknown as TagWindow
  const queue = (tagged.dataLayer ??= [] as unknown[] as Queue)
  if (guarded.has(queue)) return
  const watched = (next: Queue['push']): Queue['push'] =>
    function (...items: unknown[]): number {
      const container = Object.keys(tagged.google_tag_manager ?? {}).some((id) => id.startsWith('GTM-'))
      const rest = container ? items : items.filter((item) => !isPageChange(item))
      return rest.length > 0 ? next.apply(queue, rest) : queue.length
    }
  let push = watched(queue.push)
  try {
    // Whoever reads `push` to call it from a new one gets the one before, never the new one: no circle.
    Object.defineProperty(queue, 'push', { configurable: true, get: () => push, set: (next: Queue['push']) => { push = watched(next) } })
    guarded.add(queue)
  } catch {
    // A frozen queue of somebody else's: leave it.
  }
}
