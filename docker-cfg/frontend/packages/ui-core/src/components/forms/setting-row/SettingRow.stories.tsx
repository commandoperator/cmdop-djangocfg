import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';
import { Button, SettingRow, SettingsBlock } from '@djangocfg/ui-core/components';

const meta = {
  title: 'Packages/UI Core/Forms/SettingRow',
  component: SettingRow,
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'A settings row: a label (and description) with one control: a value chip, an inline editable value, a phone, a switch, an action or a navigation chevron.',
      },
    },
  },
  args: { label: 'Label' },
} satisfies Meta<typeof SettingRow>;

export default meta;
type Story = StoryObj<typeof meta>;

function Rows({ onSave, onOpen }: { onSave: (field: string, value: string) => void; onOpen: () => void }) {
  const [name, setName] = useState('Ada');
  const [phone, setPhone] = useState('');
  const [dark, setDark] = useState(false);
  const [tick, setTick] = useState(0);
  return (
    <div className="w-[520px] space-y-6">
      <button type="button" onClick={() => setTick((t) => t + 1)}>
        Re-render parent {tick}
      </button>
      <SettingsBlock title="Profile">
        <SettingRow
          label="First name"
          value={name}
          placeholder="Add a first name"
          editable
          onSave={(v) => {
            setName(v);
            onSave('name', v);
          }}
        />
        <SettingRow
          label="Phone"
          type="phone"
          value={phone}
          placeholder="Add a phone"
          editable
          onSave={(v) => {
            setPhone(v);
            onSave('phone', v);
          }}
        />
      </SettingsBlock>
      <SettingsBlock title="Preferences">
        <SettingRow label="Dark mode" description="Follow the system when off" toggle checked={dark} onToggle={setDark} />
        <SettingRow label="Notifications" description="Open the notification settings" onClick={onOpen} toggle checked />
        <SettingRow label="Plan" navigation onClick={onOpen} />
        <SettingRow label="Sign out" action={<Button size="sm" variant="outline">Sign out now</Button>} />
      </SettingsBlock>
    </div>
  );
}

export const Overview: Story = {
  render: () => <Rows onSave={() => {}} onOpen={() => {}} />,
};

/**
 * Safety (packages/@dev/completed/complex-components-safety, step 3): edit a value and a phone by keyboard, toggle a
 * named switch, open a clickable row without firing its switch, and keep it all over a parent re-render.
 */
export const Safety: Story = {
  tags: ['contract'],
  parameters: {
    a11y: { test: 'error' },
    // React 19 logs this when Enter removes the focused input inside the test runner's act(); a plain <input> that
    // unmounts on Enter logs it too (checked 2026-12-16), so it is the harness, not the component.
    consoleAllowed: [/suspended inside an `act` scope/],
  },
  render: (args) => (
    <Rows
      onSave={(args as unknown as { onSave: (f: string, v: string) => void }).onSave}
      onOpen={(args as unknown as { onOpen: () => void }).onOpen}
    />
  ),
  // @ts-expect-error -- spies for the play, not SettingRow props
  args: { label: 'Label', onSave: fn(), onOpen: fn() },
  play: async ({ canvasElement, args }) => {
    const spies = args as unknown as { onSave: ReturnType<typeof fn>; onOpen: ReturnType<typeof fn> };
    const canvas = within(canvasElement);

    // Inline text value: focus the chip, Enter edits, typing and Enter saves.
    canvas.getByText('Ada').focus();
    await userEvent.keyboard('{Enter}');
    const input = await canvas.findByRole('textbox');
    await userEvent.clear(input);
    await userEvent.keyboard('Grace{Enter}');
    await waitFor(() => expect(spies.onSave).toHaveBeenCalledWith('name', 'Grace'));
    await expect(canvas.getByText('Grace')).toBeInTheDocument();

    // Phone: the chip is a button; edit and leave the field to save.
    await userEvent.click(canvas.getByRole('button', { name: 'Add a phone' }));
    await userEvent.keyboard('+4915112345678');
    await userEvent.click(canvas.getByRole('heading', { name: 'Profile' }));
    await waitFor(() => expect(spies.onSave).toHaveBeenCalledWith('phone', '+4915112345678'));

    // The switch is named by its row and toggles by keyboard.
    const dark = canvas.getByRole('switch', { name: 'Dark mode' });
    dark.focus();
    await userEvent.keyboard(' ');
    await waitFor(() => expect(dark).toBeChecked());

    // A clickable row with a switch: the row opens, the switch toggles alone.
    const notifications = canvas.getByRole('switch', { name: 'Notifications' });
    await userEvent.click(notifications);
    await expect(spies.onOpen).not.toHaveBeenCalled();
    await userEvent.click(canvas.getByRole('button', { name: /Notifications/ }));
    await expect(spies.onOpen).toHaveBeenCalledTimes(1);

    for (let i = 0; i < 3; i++) await userEvent.click(canvas.getByRole('button', { name: /Re-render parent/ }));
    await expect(canvas.getByText('Grace')).toBeInTheDocument();
    await expect(canvas.getByRole('switch', { name: 'Dark mode' })).toBeChecked();
  },
};
