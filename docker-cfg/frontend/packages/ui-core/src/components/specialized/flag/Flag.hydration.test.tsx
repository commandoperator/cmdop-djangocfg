// @vitest-environment jsdom
import React, { act } from 'react';
import { hydrateRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

it('the browser keeps the flag of the page while its own copy loads', async () => {
  const { renderToReadableStream } = await import('react-dom/server.browser');
  const server = await import('./Flag');
  const stream = await renderToReadableStream(<server.Flag countryCode="FR" />);
  await stream.allReady;
  const host = document.createElement('div');
  host.innerHTML = await new Response(stream).text();
  expect(host.querySelector('svg')).not.toBeNull();

  vi.resetModules(); // the browser has loaded no flag yet
  let send: (m: { default: string }) => void = () => {};
  vi.doMock('./flag-map', () => ({ FLAG_LOADERS: { FR: () => new Promise((done) => (send = done)) } }));
  const browser = await import('./Flag');
  const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
  const problems: unknown[] = [];
  await act(async () => {
    hydrateRoot(host, <browser.Flag countryCode="FR" />, { onRecoverableError: (e) => problems.push(e) });
  });
  const svg = host.querySelector('svg')!.outerHTML;
  expect(svg).toContain('<path');
  await act(async () => send({ default: svg }));
  expect(host.querySelector('svg')!.outerHTML).toBe(svg);
  expect(problems).toEqual([]);
  expect(errors).not.toHaveBeenCalled();
});
