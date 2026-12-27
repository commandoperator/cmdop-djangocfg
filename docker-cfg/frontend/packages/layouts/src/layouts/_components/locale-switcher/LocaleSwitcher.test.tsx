import React from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { LayoutI18nProvider } from '../../../shared/LayoutI18nProvider';
import { LocaleSwitcher } from './LocaleSwitcher';

const render = (locales: string[], variant: 'dialog' | 'dropdown') =>
  renderToString(
    <LayoutI18nProvider value={{ locale: 'en', locales, onLocaleChange: () => {} }}>
      <LocaleSwitcher variant={variant} />
    </LayoutI18nProvider>,
  );

describe('LocaleSwitcher', () => {
  it.each(['dialog', 'dropdown'] as const)('%s: nothing to switch on a site with one language', (variant) => {
    expect(render(['en'], variant)).toBe('');
    expect(render(['en', 'de'], variant)).toContain('<button');
  });

  it('without hrefFor there is no link in the page', () => {
    expect(render(['en', 'de'], 'dropdown')).not.toContain('<a ');
  });

  it('the site can bring its own link, which gets the locale', () => {
    const SiteLink = ({ locale, href, ...rest }: { locale: string; href: string }) => <a {...rest} href={`/${locale}${href}`} />;
    const html = renderToString(
      <LayoutI18nProvider value={{ locale: 'en', locales: ['en', 'de'], onLocaleChange: () => {}, hrefFor: () => '/pricing?beds=2', LocaleLink: SiteLink }}>
        <LocaleSwitcher />
      </LayoutI18nProvider>,
    );
    expect(html).toContain('href="/de/pricing?beds=2"');
  });

  it.each(['dialog', 'dropdown'] as const)('%s: the other languages are links in the closed page', (variant) => {
    const html = renderToString(
      <LayoutI18nProvider value={{ locale: 'en', locales: ['en', 'de', 'pt_BR'], onLocaleChange: () => {}, hrefFor: (l) => `/${l}/pricing` }}>
        <LocaleSwitcher variant={variant} />
      </LayoutI18nProvider>,
    );
    expect(html).toContain('<a href="/de/pricing" hrefLang="de" lang="de">');
    expect(html).toContain('<a href="/pt_BR/pricing" hrefLang="pt-BR" lang="pt-BR">');
    expect(html).not.toContain('href="/en/pricing"');
  });

  it.each([
    [{}, 'Change language: English'],
    [{ showCode: true }, 'Change language: EN, English'],
    [{ showCode: true, showTriggerLabel: false, size: 'icon' as const }, 'Change language: EN, English'],
  ])('the trigger says what it is, which language is on and what it shows: %o', (props, name) => {
    for (const variant of ['dropdown', 'dialog'] as const) {
      const html = renderToString(
        <LayoutI18nProvider value={{ locale: 'en', locales: ['en', 'de'], onLocaleChange: () => {} }}>
          <LocaleSwitcher variant={variant} {...props} />
        </LayoutI18nProvider>,
      );
      expect(html).toContain(`aria-label="${name}"`);
    }
  });
});
