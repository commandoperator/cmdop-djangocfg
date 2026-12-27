'use client';

import * as React from 'react';
import { Check } from 'lucide-react';

import {
  LanguageFlag,
  ResponsiveSheet,
  ResponsiveSheetContent,
  ResponsiveSheetHeader,
  ResponsiveSheetTitle,
} from '@djangocfg/ui-core/components';
import { cn } from '@djangocfg/ui-core/lib';

import { LIST_FLAG_CLASS } from './iconFlag';
import { LocaleChoice } from './LocaleChoice';
import { getLocaleMeta } from './localeMeta';
import type { LocaleSwitcherSharedProps } from './types';
import { useShellCopy } from '../../../shared/shell-copy';

export interface LocaleSwitcherSheetProps extends LocaleSwitcherSharedProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Sheet title; falls back to the dialog title, then "Language". */
  title?: string;
}

/**
 * The language list as a sheet: a bottom drawer on phones, a small dialog on
 * wide screens (ui-core `ResponsiveSheet`). One row per locale with its flag
 * and native name; the current one is checked. Choosing applies and closes.
 */
export function LocaleSwitcherSheet({ locale, locales, onChange, hrefFor, labels, i18nLabels, title, open, onOpenChange }: LocaleSwitcherSheetProps) {
  const copy = useShellCopy();
  const heading = title ?? i18nLabels?.dialogTitle ?? copy.languageTitle;
  return (
    <ResponsiveSheet open={open} onOpenChange={onOpenChange}>
      <ResponsiveSheetContent width="sm">
        <ResponsiveSheetHeader>
          <ResponsiveSheetTitle>{heading}</ResponsiveSheetTitle>
        </ResponsiveSheetHeader>
        {/* Links are no radio buttons: with `hrefFor` it is a list of links with the present one marked. */}
        <div role={hrefFor ? 'group' : 'radiogroup'} aria-label={heading} className="flex flex-col gap-1.5 px-4 pb-6">
          {locales.map((code) => {
            const meta = getLocaleMeta(code, labels);
            const active = code === locale;
            return (
              <LocaleChoice
                key={code}
                code={code}
                active={active}
                hrefFor={hrefFor}
                onFollow={() => onOpenChange(false)}
                {...(hrefFor ? {} : { role: 'radio', 'aria-checked': active, 'aria-current': undefined })}
                onSelect={() => {
                  if (!active) onChange(code);
                  onOpenChange(false);
                }}
                className={cn(
                  'flex items-center gap-3 rounded-lg border px-3 py-2.5 text-left text-sm font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring',
                  active ? 'border-primary bg-primary/5' : 'border-border hover:bg-accent',
                )}
              >
                <LanguageFlag code={code} rounded className={cn('h-4 w-5 shrink-0', LIST_FLAG_CLASS)} />
                <span className="min-w-0 flex-1 truncate">{meta.native}</span>
                <Check className={cn('size-4 shrink-0 text-primary', !active && 'invisible')} aria-hidden />
              </LocaleChoice>
            );
          })}
        </div>
      </ResponsiveSheetContent>
    </ResponsiveSheet>
  );
}
