'use client';

import { useEffect, useState } from 'react';

/** RFC 9728 metadata of an MCP endpoint: `<origin>/.well-known/oauth-protected-resource<path>`. Public, CORS `*`. */
export function resourceMetadataUrl(mcpUrl: string): string | null {
  try {
    const url = new URL(mcpUrl);
    return `${url.origin}/.well-known/oauth-protected-resource${url.pathname}`;
  } catch {
    return null;
  }
}

/** `resource_name` (the project's name, set by django-cfg) as one plain line, or null. */
export function readResourceName(body: unknown): string | null {
  const name = (body as { resource_name?: unknown } | null)?.resource_name;
  if (typeof name !== 'string') return null;
  const line = name.replace(/\s+/g, ' ').trim().slice(0, 80);
  return line || null;
}

const names = new Map<string, Promise<string | null>>();

/** One request per endpoint per page; a failure is remembered as "no name". */
export function fetchServerName(mcpUrl: string): Promise<string | null> {
  const url = resourceMetadataUrl(mcpUrl);
  if (!url) return Promise.resolve(null);
  let pending = names.get(url);
  if (!pending) {
    pending = fetch(url, { credentials: 'omit', headers: { Accept: 'application/json' } })
      .then((response) => (response.ok ? response.json() : null))
      .then(readResourceName)
      .catch(() => null);
    names.set(url, pending);
  }
  return pending;
}

/** The project's name from its MCP server (django-cfg's `project_name`); null until known, or when `skip`. */
export function useServerName(mcpUrl: string, skip: boolean): string | null {
  const [name, setName] = useState<string | null>(null);
  useEffect(() => {
    if (skip) return;
    let live = true;
    void fetchServerName(mcpUrl).then((next) => {
      if (live) setName(next);
    });
    return () => {
      live = false;
    };
  }, [mcpUrl, skip]);
  return skip ? null : name;
}
