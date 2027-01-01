'use client';

import { useMemo, useRef } from 'react';
import { useT } from '@djangocfg/i18n';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '../../../components/overlay/alert-dialog';
import { I18N_KEYS } from '../constants';
import type { DialogOptions } from '../types';

interface AlertDialogUIProps {
  open: boolean;
  options: DialogOptions;
  onClose: () => void;
}

export function AlertDialogUI({ open, options, onClose }: AlertDialogUIProps) {
  const t = useT();
  const actionRef = useRef<HTMLButtonElement>(null);

  // Prepare data before render
  const dialogData = useMemo(() => ({
    title: options.title || t(I18N_KEYS.alertTitle),
    message: options.message,
    confirmText: options.confirmText || t(I18N_KEYS.ok),
    preventClose: options.preventClose ?? false,
  }), [options, t]);

  const handleOpenChange = (isOpen: boolean) => {
    if (!isOpen && !dialogData.preventClose) {
      onClose();
    }
  };

  return (
    <AlertDialog open={open} onOpenChange={handleOpenChange}>
      <AlertDialogContent
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          actionRef.current?.focus({ preventScroll: true });
        }}
      >
        <AlertDialogHeader>
          <AlertDialogTitle>{dialogData.title}</AlertDialogTitle>
          <AlertDialogDescription>{dialogData.message}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogAction ref={actionRef} onClick={onClose}>
            {dialogData.confirmText}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
