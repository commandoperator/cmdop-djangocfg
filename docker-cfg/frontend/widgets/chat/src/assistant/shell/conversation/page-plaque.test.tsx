// @vitest-environment jsdom
import { act, Suspense, use } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';

import type { ChatAdapter } from '../../../chat/core';
import { attachPageShare } from '../../../chat/core';
import { createPageShare } from '../../session/stream/page';
import { PagePlaque } from './page-plaque';

let root: Root | undefined;
beforeAll(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  // jsdom has no layout: what Suspense hides carries `display: none` on it or above it.
  Element.prototype.checkVisibility = function visible(this: Element) {
    for (let el: Element | null = this; el; el = el.parentElement) if ((el as HTMLElement).style.display === 'none') return false;
    return true;
  };
});
afterEach(async () => act(async () => root?.unmount()));

it('comes back when Suspense shows the page again', async () => {
  const share = createPageShare({ option: () => true, sitePages: () => undefined, context: () => undefined as never, refused: () => false, subscribe: () => () => undefined });
  const adapter = attachPageShare({} as ChatAdapter, share);
  let release = () => undefined as void;
  function Page({ wait }: { wait: Promise<void> | null }) {
    if (wait) use(wait);
    return <h1>Opel Meriva</h1>;
  }
  const box = document.body.appendChild(document.createElement('div'));
  root = createRoot(box);
  const show = (wait: Promise<void> | null) =>
    act(async () => root!.render(<Suspense fallback="…"><div><Page wait={wait} /></div><PagePlaque adapter={adapter} /></Suspense>));
  const chip = () => box.querySelector('.assistant-page-chip')?.textContent ?? '';

  await show(null);
  expect(chip()).toContain('Opel Meriva');
  await show(new Promise<void>((done) => { release = done; }));
  await act(async () => { document.head.append(document.createElement('meta')); await new Promise((done) => setTimeout(done, 20)); }); // it is read while hidden
  await act(async () => release());
  expect(chip()).toContain('Opel Meriva');
});
