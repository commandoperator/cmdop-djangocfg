import { join } from 'node:path';
import { checkDictionaries } from '@djangocfg/i18n/copy/testing';
import { expect, it } from 'vitest';

import { SHELL_DICTIONARIES } from './index';

it('covers every locale, file, key and placeholder', () => {
  expect(checkDictionaries(SHELL_DICTIONARIES, join(import.meta.dirname, 'locales'))).toEqual([]);
});
