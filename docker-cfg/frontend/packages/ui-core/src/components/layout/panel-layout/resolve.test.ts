import { describe, expect, it } from 'vitest';

import {
  applyPanelAction,
  nextChoiceAt,
  resolvePanels,
  type PanelAction,
  type PanelChoices,
  type PanelSpec,
  type PageKind,
} from './resolve';

/** One product's approved rules (2026-12-15), used as the reference case. */
const PANELS: PanelSpec[] = [
  {
    id: 'menu',
    defaultOpen: { home: true },
    size: 256,
    railSize: 56,
    priority: 1,
    collapsedMode: 'rail',
    closedMode: { default: 'rail', phone: 'hidden' },
    yieldsTo: ['chat'],
    shortcut: 'b',
  },
  { id: 'map', defaultOpen: true, size: 420, priority: 2, collapsedMode: 'hidden' },
  {
    id: 'chat',
    size: 400,
    priority: 3,
    collapsedMode: { default: 'floating', phone: 'sheet' },
  },
];
/** Two card columns. */
const CONTENT = 600;

function run(steps: [string, PanelAction][], page: PageKind = 'primary', width = 1440, phone = false) {
  let choices: PanelChoices = {};
  for (const [id, action] of steps) {
    const current = resolvePanels({ panels: PANELS, choices, page, width, contentMinWidth: CONTENT, phone })[id];
    choices = applyPanelAction(choices, id, action, nextChoiceAt(choices), current);
  }
  return { choices, at: (w = width, p = page) => resolvePanels({ panels: PANELS, choices, page: p, width: w, contentMinWidth: CONTENT, phone }) };
}

describe('rule 1: the menu is expanded on home only; a user toggle lasts for the visit', () => {
  it('opens on home and is a rail elsewhere by default', () => {
    const { at } = run([]);
    expect(at(1440, 'home').menu).toMatchObject({ mode: 'open', width: 256 });
    expect(at(1440, 'primary').menu).toMatchObject({ mode: 'rail', width: 56, wanted: false, yielded: null });
    expect(at(1440, 'secondary').menu!.mode).toBe('rail');
  });

  it('keeps the user toggle across pages', () => {
    const opened = run([['menu', 'toggle']], 'primary');
    expect(opened.at(1440, 'primary').menu!.mode).toBe('open');
    expect(opened.at(1440, 'secondary').menu!.mode).toBe('open');
    const closed = run([['menu', 'toggle']], 'home');
    expect(closed.at(1440, 'home').menu!.mode).toBe('rail');
  });
});

describe('rule 2: chat opens, the menu goes to a rail unless pinned', () => {
  it('yields an open menu to chat and brings it back when chat closes', () => {
    const { at } = run([['chat', 'open']], 'home');
    expect(at().menu).toMatchObject({ mode: 'rail', wanted: true, yielded: 'panel' });
    const after = run([['chat', 'open'], ['chat', 'close']], 'home');
    expect(after.at().menu).toMatchObject({ mode: 'open', yielded: null });
  });

  it('also yields a menu the user opened before chat', () => {
    const { at } = run([['menu', 'open'], ['chat', 'open']], 'primary');
    expect(at().menu!.mode).toBe('rail');
  });

  it('a pinned menu does not yield', () => {
    const { at } = run([['menu', 'pin'], ['chat', 'open']], 'primary');
    expect(at().menu).toMatchObject({ mode: 'open', pinned: true });
  });

  it('a menu the user touches while chat is open keeps the user choice, also after chat closes', () => {
    const reopened = run([['chat', 'open'], ['menu', 'toggle']], 'home');
    expect(reopened.at().menu!.mode).toBe('open');
    const closedByUser = run([['chat', 'open'], ['menu', 'close'], ['chat', 'close']], 'home');
    expect(closedByUser.at().menu).toMatchObject({ mode: 'rail', wanted: false });
  });
});

describe('rule 3: chat open and two card columns plus the map do not fit: the map hides, and returns', () => {
  it('hides the map for space, keeps it wanted, and restores both when chat closes', () => {
    const open = run([['chat', 'open']]);
    const state = open.at(1440);
    // rail 56 + map 420 + chat 400 + content 600 = 1476 > 1440
    expect(state.map).toMatchObject({ mode: 'hidden', visible: false, wanted: true, yielded: 'space', width: 0 });
    expect(state.chat).toMatchObject({ mode: 'open', width: 400 });
    const closed = run([['chat', 'open'], ['chat', 'close']]);
    expect(closed.at(1440).map).toMatchObject({ mode: 'open', yielded: null });
    expect(closed.at(1440).menu!.mode).toBe('rail');
  });

  it('keeps the map when there is room', () => {
    expect(run([['chat', 'open']]).at(1600).map!.mode).toBe('open');
  });

  it('"Show map" (the user opens the map) keeps the map and lets chat give way instead', () => {
    const { at } = run([['chat', 'open'], ['map', 'open']]);
    expect(at(1440).map!.mode).toBe('open');
    expect(at(1440).chat).toMatchObject({ mode: 'floating', yielded: 'space', width: 0 });
  });
});

describe('rule 4: yield order menu, map, chat; chat floats on a narrow desktop and is a sheet on a phone', () => {
  it('gives way in priority order as the width shrinks', () => {
    // On home the menu is open by default (no choice, so nothing protects it).
    const { at } = run([], 'home');
    // menu 256 + map 420 + content 600 = 1276
    expect(at(1300)).toMatchObject({ menu: { mode: 'open' }, map: { mode: 'open' } });
    expect(at(1200)).toMatchObject({ menu: { mode: 'rail', yielded: 'space', width: 56 }, map: { mode: 'open' } });
    expect(at(1000)).toMatchObject({ menu: { mode: 'rail' }, map: { mode: 'hidden', yielded: 'space' } });
  });

  it('a pinned panel gives way after the unpinned ones', () => {
    const { at } = run([['menu', 'pin'], ['chat', 'open']]);
    // pinned menu 256 + map 420 + chat 400 + 600 = 1676: the map goes first, the pinned menu stays
    expect(at(1440)).toMatchObject({ menu: { mode: 'open' }, map: { mode: 'hidden' }, chat: { mode: 'open' } });
  });

  it('chat, given way last, floats on a narrow desktop', () => {
    const { at } = run([['chat', 'open']]);
    expect(at(1100)).toMatchObject({ menu: { mode: 'rail' }, map: { mode: 'hidden' }, chat: { mode: 'open' } });
    expect(at(1000).chat).toMatchObject({ mode: 'floating', yielded: 'space', visible: true, width: 0 });
  });

  it('on a phone: nothing opens by default, the latest panel opened is the one sheet', () => {
    const none = run([], 'home', 390, true);
    expect(none.at()).toMatchObject({ menu: { mode: 'hidden' }, map: { mode: 'hidden' }, chat: { mode: 'hidden' } });
    const chat = run([['chat', 'open']], 'home', 390, true);
    expect(chat.at().chat).toMatchObject({ mode: 'sheet', width: 0 });
    const both = run([['chat', 'open'], ['menu', 'open']], 'home', 390, true);
    expect(both.at()).toMatchObject({ menu: { mode: 'sheet' }, chat: { mode: 'hidden', wanted: true } });
  });
});

describe('explicit choices', () => {
  it('an explicit open that no longer fits is kept and restored when the width returns', () => {
    const { at } = run([['chat', 'open']]);
    expect(at(800).chat).toMatchObject({ mode: 'floating', wanted: true });
    expect(at(1440).chat).toMatchObject({ mode: 'open' });
  });

  it('toggle follows what the panel shows: a yielded panel opens', () => {
    const { at } = run([['chat', 'open'], ['map', 'toggle']]);
    expect(at(1440).map!.mode).toBe('open');
  });

  it('toggle closes a floating panel (it reads as open) instead of re-opening it inline', () => {
    const { at } = run([['chat', 'open'], ['map', 'open']]);
    expect(at(1440).chat!.mode).toBe('floating');
    const closed = run([['chat', 'open'], ['map', 'open'], ['chat', 'toggle']]);
    expect(closed.at(1440)).toMatchObject({ chat: { mode: 'hidden', wanted: false }, map: { mode: 'open' } });
  });

  it('closing unpins; unpin keeps the panel open', () => {
    expect(run([['menu', 'pin'], ['menu', 'close']]).choices.menu).toMatchObject({ open: false });
    expect(run([['menu', 'pin'], ['menu', 'close']]).choices.menu!.pinned).toBeUndefined();
    const unpinned = run([['menu', 'pin'], ['menu', 'unpin']]);
    expect(unpinned.choices.menu).toMatchObject({ open: true });
    expect(unpinned.choices.menu!.pinned).toBeUndefined();
  });

  it('later choices carry a higher sequence', () => {
    const { choices } = run([['menu', 'open'], ['chat', 'open']]);
    expect(choices.chat!.at).toBeGreaterThan(choices.menu!.at);
    expect(nextChoiceAt(choices)).toBe(choices.chat!.at + 1);
  });
});
