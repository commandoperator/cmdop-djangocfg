// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createWords } from '@djangocfg/i18n/copy';
import React, { act } from 'react';
import { createRoot, hydrateRoot, type Root } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterEach, expect, it, vi } from 'vitest';

import { SHELL_DICTIONARIES } from './words';
import { shellWords as inBrowser } from './words.browser';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | undefined;
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  document.body.innerHTML = '';
  document.documentElement.lang = '';
});

type Kit = ReturnType<typeof createWords<typeof SHELL_DICTIONARIES.en>>;
const onServer = () => createWords({ id: 'shell', all: SHELL_DICTIONARIES });
const Page = ({ kit, locale }: { kit: Kit; locale: string }) => {
  const Text = () => <p>{kit.useCopy(locale).noSection}</p>;
  return <><kit.Words locale={locale} /><Text /></>;
};
const text = (host: Element) => host.querySelector('p')?.textContent;
const page = () => document.body.appendChild(document.createElement('div'));

it('wakes up with the words that the page came with, without a file and without English', async () => {
  const host = page();
  host.innerHTML = renderToString(<Page kit={onServer()} locale="ru" />);
  const files = { ...inBrowser.files, ru: vi.fn(inBrowser.files.ru) };
  const seen: (string | null | undefined)[] = [];
  const watch = new MutationObserver(() => seen.push(text(host)));
  watch.observe(host, { subtree: true, childList: true, characterData: true });
  const onRecoverableError = vi.fn();
  const kit = createWords({ ...inBrowser, files });
  await act(async () => {
    root = hydrateRoot(host, <Page kit={kit} locale="ru" />, { onRecoverableError });
  });
  expect(text(host)).toBe(SHELL_DICTIONARIES.ru.noSection);
  expect(onRecoverableError).not.toHaveBeenCalled();
  expect(files.ru).not.toHaveBeenCalled();
  expect(seen).toEqual([]);
  watch.disconnect();
});

it('keeps the server\'s text until the file is here, when nobody put the words into the page', async () => {
  const kitOnServer = onServer();
  const Bare = ({ kit }: { kit: Kit }) => <p>{kit.useCopy('ru').noSection}</p>;
  const host = page();
  host.innerHTML = renderToString(<Bare kit={kitOnServer} />);
  const drawn: (string | null | undefined)[] = [];
  const watch = new MutationObserver(() => drawn.push(text(host)));
  watch.observe(host, { subtree: true, childList: true, characterData: true });
  let come = () => {};
  const ru = () => new Promise<typeof SHELL_DICTIONARIES.en>((resolve) => { come = () => resolve(SHELL_DICTIONARIES.ru); });
  const onRecoverableError = vi.fn();
  await act(async () => {
    root = hydrateRoot(host, <Bare kit={createWords({ ...inBrowser, files: { ...inBrowser.files, ru } })} />, { onRecoverableError });
  });
  expect(text(host)).toBe(SHELL_DICTIONARIES.ru.noSection);
  await act(async () => come());
  expect(text(host)).toBe(SHELL_DICTIONARIES.ru.noSection);
  expect(onRecoverableError).not.toHaveBeenCalled();
  expect(drawn).toEqual([]);
  watch.disconnect();
});

it('has the words on their way before a late part is drawn', () => {
  document.documentElement.lang = 'ko';
  const ko = vi.fn(inBrowser.files.ko);
  createWords({ ...inBrowser, files: { ...inBrowser.files, ko } });
  expect(ko).toHaveBeenCalledTimes(1);
});

it.each(['he', 'zz', ''])('reads English in a language without words of its own (%j), on the server and in the browser', async (locale) => {
  const html = renderToString(<Page kit={onServer()} locale={locale} />);
  expect(html).not.toContain('<script');
  const host = page();
  host.innerHTML = html;
  const onRecoverableError = vi.fn();
  await act(async () => {
    root = hydrateRoot(host, <Page kit={createWords(inBrowser)} locale={locale} />, { onRecoverableError });
  });
  expect(text(host)).toBe(SHELL_DICTIONARIES.en.noSection);
  expect(onRecoverableError).not.toHaveBeenCalled();
});

it('puts no script into an English page', () => {
  expect(renderToString(<Page kit={onServer()} locale="en" />)).not.toContain('<script');
});

it('cannot be ended early by a word', () => {
  const kit = createWords({ id: 'x', all: { ...SHELL_DICTIONARIES, ru: { ...SHELL_DICTIONARIES.ru, noSection: '</script><b>' } } });
  expect(renderToString(<kit.Words locale="ru" />)).not.toContain('</script><b>');
});

it('loads a language that did not come with the page, once, and ready() waits for it', async () => {
  const ko = vi.fn(inBrowser.files.ko);
  const kit = createWords({ ...inBrowser, files: { ...inBrowser.files, ko } });
  const host = page();
  await act(async () => {
    root = createRoot(host);
    root.render(<Page kit={kit} locale="ko" />);
  });
  await vi.waitFor(() => expect(text(host)).toBe(SHELL_DICTIONARIES.ko.noSection));
  document.documentElement.lang = 'ko';
  await kit.ready();
  expect(ko).toHaveBeenCalledTimes(1);
});

it('stays readable when the file cannot come', async () => {
  const kit = createWords({ ...inBrowser, files: { ...inBrowser.files, de: () => Promise.reject(new Error('gone')) } });
  await kit.ready('de');
  expect(renderToString(<Page kit={kit} locale="de" />)).toContain(SHELL_DICTIONARIES.en.noSection);
});

it('the browser takes each language from its own file', async () => {
  for (const [locale, load] of Object.entries(inBrowser.files)) {
    expect(await load(), locale).toBe(SHELL_DICTIONARIES[locale as keyof typeof SHELL_DICTIONARIES]);
  }
  expect(readFileSync(join(import.meta.dirname, 'words.browser.ts'), 'utf8').match(/^import \{ .* \} from '\.\/locales/gm)).toHaveLength(1);
});
