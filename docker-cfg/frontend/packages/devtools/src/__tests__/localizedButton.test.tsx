// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { renderToString } from 'react-dom/server'
import { I18nProvider } from '@djangocfg/i18n'
import { checkDictionaries } from '@djangocfg/i18n/copy/testing'
import { fill } from '@djangocfg/i18n/copy'
import { join } from 'node:path'
import { DevtoolsButton } from '../panel/DevtoolsButton'
import { DEVTOOLS_DICTIONARIES } from '../i18n'
import { devtoolsStore } from '../store'

vi.mock('../useDebugMode', () => ({ useDebugMode: () => true }))
vi.mock('../panel/DevtoolsPanel', () => ({ DevtoolsPanel: () => null }))

afterEach(() => devtoolsStore.getState().clearEntries())

describe('localized devtools launcher', () => {
  it('has complete dictionaries, without English fallbacks or missing placeholders', () => {
    expect(checkDictionaries(DEVTOOLS_DICTIONARIES, join(import.meta.dirname, '../i18n/locales'))).toEqual([])
    for (const [locale, copy] of Object.entries(DEVTOOLS_DICTIONARIES)) {
      if (locale !== 'en') expect(copy.open).not.toBe(DEVTOOLS_DICTIONARIES.en.open)
    }
  })

  for (const [locale, copy] of Object.entries(DEVTOOLS_DICTIONARIES)) {
    it(`announces the localized launcher and error count in ${locale}`, async () => {
      const container = document.createElement('div')
      document.body.appendChild(container)
      const root = createRoot(container)
      vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
      try {
        await act(async () => {
          root.render(<I18nProvider locale={locale}><DevtoolsButton /></I18nProvider>)
        })
        const button = () => container.querySelector('button')
        expect(button()?.getAttribute('aria-label')).toBe(copy.open)
        await act(async () => {
          devtoolsStore.getState().addEntry({ level: 'error', source: 'test', message: 'Synthetic error' })
        })
        expect(button()?.getAttribute('aria-label')).toBe(fill(copy.openWithErrors, { count: 1 }))
      } finally {
        await act(async () => root.unmount())
        container.remove()
        vi.unstubAllGlobals()
      }
    })
  }

  it('keeps the standalone English fallback', () => {
    expect(renderToString(<DevtoolsButton />)).toContain('aria-label="Open devtools"')
  })
})
