import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

/** One mounted tree for a test in jsdom. Not published, like the stories beside it. */
export function mount() {
  const box = document.createElement('div');
  document.body.append(box);
  const root: Root = createRoot(box);
  return {
    box,
    render: (node: ReactNode) => act(async () => root.render(node)),
    /** The first button; or the one whose name or words these are. */
    press: (name?: string) =>
      act(async () => {
        const all = [...box.querySelectorAll('button')];
        const found = name ? all.find((one) => (one.getAttribute('aria-label') ?? one.textContent) === name) : all[0];
        if (!found) throw new Error(`no button "${name}"`);
        found.click();
      }),
    unmount: () => {
      act(() => root.unmount());
      box.remove();
    },
  };
}

/** A clipboard that takes every text, or none; `copied` is what it took. */
export function clipboard(works = true): string[] {
  const copied: string[] = [];
  const writeText = async (text: string) => {
    if (!works) throw new Error('denied');
    copied.push(text);
  };
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
  document.execCommand = () => false;
  return copied;
}
