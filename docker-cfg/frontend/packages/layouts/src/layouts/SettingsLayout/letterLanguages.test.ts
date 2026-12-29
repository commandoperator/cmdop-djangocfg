import { describe, expect, it } from 'vitest';

import { languageName, letterLanguageOf } from './letterLanguages';

describe('the language of letters', () => {
  it('reads what the account holds', () => {
    expect(['de', 'de-AT', 'pt', 'pt_BR', 'nb', 'EN-us', 'xx', '', null, undefined].map(letterLanguageOf)).toEqual(['de', 'de', 'pt-BR', 'pt-BR', 'no', 'en', undefined, undefined, undefined, undefined]);
  });
  it('is shown by its own name', () => {
    expect(languageName('de')).toBe('Deutsch');
    expect(languageName('ru')).toBe('Русский');
    expect(languageName('not a language')).toBe('not a language');
  });
});
