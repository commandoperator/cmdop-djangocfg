"use client"

import { Toaster as Sonner } from 'sonner';
import { useAppT } from '@djangocfg/i18n';
import { useResolvedTheme } from '../../../hooks';

type ToasterProps = React.ComponentProps<typeof Sonner>

const Toaster = ({ toastOptions, ...props }: ToasterProps) => {
  const theme = useResolvedTheme()
  const t = useAppT()

  return (
    <Sonner
      theme={theme as ToasterProps["theme"]}
      className="toaster group"
      // Keep toasts clear of the notch / home indicator (tokens are 0 without viewport-fit=cover) and of the install bar.
      offset={{ top: 'max(24px, var(--safe-top, 0px))', bottom: 'max(24px, var(--safe-bottom, 0px), calc(var(--pwa-install-h, 0px) + 12px))', left: 'max(24px, var(--safe-left, 0px))', right: 'max(24px, var(--safe-right, 0px))' }}
      mobileOffset={{ top: 'max(16px, var(--safe-top, 0px))', bottom: 'max(16px, var(--safe-bottom, 0px), calc(var(--pwa-install-h, 0px) + 12px))', left: 'max(16px, var(--safe-left, 0px))', right: 'max(16px, var(--safe-right, 0px))' }}
      richColors
      containerAriaLabel={t("ui.notifications.region")}
      toastOptions={{
        closeButtonAriaLabel: t("ui.notifications.dismiss"),
        ...(toastOptions ?? {
          classNames: {
            toast:
              "group toast group-[.toaster]:bg-background group-[.toaster]:text-foreground group-[.toaster]:border-border group-[.toaster]:shadow-lg",
            description: "group-[.toast]:text-muted-foreground",
            actionButton:
              "group-[.toast]:bg-primary group-[.toast]:text-primary-foreground",
            cancelButton:
              "group-[.toast]:bg-muted group-[.toast]:text-muted-foreground",
          },
        }),
      }}
      {...props}
    />
  )
}

export { Toaster }
