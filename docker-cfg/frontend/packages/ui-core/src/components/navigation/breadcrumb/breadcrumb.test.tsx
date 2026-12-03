import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { I18nProvider } from '@djangocfg/i18n'
import * as locales from '@djangocfg/i18n/locales'
import { Breadcrumb } from './breadcrumb'
import { BreadcrumbNavigation } from './breadcrumb-navigation'

const items = [{ label: 'Home', href: '/' }, { label: 'Current' }]

describe('breadcrumb navigation landmark', () => {
  for (const [locale, translations] of Object.entries(locales)) {
    it(`localizes both primitives for ${locale}`, () => {
      const html = renderToStaticMarkup(
        <I18nProvider locale={locale === 'ptBR' ? 'pt-BR' : locale} translations={translations}>
          <Breadcrumb /><BreadcrumbNavigation items={items} />
        </I18nProvider>,
      )
      const label = translations.ui.breadcrumb.label
      expect(label.trim()).not.toBe('')
      expect(html.split(`aria-label="${label}"`)).toHaveLength(3)
      expect(html).toContain('aria-current="page"')
    })
  }
  it('retains the standalone English fallback', () => {
    expect(renderToStaticMarkup(<BreadcrumbNavigation items={items} />)).toContain('aria-label="Breadcrumb"')
  })
  it('retains native and composed host overrides', () => {
    expect(renderToStaticMarkup(<Breadcrumb aria-label="Host trail" />)).toContain('aria-label="Host trail"')
    expect(renderToStaticMarkup(<BreadcrumbNavigation items={items} ariaLabel="Host trail" />)).toContain('aria-label="Host trail"')
  })
})
