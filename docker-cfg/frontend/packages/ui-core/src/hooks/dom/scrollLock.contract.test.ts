import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { expect, it } from 'vitest';

/**
 * Two locks that each save and restore the same inline style leave the page unscrollable when they close out of order. So one place
 * writes `overflow` on `<body>` (`useBodyScrollLock`) and one on `<html>` (the chat's `use-layer`, for its sticky layout).
 */
const ROOT = join(__dirname, '../../../../..');
const OWNERS = ['packages/ui-core/src/hooks/dom/useBodyScrollLock.ts', 'widgets/chat/src/chat/primitives/layer/use-layer.ts'];

function* sources(dir: string): Generator<string> {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name.startsWith('@')) continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* sources(path);
    else if (/\.tsx?$/.test(entry.name) && !/\.(test|stories)\./.test(entry.name)) yield path;
  }
}

it('only the two owners lock the scroll of the page', () => {
  const writers = ['packages', 'widgets'].flatMap((folder) =>
    [...sources(join(ROOT, folder))]
      .filter((path) => /\b(body|html|documentElement)\.style\.overflow\s*=[^=]/.test(readFileSync(path, 'utf8')))
      .map((path) => relative(ROOT, path)),
  );
  expect(writers.sort()).toEqual(OWNERS);
});
