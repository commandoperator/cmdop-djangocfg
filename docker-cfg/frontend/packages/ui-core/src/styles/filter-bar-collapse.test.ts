import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const css = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), 'css/utilities/filter-bar.css'),
  'utf8',
);
const block = css.slice(css.indexOf('@container filter-bar'));
// The rules inside the query, after its own opening brace.
const query = block.slice(block.indexOf('{') + 1);

describe('filter-bar.css narrow-row collapse', () => {
  it('reads a real stylesheet', () => {
    expect(query.length).toBeGreaterThan(100);
  });

  it('hides a label only on an unanswered pill that has an icon, in a row that allows it', () => {
    const rules = [...query.matchAll(/([^{}]+)\{[^}]*display:\s*none/g)].map((m) => m[1]!.trim());
    expect(rules).toHaveLength(1);
    expect(rules[0]).toContain('.filter-bar:not([data-collapse="off"])');
    expect(rules[0]).toContain('.filter-pill[data-icon]:not([data-answered="true"])');
    expect(rules[0]).toContain('.filter-pill-label');
  });

  it('never hides a label without the icon guard', () => {
    expect(query).not.toMatch(/\.filter-pill:not\(\[data-answered="true"\]\)\s+\.filter-pill-label/);
  });
});
