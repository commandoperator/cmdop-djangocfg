import { join } from 'node:path';
import { checkDictionaries } from '@djangocfg/i18n/copy/testing';
import { describe, expect, it } from 'vitest';

import { AI_AGENT_DICTIONARIES } from './index';
import { en } from './locales/en';

describe('AI agent notice dictionaries', () => {
  it('covers every locale, file, key and placeholder', () => {
    expect(checkDictionaries(AI_AGENT_DICTIONARIES, join(import.meta.dirname, 'locales'))).toEqual([]);
  });

  it('is translated, not a copy of English', () => {
    const same = Object.entries(AI_AGENT_DICTIONARIES)
      .filter(([locale]) => locale !== 'en')
      .flatMap(([locale, copy]) =>
        (Object.keys(en) as (keyof typeof en)[]).filter((key) => copy[key] === en[key]).map((key) => `${locale}.${key}`),
      );
    expect(same).toEqual([]);
  });

  it('English equals the backend default sentence', () => {
    expect(en.notice).toBe(
      'Automated access, including AI agents and AI browsers acting for a user, is not permitted on this site.',
    );
  });
});
