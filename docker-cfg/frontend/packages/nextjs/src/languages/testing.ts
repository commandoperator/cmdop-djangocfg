/**
 * What went wrong with languages on real sites, as one test of yours:
 *
 *     test('the languages hold', () => checkLanguages(languages, proxy, { page: '/pricing/' }));
 *
 * It asks your own proxy, whatever else stands in it, and throws one error that names every fault. For the live site, where the edge has its say, there is
 * `languages-check.mjs` in the shared practice.
 */
import { NextRequest } from 'next/server';

import { LOCALE_COOKIE } from '../i18n/shared-locale';

import type { Languages } from './index';

type Answer = { status: number; headers: Headers };
type Reader = { chose?: string; speaks?: string };

export async function checkLanguages(
  languages: Languages,
  proxy: (request: NextRequest) => Answer | undefined | Promise<Answer | undefined>,
  { page, origin = 'https://site.test' }: { /** A page besides `/`, without its language: `/pricing/`. */ page: string; origin?: string },
): Promise<void> {
  const faults: string[] = [];
  const ask = async (path: string, { chose, speaks }: Reader = {}) => {
    const headers = new Headers({ host: new URL(origin).host });
    if (chose) headers.set('cookie', `${LOCALE_COOKIE}=${chose}`);
    if (speaks) headers.set('accept-language', speaks);
    const answer = await proxy(new NextRequest(new URL(path, origin), { headers }));
    const to = answer?.headers.get('location');
    const at = to ? new URL(to, origin) : null;
    return {
      status: answer?.status ?? 200, to: at && at.pathname + at.search, cookie: Boolean(answer?.headers.has('set-cookie') || answer?.headers.has('x-middleware-set-cookie')),
      kept: !/private|no-store/.test(answer?.headers.get('cache-control') ?? ''),
      page: answer?.headers.get('x-middleware-rewrite') && new URL(answer.headers.get('x-middleware-rewrite')!, origin).pathname,
    };
  };
  const who = ({ chose, speaks }: Reader) => [chose && `who chose ${chose}`, speaks && `whose browser speaks ${speaks}`].filter(Boolean).join(' and ') || 'who says nothing';
  const same = (a: string | null, b: string) => (a ?? '').replace(/\/(?=$|\?)/, '') === b.replace(/\/(?=$|\?)/, '');
  const { codes, default: first } = languages;
  const others = codes.filter((code) => code !== first);

  // A search engine names neither a language nor a choice, and gets every address as it is.
  for (const code of codes) {
    for (const path of [languages.path('/', code), languages.path(page, code)]) {
      const answer = await ask(path);
      if (answer.to) faults.push(`${path} redirects a search engine to ${answer.to}`);
      else if (answer.status !== 200) faults.push(`${path} answers a search engine with ${answer.status}`);
      if (languages.site === 'public' && answer.cookie) faults.push(`${path} sets a cookie, so no edge keeps it`);
    }
  }

  const readers: Reader[] = others.flatMap((code) => [{ speaks: code }, { chose: code, speaks: first }, { chose: first, speaks: code }]);
  for (const reader of readers) {
    const wanted = reader.chose ?? reader.speaks!;
    const home = await ask('/', reader);
    if (languages.site === 'public') {
      for (const code of codes) {
        const path = languages.path(page, code);
        const answer = await ask(path, reader);
        if (answer.to || answer.status !== 200) faults.push(`${path} answers a reader ${who(reader)} with ${answer.to ? `a redirect to ${answer.to}` : answer.status}: its answer is kept for everybody`);
      }
      const follows = languages.home === 'detect' || (languages.home === 'choice' && reader.chose);
      const meant = follows ? wanted : first;
      const goal = languages.path('/', meant);
      if (goal === '/' ? home.to : !same(home.to, goal)) faults.push(`/ sends a reader ${who(reader)} to ${home.to ?? 'nowhere'}, and it should be ${meant}`);
      if (follows && home.to && home.kept) faults.push(`/ redirects a reader ${who(reader)}, and an edge may keep that answer for everybody`);
    } else if (reader.chose) {
      // A bare address follows the cookie. An explicit prefix belongs to the tab that opened it.
      for (const [path, answer] of [['/', home], [page, await ask(page, reader)]] as const) {
        const ends = answer.to ?? path;
        if (!same(ends, languages.path(path, wanted))) faults.push(`${path} forgets the choice of a reader ${who(reader)}: ${ends}`);
      }
      for (const code of codes) {
        const path = languages.path(page, code);
        if (same(path, page)) continue;
        const answer = await ask(path, reader);
        if (answer.to || answer.status !== 200) faults.push(`${path} does not keep its explicit language for a reader ${who(reader)}`);
      }
    }
  }

  // Retired prefixes: one hop for good, to an address that answers itself, with the query.
  const old = [...Object.entries(languages.retired), ...(languages.moved(`/${first}/`) === null ? [] : [[first, first]])] as [string, string][];
  for (const [prefix, target] of old) {
    for (const written of new Set([prefix, prefix.toLowerCase(), prefix.toUpperCase()])) {
      const from = `/${written}${page}?a=1`;
      const answer = await ask(from);
      const goal = `${languages.path(page, target)}?a=1`;
      if (![301, 308].includes(answer.status) || answer.to !== goal) faults.push(`${from} answers ${answer.status}${answer.to ? ` to ${answer.to}` : ''}, and it should be one 301 to ${goal}`);
      else if ((await ask(goal)).to) faults.push(`${from} takes more than one hop`);
    }
  }

  // What only looks like a language is a page that does not exist, never a language.
  for (const path of ['/zz-zz/', '/wp-login']) {
    const answer = await ask(path);
    if (answer.page && !answer.page.startsWith(`/${first}/`)) faults.push(`${path} is taken for a language: ${answer.page}`);
  }
  if (faults.length) throw new Error(`The languages do not hold:\n  ${[...new Set(faults)].join('\n  ')}`);
}
