/**
 * The proxy of `defineLanguages`.
 *
 *     // proxy.ts
 *     export default createLanguagesProxy(languages);
 *     export const config = { matcher: ['/((?!api|_next|.*\\..*).*)'] };
 *
 * With rules of your own around it, take its two parts: `moved` first, `route` last, always. Every page lives under `[locale]`, so a proxy that ends in
 * `NextResponse.next()` answers 404 for the whole site.
 */
import { NextRequest, NextResponse } from 'next/server';

import { createProxy } from '../i18n/proxy';

import type { Languages } from './index';

export function createLanguagesProxy(languages: Pick<Languages, 'site' | 'home' | 'routing' | 'moved'>) {
  const intl = createProxy(languages.routing, languages.site === 'public' ? { home: languages.home } : {});

  /** A retired prefix: one 301 to the address of today, or null. Nobody keeps the answer, so a deploy can take it back. */
  const moved = (request: NextRequest): NextResponse | null => {
    const to = languages.moved(request.nextUrl.pathname, request.nextUrl.search);
    return to === null ? null : NextResponse.redirect(new URL(to, request.url), { status: 301, headers: { 'Cache-Control': 'no-store' } });
  };
  /** next-intl. `headers` reach the page. It may be asked twice for one request; a `location` in the answer means that it redirects. */
  const route = (request: NextRequest, headers?: Headers): NextResponse => intl(headers ? new NextRequest(request, { headers }) : request);

  return Object.assign((request: NextRequest): NextResponse => moved(request) ?? route(request), { moved, route });
}
