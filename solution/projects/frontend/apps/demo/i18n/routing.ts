import { createRouting } from '@djangocfg/nextjs/i18n/routing';

export const supportedLocales = ['en', 'ru', 'ko'] as const;

// Standalone Next.js and next-intl's internal default-locale rewrite can
// re-enter proxy routing. Explicit locale URLs avoid the rewrite loop.
export const routing = createRouting({
  locales: [...supportedLocales],
  defaultLocale: 'en',
  localePrefix: 'always',
});
