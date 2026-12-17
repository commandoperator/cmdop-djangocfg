import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import {
  Editable,
  EditableInput,
  EditablePreview,
  EditableTextarea,
} from '@djangocfg/ui-core/components';

const meta = {
  title: 'Packages/UI Core/Forms/Editable',
  component: Editable,
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component: 'An inline editable text component that toggles between preview and input modes.',
      },
    },
  },
} satisfies Meta<typeof Editable>;

export default meta;
type Story = StoryObj<typeof meta>;

function EditableHost(props: {
  defaultValue?: string;
  placeholder?: string;
  disabled?: boolean;
  readOnly?: boolean;
  submitOnBlur?: boolean;
  selectAllOnFocus?: boolean;
}) {
  const [value, setValue] = useState(props.defaultValue ?? '');
  return (
    <Editable
      value={value}
      onValueChange={setValue}
      placeholder={props.placeholder}
      disabled={props.disabled}
      readOnly={props.readOnly}
      submitOnBlur={props.submitOnBlur}
      selectAllOnFocus={props.selectAllOnFocus}
    >
      <EditablePreview />
      <EditableInput />
    </Editable>
  );
}

export const Default: Story = {
  render: () => <EditableHost defaultValue="Click to edit this text" />,
};

export const Placeholder: Story = {
  render: () => <EditableHost placeholder="Enter your name..." />,
};

export const Disabled: Story = {
  render: () => <EditableHost defaultValue="Cannot edit this" disabled />,
};

export const ReadOnly: Story = {
  render: () => <EditableHost defaultValue="Read-only value" readOnly />,
};

export const NoSubmitOnBlur: Story = {
  render: () => <EditableHost defaultValue="Press Enter to save" submitOnBlur={false} />,
};

export const NoSelectAll: Story = {
  render: () => <EditableHost defaultValue="Cursor at end on focus" selectAllOnFocus={false} />,
};

/**
 * Story bodies live in components, not in `render`.
 *
 * `render` is a plain callback with no identity of its own in React, so hooks
 * called there belong to whatever tree Storybook happens to mount and their
 * state survives or resets in ways nothing here controls. That is what
 * `react-hooks/rules-of-hooks` is flagging.
 */
function TextareaDemo() {
  const [value, setValue] = useState('Click to edit\nThis supports multiple lines');
  return (
    <Editable value={value} onValueChange={setValue}>
      <EditablePreview />
      <EditableTextarea />
    </Editable>
  );
}

export const Textarea: Story = {
  render: () => <TextareaDemo />,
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
 * Safety (packages/@dev/completed/complex-components-safety, step 3): Enter edits, Enter submits, Escape cancels, and a
 * parent re-render keeps the value.
 */
export const Safety: Story = {
  tags: ['contract'],
  parameters: {
    a11y: { test: 'error' },
    // React 19 logs this when Enter removes the focused input inside the test runner's act(); a plain <input> that
    // unmounts on Enter logs it too (checked 2026-12-16), so it is the harness, not the component.
    consoleAllowed: [/suspended inside an `act` scope/],
  },
  render: () => (
    <RerenderParent>
      <EditableHost defaultValue="Ada" />
    </RerenderParent>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const preview = canvas.getByText('Ada');
    preview.focus();
    await userEvent.keyboard('{Enter}');
    const input = await canvas.findByRole('textbox');
    await waitFor(() => expect(input).toHaveFocus());
    await userEvent.clear(input);
    await userEvent.keyboard('Grace{Enter}');
    await waitFor(() => expect(canvas.queryByRole('textbox')).toBeNull());
    await expect(canvas.getByText('Grace')).toBeInTheDocument();
    canvas.getByText('Grace').focus();
    await userEvent.keyboard('{Enter}');
    await userEvent.clear(await canvas.findByRole('textbox'));
    await userEvent.keyboard('Nobody{Escape}');
    await waitFor(() => expect(canvas.queryByRole('textbox')).toBeNull());
    await expect(canvas.getByText('Grace')).toBeInTheDocument();
    await rerenderParent(canvasElement);
    await expect(canvas.getByText('Grace')).toBeInTheDocument();
  },
};
