'use client';

import * as React from 'react';

import { useIsMobile } from '@djangocfg/ui-core/hooks';

import { useLayoutI18n } from '../../../shared/LayoutI18nProvider';

import { LocaleSwitcherDialog } from './LocaleSwitcherDialog';
import { LocaleSwitcherDropdown } from './LocaleSwitcherDropdown';
import { LocaleSwitcherSheet } from './LocaleSwitcherSheet';
import { LocaleSwitcherTrigger } from './LocaleSwitcherTrigger';
import type { LocaleSwitcherVariant } from './types';
import { useShellCopy } from '../../../shared/shell-copy';

export interface LocaleSwitcherProps {
  /**
   * UI flavour.
   * - `dialog` (default): fullscreen language picker with brand header, search, grid.
   * - `dropdown`: compact dropdown menu — best for navbars and dense rails.
   */
  variant?: LocaleSwitcherVariant;
  /** Override / add native names per locale (`{ es: 'Español' }`). */
  labels?: Record<string, string>;

  // Trigger styling — applies to both variants.
  showCode?: boolean;
  buttonVariant?: 'ghost' | 'outline' | 'default';
  size?: 'sm' | 'default' | 'lg' | 'icon';
  /** Show the leading Globe icon when no flag is rendered. @default true */
  showIcon?: boolean;
  /** Show the country flag in the trigger. @default true */
  showFlag?: boolean;
  /** Show the label text in the trigger. @default true */
  showTriggerLabel?: boolean;
  /** Extra trigger className. */
  className?: string;
  /**
   * `dropdown` only: on phones open the list as a bottom sheet (flag, native name, check) instead of the menu.
   * Off by default, so existing navbars are unchanged.
   */
  mobileSheet?: boolean;
}

/**
 * Locale switcher with two flavours: a compact dropdown and a fullscreen
 * dialog. Pulls `locale` / `locales` / `onChange` / `brand` / `dialogLabels`
 * from `LayoutI18nProvider` (mounted by `BaseApp`) — no need to thread them
 * through props. Renders nothing on a site with one language.
 */
export function LocaleSwitcher({
  variant = 'dialog',
  labels,
  className,
  showCode = false,
  buttonVariant = 'ghost',
  size = 'sm',
  showIcon = true,
  showFlag = true,
  showTriggerLabel = true,
  mobileSheet = false,
}: LocaleSwitcherProps) {
  const i18n = useLayoutI18n();
  const copy = useShellCopy();
  const [open, setOpen] = React.useState(false);
  const isMobile = useIsMobile();

  if (i18n.locales.length < 2) return null;

  if (variant === 'dropdown' && mobileSheet && isMobile) {
    return (
      <>
        <LocaleSwitcherTrigger
          locale={i18n.locale}
          labels={labels}
          showFlag={showFlag}
          showLabel={showTriggerLabel}
          showCode={showCode}
          variant={buttonVariant}
          size={size}
          className={className}
          ariaLabel={i18n.dialogLabels?.triggerLabel ?? copy.languageChange}
          onClick={() => setOpen(true)}
        />
        <LocaleSwitcherSheet
          locale={i18n.locale}
          locales={i18n.locales}
          onChange={i18n.onLocaleChange}
          labels={labels}
          i18nLabels={i18n.dialogLabels}
          open={open}
          onOpenChange={setOpen}
        />
      </>
    );
  }

  if (variant === 'dropdown') {
    return (
      <LocaleSwitcherDropdown
        locale={i18n.locale}
        locales={i18n.locales}
        onChange={i18n.onLocaleChange}
        labels={labels}
        className={className}
        showCode={showCode}
        variant={buttonVariant}
        size={size}
        showIcon={showIcon}
        showFlag={showFlag}
        showTriggerLabel={showTriggerLabel}
      />
    );
  }

  return (
    <>
      <LocaleSwitcherTrigger
        locale={i18n.locale}
        labels={labels}
        showFlag={showFlag}
        showLabel={showTriggerLabel}
        showCode={showCode}
        variant={buttonVariant}
        size={size}
        className={className}
        ariaLabel={i18n.dialogLabels?.triggerLabel ?? copy.languageChange}
        onClick={() => setOpen(true)}
      />
      <LocaleSwitcherDialog
        locale={i18n.locale}
        locales={i18n.locales}
        onChange={i18n.onLocaleChange}
        labels={labels}
        i18nLabels={i18n.dialogLabels}
        brand={i18n.brand}
        open={open}
        onOpenChange={setOpen}
      />
    </>
  );
}
