'use client';

import { createWords } from '@djangocfg/i18n/copy';

import { shellWords } from '#shell-words';

import type { ShellCopy } from './types';

export type { ShellCopy } from './types';
export { fill } from '@djangocfg/i18n/copy';

const kit = createWords<ShellCopy>(shellWords);

/** The page's language from the i18n provider, else English. */
export const useShellCopy = kit.useCopy;

/** The words of the page's language, in the page. `BaseApp` renders it above everything. */
export const ShellWords = kit.Words;
