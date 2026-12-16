'use client';

import * as React from 'react';
import * as R from 'recharts';
import {
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
} from '@djangocfg/ui-core/chart';

import {
  ChartFrame,
  TICKS,
  isEmpty,
  normalizeSeries,
  seriesConfig,
  type ChartDatum,
  type ChartFrameProps,
  type SeriesSpec,
} from './shared';

export type Curve = 'monotone' | 'linear' | 'natural' | 'step';

/** Area, bar and line charts: rows of data over a category or time axis. */
export interface CartesianChartProps extends ChartFrameProps {
  data: readonly ChartDatum[];
  /** Key of the x value in each row. */
  x: string;
  /** Label of the x column in the value table. */
  xLabel?: React.ReactNode;
  /** The series to draw: keys, or specs with label and colour. */
  series: readonly (string | SeriesSpec)[];
  /** Stack the series on top of each other. */
  stacked?: boolean;
  /** Show the y axis. Default true. */
  yAxis?: boolean;
  /** Horizontal grid lines. Default true. */
  grid?: boolean;
  /** Legend under the chart. Default: when there is more than one series. */
  legend?: boolean;
  /** Formats values on the y axis, in the tooltip and in the value table. */
  valueFormat?: (value: number) => string;
  /** Formats x values on the axis and in the value table. */
  xFormat?: (value: unknown) => string;
}

function useCartesian(props: CartesianChartProps) {
  const series = React.useMemo(() => normalizeSeries(props.series), [props.series]);
  const config = React.useMemo(
    () => seriesConfig(series, { key: props.x, label: props.xLabel }),
    [series, props.x, props.xLabel],
  );
  const keys = series.map((s) => s.key);
  return { series, config, keys, empty: isEmpty(props.data, keys) };
}

function frameProps(props: CartesianChartProps, config: ReturnType<typeof useCartesian>['config'], keys: string[], empty: boolean) {
  return {
    label: props.label,
    height: props.height,
    values: props.values,
    valuesSummary: props.valuesSummary,
    empty: props.empty,
    loading: props.loading,
    className: props.className,
    config,
    data: props.data,
    x: props.x,
    valueKeys: keys,
    valueFormat: props.valueFormat,
    xFormat: props.xFormat,
    isEmpty: empty,
  };
}

/** Axes, grid, tooltip and legend shared by area, bar and line. */
export function tooltipValues(valueFormat: ((value: number) => string) | undefined) {
  return valueFormat
    ? (value: unknown) => (typeof value === 'number' ? valueFormat(value) : String(value))
    : undefined;
}

function cartesianParts(props: CartesianChartProps, seriesCount: number) {
  return [
    props.grid !== false && <R.CartesianGrid key="grid" vertical={false} />,
    <R.XAxis key="x" dataKey={props.x} {...TICKS} tickMargin={8} tickFormatter={props.xFormat} />,
    props.yAxis !== false && (
      <R.YAxis key="y" {...TICKS} width="auto" tickFormatter={props.valueFormat} />
    ),
    <ChartTooltip key="tooltip" content={<ChartTooltipContent valueFormatter={tooltipValues(props.valueFormat)} />} />,
    (props.legend ?? seriesCount > 1) && <ChartLegend key="legend" itemSorter={null} content={<ChartLegendContent />} />,
  ];
}

export function AreaChart(props: CartesianChartProps & { curve?: Curve; fillOpacity?: number }) {
  const { series, config, keys, empty } = useCartesian(props);
  return (
    <ChartFrame {...frameProps(props, config, keys, empty)}>
      <R.AreaChart data={props.data as ChartDatum[]} accessibilityLayer margin={{ left: 4, right: 12, top: 8 }}>
        {cartesianParts(props, series.length)}
        {series.map((s) => (
          <R.Area
            key={s.key}
            dataKey={s.key}
            name={s.key}
            type={props.curve ?? 'monotone'}
            fill={`var(--color-${s.key})`}
            fillOpacity={props.fillOpacity ?? 0.3}
            stroke={`var(--color-${s.key})`}
            strokeWidth={2}
            stackId={props.stacked ? 'stack' : undefined}
          />
        ))}
      </R.AreaChart>
    </ChartFrame>
  );
}

export function BarChart(props: CartesianChartProps & { horizontal?: boolean; radius?: number }) {
  const { series, config, keys, empty } = useCartesian(props);
  const horizontal = props.horizontal ?? false;
  const radius = props.radius ?? 4;
  return (
    <ChartFrame {...frameProps(props, config, keys, empty)}>
      <R.BarChart
        data={props.data as ChartDatum[]}
        layout={horizontal ? 'vertical' : 'horizontal'}
        accessibilityLayer
        margin={{ left: 4, right: 12, top: 8 }}
      >
        {props.grid !== false && <R.CartesianGrid vertical={horizontal} horizontal={!horizontal} />}
        {horizontal ? (
          <>
            <R.YAxis type="category" dataKey={props.x} {...TICKS} width="auto" tickFormatter={props.xFormat} />
            <R.XAxis type="number" {...TICKS} hide={props.yAxis === false} tickFormatter={props.valueFormat} />
          </>
        ) : (
          <>
            <R.XAxis dataKey={props.x} {...TICKS} tickMargin={8} tickFormatter={props.xFormat} />
            {props.yAxis !== false && <R.YAxis {...TICKS} width="auto" tickFormatter={props.valueFormat} />}
          </>
        )}
        <ChartTooltip cursor={false} content={<ChartTooltipContent valueFormatter={tooltipValues(props.valueFormat)} />} />
        {(props.legend ?? series.length > 1) && <ChartLegend itemSorter={null} content={<ChartLegendContent />} />}
        {series.map((s, index) => {
          const last = index === series.length - 1;
          const r = props.stacked && !last ? 0 : radius;
          return (
            <R.Bar
              key={s.key}
              dataKey={s.key}
              name={s.key}
              fill={`var(--color-${s.key})`}
              radius={horizontal ? [0, r, r, 0] : [r, r, 0, 0]}
              stackId={props.stacked ? 'stack' : undefined}
              minPointSize={0}
            />
          );
        })}
      </R.BarChart>
    </ChartFrame>
  );
}

export function LineChart(props: CartesianChartProps & { curve?: Curve; dots?: boolean }) {
  const { series, config, keys, empty } = useCartesian(props);
  return (
    <ChartFrame {...frameProps(props, config, keys, empty)}>
      <R.LineChart data={props.data as ChartDatum[]} accessibilityLayer margin={{ left: 4, right: 12, top: 8 }}>
        {cartesianParts(props, series.length)}
        {series.map((s) => (
          <R.Line
            key={s.key}
            dataKey={s.key}
            name={s.key}
            type={props.curve ?? 'monotone'}
            stroke={`var(--color-${s.key})`}
            strokeWidth={2}
            dot={props.dots ? { r: 3 } : false}
            activeDot={{ r: 4 }}
          />
        ))}
      </R.LineChart>
    </ChartFrame>
  );
}
