// Gallery: the shadcn/ui tooltip charts on the ui-core chart foundation. Examples, not exports.
import type { Meta, StoryObj } from '@storybook/react-vite';

import { ChartTooltipAdvanced } from './examples/chart-tooltip-advanced';
import { ChartTooltipDefault } from './examples/chart-tooltip-default';
import { ChartTooltipFormatter } from './examples/chart-tooltip-formatter';
import { ChartTooltipIcons } from './examples/chart-tooltip-icons';
import { ChartTooltipIndicatorLine } from './examples/chart-tooltip-indicator-line';
import { ChartTooltipIndicatorNone } from './examples/chart-tooltip-indicator-none';
import { ChartTooltipLabelCustom } from './examples/chart-tooltip-label-custom';
import { ChartTooltipLabelFormatter } from './examples/chart-tooltip-label-formatter';
import { ChartTooltipLabelNone } from './examples/chart-tooltip-label-none';

const meta = {
  title: 'Widgets/Charts/Gallery/Tooltip',
  decorators: [(Story) => <div className="mx-auto w-full max-w-xl">{Story()}</div>],
  parameters: { layout: 'padded', a11y: { test: 'error' } },
} satisfies Meta<typeof ChartTooltipDefault>;

export default meta;
type Story = StoryObj<typeof meta>;

export const TooltipAdvanced: Story = {
  render: () => <ChartTooltipAdvanced />,
  parameters: { docs: { description: { story: "A stacked bar chart with a legend. Upstream: chart-tooltip-advanced.tsx" } } },
};

export const TooltipDefault: Story = {
  render: () => <ChartTooltipDefault />,
  parameters: { docs: { description: { story: "A stacked bar chart with a legend. Upstream: chart-tooltip-default.tsx" } } },
};

export const TooltipFormatter: Story = {
  render: () => <ChartTooltipFormatter />,
  parameters: { docs: { description: { story: "A stacked bar chart with a legend. Upstream: chart-tooltip-formatter.tsx" } } },
};

export const TooltipIcons: Story = {
  render: () => <ChartTooltipIcons />,
  parameters: { docs: { description: { story: "A stacked bar chart with a legend. Upstream: chart-tooltip-icons.tsx" } } },
};

export const TooltipIndicatorLine: Story = {
  render: () => <ChartTooltipIndicatorLine />,
  parameters: { docs: { description: { story: "A stacked bar chart with a legend. Upstream: chart-tooltip-indicator-line.tsx" } } },
};

export const TooltipIndicatorNone: Story = {
  render: () => <ChartTooltipIndicatorNone />,
  parameters: { docs: { description: { story: "A stacked bar chart with a legend. Upstream: chart-tooltip-indicator-none.tsx" } } },
};

export const TooltipLabelCustom: Story = {
  render: () => <ChartTooltipLabelCustom />,
  parameters: { docs: { description: { story: "A stacked bar chart with a legend. Upstream: chart-tooltip-label-custom.tsx" } } },
};

export const TooltipLabelFormatter: Story = {
  render: () => <ChartTooltipLabelFormatter />,
  parameters: { docs: { description: { story: "A stacked bar chart with a legend. Upstream: chart-tooltip-label-formatter.tsx" } } },
};

export const TooltipLabelNone: Story = {
  render: () => <ChartTooltipLabelNone />,
  parameters: { docs: { description: { story: "A stacked bar chart with a legend. Upstream: chart-tooltip-label-none.tsx" } } },
};
