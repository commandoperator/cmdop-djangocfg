'use client';

import React, { lazy, Suspense, useCallback, useEffect, useMemo } from 'react';

import { useAuth } from '@djangocfg/api/auth';
import {
  Dialog,
  DialogContent,
  DialogTitle,
  Preloader,
} from '@djangocfg/ui-core/components';
import { useIsMobile } from '@djangocfg/ui-core/hooks';
import { cn } from '@djangocfg/ui-core/lib';

import { useGuestIntentRedirect } from './hooks/useGuestIntentRedirect';
import { useSettingsUrl } from './hooks/useSettingsUrl';
import { settingsWordsReady, useSettingsCopy } from './i18n';
import { describeBuiltinSections } from './sections/builtinInfo';
import { useSettingsDialogStore } from './store';
import type { SettingsDialogProps } from './types';

// This dialog is mounted on every signed-in page: the panels come when it opens.
const SettingsForm = lazy(async () => {
  const [form] = await Promise.all([import('./SettingsForm'), settingsWordsReady()]);
  return { default: form.SettingsForm };
});

// Defaults must be module constants: a `= []` / `= {}` default is a new object each render, which would
// re-run every effect and memo below that lists it.
const NO_SECTIONS: NonNullable<SettingsDialogProps['sections']> = [];
const NO_BUILTINS: NonNullable<SettingsDialogProps['builtins']> = {};

/**
 * SettingsDialog — the globally-mounted settings modal.
 *
 * Mount once (PrivateLayout does this). Open it from anywhere via
 * `useSettingsDialog().open()` or by navigating to `#settings/<section>`.
 *
 * Reads transient state (open + active section) from the zustand store and
 * binds it to the controlled <SettingsForm>. When `syncUrl` (default) it also
 * two-way-binds that state to the URL hash via useSettingsUrl.
 */
export const SettingsDialog: React.FC<SettingsDialogProps> = ({
  syncUrl = true,
  urlKey = 'settings',
  title,
  sections: appSections = NO_SECTIONS,
  groups,
  builtins = NO_BUILTINS,
  generalRows,
  initialSection,
  searchable = 'auto',
  enableDeleteAccount = true,
}) => {
  const isOpen = useSettingsDialogStore((s) => s.isOpen);
  const activeSection = useSettingsDialogStore((s) => s.activeSection);
  const close = useSettingsDialogStore((s) => s.close);
  const setSection = useSettingsDialogStore((s) => s.setSection);
  const isMobile = useIsMobile();
  const copy = useSettingsCopy();
  // Settings are about the signed-in user: for a guest the panels are empty, so `#settings` opens nothing until sign-in.
  const { isAuthenticated } = useAuth();

  // Set of valid ids, so a bad URL hash falls back gracefully instead of
  // selecting a non-existent section. Cheap to recompute; built-ins are pure.
  const knownIds = useMemo(() => {
    const builtin = describeBuiltinSections({ builtins, copy });
    const ids = new Set<string>();
    [...builtin, ...appSections].forEach((s) => ids.add(s.id));
    return ids;
  }, [builtins, appSections, copy]);

  // Menus (the account menu) link to these; only this component knows the host's sections.
  const setMenuSections = useSettingsDialogStore((s) => s.setSections);
  useEffect(() => {
    const all = [...describeBuiltinSections({ builtins, copy }), ...appSections];
    setMenuSections(all.filter((s) => !s.hidden).map(({ id, label, icon }) => ({ id, label, icon })));
  }, [builtins, appSections, copy, setMenuSections]);

  // A menu may outlive its dialog across shell changes.
  useEffect(() => () => setMenuSections([]), [setMenuSections]);

  const resolveSection = useCallback(
    (id: string | null) => (id && knownIds.has(id) ? id : null),
    [knownIds],
  );

  useSettingsUrl({ urlKey, enabled: syncUrl && isAuthenticated, resolveSection });
  useGuestIntentRedirect(urlKey ?? 'settings', syncUrl !== false);

  const resolvedTitle = title ?? copy.nav.title;

  return (
    <Dialog open={isOpen && isAuthenticated} onOpenChange={(open) => !open && close()}>
      <DialogContent
        // The title says it all; without this Radix asks for a description.
        aria-describedby={undefined}
        // Desktop: large centred card, proportional to the viewport.
        // Mobile: near-fullscreen sheet (small inset) so the phone settings get
        // the whole screen, like Claude. Elevated `bg-card` lifts it off the page.
        className={cn(
          'flex max-w-none flex-col gap-0 overflow-hidden border border-foreground/5 bg-card p-0',
          isMobile
            ? 'h-[calc(100dvh-2rem)] w-[calc(100vw-1.5rem)]'
            // Claude proportions: 1024×800 at most, 1.28:1 at every size (ui-core
            // DialogContent derives the width from the viewport height).
            : '[--aspect-dialog:1.28] [--width-dialog:1024px]',
        )}
      >
        {/* Accessible label — the visible heading is the shell header bar. */}
        <DialogTitle className="sr-only">
          {typeof resolvedTitle === 'string' ? resolvedTitle : 'Settings'}
        </DialogTitle>

        <Suspense fallback={<div className="flex flex-1 items-center justify-center"><Preloader /></div>}>
          <SettingsForm
            bare
            title={resolvedTitle}
            sections={appSections}
            groups={groups}
            builtins={builtins}
            generalRows={generalRows}
            initialSection={initialSection}
            searchable={searchable}
            enableDeleteAccount={enableDeleteAccount}
            activeSection={activeSection ?? undefined}
            onSectionChange={setSection}
          />
        </Suspense>
      </DialogContent>
    </Dialog>
  );
};
