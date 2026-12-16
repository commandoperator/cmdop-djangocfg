import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { MiniChart } from './series';
import { withFill } from './series/polar';
import { normalizeSeries } from './series/shared';
import { Sparkline } from './charts/Sparkline';
import { CHART_COLOR_TOKENS, chartColor, isChartColorToken } from './tokens';

describe('chart colour tokens', () => {
  it('turns a token into its CSS variable and passes other colours through', () => {
    expect(chartColor('chart-3')).toBe('var(--chart-3)');
    expect(chartColor('success')).toBe('var(--success)');
    expect(chartColor('var(--brand)')).toBe('var(--brand)');
    expect(chartColor('#123456')).toBe('#123456');
    expect(isChartColorToken('chart-6')).toBe(false);
    expect(CHART_COLOR_TOKENS).toHaveLength(10);
  });

  it('is accepted by series specs, slices and the mini chart', () => {
    expect(normalizeSeries([{ key: 'a', color: 'chart-4' }])).toEqual([{ key: 'a', color: 'var(--chart-4)' }]);
    const mini = renderToStaticMarkup(<MiniChart label="Load" data={[1, 2, 3]} color="chart-2" />);
    expect(mini).toContain('--color-value:var(--chart-2)');
    expect(withFill([{ k: 'a' }, { k: 'b' }], 'k', { b: 'chart-5' }).map((row) => row.fill)).toEqual([
      'var(--chart-1)',
      'var(--chart-5)',
    ]);
  });

  it('keeps the Sparkline prop and its data attribute', () => {
    const html = renderToStaticMarkup(<Sparkline data={[1, 3, 2]} color="chart-2" ariaLabel="Trend" />);
    expect(html).toContain('data-color="chart-2"');
    expect(html).toContain('aria-label="Trend"');
  });
});
