import { describe, expect, it } from 'vitest'
import { renderToString } from 'react-dom/server'
import { I18nProvider } from '@djangocfg/i18n'
import * as locales from '@djangocfg/i18n/locales'
import { Toaster } from './index'

describe('notification region follows the host locale', () => {
  for (const [locale, translations] of Object.entries(locales)) {
    it(`uses the ${locale} notification region`, () => {
      const html = renderToString(
        <I18nProvider locale={locale === 'ptBR' ? 'pt-BR' : locale} translations={translations}>
          <Toaster />
        </I18nProvider>,
      )
      expect(html).toContain(`aria-label="${translations.ui.notifications.region} alt+T"`)
      expect(translations.ui.notifications.dismiss.trim()).not.toBe('')
    })
  }

  it('keeps the English standalone fallback', () => {
    expect(renderToString(<Toaster />)).toContain('aria-label="Notifications alt+T"')
  })

  it('preserves explicit host labels', () => {
    expect(renderToString(<Toaster containerAriaLabel="Host notifications" />))
      .toContain('aria-label="Host notifications alt+T"')
  })
})
