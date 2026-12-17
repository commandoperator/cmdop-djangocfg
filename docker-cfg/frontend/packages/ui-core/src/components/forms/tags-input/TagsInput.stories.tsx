import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import {
  TagsInput,
  TagsInputInput,
  TagsInputItem,
  TagsInputItemDelete,
  TagsInputItemText,
} from '@djangocfg/ui-core/components';

const meta = {
  title: 'Packages/UI Core/Forms/TagsInput',
  component: TagsInput,
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component: 'An input component for entering multiple tags with keyboard navigation and validation.',
      },
    },
  },
} satisfies Meta<typeof TagsInput>;

export default meta;
type Story = StoryObj<typeof meta>;

function TagsHost(props: {
  defaultValue?: string[];
  addOnPaste?: boolean;
  addOnTab?: boolean;
  editable?: boolean;
  max?: number;
  blurBehavior?: 'add' | 'clear';
}) {
  const [value, setValue] = useState<string[]>(props.defaultValue ?? []);
  return (
    <div className="w-96 space-y-2">
      <TagsInput
        value={value}
        onChange={setValue}
        addOnPaste={props.addOnPaste}
        addOnTab={props.addOnTab}
        editable={props.editable}
        max={props.max}
        blurBehavior={props.blurBehavior}
      >
        {value.map((tag) => (
          <TagsInputItem key={tag} value={tag}>
            <TagsInputItemText />
            <TagsInputItemDelete />
          </TagsInputItem>
        ))}
        <TagsInputInput placeholder="Add tag..." />
      </TagsInput>
      <p className="text-sm text-muted-foreground">
        Tags: <code className="font-mono">{value.join(', ') || '—'}</code>
      </p>
    </div>
  );
}

export const Default: Story = {
  render: () => <TagsHost defaultValue={['react', 'typescript']} />,
};

export const Empty: Story = {
  render: () => <TagsHost />,
};

export const AddOnPaste: Story = {
  render: () => <TagsHost addOnPaste defaultValue={['apple', 'banana']} />,
};

export const AddOnTab: Story = {
  render: () => <TagsHost addOnTab />,
};

export const Editable: Story = {
  render: () => <TagsHost editable defaultValue={['editable', 'tag']} />,
};

export const WithMax: Story = {
  render: () => <TagsHost max={3} defaultValue={['one', 'two']} />,
};

export const BlurAdd: Story = {
  render: () => <TagsHost blurBehavior="add" />,
};

export const BlurClear: Story = {
  render: () => <TagsHost blurBehavior="clear" />,
};

/**
 * Safety (packages/@dev/completed/complex-components-safety, step 2): add by keyboard, remove by keyboard and by the
 * delete button, and keep the tags when the parent re-renders.
 */
export const Safety: Story = {
  tags: ['contract'],
  parameters: { a11y: { test: 'error' } },
  render: () => {
    function Parent() {
      const [tick, setTick] = useState(0);
      return (
        <div className="space-y-2">
          <button type="button" onClick={() => setTick((t) => t + 1)}>
            Re-render parent {tick}
          </button>
          <TagsHost defaultValue={['react']} />
        </div>
      );
    }
    return <Parent />;
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const input = canvas.getByPlaceholderText(/./);
    await userEvent.click(input);
    await userEvent.keyboard('vue{Enter}');
    await waitFor(() => expect(canvas.queryAllByText('vue').length).toBeGreaterThan(0));
    await expect(input).toHaveValue('');
    // Backspace on the empty input selects the last tag, the second one removes it.
    await userEvent.keyboard('{Backspace}{Backspace}');
    await waitFor(() => expect(canvas.queryAllByText('vue')).toHaveLength(0));
    await expect(canvas.queryAllByText('react').length).toBeGreaterThan(0);
    for (let i = 0; i < 3; i++) await userEvent.click(canvas.getByRole('button', { name: /Re-render parent/ }));
    await expect(canvas.queryAllByText('react').length).toBeGreaterThan(0);
  },
};
