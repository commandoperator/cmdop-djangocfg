'use client';

import * as React from 'react';

import { useIsMobile } from '@djangocfg/ui-core/hooks';

import { useLayoutI18n } from '../../../shared/LayoutI18nProvider';

import { cn } from '@djangocfg/ui-core/lib';

import { LocaleLinkContext, LocaleLinks, type LocaleHref, type LocaleLinkComponent } from './LocaleChoice';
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
  /** `dropdown` only: the code before each name in the list, `EN - English`. @default showCode */
  showCodeInList?: boolean;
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
  /**
   * Makes each language a real link (`<a href hreflang lang>`) to the same page: for search engines and "open in a new tab".
   * A plain click still calls `onLocaleChange`. Defaults to `i18n.hrefFor` of the layout.
   */
  hrefFor?: LocaleHref;
  /** With `hrefFor`: the site's own link component, such as next-intl's `Link`. Defaults to `i18n.LocaleLink` of the layout. */
  LocaleLink?: LocaleLinkComponent;
  /**
   * `'inherit'`: the trigger takes the colour of its surroundings and has no ground, for a header on a picture. The opened list
   * keeps its own colours. @default 'default'
   */
  triggerTone?: 'default' | 'inherit';
}

const INHERIT_TONE =
  'border-current/30 bg-transparent text-current shadow-none hover:bg-current/10 hover:text-current data-[state=open]:bg-current/10 data-[state=open]:text-current';

/**
 * Locale switcher with two flavours: a compact dropdown and a fullscreen
 * dialog. Pulls `locale` / `locales` / `onChange` / `brand` / `dialogLabels`
 * from `LayoutI18nProvider` (mounted by `BaseApp`) — no need to thread them
 * through props. Renders nothing on a site with one language.
 */
export function LocaleSwitcher({ LocaleLink, ...props }: LocaleSwitcherProps) {
  const i18n = useLayoutI18n();
  return (
    <LocaleLinkContext.Provider value={LocaleLink ?? i18n.LocaleLink}>
      <Switcher {...props} />
    </LocaleLinkContext.Provider>
  );
}

function Switcher({
  variant = 'dialog',
  labels,
  className: ownClassName,
  showCode = false,
  showCodeInList,
  buttonVariant = 'ghost',
  size = 'sm',
  showIcon = true,
  showFlag = true,
  showTriggerLabel = true,
  mobileSheet = false,
  hrefFor: ownHrefFor,
  triggerTone = 'default',
}: Omit<LocaleSwitcherProps, 'LocaleLink'>) {
  const i18n = useLayoutI18n();
  const copy = useShellCopy();
  const [open, setOpen] = React.useState(false);
  const isMobile = useIsMobile();

  if (i18n.locales.length < 2) return null;

  const hrefFor = ownHrefFor ?? i18n.hrefFor;
  const className = cn(triggerTone === 'inherit' && INHERIT_TONE, ownClassName);
  const links = hrefFor && <LocaleLinks locale={i18n.locale} locales={i18n.locales} hrefFor={hrefFor} />;

  if (variant === 'dropdown' && mobileSheet && isMobile) {
    return (
      <>
        {links}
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
          hrefFor={hrefFor}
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
      <>
        {links}
        <LocaleSwitcherDropdown
          locale={i18n.locale}
          locales={i18n.locales}
          onChange={i18n.onLocaleChange}
          hrefFor={hrefFor}
          labels={labels}
          className={className}
          showCode={showCode}
          showCodeInList={showCodeInList}
          ariaLabel={i18n.dialogLabels?.triggerLabel ?? copy.languageChange}
          variant={buttonVariant}
          size={size}
          showIcon={showIcon}
          showFlag={showFlag}
          showTriggerLabel={showTriggerLabel}
        />
      </>
    );
  }

  return (
    <>
      {links}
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
        hrefFor={hrefFor}
        labels={labels}
        i18nLabels={i18n.dialogLabels}
        brand={i18n.brand}
        open={open}
        onOpenChange={setOpen}
      />
    </>
  );
}
