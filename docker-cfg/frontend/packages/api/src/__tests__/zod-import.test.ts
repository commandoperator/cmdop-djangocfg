import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

const SRC = join(__dirname, '..');

/** `import { z }` brings the whole of zod, 64 KB gzip more with esbuild (2026-12-27): `z` is one object, and not every bundler takes it apart. */
it('zod is imported as a namespace', () => {
  const wrong = readdirSync(SRC, { recursive: true, encoding: 'utf8' })
    .filter((name) => /\.tsx?$/.test(name) && !name.includes('__tests__'))
    .filter((name) => /import\s*\{[^}]*\bz\b[^}]*\}\s*from\s*['"]zod['"]/.test(readFileSync(join(SRC, name), 'utf8')));
  expect(wrong).toEqual([]);
});
