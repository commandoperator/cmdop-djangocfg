import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { SegmentedInput } from '@djangocfg/ui-core/components';

const meta = {
  title: 'Packages/UI Core/Forms/SegmentedInput',
  component: SegmentedInput,
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component: 'A segmented input for OTPs, codes, and other fixed-length character sequences.',
      },
    },
  },
  argTypes: {
    length: { control: 'number' },
    size: { control: 'select', options: ['sm', 'default', 'lg'] },
    fluid: { control: 'boolean' },
    disabled: { control: 'boolean' },
  },
} satisfies Meta<typeof SegmentedInput>;

export default meta;
type Story = StoryObj<typeof meta>;

function SegmentedHost(props: { label?: string; length?: number; size?: 'sm' | 'default' | 'lg'; fluid?: boolean; separator?: React.ReactNode; separatorIndices?: number[] }) {
  const [value, setValue] = useState('');
  return (
    <div className="space-y-2">
      <SegmentedInput
        aria-label={props.label ?? 'Verification code'}
        length={props.length}
        size={props.size}
        fluid={props.fluid}
        separator={props.separator}
        separatorIndices={props.separatorIndices}
        value={value}
        onChange={setValue}
      />
      <p className="text-sm text-muted-foreground">
        Value: <code className="font-mono">{value || '—'}</code>
      </p>
    </div>
  );
}

export const Default: Story = {
  render: () => <SegmentedHost length={6} />,
};

export const Sizes: Story = {
  render: () => (
    <div className="flex flex-col gap-4">
      <SegmentedHost length={4} size="sm" />
      <SegmentedHost length={4} size="default" />
      <SegmentedHost length={4} size="lg" />
    </div>
  ),
};

export const WithSeparator: Story = {
  render: () => <SegmentedHost length={6} separator="-" separatorIndices={[2]} />,
};

export const Fluid: Story = {
  render: () => <SegmentedHost length={6} fluid />,
};

export const ShortCode: Story = {
  render: () => <SegmentedHost length={4} />,
};

export const LongCode: Story = {
  render: () => <SegmentedHost length={8} separator="-" separatorIndices={[3]} />,
};

function RerenderParent({ children }: { children: React.ReactNode }) {
  const [tick, setTick] = useState(0);
  return (
    <div className="space-y-2">
      <button type="button" onClick={() => setTick((t) => t + 1)}>
        Re-render parent {tick}
      </button>
      {children}
    </div>
  );
}

async function rerenderParent(canvasElement: HTMLElement) {
  const button = within(canvasElement).getByRole('button', { name: /Re-render parent/ });
  for (let i = 0; i < 3; i++) await userEvent.click(button);
}

/**
 * Safety (complex-components-safety, step 3): typing fills the cells left to right, Backspace clears the last one, a
 * pasted code spreads across the cells, and a parent re-render keeps the value.
 */
export const Safety: Story = {
  tags: ['contract'],
  parameters: { a11y: { test: 'error' } },
  render: () => (
    <RerenderParent>
      <SegmentedHost length={4} label="Code" />
    </RerenderParent>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const group = canvas.getByRole('group', { name: 'Code' });
    const cells = within(group).getAllByRole('textbox');
    await expect(cells).toHaveLength(4);
    await expect(cells[0]).toHaveAccessibleName('1 / 4');
    await userEvent.click(cells[0]!);
    await userEvent.keyboard('123');
    await waitFor(() => expect(canvas.getByText('123')).toBeInTheDocument());
    await userEvent.keyboard('{Backspace}');
    await waitFor(() => expect(canvas.getByText('12')).toBeInTheDocument());
    await userEvent.click(cells[0]!);
    await userEvent.paste('9876');
    await waitFor(() => expect(canvas.getByText('9876')).toBeInTheDocument());
    await rerenderParent(canvasElement);
    await expect(canvas.getByText('9876')).toBeInTheDocument();
  },
};
