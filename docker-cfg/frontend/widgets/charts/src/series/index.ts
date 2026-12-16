/**
 * Ready charts on the `@djangocfg/ui-core/chart` foundation (shadcn, Recharts): area, bar, line, pie, donut, radar,
 * radial, a mini chart and a trend cell. A subpath of its own, not in the root barrel: it is the only part of this
 * package that pulls Recharts.
 */
export { AreaChart, BarChart, LineChart, type CartesianChartProps, type Curve } from './cartesian';
export { DonutChart, PieChart, RadarChart, RadialChart, type PieChartProps, type RadarChartProps, type RadialChartProps } from './polar';
export { MiniChart, Trend, type MiniChartProps, type TrendProps } from './mini';
export { PALETTE, type ChartDatum, type ChartFrameProps, type SeriesSpec } from './shared';
export { CHART_COLOR_TOKENS, chartColor, isChartColorToken, type ChartColorToken } from '../tokens';
