// Gallery: the shadcn/ui radar charts on the ui-core chart foundation. Examples, not exports.
import type { Meta, StoryObj } from '@storybook/react-vite';

import { ChartRadarDefault } from './examples/chart-radar-default';
import { ChartRadarDots } from './examples/chart-radar-dots';
import { ChartRadarGridCircleFill } from './examples/chart-radar-grid-circle-fill';
import { ChartRadarGridCircleNoLines } from './examples/chart-radar-grid-circle-no-lines';
import { ChartRadarGridCircle } from './examples/chart-radar-grid-circle';
import { ChartRadarGridCustom } from './examples/chart-radar-grid-custom';
import { ChartRadarGridFill } from './examples/chart-radar-grid-fill';
import { ChartRadarGridNone } from './examples/chart-radar-grid-none';
import { ChartRadarIcons } from './examples/chart-radar-icons';
import { ChartRadarLabelCustom } from './examples/chart-radar-label-custom';
import { ChartRadarLegend } from './examples/chart-radar-legend';
import { ChartRadarLinesOnly } from './examples/chart-radar-lines-only';
import { ChartRadarMultiple } from './examples/chart-radar-multiple';
import { ChartRadarRadius } from './examples/chart-radar-radius';

const meta = {
  title: 'Widgets/Charts/Gallery/Radar',
  decorators: [(Story) => <div className="mx-auto w-full max-w-xl">{Story()}</div>],
  parameters: { layout: 'padded', a11y: { test: 'error' } },
} satisfies Meta<typeof ChartRadarDefault>;

export default meta;
type Story = StoryObj<typeof meta>;

export const RadarDefault: Story = {
  render: () => <ChartRadarDefault />,
  parameters: { docs: { description: { story: "A radar chart. Upstream: chart-radar-default.tsx" } } },
};

export const RadarDots: Story = {
  render: () => <ChartRadarDots />,
  parameters: { docs: { description: { story: "A radar chart with dots. Upstream: chart-radar-dots.tsx" } } },
};

export const RadarGridCircleFill: Story = {
  render: () => <ChartRadarGridCircleFill />,
  parameters: { docs: { description: { story: "A radar chart with a grid and circle fill. Upstream: chart-radar-grid-circle-fill.tsx" } } },
};

export const RadarGridCircleNoLines: Story = {
  render: () => <ChartRadarGridCircleNoLines />,
  parameters: { docs: { description: { story: "A radar chart with a grid and circle fill. Upstream: chart-radar-grid-circle-no-lines.tsx" } } },
};

export const RadarGridCircle: Story = {
  render: () => <ChartRadarGridCircle />,
  parameters: { docs: { description: { story: "A radar chart with a grid and circle. Upstream: chart-radar-grid-circle.tsx" } } },
};

export const RadarGridCustom: Story = {
  render: () => <ChartRadarGridCustom />,
  parameters: { docs: { description: { story: "A radar chart with a custom grid. Upstream: chart-radar-grid-custom.tsx" } } },
};

export const RadarGridFill: Story = {
  render: () => <ChartRadarGridFill />,
  parameters: { docs: { description: { story: "A radar chart with a grid filled. Upstream: chart-radar-grid-fill.tsx" } } },
};

export const RadarGridNone: Story = {
  render: () => <ChartRadarGridNone />,
  parameters: { docs: { description: { story: "A radar chart with no grid. Upstream: chart-radar-grid-none.tsx" } } },
};

export const RadarIcons: Story = {
  render: () => <ChartRadarIcons />,
  parameters: { docs: { description: { story: "A radar chart with icons. Upstream: chart-radar-icons.tsx" } } },
};

export const RadarLabelCustom: Story = {
  render: () => <ChartRadarLabelCustom />,
  parameters: { docs: { description: { story: "A radar chart with a custom label. Upstream: chart-radar-label-custom.tsx" } } },
};

export const RadarLegend: Story = {
  render: () => <ChartRadarLegend />,
  parameters: { docs: { description: { story: "A radar chart with a legend. Upstream: chart-radar-legend.tsx" } } },
};

export const RadarLinesOnly: Story = {
  render: () => <ChartRadarLinesOnly />,
  parameters: { docs: { description: { story: "A radar chart with lines only. Upstream: chart-radar-lines-only.tsx" } } },
};

export const RadarMultiple: Story = {
  render: () => <ChartRadarMultiple />,
  parameters: { docs: { description: { story: "A radar chart with multiple data. Upstream: chart-radar-multiple.tsx" } } },
};

export const RadarRadius: Story = {
  render: () => <ChartRadarRadius />,
  parameters: { docs: { description: { story: "A radar chart with a radius axis. Upstream: chart-radar-radius.tsx" } } },
};
