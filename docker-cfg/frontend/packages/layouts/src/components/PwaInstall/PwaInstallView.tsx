'use client';

import { Download, ExternalLink, Share, SquarePlus, X } from 'lucide-react';
import { useEffect, useId, useRef, type ReactNode } from 'react';

import { Button, Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@djangocfg/ui-core/components';
import { cn } from '@djangocfg/ui-core/lib';

import type { InstallRoute } from './decide';
import { fill, type PwaInstallCopy } from './i18n';

/** Height of the bar at the bottom edge, `0px` without one: fixed elements of the page add it to stay above. */
export const HEIGHT_VAR = '--pwa-install-h';

type OfferRoute = Exclude<InstallRoute, 'none'>;

interface Common {
  route: OfferRoute;
  copy: PwaInstallCopy;
  /** Already resolved; goes into `{{name}}`. */
  name: string;
  icon?: string;
}

function AppIcon({ src, className }: { src?: string; className?: string }) {
  if (src) return <img src={src} alt="" className={cn('shrink-0 rounded-lg object-cover', className)} />;
  return (
    <span aria-hidden className={cn('flex shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground', className)}>
      <Download className="size-5" />
    </span>
  );
}

const titleOf = (route: OfferRoute, copy: PwaInstallCopy, name: string): string =>
  route === 'native'
    ? fill(copy.title, { name })
    : route === 'ios-steps'
      ? fill(copy.iosTitle, { name })
      : copy.inAppTitle;

/** What to do by hand: the iPhone's three taps, or leaving the browser inside another app. */
export function InstallSteps({ route, copy }: { route: OfferRoute; copy: PwaInstallCopy }) {
  if (route === 'native') return <p className="text-sm text-muted-foreground">{copy.body}</p>;
  if (route !== 'ios-steps') {
    return (
      <p className="flex gap-3 text-sm text-muted-foreground">
        <ExternalLink aria-hidden className="mt-0.5 size-4 shrink-0" />
        {route === 'open-in-safari' ? copy.inAppSafari : copy.inAppChrome}
      </p>
    );
  }
  const steps: { icon: ReactNode; text: string; hint?: string }[] = [
    { icon: <Share className="size-4" />, text: copy.iosShare, hint: copy.iosShareHint },
    { icon: <SquarePlus className="size-4" />, text: copy.iosAdd },
    { icon: <Download className="size-4" />, text: copy.iosConfirm },
  ];
  return (
    <ol className="flex flex-col gap-3">
      {steps.map(({ icon, text, hint }) => (
        <li key={text} className="flex items-start gap-3 text-sm">
          <span aria-hidden className="flex size-7 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
            {icon}
          </span>
          <span className="pt-1">
            {text}
            {hint && <span className="block text-muted-foreground">{hint}</span>}
          </span>
        </li>
      ))}
    </ol>
  );
}

export interface PwaInstallViewProps extends Common {
  variant: 'bar' | 'card';
  allowNever?: boolean;
  offsetBottom?: string;
  /** The main button: installs, or opens the steps from the bar. */
  onAct: () => void;
  onDismiss: () => void;
  onNever: () => void;
  className?: string;
}

/**
 * The offer itself. Not modal: the page stays usable, the focus stays where it was, Escape inside it closes it.
 * `bar` sticks to the bottom edge; `card` floats in the start corner, away from the assistant's button and the language card.
 */
export function PwaInstallView(props: PwaInstallViewProps) {
  const { route, copy, name, icon, variant, allowNever = true, offsetBottom = '0px', onAct, onDismiss, onNever, className } = props;
  const titleId = useId();
  const ref = useRef<HTMLElement>(null);
  const title = titleOf(route, copy, name);

  useEffect(() => {
    const element = ref.current;
    if (variant !== 'bar' || !element) return;
    const root = document.documentElement;
    const publish = () => root.style.setProperty(HEIGHT_VAR, `calc(${element.offsetHeight}px + ${offsetBottom})`);
    publish();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(publish);
    observer?.observe(element);
    return () => {
      observer?.disconnect();
      root.style.removeProperty(HEIGHT_VAR);
    };
  }, [variant, offsetBottom]);

  const shared = {
    ref,
    role: 'region',
    'aria-labelledby': titleId,
    'data-pwa-install': variant,
    onKeyDown: (event: React.KeyboardEvent) => {
      if (event.key === 'Escape') onDismiss();
    },
  } as const;
  const enter = 'animate-in fade-in-0 slide-in-from-bottom-4 duration-300 motion-reduce:animate-none';

  if (variant === 'bar') {
    return (
      <section
        {...shared}
        style={{
          bottom: offsetBottom,
          paddingBottom: offsetBottom === '0px' ? 'max(0.625rem, var(--safe-bottom, 0px))' : '0.625rem',
          paddingInlineStart: 'max(0.75rem, var(--safe-left, 0px))',
          paddingInlineEnd: 'max(0.25rem, var(--safe-right, 0px))',
        }}
        className={cn(
          'fixed inset-x-0 z-40 flex items-center gap-3 border-t border-border bg-popover pt-2.5 text-popover-foreground shadow-[0_-4px_16px_rgb(0_0_0/0.08)]',
          enter,
          className,
        )}
      >
        <AppIcon src={icon} className="size-10" />
        <div className="min-w-0 flex-1">
          <h2 id={titleId} className="line-clamp-2 text-sm font-semibold leading-snug">
            {title}
          </h2>
          {route === 'native' && <p className="line-clamp-2 text-xs leading-snug text-muted-foreground">{copy.body}</p>}
        </div>
        <Button size="sm" onClick={onAct} className="shrink-0">
          {route === 'native' ? copy.install : copy.howTo}
        </Button>
        <Button variant="ghost" size="icon" aria-label={copy.close} onClick={onDismiss} className="shrink-0">
          <X aria-hidden />
        </Button>
      </section>
    );
  }

  return (
    <section
      {...shared}
      style={{ bottom: `calc(max(1rem, var(--safe-bottom, 0px)) + ${offsetBottom})` }}
      className={cn(
        'fixed inset-x-4 z-40 flex max-w-sm flex-col gap-3 rounded-xl border border-border bg-popover p-4 text-popover-foreground shadow-lg sm:inset-x-auto sm:start-4 sm:w-96',
        enter,
        className,
      )}
    >
      <div className="flex items-start gap-3">
        <AppIcon src={icon} className="size-10" />
        <h2 id={titleId} className="min-w-0 flex-1 self-center break-words text-sm font-semibold leading-snug">
          {title}
        </h2>
        <Button variant="ghost" size="icon" aria-label={copy.close} onClick={onDismiss} className="-me-1 -mt-1 shrink-0">
          <X aria-hidden />
        </Button>
      </div>
      <InstallSteps route={route} copy={copy} />
      <div className="flex flex-wrap items-center justify-end gap-2">
        {allowNever && (
          <Button variant="ghost" size="sm" onClick={onNever} className="me-auto text-muted-foreground">
            {copy.never}
          </Button>
        )}
        <Button variant={route === 'native' ? 'ghost' : 'secondary'} size="sm" onClick={onDismiss}>
          {copy.notNow}
        </Button>
        {route === 'native' && (
          <Button size="sm" onClick={onAct}>
            {copy.install}
          </Button>
        )}
      </div>
    </section>
  );
}

export interface PwaInstallSheetProps extends Common {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onNever?: () => void;
}

/** The steps in full, opened by a tap on the bar or on `PwaInstallButton`; never by itself. */
export function PwaInstallSheet({ route, copy, name, open, onOpenChange, onNever }: PwaInstallSheetProps) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="mx-auto max-w-lg rounded-t-xl">
        <SheetHeader className="text-start">
          <SheetTitle className="pe-8">{titleOf(route, copy, name)}</SheetTitle>
          <SheetDescription className={route === 'ios-steps' ? undefined : 'sr-only'}>{copy.body}</SheetDescription>
        </SheetHeader>
        <div className="py-5">
          <InstallSteps route={route} copy={copy} />
        </div>
        {onNever && (
          <Button variant="ghost" size="sm" onClick={onNever} className="text-muted-foreground">
            {copy.never}
          </Button>
        )}
      </SheetContent>
    </Sheet>
  );
}
