# @djangocfg/demo

Minimal Next.js shell wired to `django-cfg` — the smallest app that
shows how all the framework pieces fit together. UI primitives,
component variants, and interaction demos live in
[`apps/storybook`](../storybook); this app is intentionally **not** a
component showcase.

## What this demonstrates

- App shell via `BaseApp` from `@djangocfg/layouts` (theme + i18n + auth wiring).
- `next-intl` routing with `en` / `ru` / `ko`, merging
  `@djangocfg/i18n` base translations with app-specific ones.
- A session-scoped query cache for the dashboard and settings under `/private`.
- The drop-in sign-in flow from `<AuthLayout />` in `@djangocfg/layouts`.
- `sitemap.ts` / `robots.ts` / `manifest.ts` via `@djangocfg/nextjs`
  helpers.

## Pages by route, before the locale prefix

```
/                      → public landing
/auth                  → sign-in (AuthLayout from @djangocfg/layouts)
/realtime              → live topics against apps/realtime_demo (Django ASGI on :8000)
/assistant             → assistant
/connect/mcp/authorize → consent when NEXT_PUBLIC_DEMO_PUBLIC_MCP=true
/private               → dashboard (sign-in required)
/private/settings      → theme and language (sign-in required)
/legal/privacy         → placeholder
/legal/terms           → placeholder
```

## Run

```bash
cp .env.example .env.local        # set NEXT_PUBLIC_API_URL to your Django host
pnpm install
pnpm --filter @djangocfg/demo dev # http://localhost:3010
```

## Production routing

[`i18n/routing.ts`](i18n/routing.ts) declares an app with English, Russian and Korean.
The proxy, switcher, settings and sign-in links use this declaration. A bare address
such as `/contact` follows the saved language or the browser preference. Explicit
addresses such as `/en/contact` keep their language even after a choice in another tab.
A language change keeps the query and the fragment. `/healthz` bypasses language routing.

Keep `prefix: 'always'` for this starter. The standalone check binds the server
to `127.0.0.1`. With Next.js 16.4.5 and a forwarded HTTPS request the internal rewrite
to `/en` tried to reach the plain HTTP listener over TLS. The same build behind a proxy
with the server bound to `0.0.0.0` served the bare English pages successfully.
The demo build and deployment checks also expect `/en` to be a final address.

## Session and language across tabs

[`AppLayout`](app/_layouts/AppLayout.tsx) passes the app’s routing configuration
to `BaseApp`. It selects `queryScope="session"` for the private root and its
descendants. Public pages and the sign-in flow stay in app scope, so the
success screen can finish before redirecting. Keep one provider mounted.

With SSO off, open `/ru/private` and `/en/private` in the same browser after
sign-in. Settings in the first tab should open `/ru/private/settings` even
after the second tab changes the locale cookie. On session loss each tab
should return to its own language’s sign-in page. On account replacement,
the previous name should disappear while the new profile loads.

## Single sign-in host (optional)

The demo doubles as the reference for the "one sign-in host for the subdomains" setup
(docs → *One sign-in host for subdomains*). It is one switch, `NEXT_PUBLIC_SSO=true`:

| Where it runs | `NEXT_PUBLIC_SITE_URL` | Behaviour |
|---|---|---|
| The sign-in host | `https://auth.example.com` | The form at `/auth`; after sign-in it returns the visitor to a validated `?next=`. Never redirects, needs no session. |
| Any other app of the family | `https://my.example.com` | No form: a signed-out visitor of `/private` goes to `https://auth.example.com/auth?next=<page>` (the proxy does it before render) and is sent back. |
| `localhost` | `http://localhost:3010` | No common domain, so SSO is off and the demo uses its own `/auth` as before (one console line). |

That is all the app code: `auth={{ sso: true }}` in [`AppLayout`](app/_layouts/AppLayout.tsx) and
`createSsoMiddleware` in [`proxy.ts`](proxy.ts). Everything else (cookie on `.example.com`, the `next` check, the
redirect loop guard) is in `@djangocfg/api` / `@djangocfg/nextjs`. Register one OAuth redirect URI,
`https://auth.example.com/auth?provider=google`.

## Customize

- **Brand / metadata**: `app/_core/settings.ts`
- **Sitemap entries**: `app/sitemap.ts`
- **Disallow rules**: `app/robots.ts`
- **Theme tokens & fonts**: `app/_core/globals.css` (+ `@theme` block)
- **i18n strings**: `i18n/locales/{en,ru,ko}.ts` (add a locale → also
  update `i18n/routing.ts` and `i18n/request.ts`)
- **Routes & private menu**: `app/_routes/{public,private}.ts`

## Not included on purpose

- Component galleries — see [`apps/storybook`](../storybook).
- Generated API clients — wire your own with `make api` from the
  Django project; the demo only consumes the framework auth context.
- Debuger / monitor extras — add them when you actually
  need them; the demo keeps deps thin.
