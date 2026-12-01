'use client';

import { useEffect, useState } from 'react';

/**
 * The section being read: the last one whose top has reached the reading line (`offset` px below the viewport top),
 * or the first section before any has. `tops` are in document order.
 */
export function activeSection(tops: readonly { id: string; top: number }[], offset = 0): string | null {
  let current = tops[0]?.id ?? null;
  for (const s of tops) if (s.top - offset <= 1) current = s.id;
  return current;
}

/**
 * useScrollSpy — which of the page's sections is in view, for an in-page tab bar or a table of contents whose
 * links are `#id` anchors (every section stays in the HTML, unlike `Tabs`, so it suits indexed pages).
 *
 * `ids` in document order; a missing element is skipped. `offset`: the height covered by sticky bars above the
 * sections (header plus the tab bar), the same value as the sections' `scroll-margin-top`. Passive scroll and
 * resize listeners, one measurement per frame. Before hydration it returns the first id.
 *
 * @example
 * const active = useScrollSpy(['overview', 'specs', 'history'], { offset: 120 });
 */
export function useScrollSpy(ids: readonly string[], { offset = 0 }: { offset?: number } = {}): string | null {
  const key = ids.join('|');
  const [active, setActive] = useState<string | null>(ids[0] ?? null);
  useEffect(() => {
    const els = key.split('|').map((id) => document.getElementById(id)).filter((e): e is HTMLElement => e != null);
    if (els.length === 0) return;
    let frame = 0;
    const measure = () => {
      frame = 0;
      setActive(activeSection(els.map((el) => ({ id: el.id, top: el.getBoundingClientRect().top })), offset));
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(measure); };
    measure();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule, { passive: true });
    return () => {
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
    };
  }, [key, offset]);
  return active;
}
