'use client';

import * as React from 'react';
import * as R from 'recharts';
import {
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from '@djangocfg/ui-core/chart';

import { chartColor } from '../tokens';
import { tooltipValues } from './cartesian';
import {
  ChartFrame,
  isEmpty,
  normalizeSeries,
  paletteAt,
  seriesConfig,
  type ChartDatum,
  type ChartFrameProps,
  type SeriesSpec,
} from './shared';

/** Slices of one whole: rows with a name and a value. */
export interface PieChartProps extends ChartFrameProps {
  data: readonly ChartDatum[];
  /** Key of the slice name in each row. */
  name: string;
  /** Key of the slice value in each row. */
  value: string;
  /** Label of the name column in the value table. */
  nameLabel?: React.ReactNode;
  /** Label of the value column in the value table. */
  valueLabel?: React.ReactNode;
  /** Slice colours by slice name (a token such as `chart-3` or any CSS colour); otherwise the token palette in row order. */
  colors?: Readonly<Record<string, string>>;
  /** Legend under the chart. Default true. */
  legend?: boolean;
  valueFormat?: (value: number) => string;
}

function sliceColor(color: string | undefined, index: number): string {
  return color ? chartColor(color) : paletteAt(index);
}

export function withFill(data: readonly ChartDatum[], name: string, colors: PieChartProps['colors']) {
  // `name`: what RadialBar's legend and tooltip read as the slice name.
  return data.map((row, index) => ({ ...row, name: row[name], fill: sliceColor(colors?.[String(row[name])], index) }));
}

function pieConfig(props: PieChartProps): ChartConfig {
  return {
    [props.name]: { label: props.nameLabel ?? props.name },
    [props.value]: { label: props.valueLabel ?? props.value },
  };
}

/**
 * The slices are not series: the container's config names each slice by its own name (labels only, no colour, so
 * nothing of it reaches CSS) for the tooltip and the legend; the value table gets the column labels instead.
 */
function sliceConfig(data: readonly ChartDatum[], name: string): ChartConfig {
  const config: ChartConfig = {};
  for (const row of data) {
    const slice = String(row[name]);
    config[slice] = { label: slice };
  }
  return config;
}

function PieBase(props: PieChartProps & { inner?: number; center?: React.ReactNode }) {
  const config = React.useMemo(() => pieConfig(props), [props.name, props.value, props.nameLabel, props.valueLabel]);
  const data = React.useMemo(() => withFill(props.data, props.name, props.colors), [props.data, props.name, props.colors]);
  const slices = React.useMemo(() => sliceConfig(props.data, props.name), [props.data, props.name]);
  return (
    <ChartFrame
      label={props.label}
      height={props.height}
      values={props.values}
      valuesSummary={props.valuesSummary}
      empty={props.empty}
      loading={props.loading}
      className={props.className}
      config={slices}
      valuesConfig={config}
      data={props.data}
      x={props.name}
      valueKeys={[props.value]}
      valueFormat={props.valueFormat}
      isEmpty={isEmpty(props.data, [props.value])}
      square
    >
      <R.PieChart accessibilityLayer>
        <ChartTooltip content={<ChartTooltipContent hideLabel valueFormatter={tooltipValues(props.valueFormat)} />} />
        <R.Pie
          data={data}
          dataKey={props.value}
          nameKey={props.name}
          innerRadius={props.inner === undefined ? 0 : `${props.inner}%`}
          outerRadius="80%"
          strokeWidth={2}
          stroke="var(--background)"
        />
        {props.center !== undefined && (
          <text x="50%" y="50%" textAnchor="middle" dominantBaseline="middle" className="fill-foreground text-xl font-semibold">
            {props.center}
          </text>
        )}
        {props.legend !== false && <ChartLegend itemSorter={null} content={<ChartLegendContent nameKey={props.name} />} />}
      </R.PieChart>
    </ChartFrame>
  );
}

export function PieChart(props: PieChartProps) {
  return <PieBase {...props} />;
}

/** A pie with a hole; `center` puts a short text in it (a total, a share). */
export function DonutChart(props: PieChartProps & { thickness?: number; center?: string | number }) {
  const thickness = Math.min(Math.max(props.thickness ?? 35, 10), 90);
  return <PieBase {...props} inner={Math.round(80 * (1 - thickness / 100))} />;
}

/** Several series over the same set of axes (skills, scores per category). */
export interface RadarChartProps extends ChartFrameProps {
  data: readonly ChartDatum[];
  /** Key of the axis name in each row. */
  x: string;
  xLabel?: React.ReactNode;
  series: readonly (string | SeriesSpec)[];
  legend?: boolean;
  /** Draw the series as outlines only. */
  outline?: boolean;
  valueFormat?: (value: number) => string;
}

export function RadarChart(props: RadarChartProps) {
  const series = React.useMemo(() => normalizeSeries(props.series), [props.series]);
  const config = React.useMemo(() => seriesConfig(series, { key: props.x, label: props.xLabel }), [series, props.x, props.xLabel]);
  const keys = series.map((s) => s.key);
  return (
    <ChartFrame
      label={props.label}
      height={props.height}
      values={props.values}
      valuesSummary={props.valuesSummary}
      empty={props.empty}
      loading={props.loading}
      className={props.className}
      config={config}
      data={props.data}
      x={props.x}
      valueKeys={keys}
      valueFormat={props.valueFormat}
      isEmpty={isEmpty(props.data, keys)}
      square
    >
      <R.RadarChart data={props.data as ChartDatum[]} accessibilityLayer outerRadius="70%">
        <ChartTooltip cursor={false} content={<ChartTooltipContent valueFormatter={tooltipValues(props.valueFormat)} />} />
        <R.PolarGrid />
        <R.PolarAngleAxis dataKey={props.x} />
        {series.map((s) => (
          <R.Radar
            key={s.key}
            dataKey={s.key}
            name={s.key}
            stroke={`var(--color-${s.key})`}
            strokeWidth={2}
            fill={`var(--color-${s.key})`}
            fillOpacity={props.outline ? 0 : 0.3}
          />
        ))}
        {(props.legend ?? series.length > 1) && <ChartLegend itemSorter={null} content={<ChartLegendContent />} />}
      </R.RadarChart>
    </ChartFrame>
  );
}

/** Rings, one per row, each filled to its share of `max` (progress per category). */
export interface RadialChartProps extends ChartFrameProps {
  data: readonly ChartDatum[];
  name: string;
  value: string;
  nameLabel?: React.ReactNode;
  valueLabel?: React.ReactNode;
  /** The value of a full ring. Default: the largest value. */
  max?: number;
  colors?: Readonly<Record<string, string>>;
  legend?: boolean;
  valueFormat?: (value: number) => string;
}

export function RadialChart(props: RadialChartProps) {
  const config = React.useMemo(
    () => pieConfig({ ...props, label: props.label }),
    [props.name, props.value, props.nameLabel, props.valueLabel],
  );
  const data = React.useMemo(() => withFill(props.data, props.name, props.colors), [props.data, props.name, props.colors]);
  const slices = React.useMemo(() => sliceConfig(props.data, props.name), [props.data, props.name]);
  const max = props.max ?? Math.max(0, ...props.data.map((row) => (typeof row[props.value] === 'number' ? (row[props.value] as number) : 0)));
  return (
    <ChartFrame
      label={props.label}
      height={props.height}
      values={props.values}
      valuesSummary={props.valuesSummary}
      empty={props.empty}
      loading={props.loading}
      className={props.className}
      config={slices}
      valuesConfig={config}
      data={props.data}
      x={props.name}
      valueKeys={[props.value]}
      valueFormat={props.valueFormat}
      isEmpty={isEmpty(props.data, [props.value])}
      square
    >
      <R.RadialBarChart data={data} innerRadius="25%" outerRadius="85%" startAngle={90} endAngle={-270} accessibilityLayer>
        <R.PolarAngleAxis type="number" domain={[0, max || 1]} tick={false} axisLine={false} />
        <ChartTooltip cursor={false} content={<ChartTooltipContent hideLabel nameKey={props.name} valueFormatter={tooltipValues(props.valueFormat)} />} />
        <R.RadialBar dataKey={props.value} background={{ fill: 'var(--muted)' }} cornerRadius={6} />
        {props.legend !== false && <ChartLegend itemSorter={null} content={<ChartLegendContent nameKey={props.name} />} />}
      </R.RadialBarChart>
    </ChartFrame>
  );
}
