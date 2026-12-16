/**
 * One colour vocabulary for every chart in this package.
 *
 * Sparkline and SmoothLine resolve a token to a colour through
 * `useThemeColor()`; MiniChart and Trend pass it to the chart foundation as
 * `var(--<token>)`. Either way a token follows the active theme and preset, so
 * a sparkline in a table and a series chart beside it draw in the same colour.
 *
 * `chart-1` … `chart-5` are the categorical series palette (what the series
 * charts use by default); the rest are the semantic status colours.
 */
export const CHART_COLOR_TOKENS = [
  'primary',
  'success',
  'warning',
  'destructive',
  'info',
  'chart-1',
  'chart-2',
  'chart-3',
  'chart-4',
  'chart-5',
] as const;

export type ChartColorToken = (typeof CHART_COLOR_TOKENS)[number];

const TOKEN_SET: ReadonlySet<string> = new Set(CHART_COLOR_TOKENS);

export function isChartColorToken(value: string): value is ChartColorToken {
  return TOKEN_SET.has(value);
}

/** A token becomes `var(--token)`; any other CSS colour passes through unchanged. */
export function chartColor(value: string): string {
  return isChartColorToken(value) ? `var(--${value})` : value;
}
