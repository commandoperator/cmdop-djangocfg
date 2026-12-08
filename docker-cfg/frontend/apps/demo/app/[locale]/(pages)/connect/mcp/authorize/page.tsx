'use client';

import { notFound } from 'next/navigation';

import { McpConsentPage } from '@djangocfg/widget-mcp';
import { PublicLayout } from '@layouts/PublicLayout';

/**
 * OAuth consent for MCP clients that sign in themselves (django-cfg redirects to `<site>/connect/mcp/authorize`
 * with the signed request in the fragment). Shown only with NEXT_PUBLIC_DEMO_PUBLIC_MCP=true (server:
 * DEMO__PUBLIC_MCP=true).
 */
export default function McpAuthorizePage() {
  if (process.env.NEXT_PUBLIC_DEMO_PUBLIC_MCP !== 'true') notFound();
  return (
    <PublicLayout>
      <section className="mx-auto max-w-xl px-4 py-12 sm:px-6">
        <McpConsentPage />
      </section>
    </PublicLayout>
  );
}
