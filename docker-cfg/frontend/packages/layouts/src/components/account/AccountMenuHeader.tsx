/**
 * The identity card pinned at the top of the account menu: avatar (the image, or initials on a tinted tile), the
 * name and email (each truncated, full text in the tooltip), and an optional plan or role line from the host.
 */

'use client';

import React from 'react';

import { Avatar, AvatarFallback, AvatarImage } from '@djangocfg/ui-core/components';

import type { AccountView } from './useAccountModel';

/** Up to two initials. An email used as the name gives its local part's initials; nothing usable gives `?`. */
export function accountInitials(name: string): string {
  const base = (name.includes('@') ? (name.split('@')[0] ?? '') : name).trim();
  const words = base.split(/[\s._-]+/).filter(Boolean);
  const firstWord = words[0];
  if (!firstWord) return '?';
  const lastWord = words.length > 1 ? words[words.length - 1] : undefined;
  const first = Array.from(firstWord)[0] ?? '';
  const last = lastWord ? (Array.from(lastWord)[0] ?? '') : '';
  return (first + last).toUpperCase() || '?';
}

export interface AccountMenuHeaderProps {
  account: AccountView;
  /** `card`: avatar, name, email, plan. `email`: the email alone (compact hosts). */
  variant?: 'card' | 'email';
}

export function AccountMenuHeader({ account, variant = 'card' }: AccountMenuHeaderProps) {
  if (variant === 'email') {
    const text = account.email ?? (account.source === 'dev-fallback' ? 'No active session' : null);
    if (!text) return null;
    return (
      <p data-slot="account-header" className="truncate px-(--menu-item-px) py-1 text-xs text-muted-foreground" title={text}>
        {text}
      </p>
    );
  }

  const initials = accountInitials(account.displayName);
  const showEmail = Boolean(account.email) && account.email !== account.displayName;

  return (
    <div data-slot="account-header" className="flex items-center gap-3 px-(--menu-item-px) py-2">
      <Avatar className="size-10 shrink-0">
        {account.avatarUrl ? <AvatarImage src={account.avatarUrl} alt="" /> : null}
        <AvatarFallback className="bg-primary/15 text-sm font-semibold text-foreground">{initials}</AvatarFallback>
      </Avatar>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold text-foreground" title={account.displayName}>
          {account.displayName}
        </p>
        {showEmail ? (
          <p className="truncate text-xs text-muted-foreground" title={account.email ?? undefined}>
            {account.email}
          </p>
        ) : null}
        {account.plan ? (
          <p className="mt-1 flex">
            <span className="truncate rounded-sm border border-border px-1.5 text-[11px] font-medium leading-4 text-muted-foreground">
              {account.plan}
            </span>
          </p>
        ) : null}
      </div>
    </div>
  );
}
