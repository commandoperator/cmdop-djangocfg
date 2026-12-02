import { createCopy, type Dictionaries } from '@djangocfg/i18n/copy'
import type { DevtoolsCopy } from './types'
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

export const DEVTOOLS_DICTIONARIES: Dictionaries<DevtoolsCopy> = {
  en, ru, ko, ja, de, fr, zh, it, es, nl, ar, tr, pl, sv, no, da, 'pt-BR': ptBR,
}
export const devtoolsCopy = createCopy(DEVTOOLS_DICTIONARIES)
