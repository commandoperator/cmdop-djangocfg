import type { Dictionaries } from '@djangocfg/i18n/copy';

import { da } from './locales/da';
import { de } from './locales/de';
import { en } from './locales/en';
import { es } from './locales/es';
import { fr } from './locales/fr';
import { it } from './locales/it';
import { ja } from './locales/ja';
import { ko } from './locales/ko';
import { nl } from './locales/nl';
import { no } from './locales/no';
import { pl } from './locales/pl';
import { ptBR } from './locales/ptBR';
import { ru } from './locales/ru';
import { sv } from './locales/sv';
import { tr } from './locales/tr';
import { zh } from './locales/zh';

import type { ShellCopy } from './types';

/** Every bundled dictionary, for the server and for tests. The browser gets `words.browser.ts` (`#shell-words` in package.json). */
export const SHELL_DICTIONARIES: Dictionaries<ShellCopy> = {
  en, ru, ko, ja, de, fr, zh, it, es, nl, tr, pl, sv, no, da,
  'pt-BR': ptBR,
};

export const shellWords = { id: 'shell', all: SHELL_DICTIONARIES };
