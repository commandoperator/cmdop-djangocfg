import { globSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { expect, it } from 'vitest';

/**
 * No English in the components: a word a person reads or hears comes from a dictionary. Finds the plain cases (text between tags, the usual
 * attributes, both arms of a ternary, a toast, a default), not every one.
 */
const SRC = join(import.meta.dirname, '../..');
/** Not for visitors. A line that no longer matches must go from here. */
const ALLOWED = new Set([
  'components/account/AccountMenuHeader.tsx: No active session', // the dev-only guest
  'components/account/useAccountModel.tsx: No active session',
  'components/account/useAccountModel.tsx: No session',
  'components/errors/ErrorsTracker/components/ErrorButtons.tsx: Copy Error', // the developer's error toast, off for visitors
  'components/errors/ErrorsTracker/components/ErrorButtons.tsx: Copy cURL',
]);

const FOUND = [
  />\s*([A-Z][a-z]+(?: [A-Za-z']+)*[.…!?]?)\s*</g,
  /(?:aria-label|title|placeholder|text|alt)="([A-Z][a-z]+[^"]*)"/g,
  /[?:]\s*'([A-Z][a-z]+ [a-zA-Z' ]+(?:…|\.{1,3})?)'/g,
  /toast(?:\.\w+)?\(\s*'([A-Z][^']*)'/g,
  /^\s+\w+ = '([A-Z][a-z]+[^']*)',?$/gm,
  /(?:\?\?) '([A-Z][a-z]+[^']*)'/g,
];

const literals = () =>
  globSync('**/*.tsx', { cwd: SRC })
    .filter((file) => !/\.(test|stories)\.|^testing\/|^ai-agents\/|[Dd]ebug|\/locales\//.test(file))
    .flatMap((file) => {
      const code = readFileSync(join(SRC, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/^export (?:type|interface)[\s\S]*?^}/gm, '');
      return FOUND.flatMap((pattern) => [...code.matchAll(pattern)].map((match) => `${relative('.', file)}: ${match[1]}`));
    });

it('has no English words of its own', () => {
  expect([...new Set(literals())].filter((found) => !ALLOWED.has(found))).toEqual([]);
});

it('keeps the list of exceptions short: each one is still there', () => {
  const found = new Set(literals());
  expect([...ALLOWED].filter((entry) => !found.has(entry))).toEqual([]);
});
