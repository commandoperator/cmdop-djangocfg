import type { Meta, StoryObj } from '@storybook/react-vite';

import {
  AreaChart,
  BarChart,
  DonutChart,
  LineChart,
  MiniChart,
  PieChart,
  RadarChart,
  RadialChart,
  Trend,
} from '.';

/**
 * The ready charts on the shadcn foundation, with the gallery's own synthetic data. Every chart has an accessible
 * name and a value table (hidden for screen readers unless the story shows it). Switch the theme and the preset in
 * the toolbar: colours come from the `--chart-1..5` tokens.
 */
const meta = {
  title: 'Widgets/Charts/Series',
  parameters: { a11y: { test: 'error' } },
  tags: ['autodocs'],
  decorators: [
    (Story) => (
      <div className="w-full max-w-[720px] p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof AreaChart>;

export default meta;
type Story = StoryObj<typeof meta>;

const visitors = [
  { month: 'January', desktop: 186, mobile: 80 },
  { month: 'February', desktop: 305, mobile: 200 },
  { month: 'March', desktop: 237, mobile: 120 },
  { month: 'April', desktop: 73, mobile: 190 },
  { month: 'May', desktop: 209, mobile: 130 },
  { month: 'June', desktop: 214, mobile: 140 },
];

const series = [
  { key: 'desktop', label: 'Desktop' },
  { key: 'mobile', label: 'Mobile' },
];

const short = (value: unknown) => String(value).slice(0, 3);

const browsers = [
  { browser: 'Chrome', visitors: 275 },
  { browser: 'Safari', visitors: 200 },
  { browser: 'Firefox', visitors: 187 },
  { browser: 'Edge', visitors: 173 },
  { browser: 'Other', visitors: 90 },
];

export const Area: Story = {
  render: () => (
    <AreaChart label="Visitors by month" data={visitors} x="month" xLabel="Month" series={series} xFormat={short} />
  ),
};

export const AreaStacked: Story = {
  render: () => (
    <AreaChart
      label="Visitors by month, stacked"
      data={visitors}
      x="month"
      xLabel="Month"
      series={series}
      stacked
      curve="natural"
      xFormat={short}
      values="details"
      valuesSummary="Chart values"
    />
  ),
};

export const Bar: Story = {
  render: () => <BarChart label="Visitors by month" data={visitors} x="month" xLabel="Month" series={series} xFormat={short} />,
};

export const BarStackedHorizontal: Story = {
  render: () => (
    <BarChart
      label="Visitors by month, stacked"
      data={visitors}
      x="month"
      xLabel="Month"
      series={series}
      stacked
      horizontal
      height={320}
      xFormat={short}
    />
  ),
};

export const Line: Story = {
  render: () => (
    <LineChart
      label="Visitors by month"
      data={visitors}
      x="month"
      xLabel="Month"
      series={series}
      dots
      xFormat={short}
      valueFormat={(v) => `${v.toLocaleString()}`}
    />
  ),
};

export const Pie: Story = {
  render: () => (
    <div className="max-w-[360px]">
      <PieChart label="Visitors by browser" data={browsers} name="browser" value="visitors" nameLabel="Browser" valueLabel="Visitors" />
    </div>
  ),
};

export const Donut: Story = {
  render: () => (
    <div className="max-w-[360px]">
      <DonutChart
        label="Visitors by browser"
        data={browsers}
        name="browser"
        value="visitors"
        nameLabel="Browser"
        valueLabel="Visitors"
        center={browsers.reduce((sum, row) => sum + row.visitors, 0).toLocaleString()}
      />
    </div>
  ),
};

export const Radar: Story = {
  render: () => (
    <div className="max-w-[420px]">
      <RadarChart label="Visitors by month" data={visitors} x="month" xLabel="Month" series={series} />
    </div>
  ),
};

export const Radial: Story = {
  render: () => (
    <div className="max-w-[360px]">
      <RadialChart label="Visitors by browser" data={browsers} name="browser" value="visitors" nameLabel="Browser" valueLabel="Visitors" />
    </div>
  ),
};

export const Mini: Story = {
  render: () => (
    <div className="grid max-w-[360px] grid-cols-3 gap-4">
      <MiniChart label="Signups, last 12 weeks" data={[4, 6, 5, 8, 7, 9, 12, 10, 13, 15, 14, 18]} />
      <MiniChart label="Orders, last 12 weeks" data={[9, 7, 8, 6, 9, 11, 10, 12, 9, 13, 12, 14]} kind="area" color="var(--chart-2)" />
      <MiniChart label="Errors, last 12 weeks" data={[3, 5, 2, 6, 4, 1, 0, 2, 3, 1, 0, 1]} kind="bar" color="var(--chart-5)" tooltip />
    </div>
  ),
};

export const TrendRow: Story = {
  render: () => (
    <div className="grid grid-cols-1 gap-6 sm:grid-cols-3">
      <Trend
        label="Revenue"
        value={45231}
        delta={0.201}
        period="vs last month"
        series={[30, 32, 31, 35, 38, 37, 41, 45]}
        valueFormat={(v) => `$${v.toLocaleString()}`}
      />
      <Trend label="Refunds" value={312} delta={0.08} good="down" period="vs last month" series={[20, 22, 25, 24, 28, 30, 29, 31]} />
      <Trend label="Sessions" value={9120} delta={0} period="vs last month" series={[9, 9, 10, 9, 9, 10, 9, 9]} kind="line" />
    </div>
  ),
};

export const States: Story = {
  render: () => (
    <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
      <BarChart label="Visitors by month (loading)" data={[]} x="month" series={series} loading height={200} />
      <LineChart label="Visitors by month (no data)" data={[]} x="month" series={series} empty="No visits yet" height={200} />
    </div>
  ),
};
