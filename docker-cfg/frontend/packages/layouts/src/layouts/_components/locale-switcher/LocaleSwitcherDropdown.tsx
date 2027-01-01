'use client';

import * as React from 'react';
import { Globe } from 'lucide-react';

import { Button, ChoiceMenu, LanguageFlag } from '@djangocfg/ui-core/components';
import { useIsMobile } from '@djangocfg/ui-core/hooks';
import { cn } from '@djangocfg/ui-core/lib';

import { ICON_FLAG_CLASS, LIST_FLAG_CLASS } from './iconFlag';
import { LocaleChoice } from './LocaleChoice';
import { getLocaleMeta, triggerName } from './localeMeta';
import type { LocaleSwitcherSharedProps } from './types';
import { useShellCopy } from '../../../shared/shell-copy';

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
  /** On a phone the list is a sheet from below. @default false */
  phoneSheet?: boolean;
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
  phoneSheet = false,
  i18nLabels,
  className,
}: LocaleSwitcherDropdownProps) {
  const currentMeta = getLocaleMeta(locale, labels);
  const currentLabel = showCode ? locale.toUpperCase() : currentMeta.native;
  const isIconOnly = size === 'icon';
  const name = triggerName(ariaLabel, currentMeta.native, currentLabel);
  const copy = useShellCopy();
  const asSheet = useIsMobile() && phoneSheet;

  return (
    <ChoiceMenu
      label={i18nLabels?.dialogTitle ?? copy.languageTitle}
      value={locale}
      phoneSheet={phoneSheet}
      items={locales.map((code) => {
        const { native } = getLocaleMeta(code, labels);
        return {
          id: code,
          name: showCodeInList ? `${code.toUpperCase()} - ${native}` : native,
          href: hrefFor?.(code),
          leading: showFlag && <LanguageFlag code={code} rounded className={cn('shrink-0', asSheet ? 'h-4 w-5' : 'h-3 w-4', LIST_FLAG_CLASS)} />,
        };
      })}
      renderRow={({ id }, row) => (
        <LocaleChoice {...row} {...(hrefFor ? {} : { 'aria-current': undefined })} code={id} active={id === locale} hrefFor={hrefFor} onSelect={onChange} />
      )}
      trigger={isIconOnly ? (
        <Button variant={variant} size={size} aria-label={name} className={cn('overflow-hidden rounded-full p-0', className)}>
          {showFlag ? (
            <LanguageFlag code={locale} rounded className={ICON_FLAG_CLASS} />
          ) : (
            <Globe className="h-4 w-4" aria-hidden />
          )}
        </Button>
      ) : (
        <Button variant={variant} size={size} aria-label={name} className={className}>
          {showFlag ? (
            <LanguageFlag code={locale} rounded className={cn('h-3 w-4 shrink-0', showTriggerLabel && 'mr-1.5')} />
          ) : showIcon ? (
            <Globe className={cn('h-4 w-4 shrink-0', showTriggerLabel && 'mr-1')} />
          ) : null}
          {showTriggerLabel && <span>{currentLabel}</span>}
        </Button>
      )}
    />
  );
}
