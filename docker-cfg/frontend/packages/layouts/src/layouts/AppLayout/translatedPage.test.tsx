// @vitest-environment jsdom
import { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { translateSubtree } from 'translation-resilience/simulator';

import { keepTranslatedPageAlive } from './translatedPage';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function Copy() {
  const [copied, setCopied] = useState(false);
  return <button onClick={() => setCopied(true)}>{copied ? <i>done</i> : null}{copied ? null : 'Copy'} link</button>;
}

async function pressTranslated(): Promise<string> {
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  await act(async () => root.render(<Copy />));
  translateSubtree(host);
  await act(async () => host.querySelector('button')!.click());
  return host.textContent ?? '';
}

// One test, in this order: the library stays installed for the rest of the file.
it('a press on a translated button empties the page without it and works with it', async () => {
  const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
  expect(await pressTranslated().catch(() => '')).toBe('');
  quiet.mockRestore();

  document.documentElement.classList.remove('translated-ltr');
  document.body.replaceChildren();
  keepTranslatedPageAlive();
  keepTranslatedPageAlive();
  const own = document.createElement('div');
  expect(() => own.removeChild(document.createElement('i')), 'before a translation our own faults still show').toThrow();
  expect(await pressTranslated()).toContain('done');
});
