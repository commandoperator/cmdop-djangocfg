import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

import {
  ChartContainer,
  ChartTooltipContent,
  ChartValues,
  chartThemeCss,
  chartVariables,
  type ChartConfig,
} from './index';

/**
 * The foundation's own rules: colours reach CSS only as checked custom properties, the tooltip shows every value
 * (zero included) and survives a series without payload, and the data table is the chart's accessible alternative.
 */
describe('chartVariables', () => {
  it('sets --color-<key> for plain colours, any CSS colour expression included', () => {
    expect(
      chartVariables({
        median: { label: 'Median', color: 'var(--primary)' },
        range: { color: 'color-mix(in srgb, var(--primary) 22%, var(--card))' },
        plain: { label: 'No colour' },
      }),
    ).toEqual({
      '--color-median': 'var(--primary)',
      '--color-range': 'color-mix(in srgb, var(--primary) 22%, var(--card))',
    });
  });

  it('skips a key or a colour that could leave its declaration', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(
      chartVariables({
        'a b': { color: 'red' },
        evil: { color: 'red; } body { display: none' },
        ok: { color: 'red' },
      }),
    ).toEqual({ '--color-ok': 'red' });
    warn.mockRestore();
  });

  it('leaves theme series to chartThemeCss', () => {
    expect(chartVariables({ t: { theme: { light: 'red', dark: 'blue' } } })).toEqual({});
  });
});

describe('chartThemeCss', () => {
  it('writes a light and a .dark rule scoped to the chart', () => {
    const css = chartThemeCss('chart-x1', { t: { theme: { light: 'red', dark: 'blue' } }, c: { color: 'green' } });
    expect(css).toContain('[data-chart="chart-x1"] {\n  --color-t: red;\n}');
    expect(css).toContain('.dark [data-chart="chart-x1"] {\n  --color-t: blue;\n}');
    expect(css).not.toContain('green');
  });

  it('drops an unsafe theme colour and strips the id to safe characters', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const css = chartThemeCss('x"]{}<', { t: { theme: { light: 'red}</style>', dark: 'blue' } } });
    expect(css).not.toContain('</style>');
    expect(css).toContain('[data-chart="x"]');
    expect(css).toContain('--color-t: blue;');
    warn.mockRestore();
  });

  it('is empty without theme series', () => {
    expect(chartThemeCss('c', { a: { color: 'red' } })).toBe('');
  });
});

const config: ChartConfig = {
  month: { label: 'Month' },
  revenue: { label: 'Revenue', color: 'var(--chart-1)' },
  profit: { label: 'Profit', color: 'var(--chart-2)' },
};

describe('ChartContainer', () => {
  it('puts the series colours on its style and keeps the caller style (height override)', () => {
    const html = renderToStaticMarkup(
      <ChartContainer id="rev" config={config} style={{ aspectRatio: 'auto', height: 200 }} aria-hidden="true">
        <svg />
      </ChartContainer>,
    );
    expect(html).toContain('data-slot="chart"');
    expect(html).toContain('data-chart="chart-rev"');
    expect(html).toContain('--color-revenue:var(--chart-1)');
    expect(html).toContain('aspect-ratio:auto');
    expect(html).toContain('height:200px');
    expect(html).toContain('aria-hidden="true"');
    expect(html).not.toContain('<style');
  });
});

describe('ChartTooltipContent', () => {
  const tooltip = (payload: unknown[]) =>
    renderToStaticMarkup(
      <ChartContainer config={config}>
        {/* ResponsiveContainer clones its child; the tooltip ignores the injected size. */}
        <ChartTooltipContent active label="Jan" payload={payload as never} />
      </ChartContainer>,
    );

  it('shows a zero value', () => {
    const html = tooltip([{ dataKey: 'revenue', name: 'revenue', value: 0, color: 'red', payload: { revenue: 0 } }]);
    expect(html).toContain('Revenue');
    expect(html).toMatch(/tabular-nums[^>]*>0</);
  });

  it('does not throw for a series without payload', () => {
    expect(() => tooltip([{ dataKey: 'profit', name: 'profit', value: 12, color: 'red' }])).not.toThrow();
  });

  it('does not read Object.prototype for a series called "constructor"', () => {
    const html = tooltip([{ dataKey: 'constructor', name: 'constructor', value: 3, color: 'red', payload: {} }]);
    expect(html).toContain('constructor');
    expect(html).not.toContain('function');
  });
});

describe('ChartValues', () => {
  const data = [
    { month: 'Jan', revenue: 4200, profit: 0 },
    { month: 'Feb', revenue: 5100, profit: null },
  ];

  it('renders the data as a table for screen readers by default', () => {
    const html = renderToStaticMarkup(<ChartValues data={data} x="month" config={config} caption="Revenue by month" />);
    expect(html).toContain('class="sr-only"');
    expect(html).toContain('<caption>Revenue by month</caption>');
    expect(html).toContain('<th scope="col" class="px-2 py-1.5 font-medium text-muted-foreground">Month</th>');
    expect(html).toContain('Revenue</th>');
    expect(html).toContain('Profit</th>');
    expect(html).toContain('<th scope="row" class="px-2 py-1.5 font-normal">Jan</th>');
    expect(html).toContain((4200).toLocaleString());
    expect(html).toMatch(/tabular-nums">0</);
    expect(html).toContain('—');
  });

  it('shows the table behind a disclosure in details mode', () => {
    const html = renderToStaticMarkup(
      <ChartValues data={data} x="month" config={config} caption="Revenue by month" summary="Chart values" mode="details" />,
    );
    expect(html).toContain('<details');
    expect(html).toContain('Chart values</summary>');
    expect(html).toContain('<caption class="sr-only">Revenue by month</caption>');
  });

  it('takes the series order and formatting from the caller', () => {
    const html = renderToStaticMarkup(
      <ChartValues
        data={data}
        x="month"
        config={config}
        series={['profit']}
        caption="Profit"
        valueFormat={(value) => `$${String(value)}`}
      />,
    );
    expect(html).not.toContain('Revenue</th>');
    expect(html).toContain('$0');
  });
});
