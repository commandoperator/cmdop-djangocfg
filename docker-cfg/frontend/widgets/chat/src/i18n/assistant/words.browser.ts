import type { WordFiles } from '@djangocfg/i18n/copy';

import { en } from './locales/en';
import type { AssistantCopy } from './types';

/** The browser's half of `words.ts`: the language of the page comes in the page, any other from its own file. */
const files: WordFiles<AssistantCopy> = {
  ru: () => import('./locales/ru').then((m) => m.ru),
  ko: () => import('./locales/ko').then((m) => m.ko),
  ja: () => import('./locales/ja').then((m) => m.ja),
  de: () => import('./locales/de').then((m) => m.de),
  fr: () => import('./locales/fr').then((m) => m.fr),
  zh: () => import('./locales/zh').then((m) => m.zh),
  it: () => import('./locales/it').then((m) => m.it),
  es: () => import('./locales/es').then((m) => m.es),
  nl: () => import('./locales/nl').then((m) => m.nl),
  tr: () => import('./locales/tr').then((m) => m.tr),
  pl: () => import('./locales/pl').then((m) => m.pl),
  sv: () => import('./locales/sv').then((m) => m.sv),
  no: () => import('./locales/no').then((m) => m.no),
  da: () => import('./locales/da').then((m) => m.da),
  'pt-BR': () => import('./locales/pt-BR').then((m) => m.ptBR),
};

export const assistantWords = { id: 'assistant', en, files };
