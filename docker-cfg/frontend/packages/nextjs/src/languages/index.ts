/**
 * The languages of a site, said once.
 *
 *     // i18n/languages.ts
 *     export const languages = defineLanguages({
 *       site: 'public', siteUrl: 'https://example.com', default: 'en', trailingSlash: true,
 *       languages: [{ code: 'en', og_locale: 'en_US' }, { code: 'ru', og_locale: 'ru_RU' }, { code: 'es', indexable: false }],
 *       retired: { ko: 'en' },
 *     });
 *
 * Out of it come the routing, the proxy (`@djangocfg/nextjs/languages/proxy`), canonical and hreflang, the paths for `next.config`, and a test
 * (`@djangocfg/nextjs/languages/testing`). This file knows neither React nor a request, so `next.config.ts`, a script and the browser may read it.
 */
import { createRouting } from '../i18n/routing';

import type { LocaleCode } from '@djangocfg/i18n';

export interface SiteLanguage {
  code: string;
  name?: string;
  /** Search engines may keep its pages: hreflang names them. A language that is served but not indexed yet says `false`. */
  indexable?: boolean;
  /** Known, and not served yet: its addresses are a 404. */
  planned?: boolean;
  og_locale?: string;
  dir?: 'ltr' | 'rtl';
}

export interface LanguagesConfig<L extends SiteLanguage> {
  /**
   * `public`: an edge keeps the pages for everybody, so an address says its language and no page sets a cookie. `app`: people sign in, nothing is kept,
   * and the language that somebody chose holds on every address. There is no default: the wrong one sends one reader's language to all.
   */
  site: 'public' | 'app';
  default: string;
  languages: readonly L[];
  /** The origin for canonical and hreflang, `https://example.com`. */
  siteUrl?: string;
  /** Of the languages in the addresses: by default all but the default one have a prefix. */
  prefix?: 'as-needed' | 'always';
  /** The same as in `next.config`. */
  trailingSlash?: boolean;
  /** Old prefixes and the served language that each moves to for good. */
  retired?: Readonly<Record<string, string>>;
  /**
   * Only for a public site: what decides the language of `/`. `choice` and `detect` look at the reader, so the edge must not keep `/`;
   * `languages-check.mjs` of the shared practice shows whether it does.
   */
  home?: 'address' | 'choice' | 'detect';
}

const RIGHT_TO_LEFT = new Set(['ar', 'arc', 'ckb', 'dv', 'fa', 'he', 'ps', 'sd', 'ug', 'ur', 'yi']);
const split = (path: string): [string, string] => { const at = path.search(/[?#]/); return at < 0 ? [path, ''] : [path.slice(0, at), path.slice(at)]; };

export function defineLanguages<const L extends SiteLanguage>(config: LanguagesConfig<L>) {
  const { site, languages, retired = {}, prefix = 'as-needed', trailingSlash = false, home } = config;
  const fault = (text: string): never => { throw new Error(`defineLanguages: ${text}`); };
  const all = new Map(languages.map((language) => [language.code, language]));
  const served = languages.filter((language) => !language.planned);
  const codes = served.map(({ code }) => code);
  const lower = new Map(codes.map((code) => [code.toLowerCase(), code]));
  const byDefault = config.default;
  if (site !== 'public' && site !== 'app') fault('`site` is `public` (an edge keeps the pages) or `app` (people sign in)');
  if (all.size !== languages.length) fault('a language stands there twice');
  if (!codes.includes(byDefault)) fault(`the default ${byDefault} is not served`);
  if (home && site === 'app') fault('`home` is for a public site; in an app the choice holds on every address');
  const moves = new Map(Object.entries(retired).map(([from, to]) => {
    // Browsers and search engines remember a 301: a language that is served would redirect away from itself for good.
    if (lower.has(from.toLowerCase())) fault(`${from} is served and retired at once`);
    if (!codes.includes(to)) fault(`${from} is retired to ${to}, which is not served`);
    return [from.toLowerCase(), to] as const;
  }));
  const origin = config.siteUrl ? new URL(config.siteUrl).origin : '';
  const indexed = served.filter((language) => language.indexable !== false).map(({ code }) => code);

  /** `/pricing` or `/pricing?page=2` as the browser sees it in a language. */
  const path = (page: string, locale: string): string => {
    const [bare, rest] = split(page);
    const segments = bare.split(/[/\\]+/).filter(Boolean);
    if (locale !== byDefault || prefix === 'always') segments.unshift(locale);
    // A file has no final slash, whatever the pages have.
    const slash = trailingSlash && !/\.[a-z0-9]+$/i.test(segments.at(-1) ?? '');
    return `/${segments.join('/')}${segments.length && slash ? '/' : ''}${rest}`;
  };
  const url = (page: string, locale: string): string => {
    if (!origin) fault('`siteUrl` is missing, and canonical and hreflang need whole addresses');
    return `${origin}${path(page, locale)}`;
  };
  /** The language of an address and the page without it. */
  const read = (pathname: string): { locale: string; page: string } => {
    const [, first = '', rest = ''] = /^\/([^/]*)(.*)$/.exec(pathname) ?? [];
    return codes.includes(first) ? { locale: first, page: rest || '/' } : { locale: byDefault, page: pathname || '/' };
  };
  /** The indexed languages in which a page exists. `exists` is what the page knows about itself; without it the page is there in every one. */
  const indexedIn = (exists?: readonly string[]) => (exists ? indexed.filter((code) => exists.includes(code)) : indexed);

  return {
    site,
    home: home ?? 'address',
    default: byDefault,
    /** The served languages, in the order they were given. */
    codes,
    indexed,
    languages: served as readonly L[],
    retired: Object.fromEntries(Object.entries(retired)) as Readonly<Record<string, string>>,
    /** For next-intl: `createNavigation(languages.routing)`, `BaseApp`, `createRequestConfig`. */
    routing: createRouting({
      locales: codes as LocaleCode[], defaultLocale: byDefault as LocaleCode, localePrefix: prefix, alternateLinks: false,
      ...(site === 'public' ? { localeCookie: false as const } : {}),
    }),
    get: (locale: string): L | undefined => all.get(locale),
    dir: (locale: string): 'ltr' | 'rtl' => all.get(locale)?.dir ?? (RIGHT_TO_LEFT.has(locale.split('-')[0]!.toLowerCase()) ? 'rtl' : 'ltr'),
    path,
    url,
    read,
    /** May search engines keep this page in this language? If not, the page says `noindex`. */
    isIndexed: (locale: string, exists?: readonly string[]): boolean => indexedIn(exists).includes(locale),
    /**
     * `alternates` of Next's metadata. hreflang names only what may be indexed, and a page that may not be names nobody. `exists`: the languages in which
     * this page has its text. A paged list hands its query over, `/genre?page=2`: that is its own canonical, and the same page of the other languages stands
     * beside it. Where they may be shorter, `exists: [locale]` leaves the canonical alone.
     */
    alternates(page: string, locale: string, exists?: readonly string[]) {
      const canonical = url(page, locale);
      const there = indexedIn(exists);
      if (there.length < 2 || !there.includes(locale)) return { canonical };
      const first = there.includes(byDefault) ? byDefault : there[0]!;
      return { canonical, languages: { ...Object.fromEntries(there.map((code) => [code, url(page, code)])), 'x-default': url(page, first) } as Record<string, string> };
    },
    /** The entries of one page for `app/sitemap.ts`: each language with the same alternates as in the page. */
    sitemap(page: string, exists?: readonly string[]) {
      return indexedIn(exists).map((code) => {
        const { canonical, languages: others } = this.alternates(page, code, exists);
        return others ? { url: canonical, alternates: { languages: others } } : { url: canonical };
      });
    },
    /** Where an address under a retired prefix, or under the needless one of the default language, has moved to. In one hop, its query kept. */
    moved(pathname: string, search = ''): string | null {
      const [, first = '', rest = ''] = /^\/([^/]*)(.*)$/.exec(pathname) ?? [];
      const target = moves.get(first.toLowerCase()) ?? (prefix === 'as-needed' && first.toLowerCase() === byDefault.toLowerCase() ? byDefault : undefined);
      return target ? path(rest || '/', target) + (search === '?' ? '' : search) : null;
    },
    /** `en|ru|pt-BR`, for a pattern of your own. */
    pattern: codes.join('|'),
    /** Pages in every language, as `source` of `headers()` and `redirects()` in `next.config`: `/film/:id` and `/:locale(en|ru)/film/:id`. */
    sources: (...pages: string[]): string[] => pages.flatMap((page) => [page, `/:locale(${codes.join('|')})${page === '/' ? '' : page}`]),
    /**
     * `source` of an `afterFiles` rewrite for what is no address of the site: `/config.json`, `/x.env/title`, `/film/a.php`. A proxy that skips files lets these
     * through to `app/[locale]` with `x.env` as the language, and the page asks its data before the layout says 404. `routes` are your folders beside `[locale]`.
     */
    unknownAddresses: (routes: readonly string[] = ['api']): string => `/:address((?!(?:${[...codes, ...routes].join('|')})(?:/|$)).+)`,
  };
}

export type Languages<L extends SiteLanguage = SiteLanguage> = ReturnType<typeof defineLanguages<L>>;
