import { join } from 'node:path'
import { checkDictionaries } from '@djangocfg/i18n/copy/testing'
import { describe, expect, it } from 'vitest'

import { VIDEO_DICTIONARIES } from './index'
import { en } from './locales/en'

describe('video dictionaries', () => {
  it('covers every locale, every file, every key and placeholder', () => {
    expect(checkDictionaries(VIDEO_DICTIONARIES, join(import.meta.dirname, 'locales'))).toEqual([])
  })

  it('resolves pt-BR to Portuguese, not English', () => {
    expect(VIDEO_DICTIONARIES['pt-BR']?.player.retry).toBe('Tentar novamente')
    expect(VIDEO_DICTIONARIES['pt-BR']?.player.retry).not.toBe(en.player.retry)
  })

  it('keeps both position placeholders in every locale', () => {
    for (const [locale, copy] of Object.entries(VIDEO_DICTIONARIES)) {
      expect(copy.stories.position, locale).toContain('{{current}}')
      expect(copy.stories.position, locale).toContain('{{total}}')
    }
  })
})
