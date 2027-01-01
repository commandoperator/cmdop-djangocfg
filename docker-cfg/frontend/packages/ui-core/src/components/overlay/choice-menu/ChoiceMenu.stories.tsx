import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';

import { Button, ChoiceMenu, LanguageFlag, type ChoiceMenuItem } from '@djangocfg/ui-core/components';

const flag = (code: string) => <LanguageFlag code={code} rounded className="h-3 w-4 shrink-0" />;
const SOUNDS: ChoiceMenuItem[] = [
  { id: 'ru', name: 'Русский', leading: flag('ru'), detail: '1080p' },
  { id: 'en', name: 'English', leading: flag('en'), mark: 'look for' },
  { id: 'ko', name: '한국어', leading: flag('ko'), mark: 'not found', disabled: true },
  { id: 'ru-2', name: 'Studio One', detail: '720p', group: 'Other versions' },
];
const chosen = fn();

/** A film's sound: a row changes its mark, a detail comes, a row is added, all while the list is open. */
function Sounds({ from = 'ru' }: { from?: string }) {
  const [value, setValue] = useState(from);
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState(SOUNDS);
  return (
    <div className="flex gap-3">
      <ChoiceMenu label="Sound" items={items} value={value} open={open} onOpenChange={setOpen} align="start" contentClassName="min-w-64" onSelect={(id) => { chosen(id); setValue(id); }} />
      <Button variant="ghost" onClick={() => setOpen(true)}>Wrong language</Button>
      <button type="button" hidden data-testid="search" onClick={() => setItems((all) => [
        ...all.map((item) => (item.id === 'en' ? { ...item, mark: 'searching', detail: '720p' } : item)),
        { id: 'de', name: 'Deutsch', leading: flag('de') },
      ])} />
    </div>
  );
}

const meta = {
  title: 'Packages/UI Core/Overlay/ChoiceMenu',
  component: ChoiceMenu,
  tags: ['autodocs'],
  parameters: { layout: 'centered' },
  args: { items: SOUNDS, label: 'Sound', value: 'ru' },
  beforeEach: () => { chosen.mockClear(); },
} satisfies Meta<typeof ChoiceMenu>;

export default meta;
type Story = StoryObj<typeof meta>;

const page = () => within(document.body);
const closed = () => waitFor(() => expect(document.querySelector('[role=menu][data-state=open], [role=dialog][data-state=open]')).toBeNull());

export const OnAWideScreen: Story = {
  render: () => <Sounds />,
  play: async ({ canvasElement }) => {
    const at = within(canvasElement);
    const trigger = at.getByRole('button', { name: 'Sound: Русский' });
    trigger.focus();
    await userEvent.keyboard('{Enter}');
    const menu = within(await page().findByRole('menu', { name: 'Sound' }));
    await expect(menu.getByRole('menuitemradio', { name: /Русский/ })).toHaveAttribute('aria-checked', 'true');
    await expect(menu.getByRole('group', { name: 'Other versions' })).toBeInTheDocument();

    // "Not found" is reached and heard, and a press on it changes nothing.
    const korean = menu.getByRole('menuitemradio', { name: /한국어 not found/ });
    await waitFor(() => expect(menu.getByRole('menuitemradio', { name: /Русский/ })).toHaveFocus());
    await userEvent.keyboard('{ArrowDown}{ArrowDown}');
    await expect(korean).toHaveFocus();
    await expect(korean).toHaveAttribute('aria-disabled', 'true');
    await userEvent.keyboard('{Enter}');
    await expect(chosen).not.toHaveBeenCalled();
    await expect(korean).toBeVisible();

    // The rows change under the reader: the focus stays on its row.
    await userEvent.keyboard('{ArrowUp}');
    at.getByTestId('search').click();
    await menu.findByRole('menuitemradio', { name: /Deutsch/ });
    await expect(menu.getByRole('menuitemradio', { name: /English 720p searching/ })).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await expect(chosen.mock.calls).toEqual([['en']]);
    await closed();
    await waitFor(() => expect(at.getByRole('button', { name: 'Sound: English' })).toHaveFocus());

    // Opened from elsewhere, and the present choice may be pressed too.
    await userEvent.click(at.getByRole('button', { name: 'Wrong language' }));
    await userEvent.click(await page().findByRole('menuitemradio', { name: /English/ }));
    await expect(chosen).toHaveBeenCalledTimes(2);
    await closed();
  },
};

export const OnAPhone: Story = {
  render: () => <Sounds />,
  globals: { viewport: { value: 'iphone14', isRotated: false } },
  play: async ({ canvasElement }) => {
    const at = within(canvasElement);
    await userEvent.click(await at.findByRole('button', { name: 'Sound: Русский' }));
    const sheet = within(await page().findByRole('dialog', { name: 'Sound' }));
    await expect(sheet.getByRole('radio', { name: /Русский/ })).toHaveAttribute('aria-checked', 'true');
    await userEvent.click(sheet.getByRole('radio', { name: /한국어/ }));
    await expect(chosen).not.toHaveBeenCalled();

    const english = sheet.getByRole('radio', { name: /English/ });
    english.focus();
    at.getByTestId('search').click();
    await sheet.findByRole('radio', { name: /Deutsch/ });
    await expect(english).toHaveFocus();
    await userEvent.keyboard('{ArrowDown}');
    await expect(sheet.getByRole('radio', { name: /한국어/ })).toHaveFocus();
    await userEvent.click(english);
    await expect(chosen.mock.calls).toEqual([['en']]);
    await closed();
    await waitFor(() => expect(at.getByRole('button', { name: 'Sound: English' })).toHaveFocus());
  },
};

/** `href` makes the rows real links: no radio buttons, the present one is marked. */
export const RowsAsLinks: Story = {
  args: { label: 'Currency', value: 'eur', items: [{ id: 'usd', name: 'US dollar', href: '#usd' }, { id: 'eur', name: 'Euro', href: '#eur' }] },
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: 'Currency: Euro' }));
    await expect(await page().findByRole('menuitem', { name: 'US dollar' })).toHaveAttribute('href', '#usd');
    await expect(page().getByRole('menuitem', { name: 'Euro' })).toHaveAttribute('aria-current', 'page');
  },
};
