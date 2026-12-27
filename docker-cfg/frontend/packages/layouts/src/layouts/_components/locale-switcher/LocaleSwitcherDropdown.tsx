'use client';

import * as React from 'react';
import { Globe } from 'lucide-react';

import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  LanguageFlag,
} from '@djangocfg/ui-core/components';
import { cn } from '@djangocfg/ui-core/lib';

import { ICON_FLAG_CLASS, LIST_FLAG_CLASS } from './iconFlag';
import { LocaleChoice } from './LocaleChoice';
import { getLocaleMeta } from './localeMeta';
import type { LocaleSwitcherSharedProps } from './types';

export interface LocaleSwitcherDropdownProps extends LocaleSwitcherSharedProps {
  showCode?: boolean;
  /** The code before each name in the list, `EN - English`. @default showCode */
  showCodeInList?: boolean;
  /** Accessible name of the trigger; the present language is added to it. */
  ariaLabel?: string;
  variant?: 'ghost' | 'outline' | 'default';
  size?: 'sm' | 'default' | 'lg' | 'icon';
  showIcon?: boolean;
  showFlag?: boolean;
  showTriggerLabel?: boolean;
}

/**
 * Compact dropdown locale switcher — kept for navbar and dense layouts where
 * a fullscreen dialog feels heavy.
 */
export function LocaleSwitcherDropdown({
  locale,
  locales,
  onChange,
  hrefFor,
  labels,
  showCode = false,
  showCodeInList = showCode,
  ariaLabel,
  variant = 'ghost',
  size = 'sm',
  showIcon = true,
  showFlag = true,
  showTriggerLabel = true,
  className,
}: LocaleSwitcherDropdownProps) {
  const currentMeta = getLocaleMeta(locale, labels);
  const currentLabel = showCode ? locale.toUpperCase() : currentMeta.native;
  const isIconOnly = size === 'icon';
  // The visible text stays part of the name: whoever speaks to the page says what they see.
  const name = `${ariaLabel ? `${ariaLabel}: ` : ''}${currentMeta.native}${showCode ? ` (${currentLabel})` : ''}`;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        {isIconOnly ? (
          <Button
            variant={variant}
            size={size}
            aria-label={name}
            className={cn('overflow-hidden rounded-full p-0', className)}
          >
            {showFlag ? (
              <LanguageFlag code={locale} rounded className={ICON_FLAG_CLASS} />
            ) : (
              <Globe className="h-4 w-4" aria-hidden />
            )}
          </Button>
        ) : (
          <Button variant={variant} size={size} aria-label={name} className={className}>
            {showFlag ? (
              <LanguageFlag
                code={locale}
                rounded
                className={cn('h-3 w-4 shrink-0', showTriggerLabel && 'mr-1.5')}
              />
            ) : showIcon ? (
              <Globe className={cn('h-4 w-4 shrink-0', showTriggerLabel && 'mr-1')} />
            ) : null}
            {showTriggerLabel && <span>{currentLabel}</span>}
          </Button>
        )}
      </DropdownMenuTrigger>
      {/* A solid ground: the list may open over a picture. */}
      <DropdownMenuContent align="end">
        {locales.map((code) => {
          const meta = getLocaleMeta(code, labels);
          const active = code === locale;
          return (
            <DropdownMenuItem
              key={code}
              asChild
              className={cn(
                'flex w-full items-center gap-2 text-left',
                active && 'bg-accent',
              )}
            >
              <LocaleChoice
                code={code}
                active={active}
                hrefFor={hrefFor}
                onSelect={onChange}
              >
                {showFlag && <LanguageFlag code={code} rounded className={cn('h-3 w-4 shrink-0', LIST_FLAG_CLASS)} />}
                <span>{showCodeInList ? `${code.toUpperCase()} - ${meta.native}` : meta.native}</span>
              </LocaleChoice>
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
