// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';

import { askedSubject, clearAskedSubject, pendingAsk, takePendingAsk } from '../../../chat/core';
import { useAskTarget } from '../../../chat/store/composing/ask-target';
import { usePendingAsk } from '../composer/handoff';
import { AssistantHostProvider } from '../panel/host';
import { AskAssistantButton } from './ask-button';

it('offers early opening only when the button cannot send a message', () => {
  const render = (send?: boolean, prompt = 'When?') => renderToStaticMarkup(<AskAssistantButton prompt={prompt} send={send} />);
  expect(render()).not.toContain('data-early-press');
  expect(render(true)).not.toContain('data-early-press');
  expect(render(false)).toContain('data-early-press="open"');
  expect(render(undefined, '')).toContain('data-early-press="open"');
});

function Draft() {
  const target = useAskTarget();
  const pending = usePendingAsk(target);
  return <output>{pending?.text}</output>;
}

it('routes a draft to the nearest host and an explicit question to its own recipient', () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const box = document.createElement('div');
  const root = createRoot(box);
  try {
    act(() => root.render(
      <>
        <AssistantHostProvider name="help">
          <AskAssistantButton prompt="Find a shop" send={false} />
          <AskAssistantButton to="orders" prompt="Track it" subject={{ label: 'Order' }} />
          <Draft />
        </AssistantHostProvider>
        <AssistantHostProvider name="orders"><Draft /></AssistantHostProvider>
      </>,
    ));
    const buttons = box.querySelectorAll('button');
    const drafts = () => Array.from(box.querySelectorAll('output'), (node) => node.textContent);
    act(() => buttons[0]!.click());
    expect(drafts()).toEqual(['Find a shop', '']);
    expect(pendingAsk('help')?.send).toBe(false);
    act(() => buttons[1]!.click());
    expect(drafts()).toEqual(['Find a shop', 'Track it']);
    expect(pendingAsk('orders')?.send).toBe(true);
    expect(askedSubject('orders')?.label).toBe('Order');
    expect(askedSubject('help')).toBeNull();
    expect(pendingAsk()).toBeNull();
  } finally {
    act(() => root.unmount());
    for (const name of ['help', 'orders']) {
      takePendingAsk(name);
      clearAskedSubject(name);
    }
    vi.unstubAllGlobals();
  }
});
