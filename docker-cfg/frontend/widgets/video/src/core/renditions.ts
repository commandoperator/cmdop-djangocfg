/**
 * The quality choice of one progressive file (a progressive mp4 source): the server lists every mp4 of the video for the viewer's browser
 * class (`renditions`, its default `url` among them) and the player swaps `src` between them. Pure rules: no React, no DOM, no storage.
 */
import { pickHeight } from './preferences';

export interface Rendition {
  height: number;
  url: string;
}

/** The menu value of the server's own pick. */
export const AUTO = 'auto';

/** The usable renditions, tallest first, one per height; empty unless there are at least two and the default `url` is one of them (no choice to offer). */
export function choices(renditions: readonly Rendition[] | null | undefined, defaultUrl: string): Rendition[] {
  const seen = new Set<number>();
  const out = (renditions ?? [])
    .filter((r) => Number.isInteger(r.height) && r.height > 0 && typeof r.url === 'string' && r.url.startsWith('https://'))
    .sort((a, b) => b.height - a.height)
    .filter((r) => (seen.has(r.height) ? false : (seen.add(r.height), true)));
  return out.length >= 2 && out.some((r) => r.url === defaultUrl) ? out : [];
}

/** The file to play: the default for auto (`null`) or no choice, else the rendition nearest the wish (the highest not above it, else the lowest). */
export function srcFor(list: readonly Rendition[], defaultUrl: string, wanted: number | null | undefined): string {
  if (!wanted || !list.length) return defaultUrl;
  const height = pickHeight(list.map((r) => r.height), wanted);
  return list.find((r) => r.height === height)?.url ?? defaultUrl;
}

/** The height the default plays at, `null` when it is not in the list. */
export const defaultHeight = (list: readonly Rendition[], defaultUrl: string): number | null => list.find((r) => r.url === defaultUrl)?.height ?? null;

/** The menu: auto first (its label names the height it plays, `Auto (720p)`; the collapsed row shows `short`, `Auto`), then every height. */
export function qualityOptions(list: readonly Rendition[], defaultUrl: string, autoLabel: string): { value: string; label: string; short?: string }[] {
  if (!list.length) return [];
  const auto = defaultHeight(list, defaultUrl);
  // The collapsed row says only `Auto`: with the height it was cut off in long languages; the submenu names the height.
  return [
    { value: AUTO, label: auto ? `${autoLabel} (${auto}p)` : autoLabel, short: autoLabel },
    ...list.map((r) => ({ value: String(r.height), label: `${r.height}p` })),
  ];
}

/** The menu value for a choice: `auto` for none, else the height. */
export const optionValue = (choice: number | null): string => (choice ? String(choice) : AUTO);

/** The choice a menu value means: `null` for auto, else the height; `undefined` for a value that is neither. */
export function choiceOf(value: string): number | null | undefined {
  if (value === AUTO) return null;
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : undefined;
}
