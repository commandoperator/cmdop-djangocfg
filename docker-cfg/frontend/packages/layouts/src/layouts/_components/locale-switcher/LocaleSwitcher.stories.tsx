import type { Meta, StoryObj } from '@storybook/react-vite';
import axe from 'axe-core';
import { useState } from 'react';
import { expect, fn, userEvent, waitFor, within } from 'storybook/test';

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
    // No server here to put the Russian words into the page: they come from their file.
    await userEvent.click(await within(canvasElement).findByRole('button', { name: /Сменить язык/ }));
    const dialog = await within(document.body).findByRole('dialog', { name: 'Выберите язык' });
    await waitFor(() => expect(dialog).toBeVisible()); // it fades in
  },
};

const picked = fn();

function LinkedHost({ children }: { children: React.ReactNode }) {
  return (
    <LayoutI18nProvider value={{ locale: 'en', locales: ['en', 'ru', 'de'], onLocaleChange: picked, hrefFor: (l) => `/${l}/pricing` }}>
      {children}
    </LayoutI18nProvider>
  );
}

/** Each language is a link to the same page; a plain click still asks `onLocaleChange`. */
export const LanguagesAsLinks: Story = {
  args: { variant: 'dropdown', buttonVariant: 'outline' },
  decorators: [(Story) => <LinkedHost><Story /></LinkedHost>],
  play: async ({ canvasElement }) => {
    picked.mockClear();
    const trigger = within(canvasElement).getByRole('button', { name: /English/ });
    await userEvent.click(trigger);
    const menu = within(await within(document.body).findByRole('menu'));
    const german = menu.getByRole('menuitem', { name: /Deutsch/ });
    await expect(german).toHaveAttribute('href', '/de/pricing');
    await expect(german).toHaveAttribute('hreflang', 'de');
    await expect(menu.getByRole('menuitem', { name: /English/ })).toHaveAttribute('aria-current', 'page');
    await waitFor(() => expect(german.querySelector('svg')).not.toBeNull());
    await userEvent.click(german);
    await expect(picked).toHaveBeenCalledOnce();
    await expect(picked).toHaveBeenCalledWith('de');
    await waitFor(() => expect(document.querySelector('[role=menu][data-state=open]')).toBeNull());
  },
};

const followed = fn();

/** The site's own link takes the click: `onLocaleChange` stays out of it, and the list closes. */
export const TheSitesOwnLink: Story = {
  args: {
    variant: 'dialog',
    buttonVariant: 'outline',
    LocaleLink: ({ locale, onClick, ...rest }: { locale: string; onClick: React.MouseEventHandler }) => (
      <a {...rest} onClick={(e) => { onClick(e); e.preventDefault(); followed(locale); }} />
    ),
  },
  decorators: [(Story) => <LinkedHost><Story /></LinkedHost>],
  play: async ({ canvasElement }) => {
    picked.mockClear();
    followed.mockClear();
    await userEvent.click(within(canvasElement).getByRole('button'));
    await userEvent.click(within(await within(document.body).findByRole('dialog')).getByRole('link', { name: /Deutsch/ }));
    await expect(followed).toHaveBeenCalledOnce();
    await expect(followed).toHaveBeenCalledWith('de');
    await expect(picked).not.toHaveBeenCalled();
    await waitFor(() => expect(document.querySelector('[role=dialog][data-state=open]')).toBeNull());
  },
};

export const LinksInTheDialog: Story = {
  args: { variant: 'dialog', buttonVariant: 'outline' },
  decorators: [(Story) => <LinkedHost><Story /></LinkedHost>],
  play: async ({ canvasElement }) => {
    picked.mockClear();
    await userEvent.click(within(canvasElement).getByRole('button'));
    const dialog = within(await within(document.body).findByRole('dialog'));
    await expect(dialog.getByRole('link', { name: /Deutsch/ })).toHaveAttribute('href', '/de/pricing');
    await userEvent.click(dialog.getByRole('link', { name: /Deutsch/ }));
    await expect(picked).toHaveBeenCalledOnce();
    await expect(picked).toHaveBeenCalledWith('de');
  },
};

/** On a picture the trigger takes the colour around it; the opened list keeps its own. */
export const OnAPicture: Story = {
  args: { variant: 'dropdown', buttonVariant: 'outline', triggerTone: 'inherit' },
  decorators: [
    (Story) => (
      <div className="rounded-xl bg-gradient-to-br from-sky-900 to-emerald-700 p-10 text-white">
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    const trigger = within(canvasElement).getByRole('button');
    await expect(getComputedStyle(trigger).color).toBe(getComputedStyle(trigger.parentElement!).color);
    await userEvent.click(trigger);
    const item = await within(document.body).findByRole('menuitemradio', { name: /English/ });
    await expect(getComputedStyle(item).color).not.toBe(getComputedStyle(trigger).color);
  },
};

/** Flags with a white part keep their edge in the list, the list is solid, and the code stands in the trigger alone. */
export const LightFlagsInTheList: Story = {
  args: { variant: 'dropdown', showCode: true, showCodeInList: false },
  decorators: [
    (Story) => (
      <LayoutI18nProvider value={{ locale: 'en', locales: ['en', 'id', 'ru', 'ko', 'pl'], onLocaleChange: picked }}>
        <div className="bg-[linear-gradient(135deg,#365314,#a16207)] p-10"><Story /></div>
      </LayoutI18nProvider>
    ),
  ],
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: /: EN, English$/ }));
    const menu = await within(document.body).findByRole('menu');
    const item = within(menu).getByRole('menuitemradio', { name: /Indonesia/ });
    const flag = item.querySelector('span')!;
    await waitFor(() => expect(flag.querySelector('svg')).toBeTruthy());
    await expect(getComputedStyle(flag).outlineStyle).toBe('solid');
    await waitFor(() => expect(getComputedStyle(menu).opacity).toBe('1'));
    // No see-through ground, whatever lies behind: a colour with an alpha part ends in `/ 0.6)` or is an `rgba()`.
    await expect(getComputedStyle(menu).backgroundColor).not.toMatch(/\/|rgba/);
  },
};

const TRIGGERS = (['dropdown', 'dialog'] as const).flatMap((variant) =>
  ['en', 'ko', 'pt-BR'].flatMap((locale) =>
    [{}, { showCode: true }, { showTriggerLabel: false }, { size: 'icon' as const }, { labels: { en: 'EN' } }, { buttonVariant: 'ghost' as const, size: 'sm' as const, showFlag: false, showCode: true }].map((props) => ({ variant, locale, props })),
  ),
);

/** Whatever the trigger shows stands in its name too (WCAG 2.5.3). axe has this rule on by default since 4.14. */
export const EachTriggerIsNamedAsItReads: Story = {
  render: () => (
    <div className="grid grid-cols-5 gap-2">
      {TRIGGERS.map(({ variant, locale, props }, i) => (
        <LayoutI18nProvider key={i} value={{ locale, locales: ['en', 'ko', 'pt-BR'], onLocaleChange: picked }}>
          <LocaleSwitcher variant={variant} {...props} />
        </LayoutI18nProvider>
      ))}
    </div>
  ),
  play: async ({ canvasElement }) => {
    const rule = 'label-content-name-mismatch';
    const { violations, passes } = await axe.run(canvasElement, { runOnly: [rule], rules: { [rule]: { enabled: true } } });
    await expect(violations.flatMap((v) => v.nodes.map((n) => n.html))).toEqual([]);
    await expect(passes.flatMap((p) => p.nodes).length).toBeGreaterThan(10); // the rule did look at something
  },
};

/** `mobileSheet`: on a phone the same list comes from below, and closing it gives the focus back to the button. */
export const SheetOnAPhone: Story = {
  args: { variant: 'dropdown', mobileSheet: true, buttonVariant: 'outline' },
  globals: { viewport: { value: 'iphone14', isRotated: false } },
  play: async ({ canvasElement }) => {
    const trigger = await within(canvasElement).findByRole('button', { name: /Русский/ });
    await userEvent.click(trigger);
    const list = await within(document.body).findByRole('radiogroup');
    await expect(within(list).getByRole('radio', { name: 'Русский' })).toHaveAttribute('aria-checked', 'true');
    await userEvent.click(within(list).getByRole('radio', { name: 'English' }));
    await waitFor(() => expect(document.querySelector('[role=dialog][data-state=open]')).toBeNull());
    await expect(await within(canvasElement).findByRole('button', { name: /English/ })).toBeVisible();
  },
};
