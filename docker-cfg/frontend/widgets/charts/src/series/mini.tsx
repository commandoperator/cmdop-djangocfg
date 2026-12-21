'use client';

import * as React from 'react';
import * as R from 'recharts';
import { ChartTooltip, ChartTooltipContent } from '@djangocfg/ui-core/chart';
import { cn } from '@djangocfg/ui-core/lib';

import { chartColor, type ChartColorToken } from '../tokens';
import { tooltipValues } from './cartesian';
import { ChartFrame, isEmpty, type ChartDatum, type ChartFrameProps } from './shared';

export interface MiniChartProps extends Omit<ChartFrameProps, 'height'> {
  /** Numbers in order, or rows with `x` and `value` keys. */
  data: readonly number[] | readonly ChartDatum[];
  /** Row key of the x value (rows only). Default "x". */
  x?: string;
  /** Row key of the value (rows only). Default "value". */
  value?: string;
  kind?: 'line' | 'area' | 'bar';
  /** A token (`chart-1` … `chart-5`, `primary`, `success`, …) or any CSS colour. Default `chart-1`. */
  color?: ChartColorToken | (string & {});
  /** Height in px. Default 40. */
  height?: number;
  /** A tooltip on hover/tap. Default false: a mini chart is usually read as a shape. */
  tooltip?: boolean;
  valueFormat?: (value: number) => string;
}

const KEY = 'value';

/** A compact chart without axes: a trend line, a filled area or bars, for a table cell or a stat card. */
export function MiniChart({
  data,
  x = 'x',
  value = 'value',
  kind = 'line',
  color = 'chart-1',
  height = 40,
  tooltip = false,
  valueFormat,
  ...frame
}: MiniChartProps) {
  const rows = React.useMemo<ChartDatum[]>(
    () =>
      data.map((entry, index) =>
        typeof entry === 'number' ? { x: index + 1, [KEY]: entry } : { x: entry[x], [KEY]: entry[value] },
      ),
    [data, x, value],
  );
  const config = React.useMemo(() => ({ x: { label: '#' }, [KEY]: { label: frame.label, color: chartColor(color) } }), [frame.label, color]);
  const stroke = `var(--color-${KEY})`;
  const margin = { top: 2, right: 2, bottom: 2, left: 2 };
  // Recharts makes the chart a keyboard stop by default (`accessibilityLayer`). A decorative chart (`values={false}`)
  // is hidden from assistive tech, so a focusable part inside it is a trap a screen reader cannot announce.
  const keyboard = frame.values !== false;

  const tip = tooltip && (
    <ChartTooltip cursor={false} content={<ChartTooltipContent hideLabel hideIndicator valueFormatter={tooltipValues(valueFormat)} />} />
  );

  return (
    <ChartFrame
      {...frame}
      className={cn('[&_[data-slot=chart]]:aspect-auto', frame.className)}
      height={height}
      config={config}
      data={rows}
      x="x"
      valueKeys={[KEY]}
      valueFormat={valueFormat}
      isEmpty={isEmpty(rows, [KEY])}
    >
      {kind === 'bar' ? (
        <R.BarChart data={rows} margin={margin} accessibilityLayer={keyboard}>
          {tip}
          <R.Bar dataKey={KEY} fill={stroke} radius={2} isAnimationActive={false} />
        </R.BarChart>
      ) : kind === 'area' ? (
        <R.AreaChart data={rows} margin={margin} accessibilityLayer={keyboard}>
          {tip}
          <R.Area dataKey={KEY} type="monotone" stroke={stroke} strokeWidth={2} fill={stroke} fillOpacity={0.2} isAnimationActive={false} />
        </R.AreaChart>
      ) : (
        <R.LineChart data={rows} margin={margin} accessibilityLayer={keyboard}>
          {tip}
          <R.Line dataKey={KEY} type="monotone" stroke={stroke} strokeWidth={2} dot={false} isAnimationActive={false} />
        </R.LineChart>
      )}
    </ChartFrame>
  );
}

export interface TrendProps {
  /** What is measured, e.g. "Revenue". */
  label: string;
  /** The current value. */
  value: number;
  /** Change against the previous period as a fraction (0.12 = +12 %). */
  delta?: number;
  /** Which direction is good: colours the delta. Default "up". `neutral`: no colour. */
  good?: 'up' | 'down' | 'neutral';
  /** Recent values, oldest first, for the mini chart. */
  series?: readonly number[];
  /** Text after the delta, e.g. "vs last month". */
  period?: React.ReactNode;
  valueFormat?: (value: number) => string;
  deltaFormat?: (delta: number) => string;
  kind?: MiniChartProps['kind'];
  className?: string;
}

const percent = (delta: number) =>
  `${delta > 0 ? '+' : delta < 0 ? '−' : ''}${Math.abs(delta * 100).toLocaleString(undefined, { maximumFractionDigits: 1 })} %`;

/** A value with its change and a mini chart: one cell of a dashboard's stat row. */
export function Trend({
  label,
  value,
  delta,
  good = 'up',
  series,
  period,
  valueFormat = (v) => v.toLocaleString(),
  deltaFormat = percent,
  kind = 'area',
  className,
}: TrendProps) {
  const direction = delta === undefined || delta === 0 ? 'flat' : delta > 0 ? 'up' : 'down';
  const tone =
    good === 'neutral' || direction === 'flat'
      ? 'text-muted-foreground'
      : direction === good
        ? 'text-success'
        : 'text-destructive';
  const arrow = direction === 'up' ? '↑' : direction === 'down' ? '↓' : '→';
  const color = good === 'neutral' || direction === 'flat' ? 'var(--chart-1)' : direction === good ? 'var(--success)' : 'var(--destructive)';

  return (
    <section data-slot="trend" aria-label={label} className={cn('min-w-0 space-y-1', className)}>
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="text-2xl font-semibold tabular-nums">{valueFormat(value)}</p>
      {delta !== undefined && (
        <p className="flex flex-wrap items-baseline gap-x-1.5 text-xs">
          <span className={cn('font-medium tabular-nums', tone)}>
            <span aria-hidden="true">{arrow} </span>
            {deltaFormat(delta)}
          </span>
          {period && <span className="text-muted-foreground">{period}</span>}
        </p>
      )}
      {series && series.length > 1 && (
        <MiniChart data={series} kind={kind} color={color} label={label} values={false} height={36} />
      )}
    </section>
  );
}
