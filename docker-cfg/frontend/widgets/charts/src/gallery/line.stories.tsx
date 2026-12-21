// Gallery: the shadcn/ui line charts on the ui-core chart foundation. Examples, not exports.
import type { Meta, StoryObj } from '@storybook/react-vite';

import { ChartLineDefault } from './examples/chart-line-default';
import { ChartLineDotsColors } from './examples/chart-line-dots-colors';
import { ChartLineDotsCustom } from './examples/chart-line-dots-custom';
import { ChartLineDots } from './examples/chart-line-dots';
import { ChartLineInteractive } from './examples/chart-line-interactive';
import { ChartLineLabelCustom } from './examples/chart-line-label-custom';
import { ChartLineLabel } from './examples/chart-line-label';
import { ChartLineLinear } from './examples/chart-line-linear';
import { ChartLineMultiple } from './examples/chart-line-multiple';
import { ChartLineStep } from './examples/chart-line-step';

const meta = {
  title: 'Widgets/Charts/Gallery/Line',
  decorators: [(Story) => <div className="mx-auto w-full max-w-xl">{Story()}</div>],
  parameters: { layout: 'padded', a11y: { test: 'error' } },
} satisfies Meta<typeof ChartLineDefault>;

export default meta;
type Story = StoryObj<typeof meta>;

export const LineDefault: Story = {
  render: () => <ChartLineDefault />,
  parameters: { docs: { description: { story: "A line chart. Upstream: chart-line-default.tsx" } } },
};

export const LineDotsColors: Story = {
  render: () => <ChartLineDotsColors />,
  parameters: { docs: { description: { story: "A line chart with dots and colors. Upstream: chart-line-dots-colors.tsx" } } },
};

export const LineDotsCustom: Story = {
  render: () => <ChartLineDotsCustom />,
  parameters: { docs: { description: { story: "A line chart with custom dots. Upstream: chart-line-dots-custom.tsx" } } },
};

export const LineDots: Story = {
  render: () => <ChartLineDots />,
  parameters: { docs: { description: { story: "A line chart with dots. Upstream: chart-line-dots.tsx" } } },
};

export const LineInteractive: Story = {
  render: () => <ChartLineInteractive />,
  decorators: [(Story) => <div className="mx-auto w-full max-w-4xl">{Story()}</div>],
  parameters: { docs: { description: { story: "An interactive line chart. Upstream: chart-line-interactive.tsx" } } },
};

export const LineLabelCustom: Story = {
  render: () => <ChartLineLabelCustom />,
  parameters: { docs: { description: { story: "A line chart with a custom label. Upstream: chart-line-label-custom.tsx" } } },
};

export const LineLabel: Story = {
  render: () => <ChartLineLabel />,
  parameters: { docs: { description: { story: "A line chart with a label. Upstream: chart-line-label.tsx" } } },
};

export const LineLinear: Story = {
  render: () => <ChartLineLinear />,
  parameters: { docs: { description: { story: "A linear line chart. Upstream: chart-line-linear.tsx" } } },
};

export const LineMultiple: Story = {
  render: () => <ChartLineMultiple />,
  parameters: { docs: { description: { story: "A multiple line chart. Upstream: chart-line-multiple.tsx" } } },
};

export const LineStep: Story = {
  render: () => <ChartLineStep />,
  parameters: { docs: { description: { story: "A line chart with step. Upstream: chart-line-step.tsx" } } },
};
