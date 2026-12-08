import { describe, expect, it } from 'vitest';

import { MCP_DICTIONARIES } from './index';

const locales = Object.keys(MCP_DICTIONARIES) as (keyof typeof MCP_DICTIONARIES)[];

describe('setup and consent copy', () => {
  it('translates the setup pill in every locale (none is a copy of English)', () => {
    const en = MCP_DICTIONARIES.en.setup;
    for (const locale of locales.filter((l) => l !== 'en')) {
      for (const key of ['button', 'tooltip', 'copied', 'copyFailed'] as const) {
        expect(MCP_DICTIONARIES[locale].setup[key], `${locale}.${key}`).not.toBe(en[key]);
      }
    }
  });

  it('keeps {name} and {url} in every prompt, so the pasted line always names the project and the page', () => {
    for (const locale of locales) {
      const prompt = MCP_DICTIONARIES[locale].setup.prompt;
      expect(prompt, locale).toContain('{name}');
      expect(prompt, locale).toContain('{url}');
    }
  });
});
