/**
 * User menu for the public navbar and its phone drawer. A thin wrapper over the shared account menu
 * (`components/account`): `desktop` is the avatar dropdown, `mobile` the inline list.
 *
 * @example
 * <UserMenu groups={[{ title: 'Account', items: [{ label: 'Profile', href: '/profile' }] }]} authPath="/auth" />
 */

'use client';

import { Settings } from 'lucide-react';
import React from 'react';

import { useAppT } from '@djangocfg/i18n';

import { AccountAvatarTrigger, AccountInline, AccountMenu } from '../../../components/account';
import { useSettingsDialogStore } from '../../SettingsLayout/store';
import type { UserMenuConfig, UserMenuItem } from '../../types';

export interface UserMenuProps extends UserMenuConfig {
  variant?: 'desktop' | 'mobile';
  /** Disable the sign-in button (guest state, auth not available). */
  disableAuth?: boolean;
  /** Close a host drawer when switching to the settings dialog. */
  onOpenSettings?: () => void;
}

export function UserMenu({
  variant = 'desktop', groups, authPath, disableAuth = false, i18n, plan, avatarUrl,
  settings = true, onOpenSettings,
}: UserMenuProps) {
  const t = useAppT();
  const hasAccount = useSettingsDialogStore((state) => state.sections.some((section) => section.id === 'account'));
  const [mounted, setMounted] = React.useState(false);
  React.useEffect(() => setMounted(true), []);
  if (!mounted) return null;

  let menuGroups = groups;
  if (settings && hasAccount) {
    const settingsAction: UserMenuItem = {
      label: t('layouts.profile.settings'),
      icon: Settings,
      onClick: () => {
        onOpenSettings?.();
        useSettingsDialogStore.getState().open('account');
      },
    };
    menuGroups = [...(groups ?? []), { items: [settingsAction] }];
  }

  if (variant === 'mobile') {
    return <AccountInline groups={menuGroups} authPath={authPath} i18n={i18n} plan={plan} avatarUrl={avatarUrl} />;
  }

  return (
    <AccountMenu
      groups={menuGroups}
      i18n={i18n}
      plan={plan}
      avatarUrl={avatarUrl}
      authPath={authPath}
      settings={false}
      identity="card"
      signIn={disableAuth ? 'disabled' : 'button'}
      side="bottom"
      align="end"
      sideOffset={6}
    >
      <AccountAvatarTrigger ring />
    </AccountMenu>
  );
}
