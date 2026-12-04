// @vitest-environment jsdom
import { StrictMode, act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useLayer } from './use-layer';

let host: HTMLElement;
let page: HTMLElement;
let root: Root;

function Layer({ onBack }: { onBack: () => void }) {
  useLayer(true, onBack, { appRoot: page });
  return null;
}
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  host = document.createElement('div');
  page = document.createElement('main');
  document.body.append(host, page);
  root = createRoot(host);
  history.replaceState({ route: 'initial' }, '', '/origin/');
});
afterEach(async () => {
  await act(async () => root.unmount());
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it('a controlled unmount cannot traverse while the next route is loading', async () => {
  vi.useFakeTimers();
  const go = vi.spyOn(history, 'go').mockImplementation(() => {});
  const back = vi.spyOn(history, 'back').mockImplementation(() => {});
  const onBack = vi.fn();
  await act(async () => root.render(createElement(StrictMode, {}, createElement(Layer, { onBack }))));
  expect(page.hasAttribute('inert')).toBe(true);
  await act(async () => root.render(null));

  expect(page.hasAttribute('inert')).toBe(false);
  // The next link can start its asynchronous router work immediately. It has
  // not written its destination yet; the outgoing URL still looks like ours.
  vi.advanceTimersByTime(500);
  expect(go).not.toHaveBeenCalled();
  expect(back).not.toHaveBeenCalled();
  history.pushState({ route: 'destination' }, '', '/next/');
  expect(location.pathname).toBe('/next/');
  expect(onBack).not.toHaveBeenCalled();
});

it('a refused browser-history write never prevents an ordinary close from unlocking the page', async () => {
  vi.spyOn(history, 'pushState').mockImplementation(() => { throw new DOMException('History unavailable', 'SecurityError'); });
  await act(async () => root.render(createElement(Layer, { onBack: vi.fn() })));
  expect(page.hasAttribute('inert')).toBe(true);
  await act(async () => root.render(null));
  expect(page.hasAttribute('inert')).toBe(false);
  expect(history.state.route).toBe('initial');
});
