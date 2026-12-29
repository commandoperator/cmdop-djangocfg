'use client';

import { useEffect } from 'react';

import { AWAKE, EARLY_PRESS_SCRIPT } from './hold';

/** Keeps a form that is filled in and pressed before React is there. Server-rendered into the HTML; React does not run it again. */
export function EarlyPress() {
  useEffect(() => {
    Object.assign(window, { [AWAKE]: true });
  }, []);
  return <script dangerouslySetInnerHTML={{ __html: EARLY_PRESS_SCRIPT }} suppressHydrationWarning />;
}
