'use client';

import type { ReactNode } from 'react';

import { BaseApp } from '@djangocfg/layouts';

/** The framework shell every @djangocfg app mounts: theme, query client and the auth context `AuthLayout` reads. */
export function Providers({ children }: { children: ReactNode }) {
  return (
    <BaseApp
      project="build-fixture"
      i18n={{ locale: 'en', locales: ['en', 'de'], onLocaleChange: () => {}, hrefFor: (locale) => `/${locale}` }}
      theme={{ defaultTheme: 'system', storageKey: 'build-fixture-theme' }}
      auth={{
        apiUrl: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000',
        routes: { auth: '/auth', defaultCallback: '/', defaultAuthCallback: '/auth' },
      }}
    >
      {children}
    </BaseApp>
  );
}
