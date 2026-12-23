/**
 * What the account menu shows, shared by every place it can live (sidebar footer, top bar avatar): the user, the
 * display fields and the menu items. One source, so the menus can never drift apart.
 */

'use client';

import React from 'react';

import { profileName } from './profileName';

import { useAuth } from '@djangocfg/api/auth';
import type { MenuItem } from '@djangocfg/ui-core/components';

import { getLocaleMeta } from '../../layouts/_components/locale-switcher/localeMeta';
import type { UserMenuGroup, UserMenuLocaleConfig } from '../../layouts/types';
import { useLayoutI18nOptional } from '../../shared/LayoutI18nProvider';
import { AccountMenuHeader } from './AccountMenuHeader';
import { flattenAccountMenu, useAccountMenuParts } from './useAccountMenuItems';
import { useShellCopy } from '../../shared/shell-copy';

export interface AccountView {
  source: 'user' | 'dev-fallback';
  displayName: string;
  email: string | null;
  avatarUrl: string;
  plan: string | null;
}

export interface UseAccountModelOptions {
  /** App link groups. */
  groups?: UserMenuGroup[];
  /** Plan or role: a line under the email in the menu header, and after the name in the footer trigger. */
  plan?: string | null;
  /** Avatar image; overrides the user's own `avatar`. Without either the header shows initials. */
  avatarUrl?: string | null;
  i18n?: UserMenuLocaleConfig;
  /** Extra items between the groups and Sign out (language, app links). */
  extra?: MenuItem[];
  /** Settings rows in the menu. @default true */
  settings?: boolean;
  /** Identity block above the items: the `email` (default) or an avatar, name, email and plan `card`. */
  identity?: 'email' | 'card';
}

export function useAccountModel({
  groups,
  plan = null,
  avatarUrl = null,
  i18n,
  settings = true,
  extra,
  identity = 'email',
}: UseAccountModelOptions = {}) {
  const { user } = useAuth();
  const contextI18n = useLayoutI18nOptional();
  const copy = useShellCopy();
  const locale = (i18n ?? contextI18n)?.locale;

  /**
   * When `useAuth` returns a real user we use it; otherwise (dev only) a placeholder keeps the menu reachable for
   * debugging. Production stays strict: callers render nothing without a user.
   */
  const account = React.useMemo<AccountView>(() => {
    if (user) {
      return {
        source: 'user',
        displayName: profileName(user) || copy.user,
        email: user.email ?? null,
        avatarUrl: avatarUrl || user.avatar || '',
        plan,
      };
    }
    return {
      source: 'dev-fallback',
      displayName: 'Guest (dev)',
      email: null,
      avatarUrl: avatarUrl || '',
      plan: plan ?? 'No session',
    };
  }, [user, plan, avatarUrl, copy]);

  // `email` with no address to show has no header at all (no empty pinned block above the rows).
  const hasHeader = identity === 'card' || Boolean(account.email) || account.source === 'dev-fallback';
  const header = React.useMemo(
    () => (hasHeader ? <AccountMenuHeader account={account} variant={identity} /> : null),
    [account, identity, hasHeader],
  );
  const flatLabel: React.ReactNode =
    identity === 'card' ? header : (account.email ?? (account.source === 'dev-fallback' ? 'No active session' : null));

  const menuParts = useAccountMenuParts({ groups, label: header, i18n, settings, extra });
  const menuItems = React.useMemo(
    () => flattenAccountMenu({ ...menuParts, header: flatLabel }),
    [menuParts, flatLabel],
  );
  /** A right-to-left menu language mirrors the panel; otherwise the surrounding `DirectionProvider` decides. */
  const dir: 'rtl' | undefined = locale && getLocaleMeta(locale).rtl ? 'rtl' : undefined;

  return { user, account, menuItems, menuParts, dir };
}
