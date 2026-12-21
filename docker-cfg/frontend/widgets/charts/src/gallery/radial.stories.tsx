// Gallery: the shadcn/ui radial charts on the ui-core chart foundation. Examples, not exports.
import type { Meta, StoryObj } from '@storybook/react-vite';

import { ChartRadialGrid } from './examples/chart-radial-grid';
import { ChartRadialLabel } from './examples/chart-radial-label';
import { ChartRadialShape } from './examples/chart-radial-shape';
import { ChartRadialSimple } from './examples/chart-radial-simple';
import { ChartRadialStacked } from './examples/chart-radial-stacked';
import { ChartRadialText } from './examples/chart-radial-text';

const meta = {
  title: 'Widgets/Charts/Gallery/Radial',
  decorators: [(Story) => <div className="mx-auto w-full max-w-xl">{Story()}</div>],
  parameters: { layout: 'padded', a11y: { test: 'error' } },
} satisfies Meta<typeof ChartRadialSimple>;

export default meta;
type Story = StoryObj<typeof meta>;

export const RadialGrid: Story = {
  render: () => <ChartRadialGrid />,
  parameters: { docs: { description: { story: "A radial chart with a grid. Upstream: chart-radial-grid.tsx" } } },
};

export const RadialLabel: Story = {
  render: () => <ChartRadialLabel />,
  parameters: { docs: { description: { story: "A radial chart with a label. Upstream: chart-radial-label.tsx" } } },
};

export const RadialShape: Story = {
  render: () => <ChartRadialShape />,
  parameters: { docs: { description: { story: "A radial chart with a custom shape. Upstream: chart-radial-shape.tsx" } } },
};

export const RadialSimple: Story = {
  render: () => <ChartRadialSimple />,
  parameters: { docs: { description: { story: "A radial chart. Upstream: chart-radial-simple.tsx" } } },
};

export const RadialStacked: Story = {
  render: () => <ChartRadialStacked />,
  parameters: { docs: { description: { story: "A radial chart with stacked sections. Upstream: chart-radial-stacked.tsx" } } },
};

export const RadialText: Story = {
  render: () => <ChartRadialText />,
  parameters: { docs: { description: { story: "A radial chart with text. Upstream: chart-radial-text.tsx" } } },
};
