# @djangocfg/analytics

First-party product analytics for DjangoCFG. One client fans out pageviews and
custom events to django-cfg and optional GA4 transports.

## Product events

Mount `AnalyticsProvider` once (Layouts `BaseApp` does this automatically),
then use the typed React API:

```tsx
import { useAnalytics } from '@djangocfg/analytics'

const { event } = useAnalytics()
event('auth_step_viewed', { step: 'otp' })
event('checkout_started', { plan: 'pro' })
```

For browser integration code outside React, use the optional facade installed
by the provider. It is the same client — not a second transport:

```ts
window.analytics?.event('checkout_started', { plan: 'pro' })
```

Unknown product event names are accepted. Extend `AnalyticsEventMap` to make
your product's names and properties type-safe everywhere:

```ts
declare module '@djangocfg/analytics' {
  interface AnalyticsEventMap {
    'checkout_started': { plan: 'pro' | 'team' }
  }
}
```

Use stable event names as your analytics contract. Django goals and funnels are
configured against those names; do not encode dynamic identifiers in names —
put bounded, non-sensitive dimensions in `props` instead. If the events also go to Google, use lower-case letters, digits and
underscores, 40 characters at most: a dot is not allowed there.

## What the browser remembers of a visit

`visitMemory()` is one more transport. It keeps in this browser how the person came, which pages they opened and how long they were active, and sends nothing. `BaseApp` mounts it; elsewhere:

```tsx
<AnalyticsProvider transports={[djangocfg(), visitMemory({ private: [/^\/shared\//] })]}>
```

```ts
import { clearVisit, readVisit } from '@djangocfg/analytics' // also from '@djangocfg/layouts'

send({ name, email, message, visit: readVisit() }) // undefined where nobody remembers
clearVisit() // forgets everything
```

The server checks it with `visit_of(request, said)` of django-cfg's `django_leads`. One visit is all tabs until 30 idle minutes; visits and the first way in last 90 days, in one key of `localStorage`.
Addresses that open something (reset, invitation, unsubscribe, sign-in callback) are left out, `private` adds yours. The same words stand in `django_leads/visit.py`: change both.

`readTrail()` gives the last pages and presses of this document for an error report: names of controls, in memory only, never what was typed. A link is told by its path, an option of a list by its role alone; mail addresses and long numbers are masked. A person's or a file's name on a button cannot be recognised: `data-private` on the element, or above it, leaves the name out.

## Identity and funnels

Browser journeys are scoped to a host. A property can aggregate hosts, but it
does not merge anonymous visitor identities across them. Server-confirmed auth
events use the request-derived identity for their originating host, so an auth
funnel on that host can join its UI and successful-login events safely.


## GA4 package integration

react-ga4 is a small runtime dependency of @djangocfg/analytics, not a peer
that every Next.js app must install manually just to type-check the shared
layouts. It is loaded with a dynamic import only when the legacy GA4 transport
has a nonempty tracking ID; this does not add a second analytics process or
automatically create a Google script tag. For new setups, configure the
privacy mode below, where consent and allowed public routes still gate every
GA4 tag request and event. Apps without a configured GA4 ID do not dispatch it.

### One page, one page view

The transport sends every page view itself, the first one too, and both modes keep Google's own notice of a page change
out of the data layer. Without that, "Page changes based on browser history events" (enhanced measurement, on by default
in every property, and no `gtag` parameter turns it off) counts each move inside the site a second time. Nothing has to be
changed in Google. A page that also runs a Tag Manager container is left alone: clear that setting in the property there.

An address goes to Google without its query and fragment, except `utm_*`, `gclid`, `gbraid`, `wbraid` and `dclid`; the same
for the page before. Two things stay yours: what stands in the path itself, and "Site search" of enhanced measurement, which
reads `q`, `s`, `search`, `query` and `keyword` from the address by itself and sends the words (`view_search_results`). Turn it
off in the property if those words are private.

Has a path itself a secret in it? `ga4({ trackingId, page: (path) => ... })`, in `BaseApp` `analytics.googlePage`, says what Google is told instead; `null` is nothing.
On such a page the told path is the title too, and Google's own events (scroll, clicks, forms) are held back.
`GA4_ID=G-... node test/ga4-real-tag-hidden.mjs` tries that with Google's real script and sends nothing.

After a change here, or when page views look doubled: `GA4_ID=G-... node test/ga4-real-tag.mjs` tries Google's real tag in a
browser and sends nothing.

## Consent-gated Google measurement

For new GA4 integrations, use the explicit privacy mode rather than the
legacy ID-only mode. The host owns its consent choice and supplies a stable
policy at provider mount. The transport reads that choice again at every
event and subscribes to changes.

```tsx
<BaseApp analytics={{
  googleTrackingId: 'G-XXXXXXXXXX',
  googlePrivacy: {
    origin: 'https://example.com',
    consent: consentStore.isGranted,
    subscribeConsent: consentStore.subscribe,
    routes: [
      { match: /^\/$/, path: '/' },
      { match: /^\/products\/[^/]+$/, path: '/products/detail' },
    ],
    events: { sample_copy: { format: ['json', 'curl'] }, generate_lead: {} },
  },
}}>
  {children}
</BaseApp>
```

Here `consentStore` is the application's own affirmative-consent store;
its subscription must notify synchronously on withdrawal and its getter
must not treat an unknown choice as consent. Standalone users pass the same
policy to `ga4({ trackingId, privacy })`. Use literal public path templates
and finite event-property choices, not visitor-controlled values.

The strict destination loads once, only on its exact HTTPS origin, with
affirmative consent and an allowed public route. It honors DNT/GPC, refuses
another installed Google tag, suppresses the config pageview, does not pass
the account ID or raw search/title/referrer, and rejects unlisted events.
Consent changes disable or re-enable it without remounting the first-party
client. Query-only changes do not create Google pageviews. Custom events
while the vendor script is loading are dropped; trusted server-side business
facts remain the conversion authority. No ad consent is granted.

Before enabling in a real host, review the provider's property settings:
disable form tracking and site search of enhanced measurement, ad
features and any independently installed tags; inspect real browser requests
for URL/identity leakage and duplicate pageviews. The external script's
behavior and actual receiver delivery cannot be proven by an SDK unit test.
Withdrawal prevents subsequent SDK measurements and sets the Google disable
flag; it cannot undo already transmitted data or remove every vendor cookie.
The existing ID-only call remains backward-compatible and is not a consent
mechanism. First-party analytics is independent of this Google policy.
