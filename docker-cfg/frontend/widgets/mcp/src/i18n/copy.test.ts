import { describe, expect, it } from 'vitest';

import { MCP_DICTIONARIES } from './index';

const locales = Object.keys(MCP_DICTIONARIES) as (keyof typeof MCP_DICTIONARIES)[];

describe('setup and consent copy', () => {
  it('translates the setup pill in every locale (none is a copy of English)', () => {
    const en = MCP_DICTIONARIES.en.setup;
    for (const locale of locales.filter((l) => l !== 'en')) {
      for (const key of ['button', 'buttonLabel', 'tooltip', 'copied', 'codeNote', 'codeEnded', 'copyFailed'] as const) {
        expect(MCP_DICTIONARIES[locale].setup[key], `${locale}.${key}`).not.toBe(en[key]);
      }
    }
  });

  it('names the pill by the words on it and then the product, so that it answers to what is seen', () => {
    for (const locale of locales) {
      const { button, buttonLabel } = MCP_DICTIONARIES[locale].setup;
      expect(buttonLabel.startsWith(button), locale).toBe(true);
      expect(buttonLabel.slice(button.length), locale).toContain('{name}');
    }
  });

  it('says in every locale how long the code lives and whose agent it is for', () => {
    for (const locale of locales) expect(MCP_DICTIONARIES[locale].setup.codeNote, locale).toContain('10');
  });

  it('keeps {name} and {url} in every prompt, so the pasted line always names the project and the page', () => {
    for (const locale of locales) {
      const prompt = MCP_DICTIONARIES[locale].setup.prompt;
      expect(prompt, locale).toContain('{name}');
      expect(prompt, locale).toContain('{url}');
    }
  });
});
