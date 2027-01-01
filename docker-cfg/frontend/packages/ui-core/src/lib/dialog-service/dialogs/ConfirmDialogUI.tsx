'use client';

import { useMemo, useRef } from 'react';
import { useT } from '@djangocfg/i18n';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '../../../components/overlay/alert-dialog';
import { buttonVariants } from '../../../components/forms/button';
import { cn } from '../../utils';
import { I18N_KEYS } from '../constants';
import type { DialogOptions } from '../types';

interface ConfirmDialogUIProps {
  open: boolean;
  options: DialogOptions;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialogUI({
  open,
  options,
  onConfirm,
  onCancel,
}: ConfirmDialogUIProps) {
  const t = useT();
  const actionRef = useRef<HTMLButtonElement>(null);

  // Prepare data before render
  const dialogData = useMemo(() => {
    const isDestructive = options.variant === 'destructive';
    return {
      title: options.title || t(I18N_KEYS.confirmTitle),
      message: options.message,
      confirmText: options.confirmText || t(I18N_KEYS.confirm),
      cancelText: options.cancelText || t(I18N_KEYS.cancel),
      preventClose: options.preventClose ?? false,
      isDestructive,
      confirmClassName: cn(isDestructive && buttonVariants({ variant: 'destructive' })),
    };
  }, [options, t]);

  const handleOpenChange = (isOpen: boolean) => {
    if (!isOpen && !dialogData.preventClose) {
      onCancel();
    }
  };

  return (
    <AlertDialog open={open} onOpenChange={handleOpenChange}>
      <AlertDialogContent
        onOpenAutoFocus={(event) => {
          // Radix focuses Cancel by default. Keep that safe choice for destructive actions.
          if (dialogData.isDestructive) return;
          event.preventDefault();
          actionRef.current?.focus({ preventScroll: true });
        }}
      >
        <AlertDialogHeader>
          <AlertDialogTitle>{dialogData.title}</AlertDialogTitle>
          <AlertDialogDescription>{dialogData.message}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={onCancel}>
            {dialogData.cancelText}
          </AlertDialogCancel>
          <AlertDialogAction
            onClick={onConfirm}
            className={dialogData.confirmClassName}
            ref={actionRef}
          >
            {dialogData.confirmText}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
