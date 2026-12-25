// @vitest-environment jsdom
import { act, createElement } from 'react';
import { hydrateRoot, createRoot, type Root } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@djangocfg/api/auth', () => ({
  useAuth: () => ({ isAuthenticated: true, status: 'ready', saveRedirectUrl: () => undefined, routes: { auth: '/auth' } }),
  useCfgRouter: () => ({ push: () => undefined }),
}));

import { AssistantFrame } from './assistant-frame';
import { AssistantHostProvider } from './host';
import { createAssistantUi, type UiOptions } from './panel-state';

(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

const OPEN = 'cfg.chat.assistant.open';
const WIDTH = 'cfg.chat.assistant.width';
let container: HTMLDivElement;
let root: Root | undefined;

function screen(width: number) {
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: width });
  window.matchMedia = ((query: string) => ({
    matches: query.includes('max-width') ? width <= Number(/max-width: ([\d.]+)/.exec(query)?.[1]) : width >= Number(/min-width: ([\d.]+)/.exec(query)?.[1] ?? Infinity),
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  })) as unknown as typeof window.matchMedia;
}

/** A page load: a new module-level store reading what the browser kept. */
function load(options?: UiOptions, canOpen?: () => boolean) {
  const ui = createAssistantUi(options);
  ui.useUi.getState().restore(canOpen);
  return ui;
}
const state = (ui: ReturnType<typeof createAssistantUi>) => ui.useUi.getState();

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  screen(1440);
  container = document.createElement('div');
  document.body.appendChild(container);
});
afterEach(() => {
  act(() => root?.unmount());
  root = undefined;
  container.remove();
  vi.restoreAllMocks();
});

describe('createAssistantUi remembers without a word from the host', () => {
  it('the site hears that a person opened it, not that it came back by itself', () => {
    const heard: string[] = [];
    const page = window as Window & { analytics?: unknown };
    page.analytics = { event: (name: string) => heard.push(name) };
    try {
      const ui = load();
      ui.open();
      ui.open();
      load();
      expect(heard).toEqual(['assistant_opened']);
      ui.close();
      ui.open();
      expect(heard).toHaveLength(2);
    } finally {
      delete page.analytics;
    }
  });

  it('stays open and keeps its width through a reload; a close is remembered too', () => {
    const first = load();
    expect(state(first).open).toBe(false);
    first.open();
    state(first).setWidth(480);
    const second = load();
    expect(state(second)).toMatchObject({ open: true, width: 480 });
    second.close();
    expect(state(load()).open).toBe(false);
  });

  it('starts closed in a new tab, at the width chosen before', () => {
    const ui = load();
    ui.open();
    state(ui).setWidth(480);
    expect([sessionStorage.getItem(OPEN), localStorage.getItem(OPEN), localStorage.getItem(WIDTH)]).toEqual(['1', null, '480']);
    sessionStorage.clear(); // what a new tab has
    expect(state(load())).toMatchObject({ open: false, width: 480 });
  });

  it.each([[1280, true], [1024, true], [768, true], [767, false], [390, false]])('in a window of %i px "open" comes back: %s', (width, open) => {
    load().open();
    screen(width);
    expect(state(load()).open).toBe(open);
  });

  it('defaultOpen waits for a column, and a choice beats it', () => {
    expect(state(load({ defaultOpen: true })).open).toBe(true);
    screen(1024);
    expect(state(load({ defaultOpen: true })).open).toBe(false);
    expect(state(load({ defaultOpen: true, restoreFrom: 1000 })).open).toBe(true);
    screen(1440);
    load({ defaultOpen: true }).close();
    expect(state(load({ defaultOpen: true })).open).toBe(false);
  });

  it('a host rule (restoreFrom, canOpen) still decides', () => {
    load().open();
    screen(1024);
    expect(state(load({ restoreFrom: 1280 })).open).toBe(false);
    expect(state(load({}, () => false)).open).toBe(false);
  });

  it('two assistants of one origin do not share a state', () => {
    load({ name: 'help' }).open();
    expect(state(load()).open).toBe(false);
    expect(state(load({ name: 'help' })).open).toBe(true);
  });

  it("a host's own storage is used alone; false remembers nothing", () => {
    const kept = new Map<string, string>();
    const storage = { read: (field: string) => kept.get(field) ?? null, write: (field: string, value: string) => void kept.set(field, value) };
    load({ storage }).open();
    expect([kept.get('open'), sessionStorage.length]).toEqual(['1', 0]);
    expect(state(load({ storage })).open).toBe(true);
    load({ storage: false }).open();
    expect([sessionStorage.length, state(load({ storage: false })).open]).toEqual([0, false]);
  });

  it('works with the browser storage blocked', () => {
    const blocked = () => {
      throw new DOMException('denied', 'SecurityError');
    };
    vi.spyOn(window, 'sessionStorage', 'get').mockImplementation(blocked);
    vi.spyOn(window, 'localStorage', 'get').mockImplementation(blocked);
    const ui = load({ name: 'blocked' });
    ui.open();
    state(ui).setWidth(500);
    expect(state(ui)).toMatchObject({ open: true, width: 500 });
  });

  it('ignores a spoiled width', () => {
    localStorage.setItem(WIDTH, 'wide');
    expect(state(load()).width).toBe(400);
    localStorage.setItem(WIDTH, '9000');
    expect(state(load()).width).toBe(560);
  });
});

function shell(ui: ReturnType<typeof createAssistantUi>, tablet?: 'sheet') {
  return function Shell() {
    const { open, width, setWidth, setOpen } = ui.useUi();
    ui.useRestore();
    return (
      <AssistantHostProvider>
        <AssistantFrame docked={open} width={width} {...ui.limits} onWidthChange={setWidth} onClose={ui.close} onOpenChange={setOpen} labels={{ title: 'Helper' }} tablet={tablet} content={<p>the chat</p>}>
          <p>the page</p>
        </AssistantFrame>
      </AssistantHostProvider>
    );
  };
}
const frame = () => container.querySelector<HTMLElement>('.assistant-frame')!;

describe('the restored panel', () => {
  it('hydrates without a mismatch, then stands there without the opening animation', async () => {
    sessionStorage.setItem(OPEN, '1');
    const Shell = shell(createAssistantUi());
    const html = renderToString(createElement(Shell));
    expect(html).not.toContain('the chat');
    container.innerHTML = html;
    const errors: unknown[] = [];
    await act(async () => {
      root = hydrateRoot(container, createElement(Shell), { onRecoverableError: (error) => errors.push(error) });
    });
    expect(errors).toEqual([]);
    expect(container.textContent).toContain('the chat');
    expect([frame().dataset.moving, frame().style.getPropertyValue('--assistant-w')]).toEqual(['false', '400px']);
  });

  it('a frame that mounts late (sign-in known after a while) shows it at once too', async () => {
    sessionStorage.setItem(OPEN, '1');
    const now = vi.spyOn(performance, 'now').mockReturnValue(5000);
    const Shell = shell(createAssistantUi());
    root = createRoot(container);
    await act(async () => root!.render(<p>signing in</p>));
    now.mockReturnValue(9000);
    await act(async () => root!.render(createElement(Shell)));
    expect([frame().dataset.moving, frame().style.getPropertyValue('--assistant-w')]).toEqual(['false', '400px']);
  });

  it('comes back as the floating window in a narrow window, without its transition', async () => {
    sessionStorage.setItem(OPEN, '1');
    screen(1024);
    root = createRoot(container);
    await act(async () => root!.render(createElement(shell(createAssistantUi()))));
    const dialog = document.querySelector<HTMLElement>('[data-slot="assistant-floating-window"]')!;
    expect(dialog.dataset.state).toBe('open');
    expect(dialog.className).not.toContain('transition-');
  });

  it('is animated when a person opens it later', async () => {
    const now = vi.spyOn(performance, 'now').mockReturnValue(5000);
    const ui = createAssistantUi();
    root = createRoot(container);
    await act(async () => root!.render(createElement(shell(ui))));
    now.mockReturnValue(9000);
    await act(async () => ui.open());
    expect(frame().dataset.moving).toBe('true');
  });

  it('a full-screen sheet on a tablet does not come back by itself, but opens on request', async () => {
    sessionStorage.setItem(OPEN, '1');
    screen(1024);
    const now = vi.spyOn(performance, 'now').mockReturnValue(5000);
    const ui = createAssistantUi();
    root = createRoot(container);
    await act(async () => root!.render(createElement(shell(ui, 'sheet'))));
    expect([state(ui).open, document.body.textContent?.includes('the chat')]).toEqual([false, false]);
    now.mockReturnValue(9000);
    await act(async () => ui.open());
    expect(state(ui).open).toBe(true);
    expect(document.body.textContent).toContain('the chat');
  });

  it('with tablet="sheet" the column still comes back on a wide window, through hydration too', async () => {
    sessionStorage.setItem(OPEN, '1');
    const ui = createAssistantUi();
    const Shell = shell(ui, 'sheet');
    container.innerHTML = renderToString(createElement(Shell));
    await act(async () => {
      root = hydrateRoot(container, createElement(Shell));
    });
    expect(state(ui).open).toBe(true);
    expect(container.textContent).toContain('the chat');
  });
});
