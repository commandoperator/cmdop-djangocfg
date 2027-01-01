'use client';

import { Fragment, useEffect, useRef, type ReactNode } from 'react';
import { useLayoutEffect } from '../../hooks/dom/useLayoutEffect';
import { AlertDialogUI, ConfirmDialogUI, PromptDialogUI } from './dialogs';
import { initDialogAPI, useDialogStore } from './store';

interface DialogProviderProps {
  children: ReactNode;
}

/**
 * DialogProvider - Reads from zustand dialog store and renders appropriate dialogs
 *
 * Must be mounted once at the app root (e.g., in BaseApp).
 * Handles dialog queue to show one dialog at a time.
 */
export function DialogProvider({ children }: DialogProviderProps) {
  const current = useDialogStore((s) => s.current);
  const resolve = useDialogStore((s) => s.resolve);

  // A queued dialog has no trigger of its own. Remember the original opener
  // across keyed remounts, without taking focus back from another control.
  const busy = current !== null;
  const opener = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const active = document.activeElement;
    if (busy) {
      opener.current = active instanceof HTMLElement && active !== document.body ? active : null;
      return;
    }
    const target = opener.current;
    opener.current = null;
    if (target?.isConnected && active === document.body) target.focus({ preventScroll: true });
  }, [busy]);

  // Initialize global window.dialog API on mount
  useEffect(() => {
    initDialogAPI();
  }, []);

  // Radix can call both onClick and onOpenChange for the same button.
  const handleClose = (result: boolean | string | null) => {
    if (current) resolve(result, current.id);
  };

  // Render current dialog
  const renderDialog = () => {
    if (!current) return null;

    switch (current.type) {
      case 'alert':
        return (
          <AlertDialogUI
            open={true}
            options={current.options}
            onClose={() => handleClose(true)}
          />
        );
      case 'confirm':
        return (
          <ConfirmDialogUI
            open={true}
            options={current.options}
            onConfirm={() => handleClose(true)}
            onCancel={() => handleClose(false)}
          />
        );
      case 'prompt':
        return (
          <PromptDialogUI
            open={true}
            options={current.options}
            onConfirm={(value) => handleClose(value)}
            onCancel={() => handleClose(null)}
          />
        );
      default:
        return null;
    }
  };

  return (
    <>
      {children}
      <Fragment key={current?.id}>{renderDialog()}</Fragment>
    </>
  );
}
