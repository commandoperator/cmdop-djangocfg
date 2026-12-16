import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { BarChart, DonutChart, MiniChart, Trend } from '.';
import { isEmpty, normalizeSeries, paletteAt, seriesConfig } from './shared';

const rows = [
  { month: 'Jan', desktop: 186, mobile: 0 },
  { month: 'Feb', desktop: 305, mobile: 200 },
];

describe('series helpers', () => {
  it('gives each series a palette token unless it has its own colour', () => {
    expect(normalizeSeries(['a', { key: 'b', color: 'red' }, 'c'])).toEqual([
      { key: 'a', color: 'var(--chart-1)' },
      { key: 'b', color: 'red' },
      { key: 'c', color: 'var(--chart-3)' },
    ]);
    expect(paletteAt(5)).toBe('var(--chart-1)');
  });

  it('builds the foundation config with the x label first', () => {
    expect(seriesConfig(normalizeSeries([{ key: 'desktop', label: 'Desktop' }]), { key: 'month', label: 'Month' })).toEqual({
      month: { label: 'Month' },
      desktop: { label: 'Desktop', color: 'var(--chart-1)' },
    });
  });

  it('is empty only without any finite number', () => {
    expect(isEmpty([], ['a'])).toBe(true);
    expect(isEmpty([{ a: null }, { a: Number.NaN }], ['a'])).toBe(true);
    expect(isEmpty([{ a: 0 }], ['a'])).toBe(false);
  });
});

describe('ready charts', () => {
  it('name the chart and render its value table', () => {
    const html = renderToStaticMarkup(<BarChart label="Visitors by month" data={rows} x="month" xLabel="Month" series={['desktop', 'mobile']} />);
    expect(html).toContain('role="figure"');
    expect(html).toContain('aria-label="Visitors by month"');
    expect(html).toContain('<caption>Visitors by month</caption>');
    expect(html).toContain('Month</th>');
    expect(html).toContain('--color-desktop:var(--chart-1)');
  });

  it('show loading and empty states of the chart size', () => {
    expect(renderToStaticMarkup(<BarChart label="L" data={rows} x="month" series={['desktop']} loading height={120} />)).toContain(
      'aria-busy="true"',
    );
    const empty = renderToStaticMarkup(<BarChart label="E" data={[]} x="month" series={['desktop']} empty="No data" height={120} />);
    expect(empty).toContain('data-slot="chart-empty"');
    expect(empty).toContain('No data');
    expect(empty).toContain('height:120px');
  });

  it('keep slice names out of the chart config and label the table columns', () => {
    const html = renderToStaticMarkup(
      <DonutChart label="Browsers" data={[{ browser: 'Chrome', visitors: 3 }]} name="browser" value="visitors" nameLabel="Browser" valueLabel="Visitors" />,
    );
    expect(html).toContain('Browser</th>');
    expect(html).toContain('Visitors</th>');
    expect(html).toContain('>Chrome</th>');
  });

  it('hides a decorative mini chart from assistive technology', () => {
    const html = renderToStaticMarkup(<MiniChart label="Signups" data={[1, 2, 3]} values={false} />);
    expect(html).toContain('aria-hidden="true"');
    expect(html).not.toContain('<table');
  });

  it('says the trend in text, not by colour alone', () => {
    const html = renderToStaticMarkup(<Trend label="Refunds" value={312} delta={0.08} good="down" period="vs last month" />);
    expect(html).toContain('aria-label="Refunds"');
    expect(html).toContain('+8 %');
    expect(html).toContain('text-destructive');
    expect(html).toContain('vs last month');
  });
});
