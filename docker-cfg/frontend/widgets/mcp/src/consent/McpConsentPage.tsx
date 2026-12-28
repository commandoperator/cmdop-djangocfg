'use client';

import { useEffect, useState } from 'react';

import { useAuth, useCfgRouter } from '@djangocfg/api/auth';
import type { Locale } from '@djangocfg/i18n/copy';

import { useMcpCopy } from '../i18n';
import type { McpServer } from '../install';
import { readConsentRequest } from './consentHash';
import { McpApproval, type McpApprovalProps } from './McpApproval';

export interface McpConsentPageProps extends Pick<McpApprovalProps, 'choice' | 'canAllow' | 'children'> {
  /** The MCP server whose `oauth/approve/` answers; defaults like the rest of the widget. */
  server?: Partial<McpServer>;
  locale?: Locale;
  className?: string;
}

interface Pending {
  request: string;
  /** The address as it arrived, so a guest returns to the same request after signing in. */
  address: string;
}

/**
 * The OAuth consent page. The host mounts it in its own route, outside private layouts:
 *
 *     // app/[locale]/(pages)/connect/mcp/authorize/page.tsx
 *     export default function Page() { return <McpConsentPage />; }
 *
 * django-cfg sends the assistant's user to `<site_url>/connect/mcp/authorize#request=…` by default. The page reads
 * the signed request from the fragment (never sent to a server), sends a guest to sign in and back to the same
 * address, removes the fragment once a signed-in user sees it, and asks Allow / Cancel. Nothing is decided without
 * a press. A project that judges each connection (`oauth_grant_terms`) puts its own fields in as `children`, hands what
 * was chosen over as `choice` and keeps Allow shut with `canAllow={false}` until something is. Inside a frame it shows nothing, so another site cannot overlay it.
 */
export function McpConsentPage({ server, locale, className, choice, canAllow, children }: McpConsentPageProps) {
  const copy = useMcpCopy(locale).consent;
  const { isAuthenticated, isLoading, saveRedirectUrl, routes } = useAuth();
  const router = useCfgRouter();
  /* undefined: not read yet (server render, first paint); null: nothing to answer. */
  const [pending, setPending] = useState<Pending | null | undefined>(undefined);

  useEffect(() => {
    if (window.top !== window.self) return setPending(null);
    const request = readConsentRequest(window.location.hash);
    const { pathname, search, hash } = window.location;
    setPending(request ? { request, address: `${pathname}${search}${hash}` } : null);
  }, []);

  useEffect(() => {
    if (!pending || isLoading) return;
    if (!isAuthenticated) {
      saveRedirectUrl(pending.address);
      router.push(routes.auth);
      return;
    }
    if (window.location.hash) {
      const { pathname, search } = window.location;
      window.history.replaceState(window.history.state, '', `${pathname}${search}`);
    }
  }, [pending, isLoading, isAuthenticated, saveRedirectUrl, router, routes.auth]);

  const wrap = ['mx-auto flex w-full max-w-md flex-col gap-4 px-4 py-12', className].filter(Boolean).join(' ');
  if (pending === undefined || isLoading || (pending && !isAuthenticated)) return <main className={wrap} aria-busy="true" />;
  return (
    <main className={wrap}>
      {pending ? (
        <McpApproval key={pending.request} request={pending.request} server={server} choice={choice} canAllow={canAllow}>
          {children}
        </McpApproval>
      ) : (
        <p role="alert" className="rounded-lg border border-border bg-muted/40 px-3 py-2 text-sm text-foreground">
          {copy.expired}
        </p>
      )}
    </main>
  );
}
