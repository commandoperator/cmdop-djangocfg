import { join } from 'node:path';
import { checkDictionaries } from '@djangocfg/i18n/copy/testing';
import { describe, expect, it } from 'vitest';

import { PWA_INSTALL_DICTIONARIES } from './index';
import { en } from './locales/en';

describe('install offer dictionaries', () => {
  it('covers every locale, file, key and placeholder', () => {
    expect(checkDictionaries(PWA_INSTALL_DICTIONARIES, join(import.meta.dirname, 'locales'))).toEqual([]);
  });

  it('is translated, not a copy of English', () => {
    const same = Object.entries(PWA_INSTALL_DICTIONARIES)
      .filter(([locale]) => locale !== 'en')
      .flatMap(([locale, copy]) =>
        (Object.keys(en) as (keyof typeof en)[]).filter((key) => copy[key] === en[key]).map((key) => `${locale}.${key}`),
      );
    expect(same).toEqual([]);
  });
});
