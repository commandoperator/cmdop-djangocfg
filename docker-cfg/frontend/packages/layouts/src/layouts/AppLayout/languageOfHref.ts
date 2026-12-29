/**
 * An address that names its language already (`/ru/auth`, as `auth.routes` has it) must not get it a second time: next-intl's `Link` puts the
 * language before every address, and `/ru/ru/auth` is no page. Returns the address without it, and the language when it is there.
 */
export function languageOfHref(href: string, locales: readonly string[]): { href: string; locale?: string } {
  const found = /^\/([^/?#]+)(?=[/?#]|$)/.exec(href)?.[1];
  if (!found || !locales.includes(found)) return { href };
  const rest = href.slice(found.length + 1);
  return { href: rest.startsWith('/') ? rest : `/${rest}`, locale: found };
}
