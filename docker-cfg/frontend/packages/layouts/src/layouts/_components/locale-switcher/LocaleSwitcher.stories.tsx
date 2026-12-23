import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import { I18nProvider, ru } from '@djangocfg/i18n';
import { LayoutI18nProvider, LocaleSwitcher } from '@djangocfg/layouts';

const LOCALES = ['en', 'ru'];

function Host({ children }: { children: React.ReactNode }) {
  const [locale, setLocale] = useState('ru');
  return (
    <LayoutI18nProvider value={{ locale, locales: LOCALES, onLocaleChange: setLocale }}>
      {children}
    </LayoutI18nProvider>
  );
}

const meta = {
  title: 'Packages/Layouts/LocaleSwitcher',
  component: LocaleSwitcher,
  parameters: { layout: 'centered' },
  decorators: [(Story) => <Host><Story /></Host>],
} satisfies Meta<typeof LocaleSwitcher>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: { buttonVariant: 'outline', size: 'default' },
};

/** The flag keeps its own size while the button stretches to a 44px touch target. */
export const IconInTouchTarget: Story = {
  args: {
    variant: 'dropdown',
    buttonVariant: 'ghost',
    size: 'icon',
    className: 'size-11 rounded-full p-0',
  },
};

export const IconDialogInTouchTarget: Story = {
  args: {
    variant: 'dialog',
    buttonVariant: 'outline',
    size: 'icon',
    className: 'size-11 rounded-full p-0',
  },
};

/** With no labels from the host, the picker's own words follow the page's language. */
export const DialogInRussian: Story = {
  args: { variant: 'dialog', buttonVariant: 'outline', size: 'icon', className: 'size-11 rounded-full p-0' },
  decorators: [(Story) => <I18nProvider locale="ru" translations={ru}><Story /></I18nProvider>],
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: /Сменить язык/ }));
    const dialog = await within(document.body).findByRole('dialog', { name: 'Выберите язык' });
    await waitFor(() => expect(dialog).toBeVisible()); // it fades in
  },
};
