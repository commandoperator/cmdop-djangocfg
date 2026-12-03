import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { codePrismTheme } from './syntax-theme';

type Rgb = [number, number, number];

function rgb(color: string): Rgb {
  const hex = /^#([0-9a-f]{6})$/i.exec(color);
  if (hex) return [0, 2, 4].map(i => parseInt(hex[1]!.slice(i, i + 2), 16) / 255) as Rgb;
  const channels = /^rgb\((\d+),\s*(\d+),\s*(\d+)\)$/.exec(color);
  if (channels) return channels.slice(1).map(v => Number(v) / 255) as Rgb;
  const hsl = /^hsl\(([\d.]+) ([\d.]+)% ([\d.]+)%\)$/.exec(color);
  if (hsl) {
    const [h, s, l] = hsl.slice(1).map(Number) as Rgb;
    const a = s / 100 * Math.min(l / 100, 1 - l / 100);
    return [0, 8, 4].map(n => {
      const k = (n + h / 30) % 12;
      return l / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    }) as Rgb;
  }
  throw new Error(`Unhandled colour ${color}`);
}
function luminance(color: Rgb) {
  return color.map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
    .reduce((v, x, i) => v + x * [0.2126, 0.7152, 0.0722][i]!, 0);
}
function contrast(a: string, b: string) {
  const x = luminance(rgb(a)), y = luminance(rgb(b));
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

describe('PrettyCode syntax foregrounds on semantic surfaces', () => {
  for (const mode of ['light', 'dark'] as const) {
    it(`every ${mode} token and plain foreground meets WCAG AA on code and inline code`, () => {
      const css = readFileSync(fileURLToPath(new URL(`../../../../packages/ui-core/src/styles/css/theme/${mode}.css`, import.meta.url)), 'utf8');
      const backgrounds = ['code', 'code-inline'].map(token => {
        const value = new RegExp(`--${token}:\\s*([^;]+);`).exec(css)?.[1];
        expect(value, token).toBeDefined();
        return value!;
      });
      const theme = codePrismTheme(mode);
      const entries = [{ types: ['plain'], style: theme.plain }, ...theme.styles];
      let count = 0;
      for (const { types, style } of entries) {
        if (style.opacity !== undefined) expect(Number(style.opacity), types.join(',')).toBe(1);
        if (!style.color) continue;
        count++;
        for (const background of backgrounds) {
          expect(contrast(style.color, background), `${types.join(',')} ${style.color} on ${background}`).toBeGreaterThanOrEqual(4.5);
        }
      }
      expect(count).toBeGreaterThan(7);
    });
  }
});
