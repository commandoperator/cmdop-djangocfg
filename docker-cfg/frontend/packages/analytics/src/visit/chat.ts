/** Where `@djangocfg/widget-chat` keeps the token of an anonymous visitor's chat, for this tab only (`createVisitorStore`). */
const KEY = 'djangocfg.chat.visitor'

/**
 * The header that lets the server find what the sender of a form did in the site's chat, for a visitor without an account; empty when they have not
 * written in it. Send it beside `visit: readVisit()`, and only to your own API: with it one can read that chat.
 *
 *     contactRequestsCreate(body, { headers: visitorChatHeaders() })
 *
 * A signed-in person needs none. `key`: the one given to `createVisitorStore`, if it is not the usual one.
 */
export function visitorChatHeaders(key: string = KEY): Record<string, string> {
  try {
    const token = typeof window === 'undefined' ? null : window.sessionStorage.getItem(`${key}.token`)
    return token ? { 'X-Visitor-Token': token } : {}
  } catch {
    return {} // a browser that keeps nothing: the form goes without it
  }
}
