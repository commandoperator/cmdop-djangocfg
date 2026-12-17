import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import {
  KeyValue,
  KeyValueAdd,
  KeyValueError,
  KeyValueItem,
  KeyValueKeyInput,
  KeyValueList,
  KeyValueRemove,
  KeyValueValueInput,
} from '@djangocfg/ui-core/components';

const meta = {
  title: 'Packages/UI Core/Layout/KeyValue',
  component: KeyValue,
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component: 'A key-value editor with add/remove, paste support, and validation.',
      },
    },
  },
} satisfies Meta<typeof KeyValue>;

export default meta;
type Story = StoryObj<typeof meta>;

function KeyValueHost(props: {
  defaultValue?: { id: string; key: string; value: string }[];
  allowDuplicateKeys?: boolean;
  minItems?: number;
  maxItems?: number;
}) {
  const [value, setValue] = useState(props.defaultValue ?? [{ id: '1', key: '', value: '' }]);
  return (
    <KeyValue
      value={value}
      onValueChange={setValue}
      allowDuplicateKeys={props.allowDuplicateKeys}
      minItems={props.minItems}
      maxItems={props.maxItems}
    >
      <KeyValueList>
        <KeyValueItem>
          <KeyValueKeyInput placeholder="Key" />
          <KeyValueValueInput placeholder="Value" />
          <KeyValueRemove />
        </KeyValueItem>
      </KeyValueList>
      <KeyValueAdd />
    </KeyValue>
  );
}

export const Default: Story = {
  render: () => (
    <KeyValueHost
      defaultValue={[
        { id: '1', key: 'name', value: 'John Doe' },
        { id: '2', key: 'email', value: 'john@example.com' },
      ]}
    />
  ),
};

export const Empty: Story = {
  render: () => <KeyValueHost />,
};

export const MinMaxItems: Story = {
  render: () => (
    <KeyValueHost
      defaultValue={[{ id: '1', key: 'key1', value: 'value1' }]}
      minItems={1}
      maxItems={3}
    />
  ),
};

export const AllowDuplicates: Story = {
  render: () => (
    <KeyValueHost
      defaultValue={[
        { id: '1', key: 'tag', value: 'a' },
        { id: '2', key: 'tag', value: 'b' },
      ]}
      allowDuplicateKeys
    />
  ),
};

export const WithErrors: Story = {
  render: () => (
    <KeyValue
      defaultValue={[{ id: '1', key: '', value: '' }]}
      onKeyValidate={(key) => (key.length < 2 ? 'Key must be at least 2 characters' : undefined)}
    >
      <KeyValueList>
        <KeyValueItem>
          <div className="flex flex-col gap-1">
            <KeyValueKeyInput placeholder="Key" />
            <KeyValueError field="key" />
          </div>
          <KeyValueValueInput placeholder="Value" />
          <KeyValueRemove />
        </KeyValueItem>
      </KeyValueList>
      <KeyValueAdd />
    </KeyValue>
  ),
};

/**
 * Safety (packages/@dev/completed/complex-components-safety, step 2): type a pair, add a row, see the duplicate-key
 * error, remove the row, and keep the rows when the parent re-renders.
 */
export const Safety: Story = {
  tags: ['contract'],
  parameters: { a11y: { test: 'error' } },
  render: () => {
    function Parent() {
      const [tick, setTick] = useState(0);
      const [value, setValue] = useState([{ id: '1', key: '', value: '' }]);
      return (
        <div className="space-y-2">
          <button type="button" onClick={() => setTick((t) => t + 1)}>
            Re-render parent {tick}
          </button>
          <KeyValue value={value} onValueChange={setValue}>
            <KeyValueList>
              <KeyValueItem>
                <KeyValueKeyInput placeholder="Key" />
                <KeyValueValueInput placeholder="Value" />
                <KeyValueRemove />
                <KeyValueError field="key" />
              </KeyValueItem>
            </KeyValueList>
            <KeyValueAdd />
          </KeyValue>
        </div>
      );
    }
    return <Parent />;
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByPlaceholderText('Key'), 'env');
    await userEvent.type(canvas.getByPlaceholderText('Value'), 'prod');
    await userEvent.click(canvas.getByRole('button', { name: /add/i }));
    await waitFor(() => expect(canvas.getAllByPlaceholderText('Key')).toHaveLength(2));
    await userEvent.type(canvas.getAllByPlaceholderText('Key')[1]!, 'env');
    await waitFor(() => expect(canvas.getByRole('alert')).toBeInTheDocument());
    // Each remove button says which row it removes.
    const removes = canvas.getAllByRole('button', { name: 'Remove env' });
    await expect(removes).toHaveLength(2);
    await userEvent.click(removes[1]!);
    await waitFor(() => expect(canvas.getAllByPlaceholderText('Key')).toHaveLength(1));
    for (let i = 0; i < 3; i++) await userEvent.click(canvas.getByRole('button', { name: /Re-render parent/ }));
    await expect(canvas.getByPlaceholderText('Key')).toHaveValue('env');
    await expect(canvas.getByPlaceholderText('Value')).toHaveValue('prod');
  },
};
