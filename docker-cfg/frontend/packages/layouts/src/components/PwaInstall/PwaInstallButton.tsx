'use client';

import { Download } from 'lucide-react';
import { forwardRef, useState } from 'react';

import { Button, type ButtonProps } from '@djangocfg/ui-core/components';

import { fill } from './i18n';
import { useOfferFacts } from './PwaInstall';
import { PwaInstallSheet } from './PwaInstallView';
import type { PwaInstallConfig } from './types';
import { useInstallState } from './usePwaInstall';
import { openNativeInstall } from './store';

export interface PwaInstallButtonProps extends ButtonProps {
  name?: PwaInstallConfig['name'];
  messages?: PwaInstallConfig['messages'];
}

/**
 * "Install <name>" for a menu, a settings page or Help. Renders nothing where an install is not possible or already
 * done; no waiting and no silent period, because the person asked. Works with and without `BaseApp pwaInstall`.
 */
export const PwaInstallButton = forwardRef<HTMLButtonElement, PwaInstallButtonProps>(function PwaInstallButton(
  { name, messages, children, onClick, ...props },
  ref,
) {
  const { route } = useInstallState(true);
  const facts = useOfferFacts({ name, messages });
  const [open, setOpen] = useState(false);
  if (route === 'none') return null;

  return (
    <>
      <Button
        ref={ref}
        type="button"
        variant="outline"
        {...props}
        onClick={(event) => {
          onClick?.(event);
          if (event.defaultPrevented) return;
          if (route === 'native') void openNativeInstall();
          else setOpen(true);
        }}
      >
        {children ?? (
          <>
            <Download aria-hidden />
            {fill(facts.copy.title, { name: facts.name })}
          </>
        )}
      </Button>
      <PwaInstallSheet {...facts} route={route} open={open} onOpenChange={setOpen} />
    </>
  );
});
