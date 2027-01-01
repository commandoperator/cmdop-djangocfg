import type { createRouting } from './routing';

export type LocaleRouting = Pick<ReturnType<typeof createRouting>, 'locales' | 'defaultLocale' | 'localePrefix'>;

export function prefixMode({ localePrefix }: LocaleRouting) {
  if (typeof localePrefix !== 'object') return localePrefix ?? 'always';
  if ('prefixes' in localePrefix && Object.keys(localePrefix.prefixes ?? {}).length) {
    throw new Error('Custom locale prefixes require the app’s own URL builder');
  }
  return localePrefix.mode;
}

export function localeSegment(locale: string, defaultLocale: string | undefined, mode: ReturnType<typeof prefixMode> = 'always') {
  return mode === 'never' || (mode === 'as-needed' && locale === defaultLocale) ? undefined : locale;
}
