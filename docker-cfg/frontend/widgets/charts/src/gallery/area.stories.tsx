// Gallery: the shadcn/ui area charts on the ui-core chart foundation. Examples, not exports.
import type { Meta, StoryObj } from '@storybook/react-vite';

import { ChartAreaAxes } from './examples/chart-area-axes';
import { ChartAreaDefault } from './examples/chart-area-default';
import { ChartAreaGradient } from './examples/chart-area-gradient';
import { ChartAreaIcons } from './examples/chart-area-icons';
import { ChartAreaInteractive } from './examples/chart-area-interactive';
import { ChartAreaLegend } from './examples/chart-area-legend';
import { ChartAreaLinear } from './examples/chart-area-linear';
import { ChartAreaStackedExpand } from './examples/chart-area-stacked-expand';
import { ChartAreaStacked } from './examples/chart-area-stacked';
import { ChartAreaStep } from './examples/chart-area-step';

const meta = {
  title: 'Widgets/Charts/Gallery/Area',
  decorators: [(Story) => <div className="mx-auto w-full max-w-xl">{Story()}</div>],
  parameters: { layout: 'padded', a11y: { test: 'error' } },
} satisfies Meta<typeof ChartAreaDefault>;

export default meta;
type Story = StoryObj<typeof meta>;

export const AreaAxes: Story = {
  render: () => <ChartAreaAxes />,
  parameters: { docs: { description: { story: "An area chart with axes. Upstream: chart-area-axes.tsx" } } },
};

export const AreaDefault: Story = {
  render: () => <ChartAreaDefault />,
  parameters: { docs: { description: { story: "A simple area chart. Upstream: chart-area-default.tsx" } } },
};

export const AreaGradient: Story = {
  render: () => <ChartAreaGradient />,
  parameters: { docs: { description: { story: "An area chart with gradient fill. Upstream: chart-area-gradient.tsx" } } },
};

export const AreaIcons: Story = {
  render: () => <ChartAreaIcons />,
  parameters: { docs: { description: { story: "An area chart with icons. Upstream: chart-area-icons.tsx" } } },
};

export const AreaInteractive: Story = {
  render: () => <ChartAreaInteractive />,
  decorators: [(Story) => <div className="mx-auto w-full max-w-4xl">{Story()}</div>],
  parameters: { docs: { description: { story: "An interactive area chart. Upstream: chart-area-interactive.tsx" } } },
};

export const AreaLegend: Story = {
  render: () => <ChartAreaLegend />,
  parameters: { docs: { description: { story: "An area chart with a legend. Upstream: chart-area-legend.tsx" } } },
};

export const AreaLinear: Story = {
  render: () => <ChartAreaLinear />,
  parameters: { docs: { description: { story: "A linear area chart. Upstream: chart-area-linear.tsx" } } },
};

export const AreaStackedExpand: Story = {
  render: () => <ChartAreaStackedExpand />,
  parameters: { docs: { description: { story: "A stacked area chart with expand stacking. Upstream: chart-area-stacked-expand.tsx" } } },
};

export const AreaStacked: Story = {
  render: () => <ChartAreaStacked />,
  parameters: { docs: { description: { story: "A stacked area chart. Upstream: chart-area-stacked.tsx" } } },
};

export const AreaStep: Story = {
  render: () => <ChartAreaStep />,
  parameters: { docs: { description: { story: "A step area chart. Upstream: chart-area-step.tsx" } } },
};
