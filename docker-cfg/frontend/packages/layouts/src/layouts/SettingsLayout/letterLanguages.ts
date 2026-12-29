/**
 * The languages that django-cfg writes its letters in (`mailer/locales.py`; a test there holds the two lists together). More than the
 * interface has: a letter may be in a language that the pages are not.
 */
export const LETTER_LANGUAGES = [
  'ar',
  'da',
  'de',
  'en',
  'es',
  'fr',
  'id',
  'it',
  'ja',
  'ko',
  'nl',
  'no',
  'pl',
  'pt-BR',
  'ru',
  'sv',
  'tr',
  'zh',
] as const;

/** The language that letters to this person come in now: `de-AT` reads `de`, `pt` reads `pt-BR`, `nb` reads `no`. `undefined`: none chosen yet. */
export function letterLanguageOf(stored: string | null | undefined): string | undefined {
  if (!stored) return undefined;
  const tag = stored.toLowerCase().replace('_', '-');
  const base = tag.split('-')[0]!;
  const near = base === 'nb' || base === 'nn' ? 'no' : base;
  return LETTER_LANGUAGES.find((code) => code.toLowerCase() === tag) ?? LETTER_LANGUAGES.find((code) => code.toLowerCase().split('-')[0] === near);
}

/** A language by its own name: Deutsch, 日本語. */
export function languageName(code: string): string {
  try {
    const name = new Intl.DisplayNames([code], { type: 'language' }).of(code) ?? code;
    return name.charAt(0).toLocaleUpperCase(code) + name.slice(1);
  } catch {
    return code;
  }
}
