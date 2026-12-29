import { describe, expect, it } from 'vitest';

import { languageOfHref } from './languageOfHref';

const of = (href: string) => languageOfHref(href, ['en', 'ru', 'pt-BR']);

describe('languageOfHref', () => {
  it('takes the language off an address that has it', () => {
    expect(of('/ru/auth')).toEqual({ href: '/auth', locale: 'ru' });
    expect(of('/pt-BR')).toEqual({ href: '/', locale: 'pt-BR' });
    expect(of('/en?next=%2Fru')).toEqual({ href: '/?next=%2Fru', locale: 'en' });
    expect(of('/ru#top')).toEqual({ href: '/#top', locale: 'ru' });
  });

  it('leaves every other address alone', () => {
    for (const href of ['/auth', '/', '/russia', '/en-route', '/docs/en', 'https://example.com/ru/auth', '//example.com/ru', '#ru', '?a=/ru', 'mailto:ru@example.com']) expect(of(href)).toEqual({ href });
  });
});
