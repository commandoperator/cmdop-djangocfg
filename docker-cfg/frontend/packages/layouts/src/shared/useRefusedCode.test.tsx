// @vitest-environment jsdom
import React, { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it } from 'vitest';

import { useRefusedCode } from './useRefusedCode';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function Form({ checking, error }: { checking: boolean; error: string | null }) {
  const [code, setCode] = useState('123456');
  const ref = useRefusedCode({ checking, error, clear: () => setCode('') });
  return (
    <div ref={ref}>
      <input value={code} onChange={(e) => setCode(e.target.value)} disabled={checking} />
      {error && <p role="alert">{error}</p>}
      <button type="button">other</button>
    </div>
  );
}

let host: HTMLDivElement;
let root: Root;
const show = (checking: boolean, error: string | null) => act(() => root.render(<Form checking={checking} error={error} />));
const input = () => host.querySelector('input')!;

beforeEach(() => {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

it('empties the field, brings the caret back and leaves the message', () => {
  show(false, null);
  show(true, null);
  show(false, 'Invalid verification code');
  expect(input().value).toBe('');
  expect(document.activeElement).toBe(input());
  expect(host.textContent).toContain('Invalid verification code');
});

it('does it again when the next code is refused with the same words', () => {
  show(true, null);
  show(false, 'Wrong');
  host.querySelector('button')!.focus();
  show(true, 'Wrong');
  show(false, 'Wrong');
  expect(document.activeElement).toBe(input());
});

it('sees a refusal that came too fast to render the check', () => {
  show(false, null);
  show(false, 'Wrong');
  expect(input().value).toBe('');
  expect(document.activeElement).toBe(input());
});

it('leaves an accepted code alone, and what is typed under a message that stays', () => {
  show(true, null);
  show(false, null);
  expect(input().value).toBe('123456');
  show(false, 'Wrong');
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input(), '98');
    input().dispatchEvent(new Event('input', { bubbles: true }));
  });
  show(false, 'Wrong');
  expect(input().value).toBe('98');
});
