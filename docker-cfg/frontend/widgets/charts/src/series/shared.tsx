'use client';

import * as React from 'react';
import { ChartContainer, ChartValues, type ChartConfig } from '@djangocfg/ui-core/chart';
import { cn } from '@djangocfg/ui-core/lib';

import { chartColor, type ChartColorToken } from '../tokens';

/** A row of chart data: the x value plus one number per series. */
export type ChartDatum = Record<string, unknown>;

/** One series: its key in the data, its label, and optionally its colour: a token (`chart-2`, `success`, …) or any CSS colour. */
export interface SeriesSpec {
  key: string;
  label?: React.ReactNode;
  color?: ChartColorToken | (string & {});
}

/** What every ready chart takes. */
export interface ChartFrameProps {
  /** Accessible name of the chart, e.g. "Revenue by month, USD". Also the caption of its value table. */
  label: string;
  /** Fixed height in px. Without it the chart keeps a 16:9 box. */
  height?: number;
  /** `hidden` (default): a value table for screen readers only. `details`: shown behind a disclosure. `false`: none (decorative chart). */
  values?: 'hidden' | 'details' | false;
  /** Disclosure text for `values="details"`, e.g. "Chart values". */
  valuesSummary?: React.ReactNode;
  /** Shown instead of the chart when there is no data. Default: a dash. */
  empty?: React.ReactNode;
  /** A pulse placeholder of the chart's size instead of the chart. */
  loading?: boolean;
  className?: string;
}

/** The token palette, in order: a series without its own colour takes the next one. */
export const PALETTE = ['var(--chart-1)', 'var(--chart-2)', 'var(--chart-3)', 'var(--chart-4)', 'var(--chart-5)'] as const;

export function paletteAt(index: number): string {
  return PALETTE[index % PALETTE.length]!;
}

/** A series with its colour decided. */
export type ColoredSeries = SeriesSpec & { color: string };

/** `["a", "b"]` or full specs → specs, each with a colour. */
export function normalizeSeries(series: readonly (string | SeriesSpec)[]): ColoredSeries[] {
  return series.map((entry, index) => {
    const spec = typeof entry === 'string' ? { key: entry } : entry;
    return { ...spec, color: spec.color ? chartColor(spec.color) : paletteAt(index) };
  });
}

/** The foundation's config from the series (and the x label, for the value table's first column). */
export function seriesConfig(series: readonly ColoredSeries[], x?: { key: string; label?: React.ReactNode }): ChartConfig {
  const config: ChartConfig = {};
  if (x) config[x.key] = { label: x.label ?? x.key };
  for (const s of series) config[s.key] = { label: s.label ?? s.key, color: s.color };
  return config;
}

/** `true` when no row has a finite number for any of the keys. */
export function isEmpty(data: readonly ChartDatum[], keys: readonly string[]): boolean {
  return !data.some((row) => keys.some((key) => typeof row[key] === 'number' && Number.isFinite(row[key])));
}

function boxStyle(height: number | undefined): React.CSSProperties | undefined {
  return height === undefined ? undefined : { aspectRatio: 'auto', height };
}

/**
 * The frame around every ready chart: loading and empty states of the chart's size, the foundation container with
 * an accessible name, and the value table.
 */
export function ChartFrame({
  label,
  height,
  values = 'hidden',
  valuesSummary,
  empty,
  loading,
  className,
  config,
  valuesConfig,
  data,
  x,
  valueKeys,
  valueFormat,
  xFormat,
  isEmpty: emptyNow,
  square,
  children,
}: ChartFrameProps & {
  /** A round chart (pie, radar, radial) keeps a square box instead of 16:9. */
  square?: boolean;
  config: ChartConfig;
  /** Labels for the value table when they differ from the chart's config (pie: slice names are not series). */
  valuesConfig?: ChartConfig;
  data: readonly ChartDatum[];
  x: string;
  valueKeys: readonly string[];
  valueFormat?: (value: number) => string;
  xFormat?: (value: unknown) => string;
  isEmpty: boolean;
  children: React.ReactElement;
}) {
  if (loading) {
    return (
      <div
        data-slot="chart-loading"
        role="status"
        aria-label={label}
        aria-busy="true"
        className={cn('aspect-video w-full animate-pulse rounded-md bg-muted', square && 'aspect-square', className)}
        style={boxStyle(height)}
      />
    );
  }

  if (emptyNow) {
    return (
      <div
        data-slot="chart-empty"
        role="img"
        aria-label={label}
        className={cn(
          'flex aspect-video w-full items-center justify-center rounded-md border border-dashed border-border text-sm text-muted-foreground',
          square && 'aspect-square',
          className,
        )}
        style={boxStyle(height)}
      >
        {empty ?? '—'}
      </div>
    );
  }

  return (
    <div data-slot="chart-frame" className={cn('w-full min-w-0', values === 'details' && 'space-y-2', className)}>
      <ChartContainer
        config={config}
        className={square ? 'aspect-square' : undefined}
        style={boxStyle(height)}
        role="figure"
        aria-label={label}
        aria-hidden={values === false ? true : undefined}
      >
        {children}
      </ChartContainer>
      {values !== false && (
        <ChartValues
          data={data}
          x={x}
          series={valueKeys}
          config={valuesConfig ?? config}
          caption={label}
          summary={valuesSummary}
          mode={values}
          valueFormat={valueFormat ? (value) => (typeof value === 'number' ? valueFormat(value) : String(value)) : undefined}
          xFormat={xFormat}
        />
      )}
    </div>
  );
}

/** Axis ticks: thin out on a narrow chart instead of overlapping. */
export const TICKS = { tickLine: false, axisLine: false, minTickGap: 16, interval: 'preserveStartEnd' } as const;
