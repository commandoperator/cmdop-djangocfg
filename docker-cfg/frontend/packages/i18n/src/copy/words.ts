import { createElement, use, useEffect, useMemo, useSyncExternalStore, type ReactElement } from 'react'

import { useLocaleOptional } from '../context'
import { resolveLocale, type Dictionaries, type Locale } from './locales'

/** What the browser gets: English, and a file for each other language. A missing language fails `tsc`. */
export type WordFiles<T> = Readonly<Record<Exclude<Locale, 'en'>, () => Promise<T>>>

/**
 * Where a package's words come from. Two files say it, and the package's `imports` choose between them:
 * `"#my-words": { "browser": "./words.browser.ts", "default": "./words.ts" }`. The server holds every language, the browser its own.
 */
export type WordsSource<T> =
  | { readonly id: string; readonly all: Dictionaries<T> }
  | { readonly id: string; readonly en: T; readonly files: WordFiles<T> }

export interface WordsKit<T> {
  /**
   * The words for the active language: the `locale` prop, else the `@djangocfg/i18n` provider, else English. What the server drew waits
   * for its words before it wakes up, so it never turns English. What is first drawn in the browser reads English until they are here.
   */
  useCopy(locale?: string): T
  /** The bundled locale `useCopy` resolved to; feed it to `plural()`. */
  useLocale(locale?: string): Locale
  /**
   * Puts the words that the server drew with into the page, so that waking up waits for no file. Render it once, in the root of what uses
   * the kit. Draws nothing in English.
   */
  Words(props: { locale?: string }): ReactElement | null
  /** Loads one language. Await it beside the `import()` of a part that is first drawn in the browser. */
  ready(tag?: string | null): Promise<void>
}

const json = (words: unknown): string => JSON.stringify(words).replace(/</g, '\\u003c')

export function createWords<T extends object>(source: WordsSource<T>): WordsKit<T> {
  const known = new Map<Locale, T>()
  const loading = new Map<Locale, Promise<void>>()
  const lost = new Set<Locale>()
  const listeners = new Set<() => void>()

  function find(locale: Locale): T | undefined {
    if ('all' in source) return source.all[locale]
    if (locale === 'en') return source.en
    const held = known.get(locale)
    if (held || typeof document === 'undefined') return held
    const inPage = document.querySelector(`script[data-words="${source.id}"][data-locale="${locale}"]`)?.textContent
    if (!inPage) return undefined
    const words: T = JSON.parse(inPage)
    known.set(locale, words)
    return words
  }

  function load(locale: Locale): Promise<void> {
    if (locale === 'en' || 'all' in source || find(locale)) return Promise.resolve()
    let going = loading.get(locale)
    if (!going) {
      // A file that cannot come leaves the words English; the next part that asks tries again.
      going = source.files[locale]().then(
        (words) => {
          known.set(locale, words)
          for (const tell of listeners) tell()
        },
        () => {
          lost.add(locale)
          loading.delete(locale)
        },
      )
      loading.set(locale, going)
    }
    return going
  }

  const subscribe = (tell: () => void) => {
    listeners.add(tell)
    return () => void listeners.delete(tell)
  }

  function useLocale(locale?: string): Locale {
    const fromProvider = useLocaleOptional()
    return resolveLocale(locale ?? fromProvider)
  }

  function useFound(locale: Locale): T | undefined {
    let wakingUp = false
    const words = useSyncExternalStore(
      subscribe,
      () => find(locale),
      () => {
        wakingUp = true
        return find(locale)
      },
    )
    // The server's text stays on the screen meanwhile.
    if (wakingUp && !words && !lost.has(locale)) use(load(locale))
    useEffect(() => {
      if (!words) void load(locale)
    }, [words, locale])
    return words
  }

  const english = 'all' in source ? source.all.en : source.en
  const pageLanguage = () => (typeof document === 'undefined' ? null : document.documentElement.lang)

  // A part that came after the page (a dialog, the next page): its words are on their way before it is drawn.
  if (typeof document !== 'undefined' && document.readyState !== 'loading') void load(resolveLocale(pageLanguage()))

  return {
    useLocale,
    useCopy: (locale) => useFound(useLocale(locale)) ?? english,
    Words({ locale }) {
      const resolved = useLocale(locale)
      const words = useFound(resolved)
      const html = useMemo(() => (words && resolved !== 'en' ? json(words) : ''), [words, resolved])
      if (!html) return null
      return createElement('script', {
        type: 'application/json',
        'data-words': source.id,
        'data-locale': resolved,
        dangerouslySetInnerHTML: { __html: html },
      })
    },
    ready: (tag) => load(resolveLocale(tag ?? pageLanguage())),
  }
}
