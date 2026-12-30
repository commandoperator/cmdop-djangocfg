'use client';

import { createWords } from '@djangocfg/i18n/copy';

import { settingsWords } from '#settings-words';

import type { SettingsCopy } from './types';

export type { SettingsCopy } from './types';
export { fill } from '@djangocfg/i18n/copy';

const kit = createWords<SettingsCopy>(settingsWords);

/** Settings copy for the active language: the `@djangocfg/i18n` provider, else English. */
export const useSettingsCopy = kit.useCopy;

/** The bundled locale `useSettingsCopy` resolved to, for date formatting. */
export const useSettingsLocale = kit.useLocale;

/** The words of the page's language, in the page: for settings that the server draws. */
export const SettingsWords = kit.Words;

/** Resolves when the words of the page's language are here. */
export const settingsWordsReady = kit.ready;
