import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, waitFor } from 'storybook/test';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  ChartValues,
  type ChartConfig,
} from '@djangocfg/ui-core/chart';

const meta = {
  title: 'Packages/UI Core/Data/Chart',
  parameters: { a11y: { test: 'error' } },
  tags: ['autodocs'],
} satisfies Meta;

export default meta;

type Story = StoryObj;

const monthlyRevenue = [
  { month: 'Jan', revenue: 4200, profit: 1800 },
  { month: 'Feb', revenue: 5100, profit: 2200 },
  { month: 'Mar', revenue: 4800, profit: 2000 },
  { month: 'Apr', revenue: 6300, profit: 2900 },
  { month: 'May', revenue: 7100, profit: 3400 },
  { month: 'Jun', revenue: 6800, profit: 3100 },
];

const userGrowth = [
  { month: 'Jan', users: 1200 },
  { month: 'Feb', users: 1800 },
  { month: 'Mar', users: 2400 },
  { month: 'Apr', users: 3200 },
  { month: 'May', users: 4500 },
  { month: 'Jun', users: 6100 },
];

const trafficSources = [
  { source: 'Direct', visits: 4200, fill: 'var(--color-direct)' },
  { source: 'Organic', visits: 3100, fill: 'var(--color-organic)' },
  { source: 'Referral', visits: 1800, fill: 'var(--color-referral)' },
  { source: 'Social', visits: 1400, fill: 'var(--color-social)' },
];

const revenueConfig: ChartConfig = {
  month: { label: 'Month' },
  revenue: { label: 'Revenue', color: 'var(--chart-1)' },
  profit: { label: 'Profit', color: 'var(--chart-2)' },
};

const growthConfig: ChartConfig = {
  users: { label: 'Users', color: 'var(--chart-3)' },
};

const trafficConfig: ChartConfig = {
  visits: { label: 'Visits' },
  direct: { label: 'Direct', color: 'var(--chart-1)' },
  organic: { label: 'Organic', color: 'var(--chart-2)' },
  referral: { label: 'Referral', color: 'var(--chart-4)' },
  social: { label: 'Social', color: 'var(--chart-5)' },
};

export const Bars: Story = {
  render: () => (
    <div className="w-[640px]">
      <ChartContainer config={revenueConfig}>
        <BarChart data={monthlyRevenue} accessibilityLayer>
          <CartesianGrid vertical={false} />
          <XAxis dataKey="month" tickLine={false} axisLine={false} />
          <YAxis tickLine={false} axisLine={false} />
          <ChartTooltip content={<ChartTooltipContent />} />
          <ChartLegend content={<ChartLegendContent />} />
          <Bar dataKey="revenue" fill="var(--color-revenue)" radius={4} />
          <Bar dataKey="profit" fill="var(--color-profit)" radius={4} />
        </BarChart>
      </ChartContainer>
    </div>
  ),
};

export const Lines: Story = {
  render: () => (
    <div className="w-[640px]">
      <ChartContainer config={growthConfig}>
        <LineChart data={userGrowth} accessibilityLayer margin={{ left: 12, right: 12 }}>
          <CartesianGrid vertical={false} />
          <XAxis dataKey="month" tickLine={false} axisLine={false} />
          <YAxis tickLine={false} axisLine={false} />
          <ChartTooltip content={<ChartTooltipContent indicator="line" />} />
          <Line
            dataKey="users"
            stroke="var(--color-users)"
            strokeWidth={2}
            type="monotone"
            dot={{ r: 4 }}
          />
        </LineChart>
      </ChartContainer>
    </div>
  ),
};

export const Areas: Story = {
  render: () => (
    <div className="w-[640px]">
      <ChartContainer config={revenueConfig}>
        <AreaChart data={monthlyRevenue} accessibilityLayer margin={{ left: 12, right: 12 }}>
          <CartesianGrid vertical={false} />
          <XAxis dataKey="month" tickLine={false} axisLine={false} />
          <YAxis tickLine={false} axisLine={false} />
          <ChartTooltip content={<ChartTooltipContent />} />
          <ChartLegend content={<ChartLegendContent />} />
          <Area
            dataKey="revenue"
            type="natural"
            fill="var(--color-revenue)"
            fillOpacity={0.4}
            stroke="var(--color-revenue)"
            stackId="a"
          />
          <Area
            dataKey="profit"
            type="natural"
            fill="var(--color-profit)"
            fillOpacity={0.4}
            stroke="var(--color-profit)"
            stackId="a"
          />
        </AreaChart>
      </ChartContainer>
    </div>
  ),
};

export const PieDonut: Story = {
  render: () => (
    <div className="w-[480px]">
      <ChartContainer config={trafficConfig}>
        <PieChart accessibilityLayer>
          <ChartTooltip content={<ChartTooltipContent nameKey="source" hideLabel />} />
          <Pie
            data={trafficSources}
            dataKey="visits"
            nameKey="source"
            innerRadius={60}
            outerRadius={100}
            strokeWidth={2}
          >
            {trafficSources.map((entry) => (
              <Cell key={entry.source} fill={entry.fill} />
            ))}
          </Pie>
          <ChartLegend content={<ChartLegendContent nameKey="source" />} />
        </PieChart>
      </ChartContainer>
    </div>
  ),
};

export const Mixed: Story = {
  render: () => (
    <div className="w-[640px]">
      <ChartContainer config={revenueConfig}>
        <BarChart data={monthlyRevenue} accessibilityLayer>
          <CartesianGrid vertical={false} />
          <XAxis dataKey="month" tickLine={false} axisLine={false} />
          <YAxis tickLine={false} axisLine={false} />
          <ChartTooltip content={<ChartTooltipContent />} />
          <ChartLegend content={<ChartLegendContent />} />
          <Bar dataKey="revenue" fill="var(--color-revenue)" radius={4} />
          <Line
            dataKey="profit"
            type="monotone"
            stroke="var(--color-profit)"
            strokeWidth={2}
            dot={{ r: 3 }}
          />
        </BarChart>
      </ChartContainer>
    </div>
  ),
};

/** The accessible alternative shown to everyone: the same data as a table behind a disclosure. */
export const WithValuesTable: Story = {
  render: () => (
    <div className="w-[640px] space-y-3">
      <ChartContainer config={revenueConfig}>
        <BarChart data={monthlyRevenue} accessibilityLayer aria-label="Revenue and profit by month, USD">
          <CartesianGrid vertical={false} />
          <XAxis dataKey="month" tickLine={false} axisLine={false} />
          <YAxis tickLine={false} axisLine={false} />
          <ChartTooltip content={<ChartTooltipContent />} />
          <Bar dataKey="revenue" fill="var(--color-revenue)" radius={4} />
          <Bar dataKey="profit" fill="var(--color-profit)" radius={4} />
        </BarChart>
      </ChartContainer>
      <ChartValues
        data={monthlyRevenue}
        x="month"
        config={revenueConfig}
        caption="Revenue and profit by month, USD"
        summary="Chart values"
        mode="details"
      />
    </div>
  ),
};

const themedConfig: ChartConfig = {
  visits: {
    label: 'Visits',
    theme: { light: 'color-mix(in srgb, var(--primary) 70%, var(--card))', dark: 'var(--chart-4)' },
  },
};

const zeroDay = [
  { day: 'Mon', visits: 120 },
  { day: 'Tue', visits: 0 },
  { day: 'Wed', visits: 90 },
];

/** A `theme` colour per mode, and the tooltip open on a zero value (it used to show no number). */
export const ThemeColorsAndZero: Story = {
  render: () => (
    <div className="w-[480px]">
      <ChartContainer config={themedConfig}>
        <BarChart data={zeroDay} accessibilityLayer aria-label="Visits by day">
          <CartesianGrid vertical={false} />
          <XAxis dataKey="day" tickLine={false} axisLine={false} />
          <ChartTooltip defaultIndex={1} active content={<ChartTooltipContent />} />
          <Bar dataKey="visits" fill="var(--color-visits)" radius={4} minPointSize={2} />
        </BarChart>
      </ChartContainer>
      <ChartValues data={zeroDay} x="day" config={themedConfig} caption="Visits by day" />
    </div>
  ),
};

/** On a phone the chart shrinks with its column instead of overflowing it. */
export const NarrowColumn: Story = {
  render: () => (
    <div className="flex w-[320px] gap-2">
      <div className="min-w-0 flex-1">
        <ChartContainer config={growthConfig}>
          <LineChart data={userGrowth} accessibilityLayer aria-label="Users by month">
            <XAxis dataKey="month" tickLine={false} axisLine={false} interval="preserveStartEnd" />
            <ChartTooltip content={<ChartTooltipContent indicator="line" />} />
            <Line dataKey="users" stroke="var(--color-users)" strokeWidth={2} type="monotone" dot={false} />
          </LineChart>
        </ChartContainer>
      </div>
    </div>
  ),
};

/** Colour the theme gives a token, as the browser computes it for an SVG `fill` in this chart. */
function tokenFill(svg: SVGSVGElement, token: string): string {
  const probe = document.createElementNS('http://www.w3.org/2000/svg', 'text');
  probe.style.fill = `var(${token})`;
  svg.appendChild(probe);
  const value = getComputedStyle(probe).fill;
  probe.remove();
  return value;
}

/**
 * Guards the container's styling of Recharts parts. Recharts writes some colours inline and renames its classes
 * between versions (3.11 moved the tick text out of `.recharts-cartesian-axis-tick`), and a selector that stops
 * matching fails silently. This story fails instead.
 */
export const ThemedParts: Story = {
  render: () => (
    <div className="w-[640px]">
      <ChartContainer config={revenueConfig}>
        <BarChart data={monthlyRevenue} accessibilityLayer>
          <CartesianGrid vertical={false} />
          <XAxis dataKey="month" tickLine={false} axisLine={false} />
          <YAxis tickLine={false} axisLine={false} />
          <Bar dataKey="revenue" fill="var(--color-revenue)" radius={4} />
        </BarChart>
      </ChartContainer>
    </div>
  ),
  play: async ({ canvasElement }) => {
    const svg = await waitFor(() => {
      const found = canvasElement.querySelector<SVGSVGElement>('svg.recharts-surface');
      expect(found?.querySelector('.recharts-cartesian-axis-tick-value')).toBeTruthy();
      return found!;
    });
    const muted = tokenFill(svg, '--muted-foreground');
    const ticks = svg.querySelectorAll('.recharts-cartesian-axis-tick-value');
    expect(ticks.length).toBeGreaterThan(0);
    for (const tick of ticks) expect(getComputedStyle(tick).fill).toBe(muted);
    for (const line of svg.querySelectorAll('.recharts-cartesian-grid line')) {
      expect(getComputedStyle(line).stroke).not.toBe('rgb(204, 204, 204)');
    }
  },
};
