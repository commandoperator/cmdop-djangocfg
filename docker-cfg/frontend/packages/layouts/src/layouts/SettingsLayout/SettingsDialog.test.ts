import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

const read = (file: string) => readFileSync(join(import.meta.dirname, file), 'utf8');

it('stands on every signed-in page without the panels: they come when it opens', () => {
  expect(read('SettingsDialog.tsx')).not.toMatch(/from '\.\/(SettingsForm|sections|sections\/builtins)'/);
  expect(read('sections/builtinInfo.ts')).not.toMatch(/from '\.\/|ui-core/);
});
