import { createWords } from '@djangocfg/i18n/copy';

import { assistantWords } from '#assistant-words';

import type { AssistantCopy } from './types';

export type { AssistantCopy, SessionNotice } from './types';
// Every language at once: whoever imports it into a page brings them all.
export { ASSISTANT_DICTIONARIES } from './words';

const kit = createWords<AssistantCopy>(assistantWords);

/**
 * The assistant's own words for the active language: the `locale` prop, else the
 * `@djangocfg/i18n` provider, else English. The host passes no strings.
 */
export const useAssistantCopy = kit.useCopy;

/** The bundled locale the assistant resolved to (feed it to `Intl`). */
export const useAssistantLocale = kit.useLocale;

/** The words of the page's language, in the page. The roots of the assistant render it. */
export const AssistantWords = kit.Words;
