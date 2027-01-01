'use client';

import { ReactNode } from 'react';

import { settings } from '@core/settings';
import { routes } from '@routes/public';
import { privateRoutes } from '@routes/private';
import { BaseApp } from '@djangocfg/layouts';
import { usePathname } from '@djangocfg/nextjs/i18n/navigation';
import { useChangeLocale, useLocale } from '@djangocfg/nextjs/i18n/client';

import { languages, routing, supportedLocales } from '../../i18n/routing';

/**
 * Top-level app shell — wires theme, i18n, and the framework auth
 * context exactly the way every real `@djangocfg/*` Next.js app does.
 * Page-specific chrome (navbars, sidebars) sits inside the route
 * groups under `(pages)/...`.
 *
 * BaseApp provides the one QueryClient (django-cfg's defaults) the generated
 * hooks use; a query whose view is `invalidated_by` a topic refetches on it.
 *
 * Realtime is BaseApp's default: the socket is ws(s)://<auth.apiUrl>/ws
 * (NEXT_PUBLIC_API_URL) and opens only when a page calls useTopic (/realtime).
 */
export function AppLayout({ children }: { children: ReactNode }) {
  const locale = useLocale();
  const changeLocale = useChangeLocale(languages);

  // Keep the sign-in flow mounted through success. Only the private subtree
  // needs a fresh cache on logout or a new session, even for the same user.
  const pathname = usePathname();
  const inCabinet = pathname === privateRoutes.dashboard || pathname.startsWith(`${privateRoutes.dashboard}/`);

  // Each tab owns its locale. SSO still recognizes the shared sign-in path.
  const sso = process.env.NEXT_PUBLIC_SSO === 'true';
  const authPath = sso ? routes.auth : languages.path(routes.auth, locale);

  return (
    <BaseApp
      queryScope={inCabinet ? 'session' : 'app'}
      project={settings.app.name}
      theme={{ defaultTheme: 'system', storageKey: 'djangocfg-demo-theme' }}
      i18n={{ locale, locales: supportedLocales, onLocaleChange: changeLocale, hrefFor: (code) => languages.path(pathname, code), routing }}
      // Offered on the second visit; `?install-prompt=1` shows it at once.
      pwaInstall={{ hideOn: [routes.auth] }}
      auth={{
        apiUrl: settings.api.baseUrl,
        // One sign-in host for the subdomains (README → "Single sign-in host"). Off unless NEXT_PUBLIC_SSO=true; the host is
        // derived from NEXT_PUBLIC_SITE_URL (auth.<apex>), and on that very host the same flag means "I am the sign-in".
        ...(sso ? { sso: true as const } : {}),
        routes: {
          auth: authPath,
          defaultCallback: languages.path(privateRoutes.dashboard, locale),
          defaultAuthCallback: authPath,
        },
      }}
    >
      {children}
    </BaseApp>
  );
}
