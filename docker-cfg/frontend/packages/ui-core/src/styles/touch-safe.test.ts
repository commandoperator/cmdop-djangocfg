import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'css/utilities/touch-safe.css'), 'utf8');

describe('touch-safe.css field controls on a phone', () => {
  it('lets any position utility win over the anchor of the hit area', () => {
    const [selector] = css.match(/[^{}]*\{\s*position:\s*relative;/g)!.filter((rule) => rule.includes('role="radio"'));
    expect(selector).toMatch(/:where\(button\[role="checkbox"\], button\[role="switch"\], button\[role="radio"\]\) \{/);
  });

  it('grows the hit area to 44px and not beyond the control when it is larger', () => {
    const rule = css.slice(css.indexOf(':where(button)[role="radio"]::after'));
    expect(rule.slice(0, rule.indexOf('}'))).toContain('inset: min(0px, calc((100% - 44px) / 2))');
  });
});
