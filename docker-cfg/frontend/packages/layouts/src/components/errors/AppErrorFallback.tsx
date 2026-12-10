/**
 * AppErrorFallback — localized crash screen for Next/React app layouts.
 *
 * One primary action is a hard "Refresh Page"; a soft reset usually remounts
 * the same broken tree. A host may opt into a native same-origin recovery
 * anchor. No Next Link, router or provider is required for that secondary exit.
 */

'use client';

import { getT } from '@djangocfg/i18n';

export interface AppErrorFallbackProps {
  supportEmail?: string;
  /** Static app-owned root-relative route; never derive from error/request input. */
  recoveryHref?: string;
  /** Optional plain-text label; defaults to the localized Go Home label. */
  recoveryLabel?: string;
}

/** Only simple root-relative paths, never an open redirect or normalized URI. */
function safeRecoveryHref(value: string | undefined): string | undefined {
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//') || value.length > 1024) {
    return undefined;
  }
  // No URL scheme, protocol-relative path, encoded or literal separator trick,
  // fragment/query, backslash, control character or whitespace.
  if (/[\\%?#\s]/u.test(value) || value.includes('//')) {
    return undefined;
  }
  for (const char of value) {
    const point = char.codePointAt(0) ?? 0;
    if (point < 0x20 || (point >= 0x7f && point <= 0x9f)) {
      return undefined;
    }
  }
  if (value.split('/').some((part) => part === '.' || part === '..')) {
    return undefined;
  }
  return value;
}

export function AppErrorFallback({ supportEmail, recoveryHref, recoveryLabel }: AppErrorFallbackProps) {
  const safeHref = safeRecoveryHref(recoveryHref);
  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-4">
      <div className="max-w-md w-full space-y-4 text-center">
        <h1 className="text-2xl font-bold text-foreground">{getT('layouts.errors.somethingWentWrong')}</h1>
        <p className="text-muted-foreground">{getT('layouts.errors.tryRefreshing')}</p>
        {supportEmail && (
          <p className="text-sm text-muted-foreground">
            {getT('layouts.errors.persistsContact', { email: '' })}{' '}
            <a href={'mailto:' + supportEmail} className="text-primary hover:underline">
              {supportEmail}
            </a>
          </p>
        )}
        <div className="flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="rounded-md bg-primary px-4 py-2 text-primary-foreground hover:bg-primary/90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            {getT('layouts.errors.refreshPage')}
          </button>
          {safeHref && (
            <a
              href={safeHref}
              className="rounded-md border border-border px-4 py-2 text-foreground hover:bg-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              {recoveryLabel?.trim() || getT('layouts.errors.goHome')}
            </a>
          )}
        </div>
      </div>
    </div>
  );
}
