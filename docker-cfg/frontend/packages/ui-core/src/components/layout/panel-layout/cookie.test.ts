import { describe, expect, it } from 'vitest';

import { parsePanelChoices, readPanelCookie, serializePanelChoices } from './cookie';

describe('panel choices cookie', () => {
  it('round-trips open, closed, pinned and untouched-open choices', () => {
    const choices = { menu: { open: true, pinned: true, at: 3 }, map: { open: false, at: 1 }, chat: { at: 2 } };
    expect(parsePanelChoices(serializePanelChoices(choices))).toEqual(choices);
  });

  it('reads its own cookie from a header among others', () => {
    const value = serializePanelChoices({ chat: { open: true, at: 1 } });
    expect(readPanelCookie(`a=1; panel_layout=${value}; b=2`, 'panel_layout')).toEqual({ chat: { open: true, at: 1 } });
    expect(readPanelCookie('a=1', 'panel_layout')).toEqual({});
  });

  it('ignores anything broken instead of throwing', () => {
    for (const bad of ['%E0%A4%A', 'not json', '[1,2]', '{"x":[1,0]}', '{"x":[1,0,"3"]}', '{"bad id!":[1,0,1]}']) {
      expect(parsePanelChoices(bad)).toEqual({});
    }
  });
});
