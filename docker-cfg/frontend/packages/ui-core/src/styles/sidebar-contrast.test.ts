import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// Quiet words of the sidebar (group labels, the line under a name) are `text-sidebar-foreground/70`: the faintest step that WCAG AA (4.5:1)
// still allows for small text in every theme, on the sidebar and on a highlighted row. `muted-foreground` is made for the page's
// background and falls short on some sidebars.

const cssDir = join(dirname(fileURLToPath(import.meta.url)), 'css');
const NAMES = ['sidebar-background', 'sidebar-foreground', 'sidebar-accent'] as const;
type Colours = Partial<Record<(typeof NAMES)[number], string>>;
type Rgb = [number, number, number];

function colours(file: string, mode: 'light' | 'dark'): Colours {
  const css = readFileSync(join(cssDir, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const found: Colours = {};
  for (const [, selector, body] of css.matchAll(/([^{}]*)\{([^{}]*)\}/g)) {
    if (selector!.includes('.dark') !== (mode === 'dark')) continue;
    for (const name of NAMES) {
      const value = body!.match(new RegExp(`--${name}:\\s*([^;]+);`))?.[1];
      if (value) found[name] = value;
    }
  }
  return found;
}

function rgb(value: string): Rgb {
  const [h, s, l] = value.match(/[\d.]+/g)!.map(Number) as Rgb;
  const a = (s / 100) * Math.min(l / 100, 1 - l / 100);
  const channel = (n: number) => l / 100 - a * Math.max(-1, Math.min(((n + h / 30) % 12) - 3, 9 - ((n + h / 30) % 12), 1));
  return [channel(0), channel(8), channel(4)];
}

const luminance = (colour: Rgb) =>
  colour.map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)).reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i]!, 0);

function contrast(text: Rgb, alpha: number, background: Rgb): number {
  const seen = text.map((c, i) => c * alpha + background[i]! * (1 - alpha)) as Rgb;
  const [dark, light] = [luminance(seen), luminance(background)].sort((a, b) => a - b) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}

describe('quiet words of the sidebar', () => {
  const presets = readdirSync(join(cssDir, 'presets')).filter((file) => file.endsWith('.css'));
  for (const mode of ['light', 'dark'] as const) {
    for (const preset of [null, ...presets]) {
      it(`are readable in ${preset ?? 'the default theme'}, ${mode}`, () => {
        const set = { ...colours(`theme/${mode}.css`, mode === 'dark' ? 'dark' : 'light'), ...(preset ? colours(`presets/${preset}`, mode) : {}) };
        const text = rgb(set['sidebar-foreground']!);
        for (const background of ['sidebar-background', 'sidebar-accent'] as const) {
          expect(contrast(text, 0.7, rgb(set[background]!)), background).toBeGreaterThanOrEqual(4.5);
        }
      });
    }
  }

  it('use that step', () => {
    const source = readFileSync(join(cssDir, '../../components/navigation/sidebar/sidebar.tsx'), 'utf8');
    expect(source.slice(source.indexOf('data-sidebar="group-label"')).slice(0, 300)).toContain('text-sidebar-foreground/70');
  });
});
