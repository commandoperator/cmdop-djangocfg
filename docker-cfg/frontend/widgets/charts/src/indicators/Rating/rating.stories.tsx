import { useState, type ReactNode } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { Star } from 'lucide-react';
import { Rating, RatingItem } from '.';

type Step = 0.5 | 1;

const meta = {
  title: 'Widgets/Charts/Rating',
  component: Rating,
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component: 'An accessible rating component with keyboard navigation and partial values.',
      },
    },
  },
  argTypes: {
    max: { control: 'number' },
    step: { control: 'number' },
    size: { control: 'select', options: ['sm', 'default', 'lg'] },
    clearable: { control: 'boolean' },
    disabled: { control: 'boolean' },
    readOnly: { control: 'boolean' },
  },
} satisfies Meta<typeof Rating>;

export default meta;
type Story = StoryObj<typeof meta>;

function RatingHost(props: {
  defaultValue?: number;
  max?: number;
  step?: Step;
  size?: 'sm' | 'default' | 'lg';
  clearable?: boolean;
  disabled?: boolean;
  readOnly?: boolean;
  icon?: ReactNode;
}) {
  const [value, setValue] = useState(props.defaultValue ?? 0);
  return (
    <div className="space-y-2">
      <Rating
        value={value}
        onValueChange={setValue}
        max={props.max}
        step={props.step}
        size={props.size}
        clearable={props.clearable}
        disabled={props.disabled}
        readOnly={props.readOnly}
      >
        {Array.from({ length: props.max ?? 5 }).map((_, i) => (
          <RatingItem key={i} index={i}>
            {props.icon}
          </RatingItem>
        ))}
      </Rating>
      <p className="text-sm text-muted-foreground">
        Value: <code className="font-mono">{value}</code>
      </p>
    </div>
  );
}

export const Default: Story = {
  render: () => <RatingHost defaultValue={3} />,
};

export const Empty: Story = {
  render: () => <RatingHost />,
};

export const HalfSteps: Story = {
  render: () => <RatingHost defaultValue={3.5} step={0.5} />,
};

export const Large: Story = {
  render: () => <RatingHost defaultValue={4} size="lg" />,
};

export const Small: Story = {
  render: () => <RatingHost defaultValue={2} size="sm" />,
};

export const Clearable: Story = {
  render: () => <RatingHost defaultValue={4} clearable />,
};

export const Disabled: Story = {
  render: () => <RatingHost defaultValue={3} disabled />,
};

export const ReadOnly: Story = {
  render: () => <RatingHost defaultValue={4} readOnly />,
};

export const CustomIcon: Story = {
  render: () => <RatingHost defaultValue={3} icon={<Star className="size-6" />} />,
};

// ─── Safety (widgets/@dev/completed/complex-widgets-safety, step 4) ─────────────

function BadValueRating({
  label,
  initial,
  step,
  manual = false,
}: {
  label: string;
  initial: number;
  step: number;
  manual?: boolean;
}) {
  const [value, setValue] = useState(initial);
  return (
    <section aria-label={label} className="space-y-1">
      {/* `step` is typed 0.5 | 1; a value from untyped data (JSON, a form) can still be 0. */}
      <Rating value={value} onValueChange={setValue} step={step as Step} activationMode={manual ? 'manual' : 'automatic'} aria-label={label}>
        {Array.from({ length: 5 }).map((_, i) => (
          <RatingItem key={i} index={i} />
        ))}
      </Rating>
      <output aria-label={`${label} value`}>{String(value)}</output>
    </section>
  );
}

/**
 * Keyboard from a value the rating cannot show: an arrow brings NaN or an out-of-range value into 0..max in one press
 * (NaN stayed NaN, 99 went to 98.5), and a step of 0 is treated as 1 (the arrows never moved the value).
 */
export const BadValueSafety: StoryObj = {
  tags: ['contract'],
  render: () => (
    <div className="space-y-4">
      <BadValueRating label="Not a number" initial={Number.NaN} step={0.5} manual />
      <BadValueRating label="Past the end" initial={99} step={0.5} manual />
      <BadValueRating label="Zero step" initial={2} step={0} />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const press = async (label: string, key: string) => {
      const group = within(canvas.getByRole('region', { name: label }));
      const tabStop = group.getAllByRole('radio').find((radio) => radio.tabIndex === 0) ?? group.getAllByRole('radio')[0]!;
      tabStop.focus();
      await userEvent.keyboard(key);
      return canvas.getByRole('status', { name: `${label} value` });
    };
    const inRange = (node: HTMLElement) => {
      const value = Number(node.textContent);
      return Number.isFinite(value) && value >= 0 && value <= 5;
    };
    // Manual activation: focus selects nothing, so the arrow steps from the bad value itself.
    const nan = await press('Not a number', '{ArrowRight}');
    await waitFor(() => expect(inRange(nan)).toBe(true));
    const past = await press('Past the end', '{ArrowLeft}');
    await waitFor(() => expect(inRange(past)).toBe(true));
    // A zero step (automatic activation): the arrow must move the value from wherever focus left it.
    const zeroGroup = within(canvas.getByRole('region', { name: 'Zero step' }));
    const zeroValue = canvas.getByRole('status', { name: 'Zero step value' });
    (zeroGroup.getAllByRole('radio').find((radio) => radio.tabIndex === 0) ?? zeroGroup.getAllByRole('radio')[0]!).focus();
    await new Promise((resolve) => setTimeout(resolve, 50));
    const beforeArrow = zeroValue.textContent;
    await userEvent.keyboard('{ArrowRight}');
    await waitFor(() => expect(zeroValue.textContent).not.toBe(beforeArrow));
  },
};
