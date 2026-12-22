import React from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { LayoutI18nProvider } from '../../../shared/LayoutI18nProvider';
import { LocaleSwitcher } from './LocaleSwitcher';

const render = (locales: string[], variant: 'dialog' | 'dropdown') =>
  renderToString(
    <LayoutI18nProvider value={{ locale: 'en', locales, onLocaleChange: () => {} }}>
      <LocaleSwitcher variant={variant} />
    </LayoutI18nProvider>,
  );

describe('LocaleSwitcher', () => {
  it.each(['dialog', 'dropdown'] as const)('%s: nothing to switch on a site with one language', (variant) => {
    expect(render(['en'], variant)).toBe('');
    expect(render(['en', 'de'], variant)).toContain('<button');
  });
});
