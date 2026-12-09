'use client';

import React from 'react';

import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from '@djangocfg/ui-core/components';
import { cn } from '@djangocfg/ui-core/lib';

import { accountInitials } from './AccountMenuHeader';

export interface UserAvatarProps {
  src?: string;
  name: string;
  /** 'sm' = 32px (navbar), 'md' = 44px (drawer header). Defaults to 'sm'. */
  size?: 'sm' | 'md';
  /** The name is already on screen or in the control's label: hide the picture from assistive tech. */
  decorative?: boolean;
  className?: string;
}

const SIZE = {
  sm: { avatar: 'h-8 w-8', text: 'text-sm' },
  md: { avatar: 'h-11 w-11', text: 'text-base' },
} as const;

export function UserAvatar({ src, name, size = 'sm', decorative = false, className }: UserAvatarProps) {
  const initial = accountInitials(name);
  const s = SIZE[size];

  return (
    <Avatar
      aria-hidden={decorative || undefined}
      className={cn(
        s.avatar,
        'ring-2 ring-border/60 hover:ring-primary/70 transition-all shrink-0',
        className,
      )}
    >
      <AvatarImage src={src} alt={decorative ? '' : name} />
      {/* Decorative: the initials are drawn by CSS, not as a text node. axe's label-content-name-mismatch reads a
          text node under aria-hidden as visible text, so "DB" beside the label "Demo buyer, User menu" fails it. */}
      <AvatarFallback
        data-initials={decorative ? initial : undefined}
        className={cn(
          'bg-primary text-primary-foreground font-semibold',
          initial.length > 1 ? 'text-xs' : s.text,
          decorative && 'before:content-[attr(data-initials)]',
        )}
      >
        {decorative ? null : initial}
      </AvatarFallback>
    </Avatar>
  );
}
