import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// Every block that sets a chart colour must set the text colour that goes on it
// (`--chart-N-foreground`), so a label inside a bar, slice or ring follows the
// same theme and preset cascade as the colour under it, and stays readable.

const cssDir = join(dirname(fileURLToPath(import.meta.url)), 'css');
const files = [
  'theme/light.css',
  'theme/dark.css',
  ...readdirSync(join(cssDir, 'presets')).filter((f) => f.endsWith('.css')).map((f) => `presets/${f}`),
];

type Rgb = [number, number, number];

function hsl(value: string): Rgb {
  const [h, s, l] = (value.match(/[\d.]+/g) ?? []).map(Number) as [number, number, number];
  const sat = s / 100;
  const lig = l / 100;
  const a = sat * Math.min(lig, 1 - lig);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    return lig - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return [f(0), f(8), f(4)];
}

/** APCA 0.0.98G lightness contrast, |Lc|. */
function apca(text: Rgb, bg: Rgb): number {
  const y = ([r, g, b]: Rgb) => {
    const v = 0.2126729 * r ** 2.4 + 0.7151522 * g ** 2.4 + 0.072175 * b ** 2.4;
    return v >= 0.022 ? v : v + (0.022 - v) ** 1.414;
  };
  const yt = y(text);
  const yb = y(bg);
  const s = yb > yt ? (yb ** 0.56 - yt ** 0.57) * 1.14 : (yb ** 0.65 - yt ** 0.62) * 1.14;
  if (Math.abs(s) < 0.1) return 0;
  return Math.abs((s > 0 ? s - 0.027 : s + 0.027) * 100);
}

/** `{ selector-ish label, declarations }` for each top-level rule body that declares a chart colour. */
function chartBlocks(source: string): { label: string; vars: Map<string, string> }[] {
  // Comments may hold braces (examples like `@theme inline { … }`): drop them first.
  const css = source.replace(/\/\*[\s\S]*?\*\//g, '');
  const out: { label: string; vars: Map<string, string> }[] = [];
  for (const match of css.matchAll(/([^{}]*)\{([^{}]*--chart-[1-5]:[^{}]*)\}/g)) {
    const vars = new Map<string, string>();
    for (const d of match[2]!.matchAll(/--(chart-[1-5](?:-foreground)?):\s*([^;]+);/g)) vars.set(d[1]!, d[2]!.trim());
    out.push({ label: match[1]!.trim().split('\n').pop()!.trim(), vars });
  }
  return out;
}

describe('chart foreground tokens', () => {
  for (const file of files) {
    const blocks = chartBlocks(readFileSync(join(cssDir, file), 'utf8'));
    for (const { label, vars } of blocks) {
      for (const n of [1, 2, 3, 4, 5]) {
        const color = vars.get(`chart-${n}`);
        if (!color) continue;
        it(`${file} ${label} pairs --chart-${n} with a readable --chart-${n}-foreground`, () => {
          const fg = vars.get(`chart-${n}-foreground`);
          expect(fg, `--chart-${n}-foreground missing`).toBeDefined();
          expect(apca(hsl(fg!), hsl(color))).toBeGreaterThanOrEqual(50);
        });
      }
    }
  }

  it('found the theme blocks', () => {
    expect(chartBlocks(readFileSync(join(cssDir, 'theme/light.css'), 'utf8'))).toHaveLength(1);
    expect(chartBlocks(readFileSync(join(cssDir, 'theme/dark.css'), 'utf8'))).toHaveLength(1);
  });

  it('exposes the Tailwind utilities', () => {
    const tokens = readFileSync(join(cssDir, 'theme/tokens.css'), 'utf8');
    for (const n of [1, 2, 3, 4, 5]) expect(tokens).toContain(`--color-chart-${n}-foreground: var(--chart-${n}-foreground);`);
  });
});
