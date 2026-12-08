'use client';

import { Languages, LogOut, Settings as SettingsIcon } from 'lucide-react';
import { useMemo, type ReactNode } from 'react';

import { useAuth } from '@djangocfg/api/auth';
import { useAppT } from '@djangocfg/i18n';
import { LanguageFlag } from '@djangocfg/ui-core/components';
import type { MenuItem } from '@djangocfg/ui-core/components';

import { useLogout } from '../../hooks';
import { getLocaleMeta } from '../../layouts/_components/locale-switcher/localeMeta';
import { useSettingsDialogStore } from '../../layouts/SettingsLayout/store';
import { useLayoutI18nOptional } from '../../shared/LayoutI18nProvider';
import type { UserMenuGroup, UserMenuLocaleConfig } from '../../layouts/types';

export interface UseAccountMenuItemsOptions {
  /** Items placed after the language submenu, before Sign out (app links). */
  extra?: MenuItem[];
  /** App link groups (`UserMenuConfig.groups`): each becomes a section, between the Settings rows and Language. */
  groups?: UserMenuGroup[];
  /** Label above the items; defaults to the signed-in user's email. Any node (a name + email block). */
  label?: ReactNode | null;
  /** Language submenu, shown when there is more than one locale. @default true */
  language?: boolean;
  /** Locales to offer; defaults to the layout i18n context (`BaseApp` `i18n`). */
  i18n?: UserMenuLocaleConfig;
  /** One row per Settings section (needs a mounted Settings dialog). Off for sites without it. @default true */
  settings?: boolean;
}

/** `UserMenuConfig.groups` as menu sections (an item may be a link or a handler). */
export function groupsToMenuItems(groups: UserMenuGroup[] | undefined): MenuItem[] {
  return (groups ?? []).map((group, i): MenuItem => ({
    kind: 'section',
    id: `group-${i}`,
    label: group.title,
    items: group.items.map((item, j): MenuItem => ({
      kind: 'item',
      id: item.href ?? `${i}-${j}`,
      label: item.label,
      icon: item.icon,
      href: item.href,
      onSelect: item.onClick ? () => item.onClick!() : undefined,
      variant: item.variant === 'destructive' ? 'destructive' : 'default',
    })),
  }));
}

/** The account menu split by where each part sits: a static identity `header`, the scrolling `body`, the pinned `footer`. */
export interface AccountMenuParts {
  header: ReactNode | null;
  body: MenuItem[];
  footer: MenuItem[];
}

/**
 * The ONE account menu content every host shares (public navbar, private bar avatar, sidebar footer), in parts:
 * identity header; a row per Settings section, the app's link groups, a Language submenu showing the current
 * language; then Sign out. `AccountMenu` pins the header and Sign out and scrolls the body between them.
 */
export function useAccountMenuParts({ extra, groups, label, language = true, i18n, settings = true }: UseAccountMenuItemsOptions = {}): AccountMenuParts {
  const { user } = useAuth();
  const t = useAppT();
  const handleLogout = useLogout();
  const contextI18n = useLayoutI18nOptional();
  const layoutI18n = i18n ?? contextI18n;
  const sections = useSettingsDialogStore((s) => s.sections);
  const header = label === undefined ? (user?.email ?? null) : label;
  const signOutLabel = t('layouts.profile.signOut');
  const settingsLabel = t('layouts.profile.settings') || 'Settings';
  const languageLabel = t('layouts.profile.language') || 'Language';

  const body = useMemo<MenuItem[]>(() => {
    const items: MenuItem[] = [];

    // The menu mirrors the dialog's sidebar (same sections, order and icons) instead of adding a generic
    // "Settings" row that opens the same first section. With no sections at all one "Settings" row stays.
    const settingsRows: MenuItem[] = [];
    if (settings && sections.length === 0) {
      settingsRows.push({
        kind: 'item',
        id: 'settings',
        label: settingsLabel,
        icon: SettingsIcon,
        onSelect: () => useSettingsDialogStore.getState().open(),
      });
    }
    (settings ? sections : []).forEach((section) => {
      settingsRows.push({
        kind: 'item',
        id: `settings-${section.id}`,
        label: section.label,
        icon: section.icon,
        onSelect: () => useSettingsDialogStore.getState().open(section.id),
      });
    });
    if (settingsRows.length) items.push({ kind: 'section', id: 'settings-rows', items: settingsRows });

    items.push(...groupsToMenuItems(groups));

    const preferences: MenuItem[] = [];
    if (language && layoutI18n && layoutI18n.locales.length > 1) {
      preferences.push({
        kind: 'submenu',
        id: 'language',
        label: languageLabel,
        icon: Languages,
        value: getLocaleMeta(layoutI18n.locale).native,
        items: [
          {
            kind: 'radio-group',
            id: 'locale',
            value: layoutI18n.locale,
            onValueChange: layoutI18n.onLocaleChange,
            options: layoutI18n.locales.map((code) => ({
              id: code,
              value: code,
              label: getLocaleMeta(code).native,
              icon: <LanguageFlag code={code} rounded className="h-3 w-4 shrink-0" />,
            })),
          },
        ],
      });
    }
    if (extra?.length) preferences.push(...extra);
    if (preferences.length) items.push({ kind: 'section', id: 'preferences', items: preferences });

    return items;
  }, [settingsLabel, languageLabel, language, settings, groups, layoutI18n, sections, extra]);

  const footer = useMemo<MenuItem[]>(
    () => [
      {
        kind: 'item',
        id: 'logout',
        label: signOutLabel,
        icon: LogOut,
        variant: 'destructive',
        onSelect: () => handleLogout(),
      },
    ],
    [signOutLabel, handleLogout],
  );

  return useMemo(() => ({ header, body, footer }), [header, body, footer]);
}

/** The parts as one flat list: identity label, body, separator, Sign out. */
export function flattenAccountMenu({ header, body, footer }: AccountMenuParts): MenuItem[] {
  const items: MenuItem[] = [];
  if (header) items.push({ kind: 'label', id: 'email', label: header });
  // The last section would draw its own trailing separator before `sep-logout`; drop it so there is one divider.
  body.forEach((item, i) => items.push(i === body.length - 1 && item.kind === 'section' ? { ...item, separator: false } : item));
  items.push({ kind: 'separator', id: 'sep-logout' }, ...footer);
  return items;
}

/**
 * The same content as one flat list for hosts that render it with a plain `MenuBuilder`. `AccountMenu` uses
 * `useAccountMenuParts` instead so the header and Sign out stay pinned.
 */
export function useAccountMenuItems(options: UseAccountMenuItemsOptions = {}): MenuItem[] {
  const parts = useAccountMenuParts(options);
  return useMemo(() => flattenAccountMenu(parts), [parts]);
}
