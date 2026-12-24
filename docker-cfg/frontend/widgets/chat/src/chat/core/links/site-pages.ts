/**
 * The pages of this site an assistant may link to, as the host lists them. `*` stands for one part of a path, `**` at the end for any
 * number of parts: `/catalog/*` is every item, `/help/**` the whole section. Paths are written without the locale prefix.
 */
export type SitePage = string | { path: string; title?: string };

/** As much as the server reads (django-cfg `agent/chat/page.py`). */
export const MAX_SITE_PAGES = 60;

const PATH = /^\/(?!\/)[^\s?#"'`<>\\()[\]{}]{0,199}$/;
const LOCALE = /^[a-z]{2}(?:-[A-Za-z]{2,4})?$/;

const parts = (path: string) => path.split('/').filter((part) => part !== '');

/** The list as it goes on the wire and is matched: usable paths only, at most `MAX_SITE_PAGES`. */
export function sitePageList(pages: readonly SitePage[] | undefined): { path: string; title?: string }[] | undefined {
  if (pages === undefined) return undefined;
  return pages
    .map((page) => (typeof page === 'string' ? { path: page } : page))
    .filter((page) => PATH.test(page.path))
    .slice(0, MAX_SITE_PAGES)
    .map(({ path, title }) => (title ? { path, title: title.slice(0, 80) } : { path }));
}

function matches(asked: readonly string[], pattern: readonly string[]): boolean {
  const open = pattern[pattern.length - 1] === '**';
  const fixed = open ? pattern.slice(0, -1) : pattern;
  if (open ? asked.length < fixed.length : asked.length !== fixed.length) return false;
  return fixed.every((part, index) => part === '*' || part === asked[index]);
}

/** Whether `href` (a path of this app, with or without its locale prefix) is one of the listed pages. No list: every path is. */
export function isSitePage(href: string, pages: readonly SitePage[] | undefined): boolean {
  const list = sitePageList(pages);
  if (list === undefined) return true;
  let path = href.split(/[?#]/, 1)[0] ?? '';
  try {
    path = decodeURI(path);
  } catch {
    /* a broken escape: compared as it is */
  }
  const asked = parts(path);
  // A prefix that only looks like a locale (`/ab/x`) is tried both ways: as a part of the path, and without it.
  const readings = asked[0] !== undefined && LOCALE.test(asked[0]) ? [asked, asked.slice(1)] : [asked];
  return list.some((page) => readings.some((reading) => matches(reading, parts(page.path))));
}
