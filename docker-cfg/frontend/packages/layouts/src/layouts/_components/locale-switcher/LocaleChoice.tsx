'use client';

import * as React from 'react';

/** The page in another language: `hrefFor('de')` -> `/de/pricing`. */
export type LocaleHref = (locale: string) => string;

/**
 * The site's own link, given `href`, `locale`, `hrefLang`, `lang` and `onClick`; next-intl's `Link` fits. It goes to the page and remembers the
 * choice by itself, so `onLocaleChange` is not called.
 */
export type LocaleLinkComponent = React.ElementType;

export const LocaleLinkContext = React.createContext<LocaleLinkComponent | undefined>(undefined);

export interface LocaleChoiceProps extends Omit<React.HTMLAttributes<HTMLElement>, 'onSelect'> {
  code: string;
  active: boolean;
  hrefFor?: LocaleHref;
  onSelect: (code: string) => void;
  /** After a click that a link of the site takes care of: the list closes. */
  onFollow?: () => void;
}

/** `pt_BR` -> `pt-BR`: what `lang` and `hreflang` take. */
export const languageTag = (code: string) => code.replaceAll('_', '-');

const plainClick = (e: React.MouseEvent) => e.button === 0 && !(e.metaKey || e.ctrlKey || e.shiftKey || e.altKey);

/**
 * One language of a list: a button, or with `hrefFor` a real link, for search engines and for "open in a new tab".
 *
 * A plain click runs `onSelect` in both cases, so the site's `onLocaleChange` stays the one place that remembers the choice. The link is a plain
 * `<a>` and not the app's `Link`: a locale-aware `Link` would put the present language in front of the address.
 */
export const LocaleChoice = React.forwardRef<HTMLElement, LocaleChoiceProps>(function LocaleChoice(
  { code, active, hrefFor, onSelect, onFollow, onClick, ...rest },
  ref,
) {
  const SiteLink = React.useContext(LocaleLinkContext);
  const choose = (e: React.MouseEvent<HTMLElement>) => {
    onClick?.(e);
    if (hrefFor) {
      if (!plainClick(e)) return;
      if (SiteLink) return onFollow?.();
      e.preventDefault();
    }
    onSelect(code);
  };
  if (!hrefFor) {
    return <button aria-current={active ? 'true' : undefined} {...rest} ref={ref as React.Ref<HTMLButtonElement>} type="button" onClick={choose} />;
  }
  const Anchor = SiteLink ?? 'a';
  return (
    <Anchor
      {...rest}
      {...(SiteLink ? { locale: code } : {})}
      ref={ref as React.Ref<HTMLAnchorElement>}
      href={hrefFor(code)}
      hrefLang={languageTag(code)}
      lang={languageTag(code)}
      onClick={choose}
      aria-current={active ? 'page' : undefined}
    />
  );
});

/** The links of the other languages while the list is closed: it is not in the page's HTML then, and a crawler opens no menus. */
export function LocaleLinks({ locale, locales, hrefFor }: { locale: string; locales: string[]; hrefFor: LocaleHref }) {
  const SiteLink = React.useContext(LocaleLinkContext);
  const Anchor = SiteLink ?? 'a';
  return (
    <span hidden>
      {locales.filter((code) => code !== locale).map((code) => (
        <Anchor key={code} {...(SiteLink ? { locale: code } : {})} href={hrefFor(code)} hrefLang={languageTag(code)} lang={languageTag(code)}>
          {languageTag(code)}
        </Anchor>
      ))}
    </span>
  );
}
