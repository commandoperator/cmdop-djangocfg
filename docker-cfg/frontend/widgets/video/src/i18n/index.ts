import { createCopy, type Locale } from '@djangocfg/i18n/copy'

import { en } from './locales/en'
import { ru } from './locales/ru'
import { ko } from './locales/ko'
import { ja } from './locales/ja'
import { de } from './locales/de'
import { fr } from './locales/fr'
import { zh } from './locales/zh'
import { it } from './locales/it'
import { es } from './locales/es'
import { nl } from './locales/nl'
import { ar } from './locales/ar'
import { tr } from './locales/tr'
import { pl } from './locales/pl'
import { sv } from './locales/sv'
import { no } from './locales/no'
import { da } from './locales/da'
import { ptBR } from './locales/ptBR'
import type { VideoCopy } from './types'

export type { VideoCopy } from './types'

/** Every bundled dictionary, typed complete over the shared `Locale` union. */
export const VIDEO_DICTIONARIES: Readonly<Record<Locale, VideoCopy>> = {
  en, ru, ko, ja, de, fr, zh, it, es, nl, ar, tr, pl, sv, no, da,
  // The key is `pt-BR`, which is not a valid JS identifier, so the binding is `ptBR`.
  'pt-BR': ptBR,
}

const kit = createCopy(VIDEO_DICTIONARIES)

/** The dictionary for the active language: the `locale` argument, else the `@djangocfg/i18n` provider, else English. */
export const useVideoCopy = kit.useCopy

export { fill } from '@djangocfg/i18n/copy'
