'use client';

import React from 'react';

import type { FenceProps } from './fence';

const Fence = React.lazy(() => import('./fence').then((m) => ({ default: m.Fence })));

/** The only part of `MarkdownProse` that runs in the browser, and only for a text with a code fence in it. */
export function ProseFence(props: FenceProps) {
  const text = <pre translate="no" className="my-2 overflow-x-auto rounded bg-code p-3 font-mono text-xs">{props.code}</pre>;
  return <React.Suspense fallback={text}><Fence {...props} /></React.Suspense>;
}
