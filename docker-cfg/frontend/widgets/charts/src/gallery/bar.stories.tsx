// Gallery: the shadcn/ui bar charts on the ui-core chart foundation. Examples, not exports.
import type { Meta, StoryObj } from '@storybook/react-vite';

import { ChartBarActive } from './examples/chart-bar-active';
import { ChartBarDefault } from './examples/chart-bar-default';
import { ChartBarHorizontal } from './examples/chart-bar-horizontal';
import { ChartBarInteractive } from './examples/chart-bar-interactive';
import { ChartBarLabelCustom } from './examples/chart-bar-label-custom';
import { ChartBarLabel } from './examples/chart-bar-label';
import { ChartBarMixed } from './examples/chart-bar-mixed';
import { ChartBarMultiple } from './examples/chart-bar-multiple';
import { ChartBarNegative } from './examples/chart-bar-negative';
import { ChartBarStacked } from './examples/chart-bar-stacked';

const meta = {
  title: 'Widgets/Charts/Gallery/Bar',
  decorators: [(Story) => <div className="mx-auto w-full max-w-xl">{Story()}</div>],
  parameters: { layout: 'padded', a11y: { test: 'error' } },
} satisfies Meta<typeof ChartBarDefault>;

export default meta;
type Story = StoryObj<typeof meta>;

export const BarActive: Story = {
  render: () => <ChartBarActive />,
  parameters: { docs: { description: { story: "A bar chart with an active bar. Upstream: chart-bar-active.tsx" } } },
};

export const BarDefault: Story = {
  render: () => <ChartBarDefault />,
  parameters: { docs: { description: { story: "A bar chart. Upstream: chart-bar-default.tsx" } } },
};

export const BarHorizontal: Story = {
  render: () => <ChartBarHorizontal />,
  parameters: { docs: { description: { story: "A horizontal bar chart. Upstream: chart-bar-horizontal.tsx" } } },
};

export const BarInteractive: Story = {
  render: () => <ChartBarInteractive />,
  decorators: [(Story) => <div className="mx-auto w-full max-w-4xl">{Story()}</div>],
  parameters: { docs: { description: { story: "An interactive bar chart. Upstream: chart-bar-interactive.tsx" } } },
};

export const BarLabelCustom: Story = {
  render: () => <ChartBarLabelCustom />,
  parameters: { docs: { description: { story: "A bar chart with a custom label. Upstream: chart-bar-label-custom.tsx" } } },
};

export const BarLabel: Story = {
  render: () => <ChartBarLabel />,
  parameters: { docs: { description: { story: "A bar chart with a label. Upstream: chart-bar-label.tsx" } } },
};

export const BarMixed: Story = {
  render: () => <ChartBarMixed />,
  parameters: { docs: { description: { story: "A mixed bar chart. Upstream: chart-bar-mixed.tsx" } } },
};

export const BarMultiple: Story = {
  render: () => <ChartBarMultiple />,
  parameters: { docs: { description: { story: "A multiple bar chart. Upstream: chart-bar-multiple.tsx" } } },
};

export const BarNegative: Story = {
  render: () => <ChartBarNegative />,
  parameters: { docs: { description: { story: "A bar chart with negative values. Upstream: chart-bar-negative.tsx" } } },
};

export const BarStacked: Story = {
  render: () => <ChartBarStacked />,
  parameters: { docs: { description: { story: "A stacked bar chart with a legend. Upstream: chart-bar-stacked.tsx" } } },
};
