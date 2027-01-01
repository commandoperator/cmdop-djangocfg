import { defineLanguages } from '@djangocfg/nextjs/languages';

// Each tab keeps its own language. The standalone smoke test binds to 127.0.0.1,
// where rewriting a bare URL to the default locale can send it back through the proxy.
export const languages = defineLanguages({
  site: 'app',
  prefix: 'always',
  default: 'en',
  languages: [
    { code: 'en', name: 'English' },
    { code: 'ru', name: 'Русский' },
    { code: 'ko', name: '한국어' },
  ],
});

export const routing = languages.routing;
export const supportedLocales = languages.languages.map(({ code }) => code);
