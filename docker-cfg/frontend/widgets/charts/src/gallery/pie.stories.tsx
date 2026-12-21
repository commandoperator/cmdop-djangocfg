// Gallery: the shadcn/ui pie charts on the ui-core chart foundation. Examples, not exports.
import type { Meta, StoryObj } from '@storybook/react-vite';

import { ChartPieDonutActive } from './examples/chart-pie-donut-active';
import { ChartPieDonutText } from './examples/chart-pie-donut-text';
import { ChartPieDonut } from './examples/chart-pie-donut';
import { ChartPieInteractive } from './examples/chart-pie-interactive';
import { ChartPieLabelCustom } from './examples/chart-pie-label-custom';
import { ChartPieLabelList } from './examples/chart-pie-label-list';
import { ChartPieLabel } from './examples/chart-pie-label';
import { ChartPieLegend } from './examples/chart-pie-legend';
import { ChartPieSeparatorNone } from './examples/chart-pie-separator-none';
import { ChartPieSimple } from './examples/chart-pie-simple';
import { ChartPieStacked } from './examples/chart-pie-stacked';

const meta = {
  title: 'Widgets/Charts/Gallery/Pie',
  decorators: [(Story) => <div className="mx-auto w-full max-w-xl">{Story()}</div>],
  parameters: { layout: 'padded', a11y: { test: 'error' } },
} satisfies Meta<typeof ChartPieSimple>;

export default meta;
type Story = StoryObj<typeof meta>;

export const PieDonutActive: Story = {
  render: () => <ChartPieDonutActive />,
  parameters: { docs: { description: { story: "A donut chart with an active sector. Upstream: chart-pie-donut-active.tsx" } } },
};

export const PieDonutText: Story = {
  render: () => <ChartPieDonutText />,
  parameters: { docs: { description: { story: "A donut chart with text. Upstream: chart-pie-donut-text.tsx" } } },
};

export const PieDonut: Story = {
  render: () => <ChartPieDonut />,
  parameters: { docs: { description: { story: "A donut chart. Upstream: chart-pie-donut.tsx" } } },
};

export const PieInteractive: Story = {
  render: () => <ChartPieInteractive />,
  parameters: { docs: { description: { story: "An interactive pie chart. Upstream: chart-pie-interactive.tsx" } } },
};

export const PieLabelCustom: Story = {
  render: () => <ChartPieLabelCustom />,
  parameters: { docs: { description: { story: "A pie chart with a custom label. Upstream: chart-pie-label-custom.tsx" } } },
};

export const PieLabelList: Story = {
  render: () => <ChartPieLabelList />,
  parameters: { docs: { description: { story: "A pie chart with a label list. Upstream: chart-pie-label-list.tsx" } } },
};

export const PieLabel: Story = {
  render: () => <ChartPieLabel />,
  parameters: { docs: { description: { story: "A pie chart with a label. Upstream: chart-pie-label.tsx" } } },
};

export const PieLegend: Story = {
  render: () => <ChartPieLegend />,
  parameters: { docs: { description: { story: "A pie chart with a legend. Upstream: chart-pie-legend.tsx" } } },
};

export const PieSeparatorNone: Story = {
  render: () => <ChartPieSeparatorNone />,
  parameters: { docs: { description: { story: "A pie chart with no separator. Upstream: chart-pie-separator-none.tsx" } } },
};

export const PieSimple: Story = {
  render: () => <ChartPieSimple />,
  parameters: { docs: { description: { story: "A simple pie chart. Upstream: chart-pie-simple.tsx" } } },
};

export const PieStacked: Story = {
  render: () => <ChartPieStacked />,
  parameters: { docs: { description: { story: "A pie chart with stacked sections. Upstream: chart-pie-stacked.tsx" } } },
};
